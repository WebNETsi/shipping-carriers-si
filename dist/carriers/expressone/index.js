import {
  isPdf
} from "../../chunk-RGBRMRDO.js";
import {
  hasRequired,
  money,
  phoneInternational
} from "../../chunk-3LUY73VV.js";
import {
  ShippingError,
  ShippingValidationError
} from "../../chunk-GQZULETZ.js";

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
function client(cfg) {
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
    connect: (s, extra) => client(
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
export {
  EXPRESSONE_API_URL,
  EXPRESSONE_OPTIONS,
  EXPRESSONE_SERVICES,
  ExpressOneError,
  createExpressOneConfig,
  expressOne,
  expressOneCall,
  expressOneCreateBody,
  expressOneDryRun,
  expressOneState,
  pickCI
};
