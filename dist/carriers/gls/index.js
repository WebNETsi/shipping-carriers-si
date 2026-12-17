import {
  hasRequired,
  phoneInternational,
  splitStreet
} from "../../chunk-B7HJZH4H.js";
import {
  ShippingError,
  ShippingValidationError
} from "../../chunk-GQZULETZ.js";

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
var GLS_TRACKING_URLS = { SI: "https://gls-group.com/SI/sl/sledenje-posiljk/?match={number}", HR: "https://gls-group.com/HR/hr/pracenje-posiljaka/?match={number}" };
var GLS_POINTS_URL = "https://map.gls-hungary.com/data/deliveryPoints/{country}.json";
var WEBSHOP_ENGINE = "webnet-shipping-carriers";
var GLS_LABEL_TYPES = ["ShipItThermoPdf", "Thermo", "A4_2x2", "A4_4x1", "Connect"];
function createGlsConfig(o) {
  if (!o.user || !o.pass) throw new Error("gls: user and pass are required.");
  const clientNumber = Math.trunc(Number(o.clientNumber));
  if (!clientNumber) throw new Error("gls: clientNumber is required.");
  const country = String(o.country || "SI").toUpperCase() === "HR" ? "HR" : "SI";
  const test = o.test === true;
  const baseUrl = o.baseUrl || `https://api.${test ? "test." : ""}${HOSTS[country]}/`;
  const s = o.sender ?? {};
  if (!s.name || !s.street || !s.postalCode || !s.city) throw new Error("gls: the sender address (name, street, postal code, city) is required.");
  return {
    user: o.user,
    pass: o.pass,
    clientNumber,
    country,
    test,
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
function client(cfg) {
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
    connect: (s, extra) => client(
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
export {
  GLS_LABEL_TYPES,
  GLS_OPTIONS,
  GLS_POINTS_URL,
  GLS_SERVICES,
  GLS_TRACKING_URLS,
  GlsError,
  createGlsConfig,
  gls,
  glsBytes,
  glsCall,
  glsDate,
  glsHouseNumber,
  glsParcel,
  glsPasswordHash,
  glsPointsFromJson,
  glsPointsFromMasterData,
  glsServiceList,
  glsState
};
