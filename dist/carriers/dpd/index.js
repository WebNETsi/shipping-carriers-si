import {
  isPdf,
  pdfPageCount
} from "../../chunk-RGBRMRDO.js";
import {
  hasRequired,
  money,
  phoneInternational,
  splitStreet
} from "../../chunk-3LUY73VV.js";
import {
  ShippingError,
  ShippingValidationError
} from "../../chunk-GQZULETZ.js";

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
export {
  DPD_OPTIONS,
  DPD_SERVICES,
  DPD_TRACKING_URL,
  DpdError,
  createDpdConfig,
  dpd,
  dpdCall,
  dpdImportParams,
  dpdState
};
