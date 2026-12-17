#!/usr/bin/env node

// src/cli/index.ts
import { existsSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";

// src/errors.ts
var ShippingError = class extends Error {
  code;
  carrier;
  constructor(message, code, carrier) {
    super(message);
    this.name = "ShippingError";
    this.code = code;
    this.carrier = carrier;
  }
};
var ShippingValidationError = class extends ShippingError {
  problems;
  constructor(problems, carrier) {
    super(problems.join(" "), void 0, carrier);
    this.name = "ShippingValidationError";
    this.problems = problems;
  }
};

// src/types.ts
function settingsFromEnv(carrier, env = process.env) {
  const out = {};
  for (const f of carrier.settings) {
    if (f.type === "addressSearch") continue;
    const raw = f.env ? env[f.env] : void 0;
    if (raw == null || raw === "") {
      if (f.default !== void 0) out[f.name] = f.default;
      continue;
    }
    out[f.name] = f.type === "number" ? Number(raw) : f.type === "checkbox" ? /^(1|true|yes|on)$/i.test(raw) : raw;
  }
  return out;
}
var hasRequired = (carrier, s) => carrier.settings.filter((f) => f.required).every((f) => s[f.name] !== void 0 && s[f.name] !== null && s[f.name] !== "" && !(f.type === "number" && !Number(s[f.name])));

// src/address.ts
function splitStreet(input) {
  const s = String(input ?? "").trim().replace(/\s+/g, " ");
  const tail = s.match(/^(.*?)[\s,]+(\d+\s?[a-zA-Z]?(?:\s?[/-]\s?\d+\s?[a-zA-Z]?)?)$/);
  if (tail && tail[1]) return { street: tail[1].replace(/[\s,]+$/, ""), number: tail[2].replace(/\s+/g, "") };
  const head = s.match(/^(\d+[a-zA-Z]?)[\s,]+(.+)$/);
  if (head) return { street: head[2], number: head[1] };
  return { street: s, number: "" };
}
function phoneInternational(raw, country) {
  const prefix = { SI: "386", HR: "385", AT: "43", DE: "49", IT: "39", HU: "36", RS: "381", BA: "387", MK: "389", ME: "382" };
  let p = String(raw ?? "").replace(/[^\d+]/g, "");
  if (!p) return "";
  if (p.startsWith("+")) return p.slice(1);
  if (p.startsWith("00")) return p.slice(2);
  const cc = prefix[String(country || "").toUpperCase()];
  if (cc && p.startsWith("0")) return cc + p.slice(1);
  return p;
}
function phoneNational(raw, country, home = "SI") {
  const prefix = { SI: "386", HR: "385" };
  let p = String(raw ?? "").replace(/[^\d+]/g, "");
  const cc = prefix[home.toUpperCase()];
  if (cc && String(country || home).toUpperCase() === home.toUpperCase()) p = p.replace(new RegExp(`^(\\+|00)${cc}`), "0");
  return p;
}
var money = (n) => Math.round(n * 100) / 100;

// src/labels.ts
import { degrees, PDFDocument } from "pdf-lib";
var A5 = [419.53, 595.28];
var embedLabels = (src, out) => Promise.all(
  src.getPages().map((p) => {
    const { width, height } = p.getSize();
    const a4 = Math.min(width, height) > 560 && Math.max(width, height) > 800;
    return a4 ? out.embedPage(p, { left: 0, bottom: height / 2, right: width / 2, top: height }) : out.embedPage(p);
  })
);
var points = (mm) => Math.max(0, Number(mm) || 0) * 72 / 25.4;
function place(sheet, ep, x0, y0, cellW, cellH, m) {
  const turn = ep.width > ep.height !== cellW > cellH && Math.abs(ep.width - ep.height) > 1;
  const [lw, lh] = turn ? [ep.height, ep.width] : [ep.width, ep.height];
  const s = Math.min((cellW - 2 * m) / lw, (cellH - 2 * m) / lh);
  const x = x0 + (cellW - lw * s) / 2;
  const y = y0 + (cellH - lh * s) / 2;
  if (turn) sheet.drawPage(ep, { x: x + lw * s, y, width: ep.width * s, height: ep.height * s, rotate: degrees(90) });
  else sheet.drawPage(ep, { x, y, width: lw * s, height: lh * s });
}
async function toA5(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await embedLabels(src, out);
  const m = points(marginMm);
  for (const ep of pages) place(out.addPage(A5), ep, 0, 0, A5[0], A5[1], m);
  return Buffer.from(await out.save());
}
async function toA5Pair(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await embedLabels(src, out);
  const m = points(marginMm);
  const W = A5[1] * Math.SQRT2;
  const cell = W / 2;
  let sheet = null;
  pages.forEach((ep, i) => {
    if (i % 2 === 0) sheet = out.addPage([W, A5[1]]);
    place(sheet, ep, i % 2 * cell, 0, cell, A5[1], m);
  });
  return Buffer.from(await out.save());
}
var A4 = [595.28, 841.89];
async function toA4Sheet(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await out.embedPages(src.getPages());
  const m = points(marginMm);
  const cellW = A4[0] / 2;
  const cellH = A4[1] / 2;
  let sheet = null;
  pages.forEach((ep, i) => {
    const slot = i % 4;
    if (slot === 0) sheet = out.addPage(A4);
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    place(sheet, ep, col * cellW, A4[1] - (row + 1) * cellH, cellW, cellH, m);
  });
  return Buffer.from(await out.save());
}
async function pdfPageCount(pdf) {
  try {
    return (await PDFDocument.load(pdf)).getPageCount();
  } catch {
    return 0;
  }
}
var isPdf = (buf) => Boolean(buf && buf.length > 4 && Buffer.from(buf.subarray(0, 4)).toString() === "%PDF");
async function convertLabel(a6, format, opts = {}) {
  if (format === "a6") return a6;
  if (format === "a4") return opts.nativeA4 ?? toA4Sheet(a6, opts.marginMm ?? 3);
  if (format === "a5x2") return toA5Pair(a6, opts.marginMm ?? 3);
  return toA5(a6, opts.marginMm ?? 3);
}

// src/carriers/dpd/index.ts
var DpdError = class extends ShippingError {
  constructor(message, code) {
    super(message, code, "dpd");
    this.name = "DpdError";
  }
};
var BASES = { SI: "https://easyship.si/api/", HR: "https://easyship.hr/api/" };
var DPD_TRACKING_URL = "https://www.dpdgroup.com/si/mydpd/my-parcels/track?parcelNumber={number}";
function createDpdConfig(o) {
  if (!o.user || !o.pass) throw new Error("dpd: user and pass are required.");
  const country = String(o.country || "SI").toUpperCase() === "HR" ? "HR" : "SI";
  const baseUrl = o.baseUrl || BASES[country];
  return {
    user: o.user,
    pass: o.pass,
    country,
    baseUrl: baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`,
    trackingUrlTemplate: o.trackingUrlTemplate || DPD_TRACKING_URL.replace("/si/", `/${country.toLowerCase()}/`),
    codSplit: o.codSplit === "avg" || o.codSplit === "all" ? o.codSplit : "firstonly",
    timeoutMs: Number(o.timeoutMs) || 3e4,
    fetch: o.fetch
  };
}
function query(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === void 0 || v === null || v === "") continue;
    if (Array.isArray(v)) for (const x of v) q.append(k, String(x));
    else q.append(k, String(v));
  }
  return q.toString();
}
async function dpdCall(cfg, method, route, params = {}) {
  const doFetch = cfg.fetch ?? fetch;
  const qs = query(params);
  let res;
  try {
    res = await doFetch(`${cfg.baseUrl}${route}${qs ? `?${qs}` : ""}`, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(`${cfg.user}:${cfg.pass}`).toString("base64")}` },
      signal: AbortSignal.timeout(cfg.timeoutMs)
    });
  } catch (err) {
    const cause = err?.cause;
    throw new DpdError(`DPD ${route}: povezava ni uspela (${[err?.message ?? String(err), cause?.code || cause?.message].filter(Boolean).join(": ")})`);
  }
  if (res.status === 401 || res.status === 403) throw new DpdError(`DPD ${route}: prijava zavrnjena (HTTP ${res.status}) \u2014 preverite uporabni\u0161ko ime in geslo za EasyShip.`, res.status);
  return res;
}
async function json(cfg, method, route, params) {
  const res = await dpdCall(cfg, method, route, params);
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new DpdError(`DPD ${route}: nerazumljiv odgovor (HTTP ${res.status}) ${text.slice(0, 200)}`, res.status);
  }
}
var DPD_SERVICES = [
  { id: "D-B2C", label: "", sl: "DPD Home (zasebni naslov)", en: "DPD Home (private address)", maxGrams: 31500, b2c: true },
  { id: "D", label: "", sl: "DPD Business (podjetje)", en: "DPD Business (company)", maxGrams: 31500, b2c: false },
  { id: "D-B2C-PSD", label: "", sl: "DPD Pickup (prevzemno mesto / paketomat)", en: "DPD Pickup (parcel shop / locker)", maxGrams: 2e4, b2c: true, pickupPoint: true, dimensions: true },
  { id: "D-TYRE", label: "", sl: "Pnevmatike (podjetje)", en: "Tyres (company)", b2c: false, cod: false },
  { id: "D-TYRE-B2C", label: "", sl: "Pnevmatike (zasebni naslov)", en: "Tyres (private address)", b2c: true, cod: false },
  { id: "PAL", label: "", sl: "Paleta", en: "Pallet", b2c: false, cod: false, dimensions: true }
];
var COD_TYPE = { D: "D-COD", "D-B2C": "D-COD-B2C", "D-B2C-PSD": "D-B2C-COD-PSD" };
var DPD_OPTIONS = [
  { code: "return_of_document", label: "", sl: "Vra\u010Dilo dokumentov", en: "Return of documents", services: ["D", "D-B2C"] }
];
var kg = (grams) => {
  const v = Math.max(0.1, grams / 1e3);
  return v >= 100 ? String(Math.round(v)) : v.toFixed(1);
};
var dim = (d) => d ? d.map((n) => String(Math.round(Math.min(999, Math.max(0, n)))).padStart(3, "0")).join("") : void 0;
function dpdImportParams(req, cfg) {
  const a = req.addressee;
  const def = DPD_SERVICES.find((s) => s.id === req.service);
  const split = a.houseNumber ? { street: a.street, number: a.houseNumber } : splitStreet(a.street);
  const cod = req.codAmount && req.codAmount > 0 ? money(req.codAmount) : 0;
  const parcels = Math.max(1, Math.round(req.parcels ?? 1));
  return {
    name1: a.name.trim().slice(0, 35),
    name2: (a.name2 || "").trim().slice(0, 35),
    street: split.street.slice(0, 35),
    rPropNum: split.number.slice(0, 8),
    city: a.city.trim().slice(0, 35),
    country: a.country.toUpperCase(),
    pcode: a.postalCode.trim(),
    email: a.email || "",
    phone: phoneInternational(a.phone, a.country),
    sender_remark: (req.note || "").slice(0, 50),
    weight: Array.from({ length: parcels }, () => kg(req.weightGrams)),
    num_of_parcel: parcels,
    order_number: req.reference.slice(0, 20),
    parcel_type: cod ? COD_TYPE[req.service] ?? req.service : req.service,
    ...cod ? { parcel_cod_type: cfg.codSplit, cod_amount: cod.toFixed(2), cod_purpose: req.reference.replace(/\s+/g, "").slice(0, 14) } : {},
    ...def?.b2c ? { predict: 1 } : {},
    ...req.options?.includes("return_of_document") ? { return_of_document: 1 } : {},
    pudo_id: req.pickupPointId,
    dimension: dim(req.dimensionsCm)
  };
}
var DPD_STATES = {
  CREATED: "created",
  NOT_YET_PRINTED: "created",
  PRINTED: "created",
  PREPARED_TO_SEND: "created",
  SENT: "created",
  DRIVERS_PICK_UP: "in_transit",
  PICK_UP: "in_transit",
  HUB_SCAN: "in_transit",
  LOADING: "in_transit",
  CONSOLIDATION: "in_transit",
  INBOUND: "in_transit",
  WAREHOUSE: "in_transit",
  CUSTOMS_CLEARANCE_PROCESS: "in_transit",
  EXPORT_IMPORT_CLEARED: "in_transit",
  ADDITIONAL_INFORMATION: "in_transit",
  OUT_FOR_DELIVERY: "out_for_delivery",
  DELIVERED_BY_DRIVER_TO_DPD_PARCELSHOP: "ready_for_pickup",
  DELIVERED: "delivered",
  DELIVERY_ATTEMPT_NOT_SUCCESSFUL: "problem",
  DRIVERS_RETURN: "problem",
  INBOUND_EXCEPTION: "problem",
  RETURN_TO_SENDER: "returned",
  SYSTEM_RETURN: "returned",
  CANCELLED: "cancelled",
  CANCELLED_SENT: "cancelled",
  DELETED: "cancelled",
  PREPARED_TO_CANCEL: "cancelled"
};
var dpdState = (status) => DPD_STATES[String(status).trim().toUpperCase().replace(/[\s-]+/g, "_")] ?? "unknown";
function client(cfg) {
  const track = (n) => cfg.trackingUrlTemplate.replace("{number}", encodeURIComponent(n));
  const print = async (numbers) => {
    const res = await dpdCall(cfg, "POST", "parcel/print", { parcels: numbers.join(","), format: "PDF_A6" });
    const buf = Buffer.from(await res.arrayBuffer());
    if (!isPdf(buf)) {
      let msg = buf.toString("utf8").slice(0, 300);
      try {
        msg = JSON.parse(buf.toString("utf8")).errlog || msg;
      } catch {
      }
      throw new DpdError(`DPD ni vrnil nalepke: ${msg || `HTTP ${res.status}`}`);
    }
    if (await pdfPageCount(buf) === 0 || buf.length < 700) {
      throw new DpdError("DPD je vrnil prazno nalepko \u2014 podatki o paketu so \u017Ee poslani, zato nalepke ni ve\u010D mogo\u010De prevzeti. Uporabite shranjeno nalepko.", "empty-label");
    }
    return buf;
  };
  const self = {
    test: false,
    services: (locale = "sl") => DPD_SERVICES.map(({ sl, en, b2c: _b2c, ...s }) => ({ ...s, label: locale === "en" ? en : sl })),
    options: (locale = "sl") => DPD_OPTIONS.map(({ sl, en, ...o }) => ({ ...o, label: locale === "en" ? en : sl })),
    suggestService: () => "D-B2C",
    validate: (req, locale = "sl") => {
      const en = locale === "en";
      const e = [];
      const a = req.addressee;
      const def = DPD_SERVICES.find((s) => s.id === req.service);
      if (!def) e.push(en ? "Choose a DPD parcel type." : "Izberite vrsto paketa DPD.");
      if (!req.weightGrams || req.weightGrams <= 0) e.push(en ? "Enter the parcel weight (in grams)." : "Vpi\u0161ite maso paketa (v gramih).");
      if (def?.maxGrams && req.weightGrams > def.maxGrams) e.push(en ? `${def.en} takes at most ${def.maxGrams / 1e3} kg per parcel.` : `${def.sl} sprejme najve\u010D ${(def.maxGrams / 1e3).toLocaleString("sl-SI")} kg na paket.`);
      if (!a.name?.trim()) e.push(en ? "The addressee name is missing." : "Manjka ime naslovnika.");
      if (!a.street?.trim()) e.push(en ? "The addressee street is missing." : "Manjka naslov naslovnika.");
      else if (!(a.houseNumber || splitStreet(a.street).number)) e.push(en ? "DPD needs a house number \u2014 add it to the street." : "DPD zahteva hi\u0161no \u0161tevilko \u2014 dopi\u0161ite jo k ulici.");
      if (!a.postalCode?.trim()) e.push(en ? "The postal code is missing." : "Manjka po\u0161tna \u0161tevilka.");
      if (!a.city?.trim()) e.push(en ? "The city is missing." : "Manjka kraj.");
      if (!/^[A-Za-z]{2}$/.test(a.country || "")) e.push(en ? "The country must be a two-letter code." : "Dr\u017Eava mora biti dvo\u010Drkovna koda.");
      const abroad = String(a.country).toUpperCase() !== cfg.country;
      if ((def?.b2c || abroad) && !a.phone?.trim() && !a.email?.trim()) e.push(en ? "DPD needs a phone or an e-mail for the addressee." : "DPD potrebuje telefon ali e-po\u0161to naslovnika.");
      if (def?.b2c && !a.phone?.trim()) e.push(en ? "A mobile phone is needed for the Predict notification." : "Za obvestilo Predict je potreben mobilni telefon naslovnika.");
      if (req.codAmount && req.codAmount > 0 && !COD_TYPE[req.service]) e.push(en ? "Cash on delivery is not available for this parcel type." : "Odkupnina za to vrsto paketa ni na voljo.");
      if (req.codAmount && req.codAmount < 0) e.push(en ? "The cash-on-delivery amount cannot be negative." : "Znesek odkupnine ne more biti negativen.");
      if (def?.pickupPoint && !req.pickupPointId?.trim()) e.push(en ? "Enter the pickup point id (pudo_id)." : "Vpi\u0161ite oznako prevzemnega mesta (pudo_id).");
      if (def?.dimensions && !req.dimensionsCm) e.push(en ? "Enter the parcel dimensions (cm)." : "Vpi\u0161ite dimenzije paketa (cm).");
      const n = req.parcels ?? 1;
      if (!Number.isInteger(n) || n < 1 || n > 99) e.push(en ? "The number of parcels must be 1\u201399." : "\u0160tevilo paketov mora biti 1\u201399.");
      return e;
    },
    create: async (req, opts = {}) => {
      const problems = self.validate(req, opts.locale);
      if (problems.length) throw new ShippingValidationError(problems, "dpd");
      const r = await json(cfg, "POST", "parcel/import", dpdImportParams(req, cfg));
      const numbers = Array.isArray(r?.pl_number) ? r.pl_number.map(String).filter(Boolean) : [];
      if (r?.status !== "ok" || !numbers.length) {
        return { state: "error", ref: "", parcels: [], error: String(r?.errlog || (opts.locale === "en" ? "DPD refused the parcel." : "DPD je zavrnil paket.")) };
      }
      const ref = numbers.join(",");
      await opts.onSubmitted?.(ref);
      const label = await print(numbers);
      const parcels = numbers.map((n) => ({ trackingNumber: n, trackingUrl: track(n) }));
      return { state: "ok", ref, parcels, trackingNumber: parcels[0].trackingNumber, trackingUrl: parcels[0].trackingUrl, label };
    },
    label: ({ trackingNumbers }) => print(trackingNumbers),
    cancel: async ({ trackingNumbers }) => {
      const list = trackingNumbers.join(",");
      const d = await json(cfg, "POST", "parcel/delete", { parcels: list });
      if (/\d+ deleted/.test(String(d?.status)) && !d?.errlog) return;
      const c = await json(cfg, "POST", "parcel/cancel", { parcels: list });
      if (!/\d+ cancelled/.test(String(c?.status)) || c?.errlog) throw new DpdError(`DPD paketa ni preklical: ${c?.errlog || c?.status || "neznana napaka"}`);
    },
    manifest: async ({ date }) => {
      const res = await dpdCall(cfg, "POST", "parcel/manifest", { type: "manifest", date });
      const buf = Buffer.from(await res.arrayBuffer());
      if (!isPdf(buf)) throw new DpdError(`DPD ni vrnil popisa (manifest) za ${date}: ${buf.toString("utf8").slice(0, 200) || `HTTP ${res.status}`}`);
      return buf;
    },
    requestPickup: async (p) => {
      if (!p.address) throw new DpdError("Za naro\u010Dilo prevzema DPD je potreben naslov prevzema (po\u0161iljatelj).");
      const stamp = (d) => {
        const z = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}`;
      };
      const r = await json(cfg, "POST", "pickupdiff/import", {
        name: p.address.name.slice(0, 35),
        street: p.address.street.slice(0, 35),
        postal: p.address.postalCode,
        city: p.address.city.slice(0, 35),
        contact: (p.address.contact || "").slice(0, 35),
        phone: (p.address.phone || "").slice(0, 20),
        parcels: p.parcels,
        remark: (p.note || "").slice(0, 50),
        date_from: stamp(p.from),
        date_to: stamp(p.to)
      });
      if (Number(r?.code) !== 0 || !r?.dispref) throw new DpdError(`DPD ni sprejel naro\u010Dila prevzema: ${r?.message || r?.errlog || "neznana napaka"}`, r?.code);
      return { ref: String(r.dispref) };
    },
    cancelPickup: async (ref) => {
      const r = await json(cfg, "POST", "pickupdiff/cancel", { dispref: ref });
      if (Number(r?.code) !== 0) throw new DpdError(`DPD ni preklical naro\u010Dila prevzema: ${r?.message || "neznana napaka"}`, r?.code);
    },
    status: async (n) => String((await json(cfg, "GET", "parcel/status", { parcel_number: n }))?.parcel_status ?? "UNKNOWN"),
    track: async ({ trackingNumbers }) => {
      const text = String((await json(cfg, "GET", "parcel/status", { parcel_number: trackingNumbers[0] }))?.parcel_status ?? "UNKNOWN");
      return { state: dpdState(text), text, code: text };
    },
    createReturn: async (r, opts = {}) => {
      const en = opts.locale === "en";
      const a = r.from;
      const parts = splitStreet(a.street);
      const house = a.houseNumber || parts.number;
      const problems = [];
      if (!a.name?.trim()) problems.push(en ? "The customer name is missing." : "Manjka ime kupca.");
      if (!parts.street?.trim() || !house) problems.push(en ? "DPD needs the customer\u2019s street with a house number." : "DPD zahteva ulico kupca s hi\u0161no \u0161tevilko.");
      if (!a.postalCode?.trim() || !a.city?.trim()) problems.push(en ? "The customer\u2019s postal code and city are needed." : "Potrebna sta po\u0161tna \u0161tevilka in kraj kupca.");
      if (!(r.weightGrams > 0)) problems.push(en ? "Enter the weight of the return parcel." : "Vpi\u0161ite maso paketa za vra\u010Dilo.");
      const phone = phoneInternational(a.phone, a.country);
      if (r.kind === "pickup") {
        if (!phone) problems.push(en ? "DPD needs the customer\u2019s phone for a collection." : "DPD za prevzem pri kupcu potrebuje telefon kupca.");
        const to = r.to;
        const toParts = splitStreet(to?.street ?? "");
        if (!to?.name || !toParts.street || !toParts.number || !to.postalCode || !to.city || !to.phone) problems.push(en ? "Enter the shop\u2019s address with a house number and phone (settings \u2192 Splo\u0161no \u2192 sender address)." : "Vpi\u0161ite naslov trgovine s hi\u0161no \u0161tevilko in telefonom (Nastavitve dostave \u2192 Splo\u0161no \u2192 Naslov po\u0161iljatelja).");
        if (problems.length) throw new ShippingValidationError(problems, "dpd");
        const res2 = await json(cfg, "POST", "collection_request/import", {
          cname: a.name.slice(0, 35),
          cname1: (a.name2 || "").slice(0, 35),
          cstreet: parts.street.slice(0, 35),
          cPropertyNumber: String(house).slice(0, 8),
          ccity: a.city.slice(0, 35),
          cpostal: a.postalCode,
          ccountry: String(a.country || cfg.country).toUpperCase(),
          cphone: phone,
          cemail: (a.email || "").slice(0, 30),
          info1: r.reference.slice(0, 30),
          info2: (r.note || "").slice(0, 30),
          rname: to.name.slice(0, 35),
          rname2: (to.contact || "").slice(0, 35),
          rstreet: toParts.street.slice(0, 35),
          rPropertyNumber: String(toParts.number).slice(0, 8),
          rcity: to.city.slice(0, 35),
          rpostal: to.postalCode,
          rcountry: String(to.country || cfg.country).toUpperCase(),
          rphone: phoneInternational(to.phone ?? "", to.country || cfg.country),
          remail: (to.email || "").slice(0, 30),
          num_of_parcel: Math.max(1, Math.trunc(r.parcels ?? 1)),
          weight: kg(r.weightGrams),
          pickup_date: r.pickupDate ? r.pickupDate.replace(/-/g, "") : void 0
        });
        const ref = String(res2?.reference ?? "").replace(/^\[|\]$/g, "");
        if (String(res2?.status).toUpperCase() !== "OK" || !ref) throw new DpdError(`DPD ni sprejel naro\u010Dila prevzema pri kupcu: ${res2?.errlog || res2?.status || "neznana napaka"}`, res2?.code);
        return { kind: "pickup", trackingNumber: "", ref, note: en ? "DPD assigns the parcel number on the day of collection." : "DPD \u0161tevilko paketa dodeli na dan prevzema." };
      }
      if (!phone && !a.email?.trim()) problems.push(en ? "DPD needs the customer\u2019s phone or e-mail for a return label." : "DPD za nalepko za vra\u010Dilo potrebuje telefon ali e-po\u0161to kupca.");
      if (problems.length) throw new ShippingValidationError(problems, "dpd");
      const res = await json(cfg, "POST", "parcel/import/return", {
        name1: a.name.slice(0, 35),
        name2: (a.name2 || "").slice(0, 35),
        street: parts.street.slice(0, 35),
        rPropNum: String(house).slice(0, 8),
        city: a.city.slice(0, 35),
        country: String(a.country || cfg.country).toUpperCase(),
        pcode: a.postalCode,
        email: (a.email || "").slice(0, 50),
        phone,
        sender_remark: (r.note || "").slice(0, 50),
        weight: kg(r.weightGrams),
        num_of_parcel: Math.max(1, Math.trunc(r.parcels ?? 1)),
        order_number: r.reference.slice(0, 20)
      });
      const numbers = Array.isArray(res?.pl_number) ? res.pl_number.map(String).filter(Boolean) : [];
      if (res?.status !== "ok" || !numbers.length) throw new DpdError(`DPD ni ustvaril nalepke za vra\u010Dilo: ${res?.errlog || "neznana napaka"}`);
      const label = await print(numbers);
      return { kind: "label", trackingNumber: numbers[0], trackingUrl: track(numbers[0]), ref: numbers.join(","), label };
    },
    check: async () => {
      const r = await json(cfg, "POST", "cities/search/post_code", cfg.country === "HR" ? { buCode: "028", postCode: "10000" } : { buCode: "026", postCode: "1000" });
      if (Number(r?.status) !== 200) throw new DpdError(`DPD je zavrnil preverjanje: ${r?.message || JSON.stringify(r).slice(0, 200)}`);
      return `DPD EasyShip ${cfg.country} (${cfg.baseUrl}) accepted the credentials. Note: there is no test environment \u2014 created parcels are real.`;
    },
    trackingUrl: track
  };
  return self;
}
var dpd = () => {
  const def = {
    id: "dpd",
    name: "DPD",
    homeCountry: "SI",
    capabilities: { cod: true, declaredValue: false, multiParcel: true, manifest: true, pickup: true, refresh: false, storeLabel: true, pickupPoints: false, pickupDelivery: true, status: true, returns: { label: true, pickup: true } },
    settings: [
      { name: "user", type: "text", env: "DPD_USER", required: true, label: { sl: "Uporabni\u0161ko ime (EasyShip)", en: "User (EasyShip)" }, help: { sl: "Enako kot za prijavo v portal EasyShip.", en: "The same as the EasyShip portal login." } },
      { name: "pass", type: "secret", env: "DPD_PASS", required: true, label: { sl: "Geslo", en: "Password" } },
      { name: "country", type: "select", env: "DPD_COUNTRY", default: "SI", label: { sl: "Dr\u017Eava ra\u010Duna", en: "Account country" }, options: [{ label: "Slovenija (easyship.si)", value: "SI" }, { label: "Hrva\u0161ka (easyship.hr)", value: "HR" }] },
      { name: "codSplit", type: "select", env: "DPD_COD_SPLIT", default: "firstonly", label: { sl: "Odkupnina pri ve\u010D paketih", en: "COD with several parcels" }, options: [{ label: "Celoten znesek na prvem paketu", value: "firstonly" }, { label: "Enakomerno razdeljeno", value: "avg" }, { label: "Celoten znesek na vsakem paketu", value: "all" }] },
      { name: "trackingUrlTemplate", type: "text", env: "DPD_TRACKING_URL", label: { sl: "Povezava za sledenje (neobvezno)", en: "Tracking link (optional)" }, help: { sl: "Uporabite {number} za \u0161tevilko paketa.", en: "Use {number} for the parcel number." } },
      { name: "baseUrl", type: "text", env: "DPD_API_URL", label: { sl: "URL servisa (neobvezno)", en: "Service URL (optional)" } }
    ],
    isConfigured: (s) => hasRequired(def, s),
    connect: (s, extra) => client(
      createDpdConfig({
        user: String(s.user ?? ""),
        pass: String(s.pass ?? ""),
        country: s.country,
        baseUrl: s.baseUrl || void 0,
        trackingUrlTemplate: s.trackingUrlTemplate || void 0,
        codSplit: s.codSplit,
        timeoutMs: Number(s.timeoutMs) || void 0,
        fetch: extra?.fetch
      })
    )
  };
  return def;
};

// src/carriers/expressone/index.ts
var ExpressOneError = class extends ShippingError {
  constructor(message, code) {
    super(message, code, "expressone");
    this.name = "ExpressOneError";
  }
};
var EXPRESSONE_API_URL = "https://api.expressone.si/";
function createExpressOneConfig(o) {
  if (!o.apiKey) throw new Error("expressone: apiKey is required.");
  const baseUrl = o.baseUrl || EXPRESSONE_API_URL;
  const num = (v, d) => v === void 0 || v === null || v === "" || Number.isNaN(Number(v)) ? d : Number(v);
  return {
    apiKey: o.apiKey,
    baseUrl: baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`,
    trackingUrlTemplate: o.trackingUrlTemplate || "",
    codCurrency: num(o.codCurrency, 0),
    codIban: o.codIban || "",
    codBic: o.codBic || "",
    notify: num(o.notify, 3),
    timeoutMs: Number(o.timeoutMs) || 3e4,
    fetch: o.fetch
  };
}
var pickCI = (o, name) => {
  if (o == null || typeof o !== "object") return void 0;
  if (name in o) return o[name];
  const want = name.toLowerCase();
  for (const k of Object.keys(o)) if (k.toLowerCase() === want) return o[k];
  return void 0;
};
function expressOneState(text) {
  const t = String(text).toLowerCase();
  if (!t.trim()) return "unknown";
  if (/(not delivered|unsuccessful|failed|neuspe|ni (bil[aoi]? )?dostavljen|zavrn)/.test(t)) return "problem";
  if (/(return|vrnjen|vračil|vracil)/.test(t)) return "returned";
  if (/(cancel|storn|preklic)/.test(t)) return "cancelled";
  if (/(delivered|dostavljen|vročen|vrocen|prevzel)/.test(t)) return "delivered";
  if (/(out for delivery|on delivery|na dostavi|v dostavi)/.test(t)) return "out_for_delivery";
  if (/(parcel ?shop|locker|paketomat|čaka na prevzem|caka na prevzem|ready for pick)/.test(t)) return "ready_for_pickup";
  return "in_transit";
}
async function expressOneCall(cfg, method, route, opts = {}) {
  const doFetch = cfg.fetch ?? fetch;
  const q = new URLSearchParams({ apikey: cfg.apiKey });
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== void 0 && v !== "") q.append(k, String(v));
  let res;
  try {
    res = await doFetch(`${cfg.baseUrl}${route}?${q}`, {
      method,
      headers: { Accept: "application/json", ...opts.body !== void 0 ? { "Content-Type": "application/json" } : {} },
      ...opts.body !== void 0 ? { body: JSON.stringify(opts.body) } : {},
      signal: AbortSignal.timeout(cfg.timeoutMs)
    });
  } catch (err) {
    const cause = err?.cause;
    throw new ExpressOneError(`Express One ${route}: povezava ni uspela (${[err?.message ?? String(err), cause?.code || cause?.message].filter(Boolean).join(": ")})`);
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ExpressOneError(`Express One ${route}: nerazumljiv odgovor (HTTP ${res.status}) ${text.slice(0, 200)}`, res.status);
  }
  const status = Number(pickCI(data, "Status") ?? 0);
  if (status !== 0) {
    const error = pickCI(data, "Error");
    const validations = [...pickCI(data, "Validations") ?? [], ...pickCI(error, "Validations") ?? []];
    const lines = validations.map((v) => pickCI(v, "Message")).filter(Boolean);
    const message = lines.join(" \xB7 ") || pickCI(error, "Message") || (status === 2 ? "ValidationFailed" : "Error");
    const code = pickCI(error, "Code") ?? pickCI(validations[0], "Code");
    throw new ExpressOneError(`Express One ${route}: ${message}${code ? ` (${code})` : ""}`, code);
  }
  return data;
}
var EXPRESSONE_SERVICES = [
  { id: "standard", label: "", sl: "Dostava na naslov", en: "Delivery to address" },
  { id: "parcelshop", label: "", sl: "Dostava na prevzemno mesto", en: "Delivery to a parcel shop", pickupPoint: true },
  { id: "locker", label: "", sl: "Dostava v paketomat", en: "Delivery to a parcel locker", pickupPoint: true }
];
var EXPRESSONE_OPTIONS = [
  { code: "until12", field: "DeliveryUntil12", label: "", sl: "Dostava do 12. ure", en: "Delivery before 12:00" },
  { code: "saturday", field: "SaturdayDelivery", label: "", sl: "Dostava v soboto", en: "Saturday delivery" },
  { code: "personal", field: "PersonalDelivery", label: "", sl: "Osebna vro\u010Ditev", en: "Personal delivery" },
  { code: "guaranteed", field: "GuaranteedDelivery", label: "", sl: "Zajam\u010Dena dostava", en: "Guaranteed delivery" },
  { code: "returnDocument", field: "ReturnDocument", label: "", sl: "Vra\u010Dilo podpisanega dokumenta", en: "Return of signed document" },
  { code: "opening", field: "DOPService", label: "", sl: "Dovoljeno odpiranje paketa", en: "Package opening allowed" }
];
var notifyType = (wanted, hasEmail, hasPhone) => {
  const email = hasEmail && (wanted === 1 || wanted === 3);
  const sms = hasPhone && (wanted === 2 || wanted === 3);
  return email && sms ? 3 : sms ? 2 : email ? 1 : 0;
};
function expressOneCreateBody(req, cfg) {
  const a = req.addressee;
  const phone = phoneInternational(a.phone, a.country);
  const cod = req.codAmount && req.codAmount > 0 ? money(req.codAmount) : 0;
  const body = {
    Cosignee: {
      Name: [a.name, a.name2].filter(Boolean).join(", ").trim().slice(0, 35),
      CountryCode: a.country.toUpperCase(),
      Zipcode: a.postalCode.trim().slice(0, 10),
      City: a.city.trim().slice(0, 35),
      StreetAndNumber: [a.street, a.houseNumber].filter(Boolean).join(" ").trim().slice(0, 70),
      Telephone: phone.slice(0, 30),
      NotifyGSM: phone.slice(0, 35),
      NotifyEmail: (a.email || "").slice(0, 70)
    },
    Ref1: req.reference.slice(0, 35),
    IsSenderNonCustomer: false,
    NumberOfCollies: Math.max(1, Math.round(req.parcels ?? 1)),
    UnitType: 0,
    // Weight
    UnitAmount: Math.round(req.weightGrams / 1e3 * Math.max(1, Math.round(req.parcels ?? 1)) * 100) / 100,
    CosigneeNotifyType: notifyType(cfg.notify, Boolean(a.email), Boolean(phone))
  };
  if (req.invoice) body.Ref2 = req.invoice.slice(0, 35);
  if (req.note) body.DeliveryRemark = req.note.slice(0, 255);
  if (cod) {
    body.CODValue = cod;
    body.CODCurrency = cfg.codCurrency;
    if (cfg.codIban) body.CODIban = cfg.codIban;
    if (cfg.codBic) body.CODBicSwift = cfg.codBic;
  }
  if (req.declaredValue && req.declaredValue > 0) {
    body.InsuranceValue = money(req.declaredValue);
    body.InsuranceCurrency = 0;
  }
  if (req.service === "parcelshop") body.DeliveryParcelShop = req.pickupPointId;
  if (req.service === "locker") body.DeliveryParcelLocker = req.pickupPointId;
  for (const o of EXPRESSONE_OPTIONS) if (req.options?.includes(o.code)) body[o.field] = true;
  return body;
}
function client2(cfg) {
  const track = (n) => cfg.trackingUrlTemplate ? cfg.trackingUrlTemplate.replace("{number}", encodeURIComponent(n)) : "";
  const ids = (ref) => ref.split(",").map((x) => Number(x.trim())).filter(Boolean);
  const labelFrom = (data, route) => {
    const b64 = pickCI(data, "labelsbase64");
    const buf = b64 ? Buffer.from(String(b64), "base64") : null;
    if (!isPdf(buf)) throw new ExpressOneError(`Express One ${route}: odgovor ne vsebuje nalepke (PDF).`);
    return buf;
  };
  const barcodeOf = (s) => String(pickCI(s, "multifunctionalBarcode") || pickCI(s, "barcode") || pickCI(s, "nesyBarcode") || "");
  const trackingNumbersOf = async (id) => {
    try {
      const r = await expressOneCall(cfg, "GET", "shipmentbyid", { query: { shipmentId: id } });
      const s = pickCI(r, "data");
      const collies = Array.isArray(pickCI(s, "collies")) ? pickCI(s, "collies") : [];
      const perPackage = [...new Set(collies.map(barcodeOf).filter(Boolean))];
      if (perPackage.length) return perPackage;
      const own = barcodeOf(s);
      return own ? [own] : [String(id)];
    } catch {
      return [String(id)];
    }
  };
  const self = {
    test: false,
    services: (locale = "sl") => EXPRESSONE_SERVICES.map(({ sl, en, ...s }) => ({ ...s, label: locale === "en" ? en : sl })),
    options: (locale = "sl") => EXPRESSONE_OPTIONS.map(({ sl, en, field: _field, ...o }) => ({ ...o, label: locale === "en" ? en : sl })),
    suggestService: () => "standard",
    validate: (req, locale = "sl") => {
      const en = locale === "en";
      const e = [];
      const a = req.addressee;
      const def = EXPRESSONE_SERVICES.find((s) => s.id === req.service);
      if (!def) e.push(en ? "Choose an Express One service." : "Izberite storitev Express One.");
      if (!req.weightGrams || req.weightGrams <= 0) e.push(en ? "Enter the parcel weight (in grams)." : "Vpi\u0161ite maso paketa (v gramih).");
      if (!a.name?.trim()) e.push(en ? "The addressee name is missing." : "Manjka ime naslovnika.");
      if (!a.street?.trim()) e.push(en ? "The addressee street is missing." : "Manjka naslov naslovnika.");
      if (!a.postalCode?.trim()) e.push(en ? "The postal code is missing." : "Manjka po\u0161tna \u0161tevilka.");
      if (!a.city?.trim()) e.push(en ? "The city is missing." : "Manjka kraj.");
      if (!a.country?.trim()) e.push(en ? "The country is missing." : "Manjka dr\u017Eava.");
      if (!a.phone?.trim()) e.push(en ? "The addressee phone is missing." : "Manjka telefon naslovnika.");
      if (req.codAmount && req.codAmount < 0) e.push(en ? "The cash-on-delivery amount cannot be negative." : "Znesek odkupnine ne more biti negativen.");
      if (def?.pickupPoint && !req.pickupPointId?.trim()) e.push(en ? "Enter the parcel shop / locker code." : "Vpi\u0161ite oznako prevzemnega mesta oziroma paketomata.");
      const n = req.parcels ?? 1;
      if (!Number.isInteger(n) || n < 1 || n > 999) e.push(en ? "The number of parcels must be 1\u2013999." : "\u0160tevilo paketov mora biti 1\u2013999.");
      if (req.service === "locker" && n > 1) e.push(en ? "A parcel locker takes one parcel per shipment." : "V paketomat gre le en paket na po\u0161iljko.");
      return e;
    },
    create: async (req, opts = {}) => {
      const problems = self.validate(req, opts.locale);
      if (problems.length) throw new ShippingValidationError(problems, "expressone");
      let created;
      try {
        created = await expressOneCall(cfg, "POST", "createshipment", { body: expressOneCreateBody(req, cfg) });
      } catch (err) {
        if (err instanceof ExpressOneError && err.code !== void 0) return { state: "error", ref: "", parcels: [], error: err.message };
        throw err;
      }
      const id = Number(pickCI(created, "shipmentid"));
      if (!id) throw new ExpressOneError("Express One ni vrnil \u0161tevilke po\u0161iljke (shipmentid).");
      const ref = String(id);
      await opts.onSubmitted?.(ref);
      const committed = await expressOneCall(cfg, "POST", "commitshipments", { body: [id] });
      const label = labelFrom(committed, "commitshipments");
      const parcels = (await trackingNumbersOf(id)).map((n) => ({ trackingNumber: n, trackingUrl: track(n) }));
      return { state: "ok", ref, parcels, trackingNumber: parcels[0].trackingNumber, trackingUrl: parcels[0].trackingUrl, label };
    },
    // Tracking: the shipment's scan events (ShipmentTrackingApi, GET shipmentbyid). The documentation lists no status
    // ids, so the state is read from the wording — and stays "unknown" when the wording is not recognised.
    track: async ({ ref }) => {
      const id = ids(ref)[0];
      if (!id) return { state: "unknown", text: "" };
      const r = await expressOneCall(cfg, "GET", "shipmentbyid", { query: { shipmentId: id } });
      const shipment = pickCI(r, "data");
      const events = Array.isArray(pickCI(shipment, "events")) ? pickCI(shipment, "events") : [];
      const time = (e) => Date.parse(String(pickCI(e, "timeOfScan") ?? "")) || 0;
      const latest = [...events].sort((x, y) => time(y) - time(x))[0];
      if (!latest) return { state: "created", text: "" };
      const text = String(pickCI(latest, "statusDescription") || pickCI(latest, "statusDescriptionEN") || pickCI(latest, "statusName") || "");
      const code = pickCI(latest, "statusID") != null ? String(pickCI(latest, "statusID")) : void 0;
      return { state: expressOneState([pickCI(latest, "statusDescriptionEN"), pickCI(latest, "statusName"), text].filter(Boolean).join(" ")), text, ...code ? { code } : {}, ...time(latest) ? { at: new Date(time(latest)).toISOString() } : {} };
    },
    label: async ({ ref }) => labelFrom(await expressOneCall(cfg, "POST", "reprintlabels", { body: ids(ref) }), "reprintlabels"),
    cancel: async ({ ref }) => {
      try {
        await expressOneCall(cfg, "POST", "cancelshipments", { body: ids(ref) });
      } catch (err) {
        if (err instanceof ExpressOneError && (err.code === 7083 || /commit/i.test(err.message))) {
          throw new ExpressOneError("Express One potrjene (commit) po\u0161iljke prek servisa ne prekli\u010De \u2014 za preklic pokli\u010Dite Express One.", err.code);
        }
        throw err;
      }
    },
    requestPickup: async (p) => {
      const r = await expressOneCall(cfg, "POST", "requestpickup", {
        query: { prefferedpickuptime: p.from.getTime() },
        body: (p.refs ?? []).flatMap(ids)
      });
      const doc = (pickCI(r, "pickupdocuments") ?? [])[0];
      const pickupIds = pickCI(r, "pickupIds") ?? [];
      return { ref: pickupIds.join(",") || String(Date.now()), document: doc ? Buffer.from(String(doc), "base64") : void 0 };
    },
    pickupPoints: async () => {
      const r = await expressOneCall(cfg, "GET", "parcelshops", { query: { isActive: true } });
      return (pickCI(r, "data") ?? []).filter((s) => pickCI(s, "delivery") !== false).map((s) => {
        const adr = pickCI(s, "address") ?? {};
        return {
          id: String(pickCI(s, "shortName") ?? ""),
          name: String(pickCI(adr, "name") ?? pickCI(s, "partner") ?? pickCI(s, "shortName") ?? ""),
          type: ["parcelshop", "locker", "safebox"][Number(pickCI(s, "oohType")) || 0],
          street: [pickCI(adr, "street"), pickCI(adr, "houseNumber"), pickCI(adr, "houseNumberAddition")].filter((x) => x !== void 0 && x !== null && x !== "").join(" ") || pickCI(adr, "addressText") || "",
          postalCode: String(pickCI(s, "psZipcode") ?? pickCI(adr, "zipCode") ?? ""),
          city: String(pickCI(s, "psPlace") ?? pickCI(adr, "place") ?? ""),
          lat: Number(pickCI(s, "geoLat")) || void 0,
          lng: Number(pickCI(s, "geoLong")) || void 0,
          cod: Boolean(pickCI(s, "isCodAllowed"))
        };
      });
    },
    check: async () => {
      await expressOneCall(cfg, "GET", "apiuserinfo");
      return `Express One (${cfg.baseUrl}) accepted the API key.`;
    },
    trackingUrl: track
  };
  return self;
}
async function expressOneDryRun(cfg, req) {
  const created = await expressOneCall(cfg, "POST", "createshipment", { body: expressOneCreateBody(req, cfg) });
  const shipmentId = Number(pickCI(created, "shipmentid"));
  if (!shipmentId) throw new ExpressOneError("Express One ni vrnil \u0161tevilke po\u0161iljke (shipmentid).");
  let label = null;
  let labelError;
  try {
    const printed = await expressOneCall(cfg, "POST", "commitshipments", { query: { skipimport: true }, body: [shipmentId] });
    const b64 = pickCI(printed, "labelsbase64");
    label = b64 ? Buffer.from(String(b64), "base64") : null;
    if (!isPdf(label)) {
      label = null;
      labelError = "odgovor ne vsebuje nalepke (PDF)";
    }
  } catch (err) {
    labelError = err.message;
  }
  try {
    await expressOneCall(cfg, "POST", "cancelshipments", { body: [shipmentId] });
    return { shipmentId, label, labelError, cancelled: true };
  } catch (err) {
    return { shipmentId, label, labelError, cancelled: false, cancelError: err.message };
  }
}
var expressOne = () => {
  const def = {
    id: "expressone",
    name: "Express One",
    homeCountry: "SI",
    capabilities: { cod: true, declaredValue: true, multiParcel: true, manifest: false, pickup: true, refresh: false, storeLabel: false, pickupPoints: true, pickupDelivery: true, status: true },
    settings: [
      { name: "apiKey", type: "secret", env: "EXPRESSONE_API_KEY", required: true, label: { sl: "API klju\u010D", en: "API key" } },
      { name: "codIban", type: "text", env: "EXPRESSONE_COD_IBAN", label: { sl: "TRR (IBAN) za odkupnino", en: "IBAN for cash on delivery" } },
      { name: "codBic", type: "text", env: "EXPRESSONE_COD_BIC", label: { sl: "BIC/SWIFT (za tuje ra\u010Dune)", en: "BIC/SWIFT (foreign accounts)" } },
      { name: "codCurrency", type: "select", env: "EXPRESSONE_COD_CURRENCY", default: "0", label: { sl: "Valuta odkupnine", en: "COD currency" }, options: [{ label: "Nacionalna valuta", value: "0" }, { label: "Evro", value: "1" }, { label: "Valuta namembne dr\u017Eave", value: "2" }] },
      { name: "notify", type: "select", env: "EXPRESSONE_NOTIFY", default: "3", label: { sl: "Obve\u0161\u010Danje prejemnika", en: "Consignee notifications" }, options: [{ label: "E-po\u0161ta in SMS", value: "3" }, { label: "Samo SMS", value: "2" }, { label: "Samo e-po\u0161ta", value: "1" }, { label: "Brez", value: "0" }] },
      { name: "trackingUrlTemplate", type: "text", env: "EXPRESSONE_TRACKING_URL", label: { sl: "Povezava za sledenje", en: "Tracking link" }, help: { sl: "Uporabite {number} za \u0161tevilko po\u0161iljke. Brez nje e-po\u0161ta nima gumba za sledenje.", en: "Use {number} for the tracking number. Without it the e-mail has no tracking button." } },
      { name: "baseUrl", type: "text", env: "EXPRESSONE_API_URL", label: { sl: "URL servisa (neobvezno)", en: "Service URL (optional)" } }
    ],
    isConfigured: (s) => hasRequired(def, s),
    connect: (s, extra) => client2(
      createExpressOneConfig({
        apiKey: String(s.apiKey ?? ""),
        baseUrl: s.baseUrl || void 0,
        trackingUrlTemplate: s.trackingUrlTemplate || void 0,
        codCurrency: s.codCurrency,
        codIban: s.codIban || void 0,
        codBic: s.codBic || void 0,
        notify: s.notify,
        timeoutMs: Number(s.timeoutMs) || void 0,
        fetch: extra?.fetch
      })
    )
  };
  return def;
};

// src/carriers/gls/index.ts
import { createHash } from "crypto";
import { gunzipSync } from "zlib";
var GlsError = class extends ShippingError {
  constructor(message, code) {
    super(message, code, "gls");
    this.name = "GlsError";
  }
};
var HOSTS = { SI: "mygls.si", HR: "mygls.hr" };
var GLS_POINTS_URL = "https://map.gls-hungary.com/data/deliveryPoints/{country}.json";
var WEBSHOP_ENGINE = "webnet-shipping-carriers";
var GLS_LABEL_TYPES = ["ShipItThermoPdf", "Thermo", "A4_2x2", "A4_4x1", "Connect"];
function createGlsConfig(o) {
  if (!o.user || !o.pass) throw new Error("gls: user and pass are required.");
  const clientNumber = Math.trunc(Number(o.clientNumber));
  if (!clientNumber) throw new Error("gls: clientNumber is required.");
  const country = String(o.country || "SI").toUpperCase() === "HR" ? "HR" : "SI";
  const test2 = o.test === true;
  const baseUrl = o.baseUrl || `https://api.${test2 ? "test." : ""}${HOSTS[country]}/`;
  const s = o.sender ?? {};
  if (!s.name || !s.street || !s.postalCode || !s.city) throw new Error("gls: the sender address (name, street, postal code, city) is required.");
  return {
    user: o.user,
    pass: o.pass,
    clientNumber,
    country,
    test: test2,
    baseUrl: baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`,
    sender: { name: s.name, street: s.street, postalCode: s.postalCode, city: s.city, country: String(s.country || country).toUpperCase(), contactName: s.contactName, phone: s.phone, email: s.email },
    trackingUrlTemplate: o.trackingUrlTemplate || "",
    pointsUrl: o.pointsUrl || GLS_POINTS_URL,
    labelType: GLS_LABEL_TYPES.includes(String(o.labelType)) ? String(o.labelType) : "ShipItThermoPdf",
    timeoutMs: Number(o.timeoutMs) || 3e4,
    fetch: o.fetch
  };
}
var glsPasswordHash = (password) => [...createHash("sha512").update(password, "utf8").digest()];
var glsDate = (d) => `/Date(${d.getTime()})/`;
var errorsOf = (answer, key) => (Array.isArray(answer?.[key]) ? answer[key] : answer?.[key] ? [answer[key]] : []).filter((e) => e && (e.ErrorCode != null || e.ErrorDescription));
var ACCOUNT_CODES = /* @__PURE__ */ new Set([14, 15, 27]);
var describe = (list) => list.map((e) => `${e.ErrorDescription ?? "napaka"}${e.ErrorCode != null ? ` (${e.ErrorCode})` : ""}`).join("; ");
async function glsCall(cfg, method, body = {}, service = "ParcelService") {
  const doFetch = cfg.fetch ?? fetch;
  let res;
  try {
    res = await doFetch(`${cfg.baseUrl}${service}.svc/json/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ Username: cfg.user, Password: glsPasswordHash(cfg.pass), WebshopEngine: WEBSHOP_ENGINE, ...body }),
      signal: AbortSignal.timeout(cfg.timeoutMs)
    });
  } catch (err) {
    const cause = err?.cause;
    throw new GlsError(`GLS ${method}: povezava ni uspela (${[err?.message ?? String(err), cause?.code || cause?.message].filter(Boolean).join(": ")})`);
  }
  const text = await res.text();
  if (res.status === 401 || res.status === 403) throw new GlsError(`GLS ${method}: prijava zavrnjena (HTTP ${res.status}) \u2014 preverite e-naslov in geslo za MyGLS.`, res.status);
  try {
    return JSON.parse(text);
  } catch {
    throw new GlsError(`GLS ${method}: nerazumljiv odgovor (HTTP ${res.status}) ${text.slice(0, 200)}`, res.status);
  }
}
function glsBytes(v) {
  if (Array.isArray(v)) return v.length ? Buffer.from(v) : null;
  if (typeof v === "string" && v.length) return Buffer.from(v, "base64");
  return null;
}
var GLS_STATES = { "5": "delivered", "92": "delivered", "4": "out_for_delivery", "55": "ready_for_pickup", "56": "ready_for_pickup", "59": "delivered", "23": "returned", "40": "returned" };
var glsState = (code) => {
  const c = String(code ?? "").trim().replace(/^0+(?=\d)/, "");
  if (!c) return "unknown";
  return GLS_STATES[c] ?? "in_transit";
};
var GLS_SERVICES = [
  { id: "standard", label: "", sl: "Dostava na naslov", en: "Delivery to the address", maxGrams: 4e4 },
  { id: "psd", label: "", sl: "GLS Paketomat / Paketna trgovina", en: "GLS Parcel Locker / Parcel Shop", maxGrams: 4e4, pickupPoint: true }
];
var GLS_OPTIONS = [
  { code: "FDS", label: "", sl: "FlexDelivery \u2014 obvestilo po e-po\u0161ti, kupec lahko prestavi dostavo", en: "FlexDelivery \u2014 e-mail notice, the customer can rearrange delivery", needs: "email", services: ["standard"] },
  { code: "FSS", label: "", sl: "FlexDelivery SMS (skupaj s FlexDelivery)", en: "FlexDelivery SMS (with FlexDelivery)", needs: "phone", services: ["standard"] },
  { code: "SM2", label: "", sl: "SMS obvestilo pred dostavo", en: "SMS pre-advice", needs: "phone" },
  { code: "CS1", label: "", sl: "Kurir pred dostavo pokli\u010De", en: "Courier calls before delivery", needs: "phone", services: ["standard"] },
  { code: "AOS", label: "", sl: "Osebna vro\u010Ditev naslovniku", en: "Addressee only", needs: "name", services: ["standard"] },
  { code: "24H", label: "", sl: "Zajam\u010Dena dostava v 24 urah", en: "Guaranteed 24-hour delivery", services: ["standard"] },
  { code: "T12", label: "", sl: "Ekspres \u2014 dostava do 12. ure", en: "Express \u2014 delivery by 12:00", services: ["standard"] },
  { code: "SAT", label: "", sl: "Dostava v soboto", en: "Saturday delivery", services: ["standard"] }
];
function glsHouseNumber(raw) {
  const m = String(raw ?? "").trim().match(/^(\d+)\s*(.*)$/);
  return m ? { number: String(Number(m[1])), info: m[2].trim() } : { number: "", info: String(raw ?? "").trim() };
}
function glsAddress(a) {
  const split = a.houseNumber ? { street: a.street, number: a.houseNumber } : splitStreet(a.street);
  const hn = glsHouseNumber(split.number);
  const country = String(a.country || "SI").toUpperCase();
  return {
    Name: [a.name, a.name2].filter(Boolean).join(", ").slice(0, 100),
    Street: split.street,
    HouseNumber: hn.number,
    HouseNumberInfo: hn.info,
    City: a.city,
    ZipCode: String(a.postalCode).replace(/\s+/g, ""),
    CountryIsoCode: country,
    ContactName: a.contactName || a.name,
    ContactPhone: a.phone ? `+${phoneInternational(a.phone, country)}` : "",
    ContactEmail: a.email ?? ""
  };
}
function glsServiceList(req, opts = {}) {
  const a = req.addressee;
  const country = String(a.country || "SI").toUpperCase();
  const phone = a.phone ? `+${phoneInternational(a.phone, country)}` : "";
  const codes = new Set(req.options ?? []);
  if (codes.has("FSS")) codes.add("FDS");
  const list = [];
  if (req.service === "psd") list.push({ Code: "PSD", PSDParameter: { StringValue: String(req.pickupPointId ?? "").trim() } });
  if (req.codAmount && req.codAmount > 0 && opts.codService !== false) list.push({ Code: "COD" });
  for (const code of codes) {
    const def = GLS_OPTIONS.find((o) => o.code === code);
    if (!def || def.services && !def.services.includes(req.service)) continue;
    if (code === "FDS") list.push({ Code: "FDS", FDSParameter: { Value: a.email ?? "" } });
    else if (code === "FSS") list.push({ Code: "FSS", FSSParameter: { Value: phone } });
    else if (code === "SM2") list.push({ Code: "SM2", SM2Parameter: { Value: phone } });
    else if (code === "CS1") list.push({ Code: "CS1", CS1Parameter: { Value: phone } });
    else if (code === "AOS") list.push({ Code: "AOS", AOSParameter: { Value: a.name } });
    else list.push({ Code: code });
  }
  if (req.declaredValue && req.declaredValue > 0) list.push({ Code: "INS", INSParameter: { Value: Math.round(req.declaredValue * 100) / 100 } });
  return list;
}
function glsParcel(req, cfg, now = /* @__PURE__ */ new Date()) {
  const cod = req.codAmount && req.codAmount > 0 ? Math.round(req.codAmount * 100) / 100 : 0;
  return {
    ClientNumber: cfg.clientNumber,
    ClientReference: req.reference,
    Count: Math.max(1, Math.trunc(req.parcels ?? 1)),
    ...cod ? { CODAmount: cod, CODReference: req.reference.slice(0, 40), CODCurrency: "EUR" } : {},
    Content: req.note?.slice(0, 80) || void 0,
    PickupDate: glsDate(now),
    PickupAddress: glsAddress({ ...cfg.sender, name: cfg.sender.name }),
    DeliveryAddress: glsAddress(req.addressee),
    ServiceList: glsServiceList(req, { codService: !cfg.test })
  };
}
var POINT_TYPES = { "parcel-locker": "locker", "parcel-shop": "parcelshop" };
function glsPointsFromJson(data) {
  const out = [];
  for (const it of data?.items ?? []) {
    const id = String(it?.id ?? "").trim();
    if (!id || !it?.name) continue;
    const features = Array.isArray(it.features) ? it.features : [];
    if (features.length && !features.includes("delivery")) continue;
    const loc = Array.isArray(it.location) ? it.location : [];
    const c = it.contact ?? {};
    out.push({
      id,
      name: String(it.name),
      type: POINT_TYPES[String(it.type)] ?? "parcelshop",
      street: c.address || void 0,
      postalCode: c.postalCode ? String(c.postalCode) : void 0,
      city: c.city || void 0,
      country: c.countryCode ? String(c.countryCode).toUpperCase() : void 0,
      lat: Number.isFinite(Number(loc[0])) ? Number(loc[0]) : void 0,
      lng: Number.isFinite(Number(loc[1])) ? Number(loc[1]) : void 0,
      cod: features.includes("acceptsCash") || features.includes("acceptsCard")
    });
  }
  return out;
}
function glsPointsFromMasterData(answer) {
  const raw = glsBytes(answer?.Data);
  if (!raw) return null;
  let list;
  try {
    list = JSON.parse((raw[0] === 31 && raw[1] === 139 ? gunzipSync(raw) : raw).toString("utf8"));
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const out = [];
  for (const p of list) {
    const id = String(p?.Id ?? "").trim();
    const a = p?.Address ?? {};
    if (!id || p?.IsActive === false) continue;
    const type = Number(p.DeliveryPointType);
    out.push({
      id,
      name: String(a.Name || id),
      type: type === 2 ? "locker" : "parcelshop",
      street: [a.Street, [a.HouseNumber, a.HouseNumberInfo].filter((x) => x !== void 0 && x !== null && x !== "").join("")].filter(Boolean).join(" ") || void 0,
      postalCode: a.ZipCode ? String(a.ZipCode) : void 0,
      city: a.City || void 0,
      country: a.CountryIsoCode ? String(a.CountryIsoCode).toUpperCase() : void 0,
      lat: Number.isFinite(Number(p.Latitude)) && p.Latitude != null ? Number(p.Latitude) : void 0,
      lng: Number.isFinite(Number(p.Longitude)) && p.Longitude != null ? Number(p.Longitude) : void 0,
      // Payment on collection: by card, or through whoever handles cash there. Unknown → assume yes; the order check uses the stored value.
      cod: p.CardPaymentAllowed === false && !p.CodHandler ? false : true
    });
  }
  return out;
}
function client3(cfg) {
  const track = (n) => n && cfg.trackingUrlTemplate ? cfg.trackingUrlTemplate.replace("{number}", encodeURIComponent(n)) : "";
  const ids = (ref) => String(ref ?? "").split(",").map((x) => Number(x.trim())).filter((n) => Number.isFinite(n) && n > 0);
  const printArgs = { PrintPosition: 1, ShowPrintDialog: false, TypeOfPrinter: cfg.labelType };
  const self = {
    test: cfg.test,
    services: (locale = "sl") => GLS_SERVICES.map(({ sl, en, ...s }) => ({ ...s, label: locale === "en" ? en : sl })),
    options: (locale = "sl") => GLS_OPTIONS.map(({ sl, en, needs: _needs, ...o }) => ({ ...o, label: locale === "en" ? en : sl })),
    suggestService: () => "standard",
    validate: (req, locale = "sl") => {
      const en = locale === "en";
      const e = [];
      const a = req.addressee;
      const def = GLS_SERVICES.find((s) => s.id === req.service);
      if (!def) e.push(en ? "Choose a GLS delivery type." : "Izberite vrsto dostave GLS.");
      if (def?.maxGrams && req.weightGrams > def.maxGrams) e.push(en ? `GLS takes at most ${def.maxGrams / 1e3} kg per parcel.` : `GLS sprejme najve\u010D ${def.maxGrams / 1e3} kg na paket.`);
      if (!a.name?.trim()) e.push(en ? "The addressee name is missing." : "Manjka ime naslovnika.");
      if (!a.street?.trim()) e.push(en ? "The addressee street is missing." : "Manjka naslov naslovnika.");
      else {
        const hn = glsHouseNumber(a.houseNumber || splitStreet(a.street).number);
        if (!hn.number || hn.number === "0") e.push(en ? "GLS needs a house number \u2014 add it to the street." : "GLS zahteva hi\u0161no \u0161tevilko \u2014 dopi\u0161ite jo k ulici.");
      }
      if (!a.postalCode?.trim()) e.push(en ? "The postal code is missing." : "Manjka po\u0161tna \u0161tevilka.");
      if (!a.city?.trim()) e.push(en ? "The city is missing." : "Manjka kraj.");
      if (!a.country?.trim()) e.push(en ? "The country is missing." : "Manjka dr\u017Eava.");
      if (req.codAmount && req.codAmount < 0) e.push(en ? "The cash-on-delivery amount cannot be negative." : "Znesek odkupnine ne more biti negativen.");
      const n = req.parcels ?? 1;
      if (!Number.isInteger(n) || n < 1 || n > 99) e.push(en ? "The number of parcels must be 1\u201399." : "\u0160tevilo paketov mora biti 1\u201399.");
      if (req.declaredValue && req.declaredValue > 0 && n > 1) e.push(en ? "Insurance is possible for a single parcel only." : "Zavarovanje je mogo\u010De samo za en paket.");
      if (req.service === "psd") {
        if (!req.pickupPointId?.trim()) e.push(en ? "Enter the code of the GLS parcel locker / parcel shop." : "Vpi\u0161ite oznako GLS paketomata oziroma paketne trgovine.");
        if (!a.phone?.trim()) e.push(en ? "Delivery to a parcel locker needs the addressee\u2019s phone." : "Za dostavo v paketomat je potreben telefon naslovnika.");
        if (!a.email?.trim()) e.push(en ? "Delivery to a parcel locker needs the addressee\u2019s e-mail." : "Za dostavo v paketomat je potrebna e-po\u0161ta naslovnika.");
      }
      const codes = new Set(req.options ?? []);
      if (codes.has("FSS")) codes.add("FDS");
      for (const code of codes) {
        const o = GLS_OPTIONS.find((x) => x.code === code);
        if (!o || o.services && !o.services.includes(req.service)) continue;
        if (o.needs === "email" && !a.email?.trim()) e.push(en ? `${code} needs the addressee\u2019s e-mail.` : `Storitev ${code} potrebuje e-po\u0161to naslovnika.`);
        if (o.needs === "phone" && !a.phone?.trim()) e.push(en ? `${code} needs the addressee\u2019s phone.` : `Storitev ${code} potrebuje telefon naslovnika.`);
      }
      return [...new Set(e)];
    },
    create: async (req, opts = {}) => {
      const problems = self.validate(req, opts.locale);
      if (problems.length) throw new ShippingValidationError(problems, "gls");
      const answer = await glsCall(cfg, "PrintLabels", { ParcelList: [glsParcel(req, cfg)], ...printArgs });
      const errors = errorsOf(answer, "PrintLabelsErrorList");
      const info = Array.isArray(answer?.PrintLabelsInfoList) ? answer.PrintLabelsInfoList : [];
      if (errors.length && !info.length) {
        if (errors.some((x) => ACCOUNT_CODES.has(Number(x.ErrorCode)))) throw new GlsError(`GLS je zavrnil prijavo ali pravice ra\u010Duna: ${describe(errors)}`, errors[0].ErrorCode);
        return { state: "error", ref: "", parcels: [], error: describe(errors) };
      }
      const parcelIds = info.map((i) => Number(i?.ParcelId)).filter((n) => n > 0);
      const numbers = info.map((i) => i?.ParcelNumber != null ? String(i.ParcelNumber) : "").filter(Boolean);
      if (!parcelIds.length || !numbers.length) throw new GlsError(`GLS ni vrnil \u0161tevilke paketa${errors.length ? `: ${describe(errors)}` : "."}`);
      const ref = parcelIds.join(",");
      await opts.onSubmitted?.(ref);
      const label = glsBytes(answer?.Labels);
      if (!label) throw new GlsError(`GLS je paket sprejel (${numbers.join(", ")}), nalepke pa ni vrnil${errors.length ? `: ${describe(errors)}` : "."}`);
      const parcels = numbers.map((n) => ({ trackingNumber: n, trackingUrl: track(n) }));
      return { state: "ok", ref, parcels, trackingNumber: parcels[0].trackingNumber, trackingUrl: parcels[0].trackingUrl, label };
    },
    label: async ({ ref }) => {
      const list = ids(ref);
      if (!list.length) throw new GlsError("GLS: po\u0161iljka nima oznake paketa (ParcelId).");
      const answer = await glsCall(cfg, "GetPrintedLabels", { ParcelIdList: list, ...printArgs });
      const label = glsBytes(answer?.Labels);
      if (!label) {
        const errors = errorsOf(answer, "GetPrintedLabelsErrorList");
        throw new GlsError(`GLS nalepke ni vrnil${errors.length ? `: ${describe(errors)}` : "."} Uporabite shranjeno nalepko.`, errors[0]?.ErrorCode);
      }
      return label;
    },
    cancel: async ({ ref }) => {
      const list = ids(ref);
      if (!list.length) throw new GlsError("GLS: po\u0161iljka nima oznake paketa (ParcelId).");
      const answer = await glsCall(cfg, "DeleteLabels", { ParcelIdList: list });
      const errors = errorsOf(answer, "DeleteLabelsErrorList");
      const done = Array.isArray(answer?.SuccessfullyDeletedList) ? answer.SuccessfullyDeletedList : [];
      if (errors.length && done.length < list.length) throw new GlsError(`GLS paketa ni preklical: ${describe(errors)}`, errors[0].ErrorCode);
    },
    status: async (trackingNumber) => {
      const answer = await glsCall(cfg, "GetParcelStatuses", { ParcelNumber: Number(trackingNumber), ReturnPOD: false, LanguageIsoCode: cfg.country === "HR" ? "HR" : "SL" });
      const errors = errorsOf(answer, "GetParcelStatusErrors");
      const list = Array.isArray(answer?.ParcelStatusList) ? answer.ParcelStatusList : [];
      if (!list.length) {
        if (errors.length) throw new GlsError(`GLS: ${describe(errors)}`, errors[0].ErrorCode);
        return "";
      }
      const when = (s) => Number(String(s?.StatusDate ?? "").match(/-?\d+/)?.[0] ?? 0);
      const latest = [...list].sort((x, y) => when(y) - when(x))[0];
      return [latest?.StatusDescription, latest?.DepotCity].filter(Boolean).join(" \u2014 ") || String(latest?.StatusCode ?? "");
    },
    track: async ({ trackingNumbers }) => {
      const answer = await glsCall(cfg, "GetParcelStatuses", { ParcelNumber: Number(trackingNumbers[0]), ReturnPOD: false, LanguageIsoCode: cfg.country === "HR" ? "HR" : "SL" });
      const errors = errorsOf(answer, "GetParcelStatusErrors");
      const list = Array.isArray(answer?.ParcelStatusList) ? answer.ParcelStatusList : [];
      if (!list.length) {
        if (errors.length) throw new GlsError(`GLS: ${describe(errors)}`, errors[0].ErrorCode);
        return { state: "unknown", text: "" };
      }
      const when = (x) => Number(String(x?.StatusDate ?? "").match(/-?\d+/)?.[0] ?? 0);
      const latest = [...list].sort((x, y) => when(y) - when(x))[0];
      const code = String(latest?.StatusCode ?? "").replace(/^0+(?=\d)/, "");
      const ms = when(latest);
      return {
        state: glsState(code),
        text: [latest?.StatusDescription, latest?.DepotCity].filter(Boolean).join(" \u2014 ") || code,
        code,
        ...ms > 0 ? { at: new Date(ms).toISOString() } : {}
      };
    },
    createReturn: async (r, opts = {}) => {
      const en = opts.locale === "en";
      const a = r.from;
      const problems = [];
      if (!a.name?.trim() || !a.street?.trim() || !a.postalCode?.trim() || !a.city?.trim()) problems.push(en ? "The customer\u2019s name and full address are needed." : "Potrebna sta ime in celoten naslov kupca.");
      if (!a.phone?.trim()) problems.push(en ? "GLS needs the customer\u2019s phone for a return." : "GLS za vra\u010Dilo potrebuje telefon kupca.");
      if (r.kind === "label" && cfg.country !== "SI") problems.push(en ? "GLS offers the return label for parcel shops (ShopReturn) in Slovenia only." : "Nalepko za vra\u010Dilo prek paketnega mesta (ShopReturn) GLS ponuja samo v Sloveniji.");
      if (problems.length) throw new ShippingValidationError(problems, "gls");
      const parcel = {
        ClientNumber: cfg.clientNumber,
        ClientReference: r.reference,
        Count: Math.max(1, Math.trunc(r.parcels ?? 1)),
        Content: r.note?.slice(0, 80) || void 0,
        PickupDate: glsDate(r.pickupDate ? /* @__PURE__ */ new Date(`${r.pickupDate}T08:00:00`) : /* @__PURE__ */ new Date()),
        PickupAddress: glsAddress({ ...a, country: a.country || cfg.country }),
        DeliveryAddress: glsAddress({ ...cfg.sender, name: cfg.sender.name }),
        ServiceList: [{ Code: r.kind === "pickup" ? "PRS" : "SRS" }]
      };
      const answer = await glsCall(cfg, "PrintLabels", { ParcelList: [parcel], ...printArgs });
      const errors = errorsOf(answer, "PrintLabelsErrorList");
      const info = Array.isArray(answer?.PrintLabelsInfoList) ? answer.PrintLabelsInfoList : [];
      const parcelIds = info.map((i) => Number(i?.ParcelId)).filter((n) => n > 0);
      const numbers = info.map((i) => i?.ParcelNumber != null ? String(i.ParcelNumber) : "").filter(Boolean);
      if (!parcelIds.length || !numbers.length) throw new GlsError(`GLS ni sprejel vra\u010Dila${errors.length ? `: ${describe(errors)}` : "."}`, errors[0]?.ErrorCode);
      const label = glsBytes(answer?.Labels) ?? void 0;
      return { kind: r.kind, trackingNumber: numbers[0], trackingUrl: track(numbers[0]) || void 0, ref: parcelIds.join(","), ...label ? { label } : {} };
    },
    pickupPoints: async () => {
      try {
        const own = glsPointsFromMasterData(await glsCall(cfg, "GetDeliveryPoints", { CountryIsoCode: cfg.country }, "MasterDataService"));
        if (own?.length) return own;
      } catch {
      }
      const url = cfg.pointsUrl.replace("{country}", cfg.country.toLowerCase());
      let res;
      try {
        res = await (cfg.fetch ?? fetch)(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(cfg.timeoutMs) });
      } catch (err) {
        throw new GlsError(`GLS seznam prevzemnih mest: povezava ni uspela (${err.message})`);
      }
      if (!res.ok) throw new GlsError(`GLS seznam prevzemnih mest: HTTP ${res.status}`, res.status);
      let data;
      try {
        data = await res.json();
      } catch {
        throw new GlsError("GLS seznam prevzemnih mest: nerazumljiv odgovor.");
      }
      return glsPointsFromJson(data);
    },
    check: async () => {
      const now = /* @__PURE__ */ new Date();
      const answer = await glsCall(cfg, "GetParcelList", { PrintDateFrom: glsDate(new Date(now.getTime() - 6e4)), PrintDateTo: glsDate(now) });
      const errors = errorsOf(answer, "GetParcelListErrors").filter((x) => ACCOUNT_CODES.has(Number(x.ErrorCode)) || Number(x.ErrorCode) >= 1e3);
      if (errors.length) throw new GlsError(`GLS je zavrnil prijavo: ${describe(errors)}`, errors[0].ErrorCode);
      return `GLS ${cfg.country} (${cfg.baseUrl}) accepted the login for ${cfg.user}.`;
    },
    trackingUrl: track
  };
  return self;
}
var gls = () => {
  const def = {
    id: "gls",
    name: "GLS",
    homeCountry: "SI",
    capabilities: { cod: true, declaredValue: true, multiParcel: true, manifest: false, pickup: false, refresh: false, storeLabel: true, pickupPoints: true, pickupDelivery: true, status: true, returns: { label: true, pickup: true } },
    settings: [
      { name: "env", type: "select", env: "GLS_ENV", default: "production", label: { sl: "Okolje", en: "Environment" }, options: [{ label: "Produkcija (api.mygls)", value: "production" }, { label: "Test (api.test.mygls)", value: "test" }] },
      { name: "user", type: "text", env: "GLS_USER", required: true, label: { sl: "E-naslov za MyGLS", en: "MyGLS e-mail" }, help: { sl: "Enako kot za prijavo v MyGLS. API dostop mora vklopiti GLS.", en: "The same as the MyGLS login. API access has to be switched on by GLS." } },
      { name: "pass", type: "secret", env: "GLS_PASS", required: true, label: { sl: "Geslo", en: "Password" } },
      { name: "clientNumber", type: "number", env: "GLS_CLIENT_NUMBER", required: true, label: { sl: "\u0160tevilka stranke (Client Number)", en: "Client number" } },
      { name: "country", type: "select", env: "GLS_COUNTRY", default: "SI", label: { sl: "Dr\u017Eava ra\u010Duna", en: "Account country" }, options: [{ label: "Slovenija (mygls.si)", value: "SI" }, { label: "Hrva\u0161ka (mygls.hr)", value: "HR" }] },
      { name: "senderName", type: "text", shared: "name", env: "GLS_SENDER_NAME", required: true, label: { sl: "Po\u0161iljatelj \u2014 naziv", en: "Sender \u2014 name" }, help: { sl: "Naslov, kjer GLS prevzame pakete. Natisnjen je na nalepki.", en: "Where GLS collects the parcels. Printed on the label." } },
      { name: "senderSearch", type: "addressSearch", label: { sl: "Poi\u0161\u010Di naslov po\u0161iljatelja", en: "Find the sender address" }, targets: { street: "senderStreet", postalCode: "senderPostalCode", city: "senderCity" } },
      { name: "senderStreet", type: "text", shared: "street", env: "GLS_SENDER_STREET", required: true, label: { sl: "Po\u0161iljatelj \u2014 ulica in hi\u0161na \u0161tevilka", en: "Sender \u2014 street and house number" } },
      { name: "senderPostalCode", type: "text", shared: "postalCode", env: "GLS_SENDER_POSTAL_CODE", required: true, label: { sl: "Po\u0161iljatelj \u2014 po\u0161tna \u0161tevilka", en: "Sender \u2014 postal code" } },
      { name: "senderCity", type: "text", shared: "city", env: "GLS_SENDER_CITY", required: true, label: { sl: "Po\u0161iljatelj \u2014 kraj", en: "Sender \u2014 city" } },
      { name: "senderContact", type: "text", shared: "contact", env: "GLS_SENDER_CONTACT", label: { sl: "Po\u0161iljatelj \u2014 kontaktna oseba", en: "Sender \u2014 contact person" } },
      { name: "senderPhone", type: "text", shared: "phone", env: "GLS_SENDER_PHONE", label: { sl: "Po\u0161iljatelj \u2014 telefon", en: "Sender \u2014 phone" } },
      { name: "senderEmail", type: "text", shared: "email", env: "GLS_SENDER_EMAIL", label: { sl: "Po\u0161iljatelj \u2014 e-po\u0161ta", en: "Sender \u2014 e-mail" } },
      { name: "labelType", type: "select", env: "GLS_LABEL_TYPE", default: "ShipItThermoPdf", label: { sl: "Vrsta nalepke", en: "Label type" }, options: [{ label: "ShipIt 100 \xD7 150 mm", value: "ShipItThermoPdf" }, { label: "Thermo 85 \xD7 85 mm (starej\u0161a)", value: "Thermo" }] },
      { name: "trackingUrlTemplate", type: "text", env: "GLS_TRACKING_URL", label: { sl: "Povezava za sledenje", en: "Tracking link" }, help: { sl: "Uporabite {number} za \u0161tevilko paketa. GLS uradne oblike povezave ni potrdil \u2014 preizkusite jo s pravo \u0161tevilko paketa, npr. https://gls-group.com/SI/sl/sledenje-posiljk/?match={number}. Brez nje e-po\u0161ta nima gumba za sledenje.", en: "Use {number} for the parcel number. GLS has not confirmed an official link \u2014 test it with a real parcel number first. Without it the e-mail has no tracking button." } },
      { name: "baseUrl", type: "text", env: "GLS_API_URL", label: { sl: "URL servisa (neobvezno)", en: "Service URL (optional)" } }
    ],
    isConfigured: (s) => hasRequired(def, s),
    connect: (s, extra) => client3(
      createGlsConfig({
        user: String(s.user ?? ""),
        pass: String(s.pass ?? ""),
        clientNumber: s.clientNumber,
        country: s.country,
        test: String(s.env ?? "production") === "test",
        baseUrl: s.baseUrl || void 0,
        sender: { name: s.senderName, street: s.senderStreet, postalCode: s.senderPostalCode, city: s.senderCity, country: s.country, contactName: s.senderContact, phone: s.senderPhone, email: s.senderEmail },
        trackingUrlTemplate: s.trackingUrlTemplate || void 0,
        pointsUrl: s.pointsUrl || void 0,
        labelType: s.labelType,
        timeoutMs: Number(s.timeoutMs) || void 0,
        fetch: extra?.fetch
      })
    )
  };
  return def;
};

// src/carriers/posta/client.ts
import { gunzipSync as gunzipSync2 } from "zlib";

// src/carriers/posta/errors.ts
var CODE_TEXT = {
  400: "BadRequest",
  401: "Unauthorized",
  403: "Forbidden",
  408: "TimeOut",
  412: "InvalidArguments",
  500: "InternalServerError",
  501: "NotImplemented",
  550: "ValidationError",
  560: "NoData",
  600: "TryAgain"
};
var PostaError = class extends ShippingError {
  constructor(message, code) {
    super(message, code, "posta");
    this.name = "PostaError";
  }
};

// src/carriers/posta/client.ts
function decodeBody(raw) {
  const text = raw.trim();
  if (text.startsWith("{") || text.startsWith("[")) return JSON.parse(text);
  let inner = text;
  if (inner.startsWith('"')) inner = JSON.parse(inner);
  const buf = Buffer.from(inner, "base64");
  const out = gunzipSync2(buf.subarray(4));
  const utf16 = out.length > 1 && out[1] === 0;
  return JSON.parse((utf16 ? out.toString("utf16le") : out.toString("utf8")).replace(/^﻿/, ""));
}
var pick = (o, name) => o == null ? void 0 : o[name] ?? o[name.charAt(0).toLowerCase() + name.slice(1)];
async function call(cfg, route, body) {
  const doFetch = cfg.fetch ?? fetch;
  let res;
  try {
    res = await doFetch(cfg.baseUrl + route, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept-Encoding": "identity",
        Authorization: `Basic ${Buffer.from(`${cfg.user}:${cfg.pass}`).toString("base64")}`
      },
      body: JSON.stringify({ Authentication: cfg.auth, Route: null, ...body }),
      signal: AbortSignal.timeout(cfg.timeoutMs || 3e4)
    });
  } catch (err) {
    const cause = err?.cause;
    const why = [err?.message ?? String(err), cause?.code || cause?.message].filter(Boolean).join(": ");
    throw new PostaError(`Po\u0161ta ${route}: povezava ni uspela (${why})`);
  }
  const raw = await res.text();
  if (!res.ok && !raw) throw new PostaError(`Po\u0161ta ${route}: HTTP ${res.status}`, res.status);
  let json2;
  try {
    json2 = decodeBody(raw);
  } catch {
    throw new PostaError(`Po\u0161ta ${route}: nerazumljiv odgovor (HTTP ${res.status}) ${raw.slice(0, 200)}`, res.status);
  }
  const code = Number(pick(json2, "Code"));
  const value = pick(json2, "Value");
  if (code !== 200) {
    const msg = typeof value === "string" && value ? value : CODE_TEXT[code] || "napaka";
    throw new PostaError(`Po\u0161ta ${route}: ${code} ${msg}`, code);
  }
  return value;
}
async function getGuid(cfg) {
  const v = await call(cfg, "eOddaja/R_GetGuid", { Data: "", DataType: 4 });
  if (!v) throw new PostaError("Po\u0161ta ni vrnila \u017Eetona (GUID).");
  return String(v);
}
async function postData(cfg, guid, records) {
  return call(cfg, "eOddaja/C_PostData", { Guid: guid, Data: JSON.stringify(records), DataType: 4 });
}
var PENDING_CODES = [0, 1, 2, 8];
async function getStatus(cfg, guid) {
  let v = await call(cfg, "eOddaja/R_GetStatus", { Guid: guid, DataType: 4 });
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
    }
  }
  const errors = pick(v, "Errors") ?? [];
  const parcels = pick(v, "ParcelsNumbers") ?? [];
  return {
    resultCode: Number(pick(v, "ResultCode")),
    processNumber: pick(v, "ProcessNumber"),
    errors: errors.map((e) => ({ row: pick(e, "RowNumber"), sl: pick(e, "Description"), en: pick(e, "DescriptionEN") })),
    parcels: parcels.map((p) => ({
      recordNumber: Number(pick(p, "RecordNumber")),
      parcelNumber: String(pick(p, "ParcelNumber") ?? ""),
      comment: pick(p, "Comment")
    }))
  };
}
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitForStatus(cfg, guid, maxMs = 3e4, timing = {}) {
  const started = Date.now();
  let last = { resultCode: 0, errors: [], parcels: [] };
  await sleep(timing.firstMs ?? 3e3);
  while (Date.now() - started < maxMs) {
    try {
      last = await getStatus(cfg, guid);
      if (!PENDING_CODES.includes(last.resultCode)) return last;
    } catch (err) {
      if (!(err instanceof PostaError && err.code === 600)) throw err;
    }
    await sleep(timing.everyMs ?? 4e3);
  }
  return last;
}
async function getDocument(cfg, guid, data, opts = {}) {
  const v = await call(cfg, "eOddaja/R_GetDocument", {
    Guid: guid,
    Data: data,
    DataType: 4,
    PaperSize: opts.paperSize !== void 0 ? opts.paperSize : opts.a4 ? "A4" : null
  });
  const b64 = typeof v === "string" ? v : Array.isArray(v) ? Buffer.from(v).toString("base64") : "";
  if (!b64) throw new PostaError("Po\u0161ta ni vrnila dokumenta (prazen odgovor).", 560);
  const pdf = Buffer.from(b64, "base64");
  if (pdf.subarray(0, 4).toString() !== "%PDF") throw new PostaError("Po\u0161ta je vrnila dokument, ki ni PDF.");
  return pdf;
}
async function deleteParcel(cfg, guid, parcelNumber) {
  return call(cfg, "eOddaja/D_PostDeleteParcel", { Guid: guid, Data: parcelNumber, DataType: 4 });
}
async function getPopis(cfg, guid, date) {
  const day = date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const tries = [
    { data: "", paperSize: "A4" },
    { data: day, paperSize: null },
    { data: day, paperSize: "A4" },
    { data: null, paperSize: null },
    { data: "", paperSize: null }
  ];
  const errors = [];
  for (const t of tries) {
    try {
      return await getDocument(cfg, guid, t.data, { paperSize: t.paperSize });
    } catch (err) {
      errors.push(`Data=${JSON.stringify(t.data)} PaperSize=${t.paperSize ?? "null"}: ${err.message}`);
    }
  }
  throw new PostaError(`Popisa ni bilo mogo\u010De dobiti. ${errors.join(" | ")}`);
}

// src/carriers/posta/config.ts
var TEST_API_URL = "https://tstePortal.posta.si/Services/eSpremnica.Provider/WebApi/api/";
var PRODUCTION_API_URL = "https://ePortal.posta.si/Services/eSpremnica.Provider/WebApi/api/";
var isLabelFormat = (v) => v === "a5" || v === "a5x2" || v === "a6" || v === "a4";
function createConfig(o) {
  if (!o.user || !o.pass) throw new Error("posta-slovenije: user and pass are required.");
  if (!Number(o.komitentId) || !Number(o.pogodbaId)) throw new Error("posta-slovenije: komitentId and pogodbaId are required.");
  const test2 = (o.env ?? "test") !== "production";
  const baseUrl = o.apiUrl || (test2 ? TEST_API_URL : PRODUCTION_API_URL);
  const margin = Number(o.a5MarginMm);
  return {
    baseUrl: baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`,
    user: o.user,
    pass: o.pass,
    test: test2,
    auth: {
      KomitentId: Number(o.komitentId),
      PogodbaId: Number(o.pogodbaId),
      PodruznicaId: Number(o.podruznicaId) || 0,
      PostaId: String(o.postaId || "7773")
    },
    codCode: (o.codCode || "ODKBN").toUpperCase(),
    codIban: o.codIban || "",
    intlParcelType: Number(o.intlParcelType) || 107,
    labelFormat: isLabelFormat(o.labelFormat) ? o.labelFormat : "a5",
    a5MarginMm: o.a5MarginMm == null || Number.isNaN(margin) ? 3 : margin,
    timeoutMs: Number(o.timeoutMs) || 3e4,
    fetch: o.fetch
  };
}
function configFromEnv(env = process.env) {
  const user = env.POSTA_USER;
  const pass = env.POSTA_PASS;
  const komitentId = Number(env.POSTA_KOMITENT_ID);
  const pogodbaId = Number(env.POSTA_POGODBA_ID);
  if (!user || !pass || !komitentId || !pogodbaId) return null;
  return createConfig({
    user,
    pass,
    komitentId,
    pogodbaId,
    podruznicaId: Number(env.POSTA_PODRUZNICA_ID) || 0,
    postaId: env.POSTA_POSTA_ID,
    env: (env.POSTA_ENV || "test") === "production" ? "production" : "test",
    apiUrl: env.POSTA_API_URL,
    codCode: env.POSTA_COD_CODE,
    codIban: env.POSTA_COD_IBAN,
    intlParcelType: Number(env.POSTA_INTL_PARCEL_TYPE) || void 0,
    labelFormat: env.POSTA_LABEL_FORMAT,
    a5MarginMm: env.POSTA_A5_MARGIN_MM == null || env.POSTA_A5_MARGIN_MM === "" ? void 0 : Number(env.POSTA_A5_MARGIN_MM),
    timeoutMs: Number(env.POSTA_TIMEOUT_MS) || void 0
  });
}

// src/carriers/posta/shipment.ts
var PARCEL_TYPES = {
  138: { label: "MojPaket Mini", maxGrams: 500 },
  133: { label: "MojPaket Midi", maxGrams: 31500 },
  135: { label: "MojPaket Maxi", maxGrams: 1e6 }
};
var DEFAULT_INTL_PARCEL_TYPE = 107;
var OPTIONAL_SERVICES = [
  { code: "D+1", sl: "Garancija dostave naslednji dan", en: "Guaranteed next-day delivery", types: [138, 133] },
  { code: "DOB", sl: "Dobavnica (vrne se potrjena)", en: "Delivery note (returned signed)", types: [133, 135] },
  { code: "DO10.URE", sl: "Dostava do 10. ure (samo za po\u0161te s seznama posta.si)", en: "Delivery by 10:00 (only post offices on the posta.si list)", types: [133] },
  { code: "PO16.URI", sl: "Dostava po 16. uri", en: "Delivery after 16:00", types: [133] },
  { code: "D.18-20.U", sl: "Dostava med 18. in 20. uro (Ljubljana)", en: "Delivery 18:00\u201320:00 (Ljubljana)", types: [133] },
  { code: "RMA", sl: "Ro\u010Dna manipulacija", en: "Manual handling", types: [133] },
  { code: "AR", sl: "Povratnica", en: "Advice of delivery", types: [133] }
];
var EXCLUSIVE_TIME = ["D+1", "DO10.URE", "PO16.URI", "D.18-20.U", "D+0"];
var COUNTRY_IDS = {
  SI: "705",
  AT: "040",
  BE: "056",
  BG: "100",
  CY: "196",
  CZ: "203",
  DK: "208",
  EE: "233",
  FI: "246",
  FR: "250",
  GR: "300",
  HR: "191",
  IE: "372",
  IT: "380",
  LT: "440",
  LU: "442",
  LV: "428",
  MT: "470",
  NL: "528",
  DE: "276",
  PL: "616",
  PT: "620",
  RO: "642",
  SE: "752",
  SK: "703",
  ES: "724",
  HU: "348"
};
var countryId = (alpha2) => COUNTRY_IDS[String(alpha2 || "SI").toUpperCase()] ?? null;
var SUPPORTED_COUNTRIES = Object.keys(COUNTRY_IDS);
function suggestParcelType(grams, country, intlType = DEFAULT_INTL_PARCEL_TYPE) {
  if (String(country || "SI").toUpperCase() !== "SI") return intlType || DEFAULT_INTL_PARCEL_TYPE;
  if (grams <= 500) return 138;
  if (grams <= 31500) return 133;
  return 135;
}
var money2 = (n) => Math.round(n * 100) / 100;
var MESSAGES = {
  weight: { sl: () => "Vpi\u0161ite maso paketa (v gramih).", en: () => "Enter the parcel weight (in grams)." },
  tooHeavy: {
    sl: (v) => `${v.label} sprejme najve\u010D ${Number(v.max).toLocaleString("sl-SI")} g.`,
    en: (v) => `${v.label} takes at most ${Number(v.max).toLocaleString("en-GB")} g.`
  },
  domesticOnly: {
    sl: () => "MojPaket je samo za Slovenijo \u2014 za tujino izberite mednarodni paket.",
    en: () => "MojPaket is for Slovenia only \u2014 choose the international parcel for abroad."
  },
  needMojPaket: { sl: () => "Za Slovenijo izberite MojPaket Mini, Midi ali Maxi.", en: () => "For Slovenia choose MojPaket Mini, Midi or Maxi." },
  country: { sl: (v) => `Dr\u017Eava ${v.country} ni v \u0161ifrantu.`, en: (v) => `Country ${v.country} is not in the code list.` },
  name: { sl: () => "Manjka ime naslovnika.", en: () => "The addressee name is missing." },
  street: { sl: () => "Manjka naslov naslovnika.", en: () => "The addressee street is missing." },
  postalCode: { sl: () => "Manjka po\u0161tna \u0161tevilka.", en: () => "The postal code is missing." },
  post: { sl: () => "Manjka naziv po\u0161te.", en: () => "The post office / town name is missing." },
  phone: {
    sl: () => "Manjka telefon naslovnika (Po\u0161ta ga potrebuje za obvestila in dostavo).",
    en: () => "The addressee phone is missing (Po\u0161ta needs it for notifications and delivery)."
  },
  postalCodeSi: { sl: () => "Slovenska po\u0161tna \u0161tevilka ima 4 \u0161tevke.", en: () => "A Slovenian postal code has 4 digits." },
  codDomestic: {
    sl: () => "Odkupnina je nastavljena samo za po\u0161iljke v Sloveniji.",
    en: () => "Cash on delivery is set up for parcels within Slovenia only."
  },
  codNegative: { sl: () => "Znesek odkupnine ne more biti negativen.", en: () => "The cash-on-delivery amount cannot be negative." },
  oneTime: { sl: () => "Izberite najve\u010D eno storitev za \u010Das dostave.", en: () => "Choose at most one delivery-time service." },
  serviceType: { sl: (v) => `Storitev ${v.code} ni na voljo za ${v.label}.`, en: (v) => `Service ${v.code} is not available for ${v.label}.` }
};
function validateShipment(s, locale = "sl") {
  const e = [];
  const say = (key, v = {}) => e.push(MESSAGES[key][locale === "en" ? "en" : "sl"](v));
  const country = String(s.addressee.country || "SI");
  const domestic = country.toUpperCase() === "SI";
  const type = PARCEL_TYPES[s.parcelType];
  if (!s.weightGrams || s.weightGrams <= 0) say("weight");
  if (type && s.weightGrams > type.maxGrams) say("tooHeavy", { label: type.label, max: type.maxGrams });
  if (!domestic && type) say("domesticOnly");
  if (domestic && !type) say("needMojPaket");
  if (!countryId(country)) say("country", { country });
  if (!s.addressee.name?.trim()) say("name");
  if (!s.addressee.street?.trim()) say("street");
  if (!s.addressee.postalCode?.trim()) say("postalCode");
  if (!s.addressee.post?.trim()) say("post");
  if (!s.addressee.phone?.trim()) say("phone");
  if (domestic && !/^\d{4}$/.test(String(s.addressee.postalCode ?? "").trim())) say("postalCodeSi");
  if (s.codAmount && !domestic) say("codDomestic");
  if (s.codAmount && s.codAmount < 0) say("codNegative");
  if (s.services.filter((c) => EXCLUSIVE_TIME.includes(c)).length > 1) say("oneTime");
  for (const c of s.services) {
    const def = OPTIONAL_SERVICES.find((x) => x.code === c);
    if (def && type && !def.types.includes(s.parcelType)) say("serviceType", { code: c, label: type.label });
  }
  return e;
}
function normalisePhone(raw, country) {
  let p = String(raw || "").replace(/[^\d+]/g, "");
  if (String(country || "SI").toUpperCase() === "SI") p = p.replace(/^(\+|00)386/, "0");
  return p;
}
function buildRecord(s, opts = {}) {
  const domestic = s.addressee.country.toUpperCase() === "SI";
  const services = s.services.map((code) => ({ code, amount: 0 }));
  const codCode = (opts.codCode || "ODKBN").toUpperCase();
  const cod = s.codAmount && s.codAmount > 0 ? money2(s.codAmount) : 0;
  if (s.declaredValue && s.declaredValue > 0) services.push({ code: "V", amount: money2(s.declaredValue) });
  if (cod) services.push({ code: codCode, amount: cod });
  return {
    recordNumber: opts.recordNumber ?? 1,
    parcelType: s.parcelType,
    parcels: [
      {
        additionalServices: services.length ? services : null,
        parcelNumber: "",
        weight: Math.round(s.weightGrams),
        volume: 0,
        cn23: null,
        international: domestic ? null : {
          nonDeliveryInstruction: 1,
          categoryType: 5,
          invoice: s.invoice || s.reference,
          importerPhone: s.addressee.phone || null,
          importerEmail: s.addressee.email || null
        }
      }
    ],
    commonServices: null,
    addressee: {
      addresseeName1: s.addressee.name.trim().slice(0, 60),
      addresseeName2: (s.addressee.name2 || "").trim().slice(0, 60),
      addresseeAddress: s.addressee.street.trim().slice(0, 60),
      addresseePostId: s.addressee.postalCode.trim(),
      addresseePost: s.addressee.post.trim(),
      addresseeCountryId: countryId(s.addressee.country),
      addresseePhone: normalisePhone(s.addressee.phone, s.addressee.country),
      addresseeEmail: s.addressee.email || ""
    },
    upn: cod && codCode === "ODKBN" ? {
      UPNtype: 99,
      UPNpurpose1: null,
      UPNpurpose2: null,
      UPNmodel: null,
      UPNreference: s.reference,
      UPNiban: opts.codIban || ""
    } : null,
    comment1: "",
    comment2: s.reference
  };
}
function trackingUrl(parcelNumber, _locale = "sl") {
  return `https://moja.posta.si/tracking?trackingNumber=${encodeURIComponent(parcelNumber)}`;
}

// src/carriers/posta/workflow.ts
var PostaValidationError = class extends PostaError {
  problems;
  constructor(problems) {
    super(problems.join(" "));
    this.name = "PostaValidationError";
    this.problems = problems;
  }
};
function statusError(st, locale = "sl") {
  const en = locale === "en";
  const lines = st.errors.map((e) => en ? e.en || e.sl : e.sl || e.en).filter(Boolean);
  const lead = st.resultCode === 7 ? en ? "Errors in the customs data (CN23). " : "Napake v carinskih podatkih (CN23). " : st.resultCode === 5 ? en ? "Po\u0161ta refused the data. " : "Po\u0161ta je zavrnila podatke. " : "";
  return lead + (lines.join(" \xB7 ") || (en ? `Processing status ${st.resultCode}.` : `Status obdelave ${st.resultCode}.`));
}
function interpretStatus(guid, st, locale = "sl") {
  const base = { guid, status: st, processNumber: st.processNumber };
  if (st.resultCode === 3 && st.parcels[0]?.parcelNumber) {
    const parcels = st.parcels.filter((p) => p.parcelNumber).map((p) => ({ recordNumber: p.recordNumber, trackingNumber: p.parcelNumber, trackingUrl: trackingUrl(p.parcelNumber) }));
    return { ...base, state: "ok", parcels, trackingNumber: parcels[0].trackingNumber, trackingUrl: parcels[0].trackingUrl };
  }
  if (PENDING_CODES.includes(st.resultCode)) return { ...base, state: "processing", parcels: [] };
  return { ...base, state: "error", parcels: [], error: statusError(st, locale) };
}
async function createShipment(cfg, input, opts = {}) {
  const inputs = Array.isArray(input) ? input : [input];
  if (!inputs.length) throw new PostaValidationError(["No shipments given."]);
  if (!opts.skipValidation) {
    const problems = inputs.flatMap(
      (s, i) => validateShipment(s, opts.locale).map((p) => inputs.length > 1 ? `#${i + 1}: ${p}` : p)
    );
    if (problems.length) throw new PostaValidationError(problems);
  }
  const guid = await getGuid(cfg);
  await postData(
    cfg,
    guid,
    inputs.map((s, i) => buildRecord(s, { codCode: cfg.codCode, codIban: cfg.codIban, recordNumber: i + 1 }))
  );
  await opts.onSubmitted?.(guid);
  const st = await waitForStatus(cfg, guid, opts.waitMs ?? 25e3);
  return interpretStatus(guid, st, opts.locale);
}
async function refreshShipment(cfg, guid, opts = {}) {
  return interpretStatus(guid, await waitForStatus(cfg, guid, opts.waitMs ?? 1e4), opts.locale);
}

// src/carriers/posta/index.ts
var toInput = (r) => ({
  parcelType: Number(r.service),
  weightGrams: r.weightGrams,
  codAmount: r.codAmount,
  declaredValue: r.declaredValue,
  services: r.options ?? [],
  addressee: {
    name: r.addressee.name,
    name2: r.addressee.name2,
    street: [r.addressee.street, r.addressee.houseNumber].filter(Boolean).join(" "),
    postalCode: r.addressee.postalCode,
    post: r.addressee.city,
    country: r.addressee.country,
    phone: phoneNational(r.addressee.phone, r.addressee.country),
    email: r.addressee.email
  },
  reference: r.reference,
  invoice: r.invoice
});
var toShipment = (r) => ({
  state: r.state,
  ref: r.guid,
  parcels: r.parcels.map((p) => ({ trackingNumber: p.trackingNumber, trackingUrl: p.trackingUrl })),
  trackingNumber: r.trackingNumber,
  trackingUrl: r.trackingUrl,
  error: r.error,
  processNumber: r.processNumber
});
function client4(cfg) {
  return {
    test: cfg.test,
    services: (locale = "sl") => [
      ...Object.entries(PARCEL_TYPES).map(([id, t]) => ({ id, label: t.label, maxGrams: t.maxGrams, domestic: true })),
      { id: String(cfg.intlParcelType), label: locale === "en" ? "Parcel \u2013 international" : "Paket \u2013 mednarodni", maxGrams: 3e4, domestic: false, cod: false }
    ],
    options: (locale = "sl") => OPTIONAL_SERVICES.map((s) => ({ code: s.code, label: s[locale], services: s.types.map(String) })),
    suggestService: ({ grams, country }) => String(suggestParcelType(grams, country, cfg.intlParcelType)),
    validate: (req, locale = "sl") => {
      const problems = validateShipment(toInput(req), locale);
      if ((req.parcels ?? 1) > 1) problems.push(locale === "en" ? "One parcel per shipment \u2014 create a separate shipment for each parcel." : "Ena po\u0161iljka = en paket \u2014 za vsak paket ustvarite svojo po\u0161iljko.");
      return problems;
    },
    create: async (req, opts = {}) => {
      const problems = client4(cfg).validate(req, opts.locale);
      if (problems.length) throw new ShippingValidationError(problems, "posta");
      return toShipment(await createShipment(cfg, toInput(req), { locale: opts.locale, onSubmitted: opts.onSubmitted, waitMs: opts.waitMs, skipValidation: true }));
    },
    refresh: async (ref, opts = {}) => toShipment(await refreshShipment(cfg, ref, opts)),
    label: ({ ref, trackingNumbers }) => getDocument(cfg, ref, trackingNumbers.join(";"), { paperSize: null }),
    labelA4: ({ ref, trackingNumbers }) => getDocument(cfg, ref, trackingNumbers.join(";"), { paperSize: "A4" }),
    cancel: async ({ ref, trackingNumbers }) => {
      for (const n of trackingNumbers) await deleteParcel(cfg, ref, n);
    },
    manifest: ({ date, ref }) => getPopis(cfg, ref ?? "", date),
    check: async () => {
      await getGuid(cfg);
      return `Po\u0161ta Slovenije ${cfg.test ? "TEST" : "PRODUCTION"} (${cfg.baseUrl}) accepted the credentials \u2014 KomitentId ${cfg.auth.KomitentId}, PogodbaId ${cfg.auth.PogodbaId}`;
    },
    trackingUrl: (n) => trackingUrl(n)
  };
}
var posta = () => {
  const def = {
    id: "posta",
    name: "Po\u0161ta Slovenije",
    homeCountry: "SI",
    capabilities: { cod: true, declaredValue: true, multiParcel: false, manifest: true, manifestNeedsRef: true, pickup: false, refresh: true, storeLabel: false, pickupPoints: false, status: false },
    settings: [
      { name: "env", type: "select", env: "POSTA_ENV", default: "test", label: { sl: "Okolje", en: "Environment" }, options: [{ label: "Test (tstePortal)", value: "test" }, { label: "Produkcija (ePortal)", value: "production" }] },
      { name: "user", type: "text", env: "POSTA_USER", required: true, label: { sl: "Uporabni\u0161ko ime (Basic auth)", en: "User (Basic auth)" } },
      { name: "pass", type: "secret", env: "POSTA_PASS", required: true, label: { sl: "Geslo", en: "Password" } },
      { name: "komitentId", type: "number", env: "POSTA_KOMITENT_ID", required: true, label: { sl: "KomitentId", en: "KomitentId" }, help: { sl: "Testni in produkcijski ID se razlikujeta.", en: "Test and production ids differ." } },
      { name: "pogodbaId", type: "number", env: "POSTA_POGODBA_ID", required: true, label: { sl: "PogodbaId", en: "PogodbaId" } },
      { name: "podruznicaId", type: "number", env: "POSTA_PODRUZNICA_ID", default: 0, label: { sl: "PodruznicaId", en: "PodruznicaId" } },
      { name: "postaId", type: "text", env: "POSTA_POSTA_ID", default: "7773", label: { sl: "PostaId", en: "PostaId" }, help: { sl: "Vrednost iz navodil Po\u0161te za va\u0161o pogodbo.", en: "The value from Po\u0161ta's instructions for your contract." } },
      { name: "codCode", type: "select", env: "POSTA_COD_CODE", default: "ODKBN", label: { sl: "Odkupnina", en: "Cash on delivery" }, options: [{ label: "ODKBN (nakazilo na TRR)", value: "ODKBN" }, { label: "ODK", value: "ODK" }] },
      { name: "codIban", type: "text", env: "POSTA_COD_IBAN", label: { sl: "TRR (IBAN) za odkupnino", en: "IBAN for cash on delivery" } },
      { name: "intlParcelType", type: "number", env: "POSTA_INTL_PARCEL_TYPE", default: 107, label: { sl: "Vrsta po\u0161iljke za tujino", en: "Parcel type for abroad" }, help: { sl: "Ni na seznamu MojPaket \u2014 potrdite pri Po\u0161ti.", en: "Not on the MojPaket list \u2014 confirm with Po\u0161ta." } },
      { name: "apiUrl", type: "text", env: "POSTA_API_URL", label: { sl: "URL servisa (neobvezno)", en: "Service URL (optional)" } }
    ],
    isConfigured: (s) => hasRequired(def, s),
    connect: (s, extra) => client4(
      createConfig({
        user: String(s.user ?? ""),
        pass: String(s.pass ?? ""),
        komitentId: Number(s.komitentId),
        pogodbaId: Number(s.pogodbaId),
        podruznicaId: Number(s.podruznicaId) || 0,
        postaId: s.postaId ? String(s.postaId) : void 0,
        env: s.env === "production" ? "production" : "test",
        apiUrl: s.apiUrl || void 0,
        codCode: s.codCode || void 0,
        codIban: s.codIban || void 0,
        intlParcelType: Number(s.intlParcelType) || void 0,
        timeoutMs: Number(s.timeoutMs) || void 0,
        fetch: extra?.fetch
      })
    )
  };
  return def;
};

// src/cli/index.ts
async function labelPdf(cfg, guid, numbers, format) {
  if (format === "a4") return getDocument(cfg, guid, numbers.join(";"), { paperSize: "A4" }).catch(async () => toA4Sheet(await getDocument(cfg, guid, numbers.join(";"), { paperSize: null })));
  const a6 = await getDocument(cfg, guid, numbers.join(";"), { paperSize: null });
  return format === "a6" ? a6 : toA5(a6, cfg.a5MarginMm ?? 3);
}
var args = process.argv.slice(2);
var flag = (name) => args.includes(`--${name}`);
var option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
var loadEnv = () => {
  const file = option("env-file") ?? (existsSync(".env") ? ".env" : void 0);
  if (file) process.loadEnvFile(file);
};
function config() {
  loadEnv();
  const cfg = configFromEnv();
  if (!cfg) throw new Error("POSTA_USER, POSTA_PASS, POSTA_KOMITENT_ID and POSTA_POGODBA_ID must be set (see .env.example).");
  return cfg;
}
var testOnly = (cfg) => {
  if (!cfg.test) throw new Error('POSTA_ENV is "production" \u2014 refusing to send test parcels to the production server.');
};
var A = (name, street, postalCode, post, phone, email, name2 = "") => ({
  name,
  name2,
  street,
  postalCode,
  post,
  country: "SI",
  phone,
  email
});
var CARRIERS = [posta(), dpd(), expressOne(), gls()];
async function check() {
  loadEnv();
  const only = option("carrier");
  const list = CARRIERS.filter((c) => !only || c.id === only);
  if (!list.length) throw new Error(`Unknown carrier "${only}". Use one of: ${CARRIERS.map((c) => c.id).join(", ")}.`);
  let failed = 0;
  let checked = 0;
  for (const carrier of list) {
    const settings = settingsFromEnv(carrier);
    if (!carrier.isConfigured(settings)) {
      const missing = carrier.settings.filter((f) => f.required && !settings[f.name]).map((f) => f.env);
      console.log(`\u2013  ${carrier.name}: not configured (missing ${missing.join(", ")})`);
      if (only) failed++;
      continue;
    }
    checked++;
    try {
      console.log(`OK ${await carrier.connect(settings).check()}`);
    } catch (err) {
      failed++;
      console.log(`\u2717  ${carrier.name}: ${err.message}`);
    }
  }
  if (!checked && !only) console.log("No carrier is configured \u2014 see .env.example.");
  if (failed) throw new Error(`${failed} carrier check(s) failed.`);
}
var bulk = [
  { label: "Mini", parcelType: 138, weightGrams: 300, services: [], reference: "TEST 1 Mini" },
  { label: "Mini odkupnina + D+1", parcelType: 138, weightGrams: 450, codAmount: 24.9, services: ["D+1"], reference: "TEST 2 Mini ODKBN" },
  { label: "Midi", parcelType: 133, weightGrams: 2500, services: [], reference: "TEST 3 Midi" },
  { label: "Midi odkupnina", parcelType: 133, weightGrams: 4200, codAmount: 129.9, services: [], reference: "TEST 4 Midi ODKBN" },
  { label: "Midi odkupnina + vrednost", parcelType: 133, weightGrams: 8e3, codAmount: 310.1, declaredValue: 310.1, services: [], reference: "TEST 5 Midi ODKBN V" },
  { label: "Midi D+1", parcelType: 133, weightGrams: 12e3, services: ["D+1"], reference: "TEST 6 Midi D+1" },
  { label: "Midi do 10. ure + DOB", parcelType: 133, weightGrams: 6e3, services: ["DO10.URE", "DOB"], reference: "TEST 7 Midi DO10" },
  { label: "Midi 28,5 kg", parcelType: 133, weightGrams: 28500, codAmount: 110.1, services: [], reference: "TEST 8 Midi tezek" },
  { label: "Maxi", parcelType: 135, weightGrams: 45e3, services: [], reference: "TEST 9 Maxi" },
  { label: "Maxi odkupnina + DOB", parcelType: 135, weightGrams: 6e4, codAmount: 500.11, declaredValue: 500.11, services: ["DOB"], reference: "TEST 10 Maxi ODKBN V DOB" }
];
var record = (cfg, input, recordNumber) => buildRecord(input, { codCode: cfg.codCode, codIban: cfg.codIban, recordNumber });
async function test() {
  const cfg = config();
  testOnly(cfg);
  const dir = option("out") ?? "posta-test";
  mkdirSync(dir, { recursive: true });
  const addressee = A("Bine Testni", "Testna ulica 34", "2000", "Maribor", "041123456", "test@example.com", "Testno podjetje");
  const guid = await getGuid(cfg);
  console.log("GUID", guid);
  const records = bulk.map(({ label, ...p }, i) => {
    const input = { ...p, addressee };
    const problems = validateShipment(input);
    if (problems.length) throw new Error(`${label}: ${problems.join(" ")}`);
    return record(cfg, input, i + 1);
  });
  writeFileSync(join(dir, "oddaja.json"), JSON.stringify(records, null, 2));
  await postData(cfg, guid, records);
  console.log("C_PostData OK, waiting for status \u2026");
  const st = await waitForStatus(cfg, guid, 6e4);
  console.log("ResultCode", st.resultCode, "popis", st.processNumber);
  for (const e of st.errors) console.log("  napaka", e.row, e.sl, "/", e.en);
  if (st.resultCode !== 3) throw new Error("Po\u0161ta did not process the data without errors \u2014 see above.");
  for (const n of st.parcels) {
    writeFileSync(join(dir, `spremnica-${String(n.recordNumber).padStart(2, "0")}-${n.parcelNumber}.pdf`), await labelPdf(cfg, guid, [n.parcelNumber], "a5"));
    console.log(`  ${n.recordNumber}. ${bulk[n.recordNumber - 1]?.label ?? ""}: ${n.parcelNumber}`);
  }
  try {
    writeFileSync(join(dir, "vse-nalepke-A4.pdf"), await labelPdf(cfg, guid, st.parcels.map((p) => p.parcelNumber), "a4"));
  } catch (err) {
    console.log(`  all labels on A4 failed: ${err.message}`);
  }
  try {
    writeFileSync(join(dir, "popis-oddanih-posiljk.pdf"), await getPopis(cfg, guid));
  } catch (err) {
    console.log(`  popis failed: ${err.message}`);
  }
  console.log(`Done \u2014 files are in ./${dir}/`);
}
async function final() {
  const cfg = config();
  testOnly(cfg);
  const dir = option("out") ?? "posta-test-final";
  mkdirSync(dir, { recursive: true });
  const singles = [
    { label: "Mini", input: { parcelType: 138, weightGrams: 320, services: [], addressee: A("Janez Novak", "Pre\u0161ernova ulica 12", "4000", "Kranj", "041111222", "janez.novak@example.com") } },
    { label: "Mini + ODKBN + D+1", input: { parcelType: 138, weightGrams: 450, codAmount: 24.9, services: ["D+1"], addressee: A("Maja Kova\u010D", "Gosposka ulica 5", "2000", "Maribor", "031222333", "maja.kovac@example.com") } },
    { label: "Midi + V + ODKBN", input: { parcelType: 133, weightGrams: 3200, codAmount: 129.9, declaredValue: 129.9, services: [], addressee: A("Peter Horvat", "Cankarjeva cesta 8", "5000", "Nova Gorica", "040333444", "peter.horvat@example.com") } },
    { label: "Midi + D+1", input: { parcelType: 133, weightGrams: 6500, services: ["D+1"], addressee: A("Ana Zupan", "Kidri\u010Deva ulica 21", "8000", "Novo mesto", "051444555", "ana.zupan@example.com") } },
    { label: "Midi + DO10.URE", input: { parcelType: 133, weightGrams: 4800, services: ["DO10.URE"], addressee: A("Luka Mlakar", "Slovenska cesta 40", "1000", "Ljubljana", "041555666", "luka.mlakar@example.com") } },
    { label: "Midi + DOB", input: { parcelType: 133, weightGrams: 9200, services: ["DOB"], addressee: A("Marko Poto\u010Dnik", "Ljubljanska cesta 3", "6000", "Koper", "031666777", "nabava@example.com", "Delavnica Poto\u010Dnik d.o.o.") } },
    { label: "Maxi", input: { parcelType: 135, weightGrams: 42e3, services: [], addressee: A("Nina Kranjc", "Ljubljanska cesta 77", "4260", "Bled", "040777888", "nina.kranjc@example.com") } },
    { label: "Maxi + DOB + V + ODKBN", input: { parcelType: 135, weightGrams: 58e3, codAmount: 489, declaredValue: 489, services: ["DOB"], addressee: A("Ivan Testi\u0107", "Celov\u0161ka cesta 150", "1000", "Ljubljana", "041888999", "servis@example.com", "Avtoservis Testi\u0107 s.p.") } }
  ];
  const lines = [];
  const numbers = [];
  let lastGuid = "";
  const submit = async (label, inputs) => {
    for (const i of inputs) {
      const problems = validateShipment(i);
      if (problems.length) throw new Error(`${label}: ${problems.join(" ")}`);
    }
    const guid = await getGuid(cfg);
    lastGuid = guid;
    const records = inputs.map((i, n) => record(cfg, i, n + 1));
    await postData(cfg, guid, records);
    const st = await waitForStatus(cfg, guid, 6e4);
    if (st.resultCode !== 3) {
      for (const e of st.errors) console.log("  napaka", e.row, e.sl, "/", e.en);
      throw new Error(`${label}: ResultCode ${st.resultCode}`);
    }
    for (const p of st.parcels) {
      const name = `${String(numbers.length + 1).padStart(2, "0")}-${p.parcelNumber}`;
      writeFileSync(join(dir, `spremnica-${name}-A5.pdf`), await labelPdf(cfg, guid, [p.parcelNumber], "a5"));
      writeFileSync(join(dir, `spremnica-${name}-A6.pdf`), await labelPdf(cfg, guid, [p.parcelNumber], "a6"));
      numbers.push(p.parcelNumber);
      const i = inputs[p.recordNumber - 1];
      const row = `${p.parcelNumber}  ${label}${inputs.length > 1 ? ` (kos ${p.recordNumber}/${inputs.length})` : ""} \u2014 ${i.addressee.name}, ${i.addressee.postalCode} ${i.addressee.post}`;
      lines.push(row);
      console.log("  " + row);
    }
    writeFileSync(join(dir, `oddaja-${String(numbers.length).padStart(2, "0")}-${guid}.json`), JSON.stringify(records, null, 2));
  };
  console.log("Posami\u010Dne po\u0161iljke \u2014 vsaka v svoji oddaji:");
  for (const [n, s] of singles.entries()) await submit(s.label, [{ ...s.input, reference: `Narocilo T${n + 1}` }]);
  console.log("Namerna serija VE\u010C KOS \u2014 3 \xD7 Midi, isti naslovnik, ena oddaja:");
  const same = A("Tadej Vidmar", "Mariborska cesta 15", "3000", "Celje", "040999000", "tadej.vidmar@example.com");
  await submit("VE\u010C KOS Midi", [
    { parcelType: 133, weightGrams: 12e3, services: ["D+1"], addressee: same, reference: "Narocilo T9" },
    { parcelType: 133, weightGrams: 9500, services: ["D+1"], addressee: same, reference: "Narocilo T9" },
    // ODKBN with the full order amount, on the last parcel only.
    { parcelType: 133, weightGrams: 7300, services: ["D+1"], codAmount: 245.7, addressee: same, reference: "Narocilo T9" }
  ]);
  try {
    writeFileSync(join(dir, "vse-spremnice-A4.pdf"), await labelPdf(cfg, lastGuid, numbers.slice(-3), "a4"));
  } catch (err) {
    console.log(`  A4 failed: ${err.message}`);
  }
  const day = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  try {
    writeFileSync(join(dir, `popis-oddanih-posiljk-${day}.pdf`), await getDocument(cfg, lastGuid, day, { paperSize: null }));
  } catch {
    writeFileSync(join(dir, `popis-oddanih-posiljk-${day}.pdf`), await getPopis(cfg, lastGuid, day));
  }
  writeFileSync(join(dir, "seznam.txt"), lines.join("\n") + "\n");
  console.log(`
Done \u2014 ${numbers.length} parcels, labels (A5 + A6), A4 sheet of the series, popis and seznam.txt in ./${dir}/`);
}
async function expressOneTest() {
  loadEnv();
  const settings = settingsFromEnv(expressOne());
  if (!settings.apiKey) throw new Error("EXPRESSONE_API_KEY must be set (see .env.example).");
  const cfg = createExpressOneConfig({ apiKey: String(settings.apiKey), baseUrl: settings.baseUrl || void 0, codIban: settings.codIban, codBic: settings.codBic });
  console.log(`OK ${await expressOne().connect(settings).check()}`);
  const points2 = await expressOne().connect(settings).pickupPoints();
  console.log(`OK parcel shops and lockers that accept deliveries: ${points2.length}${points2[0] ? ` (first: ${points2[0].id} ${points2[0].name}, ${points2[0].city})` : ""}`);
  console.log("Creating a test shipment (it is NOT committed and is cancelled right away) \u2026");
  const r = await expressOneDryRun(cfg, {
    service: "standard",
    weightGrams: 1e3,
    options: [],
    reference: "TEST - ne prevzeti",
    addressee: { name: "TEST Web-NET", street: "Pod Lipami 21", postalCode: "1218", city: "Komenda", country: "SI", phone: "041 000 000", email: "" }
  });
  console.log(`   shipment id ${r.shipmentId}`);
  if (r.label) {
    const dir = option("out") ?? "expressone-test";
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "label-a6.pdf"), r.label);
    writeFileSync(join(dir, "label-a5.pdf"), await convertLabel(r.label, "a5"));
    console.log(`OK label received \u2014 saved to ./${dir}/ (compare it with a label from the portal)`);
  } else console.log(`\u2717  no label: ${r.labelError}`);
  if (r.cancelled) console.log("OK test shipment cancelled \u2014 nothing will be collected.");
  else throw new Error(`The test shipment ${r.shipmentId} could NOT be cancelled (${r.cancelError}). It is not committed, so it will not be collected, but remove it in the Express One portal or tell Express One.`);
  if (!r.label) throw new Error("The label step failed.");
}
var HELP = `shipping-carriers <command> [options]

  check                  verify the credentials of every configured carrier (creates nothing)
  check --carrier=<id>   \u2026 of one carrier: posta | dpd | expressone | gls
  posta-test             Po\u0161ta: submit 10 made-up parcels to the TEST server, save labels + popis
  posta-test --final     Po\u0161ta: closing test \u2014 each parcel in its own submission + one VE\u010C KOS series
  expressone-test        Express One: live check that dispatches nothing \u2014 create, label without commit, cancel

  --env-file=<path>   file with the carrier variables (default: .env if present)
  --out=<dir>         where to save PDFs (default: posta-test / posta-test-final)
`;
var command = args.find((a) => !a.startsWith("--"));
var run = command === "check" ? check : command === "posta-test" ? flag("final") ? final : test : command === "expressone-test" ? expressOneTest : null;
if (!run) {
  console.log(HELP);
  process.exit(command && command !== "help" ? 1 : 0);
} else {
  run().then(
    () => process.exit(0),
    (err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    }
  );
}
