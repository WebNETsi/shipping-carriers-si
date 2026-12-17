import {
  labelFormat,
  toA5,
  toA5Pair
} from "../../chunk-G2Z4KIY6.js";
import {
  hasRequired,
  phoneNational
} from "../../chunk-B7HJZH4H.js";
import {
  ShippingError,
  ShippingValidationError
} from "../../chunk-GQZULETZ.js";

// src/carriers/posta/client.ts
import { gunzipSync } from "zlib";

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
  const out = gunzipSync(buf.subarray(4));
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
  let json;
  try {
    json = decodeBody(raw);
  } catch {
    throw new PostaError(`Po\u0161ta ${route}: nerazumljiv odgovor (HTTP ${res.status}) ${raw.slice(0, 200)}`, res.status);
  }
  const code = Number(pick(json, "Code"));
  const value = pick(json, "Value");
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
  const test = (o.env ?? "test") !== "production";
  const baseUrl = o.apiUrl || (test ? TEST_API_URL : PRODUCTION_API_URL);
  const margin = Number(o.a5MarginMm);
  return {
    baseUrl: baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`,
    user: o.user,
    pass: o.pass,
    test,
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
var money = (n) => Math.round(n * 100) / 100;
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
  const cod = s.codAmount && s.codAmount > 0 ? money(s.codAmount) : 0;
  if (s.declaredValue && s.declaredValue > 0) services.push({ code: "V", amount: money(s.declaredValue) });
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
async function cancelShipment(cfg, guid, trackingNumber) {
  await deleteParcel(cfg, guid, trackingNumber);
}

// src/carriers/posta/labels.ts
async function labelPdf(cfg, guid, numbers, format, marginMm = 3) {
  const f = labelFormat(format, "a5");
  const data = numbers.join(";");
  if (f === "a4") return getDocument(cfg, guid, data, { paperSize: "A4" });
  const a6 = await getDocument(cfg, guid, data, { paperSize: null });
  return f === "a6" ? a6 : f === "a5x2" ? toA5Pair(a6, marginMm) : toA5(a6, marginMm);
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
function client(cfg) {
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
      const problems = client(cfg).validate(req, opts.locale);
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
    connect: (s, extra) => client(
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
export {
  CODE_TEXT,
  DEFAULT_INTL_PARCEL_TYPE,
  EXCLUSIVE_TIME,
  OPTIONAL_SERVICES,
  PARCEL_TYPES,
  PENDING_CODES,
  PRODUCTION_API_URL,
  PostaError,
  PostaValidationError,
  SUPPORTED_COUNTRIES,
  TEST_API_URL,
  buildRecord,
  call,
  cancelShipment,
  configFromEnv,
  countryId,
  createConfig,
  createShipment,
  decodeBody,
  deleteParcel,
  getDocument,
  getGuid,
  getPopis,
  getStatus,
  interpretStatus,
  labelPdf,
  normalisePhone,
  pick,
  postData,
  posta,
  refreshShipment,
  statusError,
  suggestParcelType,
  trackingUrl,
  validateShipment,
  waitForStatus
};
