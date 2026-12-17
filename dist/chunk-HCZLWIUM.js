import {
  ShippingError,
  ShippingValidationError
} from "./chunk-GQZULETZ.js";

// src/checkout/rates.ts
var OPTION_LABELS = {
  sl: { door: "Dostava na dom \u2014 {carrier}", pickup: "Prevzem v paketomatu ali na prevzemnem mestu \u2014 {carrier}" },
  en: { door: "Home delivery \u2014 {carrier}", pickup: "Pickup at a parcel locker or parcel shop \u2014 {carrier}" },
  de: { door: "Lieferung nach Hause \u2014 {carrier}", pickup: "Abholung an Paketstation oder Paketshop \u2014 {carrier}" },
  hr: { door: "Dostava na adresu \u2014 {carrier}", pickup: "Preuzimanje u paketomatu ili na prodajnom mjestu \u2014 {carrier}" },
  sr: { door: "Dostava na adresu \u2014 {carrier}", pickup: "Preuzimanje u paketomatu ili na paket \u0161opu \u2014 {carrier}" },
  mk: { door: "\u0414\u043E\u0441\u0442\u0430\u0432\u0430 \u043D\u0430 \u0430\u0434\u0440\u0435\u0441\u0430 \u2014 {carrier}", pickup: "\u041F\u043E\u0434\u0438\u0433\u043D\u0443\u0432\u0430\u045A\u0435 \u0432\u043E \u043F\u0430\u043A\u0435\u0442\u043E\u043C\u0430\u0442 \u0438\u043B\u0438 \u043D\u0430 \u043F\u0443\u043D\u043A\u0442 \u2014 {carrier}" }
};
var round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
var num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
function zoneFor(zones, country) {
  const c = String(country || "").trim().toUpperCase();
  const list = zones ?? [];
  return list.find((z) => z.countries.some((x) => x.toUpperCase() === c)) ?? list.find((z) => z.countries.includes("*")) ?? null;
}
function bracketPrice(brackets, kg) {
  const sorted = [...brackets ?? []].filter((b) => num(b.upToKg) > 0).sort((a, b) => a.upToKg - b.upToKg);
  const hit = sorted.find((b) => kg <= b.upToKg + 1e-9);
  return hit ? round2(hit.price) : null;
}
function quoteOne(rc, type, cart, locale) {
  const r = rc.rates?.[type];
  const caps = rc.carrier.capabilities;
  if (!r?.enabled) return null;
  if (type === "pickup" && (!caps.pickupDelivery || cart.bulky)) return null;
  const kg = Math.max(0, num(cart.weightGrams)) / 1e3;
  if (num(r.maxKg) > 0 && kg > num(r.maxKg)) return null;
  const zone = zoneFor(r.zones, cart.country);
  if (!zone) return null;
  const listPrice = bracketPrice(zone.brackets, kg);
  if (listPrice === null) return null;
  const codAvailable = caps.cod && r.cod !== false;
  if (cart.payOnDelivery && !codAvailable) return null;
  const freeOver = num(zone.freeOver);
  const weightOk = !(num(zone.freeMaxKg) > 0) || kg <= num(zone.freeMaxKg);
  const byThreshold = freeOver > 0 && weightOk && !cart.bulky && num(cart.value) >= freeOver;
  const byCoupon = Boolean(cart.freeShipping) && !cart.bulky;
  const free = listPrice === 0 || byThreshold || byCoupon;
  const price = free ? 0 : listPrice;
  const codFee = codAvailable ? round2(num(r.codFee)) : 0;
  const labels = OPTION_LABELS[locale] ?? OPTION_LABELS.en;
  const from = num(r.daysFrom);
  const to = num(r.daysTo);
  return {
    id: `${rc.carrier.id}:${type}`,
    carrier: rc.carrier.id,
    carrierName: rc.carrier.name,
    type,
    label: (r.label?.trim() || labels[type]).replace("{carrier}", rc.carrier.name),
    price,
    listPrice,
    free,
    ...!free && freeOver > 0 && weightOk && !cart.bulky ? { amountToFree: round2(freeOver - num(cart.value)) } : {},
    codAvailable,
    codFee,
    total: round2(price + (cart.payOnDelivery ? codFee : 0)),
    needsPickupPoint: type === "pickup",
    ...from > 0 || to > 0 ? { days: { from: from || to, to: Math.max(to, from) } } : {}
  };
}
function quoteOptions(args) {
  const out = [];
  for (const rc of args.carriers) {
    for (const type of ["door", "pickup"]) {
      const o = quoteOne(rc, type, args.cart, args.locale ?? "sl");
      if (o) out.push(o);
    }
  }
  return out.map((o, i) => ({ o, i })).sort((a, b) => a.o.total - b.o.total || a.i - b.i).map((x) => x.o);
}
function verifySelection(args) {
  const en = (args.locale ?? "sl") !== "sl";
  const option = quoteOptions(args).find((o) => o.id === args.optionId);
  if (!option) throw new ShippingValidationError([en ? "The chosen delivery option is not available for this order. Please choose another." : "Izbrani na\u010Din dostave za to naro\u010Dilo ni na voljo. Izberite drugega."]);
  if (option.needsPickupPoint && !String(args.pickupPointId ?? "").trim()) {
    throw new ShippingValidationError([en ? "Please choose a parcel locker or parcel shop." : "Izberite paketomat oziroma prevzemno mesto."]);
  }
  return option;
}
var parseCountries = (v) => (Array.isArray(v) ? v : String(v ?? "").split(/[\s,;]+/)).map((x) => String(x).trim().toUpperCase()).filter(Boolean);
function normaliseRates(raw) {
  const one = (r) => {
    if (!r || typeof r !== "object") return void 0;
    const zones = (Array.isArray(r.zones) ? r.zones : []).map((z) => ({
      countries: parseCountries(z?.countries),
      brackets: (Array.isArray(z?.brackets) ? z.brackets : []).map((b) => ({ upToKg: num(b?.upToKg), price: num(b?.price) })).filter((b) => b.upToKg > 0 && b.price >= 0),
      freeOver: num(z?.freeOver),
      freeMaxKg: num(z?.freeMaxKg)
    })).filter((z) => z.countries.length && z.brackets.length);
    return {
      enabled: r.enabled === true && zones.length > 0,
      label: typeof r.label === "string" ? r.label : void 0,
      zones,
      cod: r.cod !== false,
      codFee: num(r.codFee),
      maxKg: num(r.maxKg),
      daysFrom: num(r.daysFrom),
      daysTo: num(r.daysTo)
    };
  };
  return { door: one(raw?.door), pickup: one(raw?.pickup) };
}

// src/checkout/points.ts
var rad = (d) => d * Math.PI / 180;
function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
}
var hasCoords = (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && !(p.lat === 0 && p.lng === 0);
function nearestPoints(points, from, limit = 20) {
  return points.filter(hasCoords).map((p) => ({ ...p, distanceKm: Math.round(distanceKm(from, { lat: p.lat, lng: p.lng }) * 100) / 100 })).sort((a, b) => a.distanceKm - b.distanceKm).slice(0, limit);
}
var fold = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().trim();
function searchPoints(points, query, limit = 20) {
  const words = fold(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return [];
  const scored = [];
  for (const p of points) {
    const pc = fold(p.postalCode);
    const city = fold(p.city);
    const rest = `${fold(p.name)} ${fold(p.street)} ${fold(p.id)}`;
    let score = 0;
    let all = true;
    for (const w of words) {
      if (pc.startsWith(w)) score += 3;
      else if (city.startsWith(w)) score += 3;
      else if (city.includes(w)) score += 2;
      else if (rest.includes(w)) score += 1;
      else {
        all = false;
        break;
      }
    }
    if (all) scored.push({ p, score });
  }
  return scored.sort((a, b) => b.score - a.score || fold(a.p.city).localeCompare(fold(b.p.city)) || fold(a.p.name).localeCompare(fold(b.p.name))).slice(0, limit).map((x) => x.p);
}
function d96ToWgs84(e, n) {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const k0 = 0.9999;
  const e2 = f * (2 - f);
  const ep2 = e2 / (1 - e2);
  const x = e - 5e5;
  const m = (n + 5e6) / k0;
  const mu = m / (a * (1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const phi1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu) + 151 * e1 ** 3 / 96 * Math.sin(6 * mu) + 1097 * e1 ** 4 / 512 * Math.sin(8 * mu);
  const sin1 = Math.sin(phi1);
  const cos1 = Math.cos(phi1);
  const tan1 = Math.tan(phi1);
  const c1 = ep2 * cos1 ** 2;
  const t1 = tan1 ** 2;
  const n1 = a / Math.sqrt(1 - e2 * sin1 ** 2);
  const r1 = a * (1 - e2) / (1 - e2 * sin1 ** 2) ** 1.5;
  const d = x / (n1 * k0);
  const lat = phi1 - n1 * tan1 / r1 * (d ** 2 / 2 - (5 + 3 * t1 + 10 * c1 - 4 * c1 ** 2 - 9 * ep2) * d ** 4 / 24 + (61 + 90 * t1 + 298 * c1 + 45 * t1 ** 2 - 252 * ep2 - 3 * c1 ** 2) * d ** 6 / 720);
  const lng = rad(15) + (d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 ** 2 + 8 * ep2 + 24 * t1 ** 2) * d ** 5 / 120) / cos1;
  return { lat: Math.round(lat * 180 / Math.PI * 1e6) / 1e6, lng: Math.round(lng * 180 / Math.PI * 1e6) / 1e6 };
}

// src/checkout/gurs.ts
var GURS_ITEMS_URL = "https://ipi.eprostor.gov.si/wfs-si-gurs-rn/ogc/features/collections/SI.GURS.RN:REGISTER_NASLOVOV/items";
var GURS_ATTRIBUTION = "Vir naslovov: Geodetska uprava Republike Slovenije, Register naslovov";
function parseAddressQuery(q) {
  let s = String(q ?? "").replace(/\s+/g, " ").trim();
  const out = { name: "" };
  const pc = s.match(/(?:^|[\s,])(\d{4})(?=$|[\s,])/);
  if (pc) {
    out.postalCode = pc[1];
    const after = s.slice(pc.index + pc[0].length).replace(/^[\s,]+/, "").trim();
    if (after) out.place = after;
    s = s.slice(0, pc.index).replace(/[\s,]+$/, "").trim();
  } else if (s.includes(",")) {
    const [first, ...rest] = s.split(",");
    out.place = rest.join(" ").trim() || void 0;
    s = first.trim();
  }
  const hn = s.match(/^(.*?)[\s]+(\d{1,4})\s*([a-zA-ZčšžČŠŽ])?$/);
  if (hn && hn[1].trim()) {
    out.name = hn[1].trim();
    out.number = Number(hn[2]);
    if (hn[3]) out.suffix = hn[3].toLowerCase();
  } else out.name = s;
  return out;
}
var lit = (v) => v.replace(/'/g, "''").replace(/[%_\\]/g, " ").replace(/\s+/g, " ").trim();
function gursFilter(p, opts = {}) {
  const parts = [];
  const name = lit(p.name);
  if (name.length >= 2) {
    parts.push(
      opts.wholeName ? `(NASELJE_NAZIV ILIKE '${name}' OR POSTNI_OKOLIS_NAZIV ILIKE '${name}' OR ULICA_NAZIV ILIKE '${name}')` : `(ULICA_NAZIV ILIKE '${name}%' OR NASELJE_NAZIV ILIKE '${name}%')`
    );
  }
  if (p.number) parts.push(`HS_STEVILKA=${Math.trunc(p.number)}`);
  if (p.number && p.suffix) parts.push(`HS_DODATEK ILIKE '${lit(p.suffix)}'`);
  if (p.postalCode && /^\d{4}$/.test(p.postalCode)) parts.push(`POSTNI_OKOLIS_SIFRA=${p.postalCode}`);
  else if (p.place && lit(p.place).length >= 2) {
    const place = lit(p.place);
    parts.push(`(POSTNI_OKOLIS_NAZIV ILIKE '${place}%' OR NASELJE_NAZIV ILIKE '${place}%' OR OBCINA_NAZIV ILIKE '${place}%')`);
  }
  return parts.length ? parts.join(" AND ") : null;
}
function toAddress(props, exact, askedFor = "") {
  const e = Number(props?.E);
  const n = Number(props?.N);
  if (!Number.isFinite(e) || !Number.isFinite(n) || !e || !n) return null;
  const settlement = String(props.NASELJE_NAZIV ?? "");
  const street = String(props.ULICA_NAZIV ?? "") || settlement;
  const houseNumber = props.HS_STEVILKA != null ? `${props.HS_STEVILKA}${props.HS_DODATEK ? String(props.HS_DODATEK).toLowerCase() : ""}` : "";
  const postalCode = props.POSTNI_OKOLIS_SIFRA != null ? String(props.POSTNI_OKOLIS_SIFRA) : "";
  const city = String(props.POSTNI_OKOLIS_NAZIV ?? "") || settlement;
  return {
    ...d96ToWgs84(e, n),
    // Without a house number the row is just some address inside the area: name the street only if a street was asked for.
    label: exact ? `${street} ${houseNumber}, ${postalCode} ${city}`.replace(/\s+/g, " ").trim() : [askedFor && String(props.ULICA_NAZIV ?? "").toLowerCase().startsWith(askedFor.toLowerCase()) ? street : "", `${postalCode} ${city}`.trim()].filter(Boolean).join(", "),
    street,
    houseNumber: exact ? houseNumber : "",
    postalCode,
    city,
    settlement,
    exact
  };
}
async function geocodeGurs(query, opts = {}) {
  const parsed = parseAddressQuery(query);
  if (!gursFilter(parsed)) return [];
  const exact = Boolean(parsed.number);
  const limit = Math.min(Math.max(opts.limit ?? 5, 1), 20);
  const ask = async (filter, rows) => {
    const url = new URL(opts.url ?? GURS_ITEMS_URL);
    url.searchParams.set("f", "application/geo+json");
    url.searchParams.set("limit", String(rows));
    url.searchParams.set("filter-lang", "cql-text");
    url.searchParams.set("filter", filter);
    try {
      const res = await (opts.fetch ?? fetch)(url, { headers: { Accept: "application/geo+json" }, signal: AbortSignal.timeout(opts.timeoutMs ?? 8e3) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json())?.features ?? [];
    } catch (err) {
      throw new ShippingError(`Register naslovov (GURS) ni dosegljiv: ${err.message}`, void 0, "gurs");
    }
  };
  let features;
  if (exact) {
    features = await ask(gursFilter(parsed), limit * 8);
    const want = parsed.name.toLowerCase();
    const whole = (f) => [f?.properties?.ULICA_NAZIV, f?.properties?.NASELJE_NAZIV].some((v) => String(v ?? "").toLowerCase() === want);
    features = [...features.filter(whole), ...features.filter((f) => !whole(f))];
  } else if (opts.suggest && parsed.name) {
    features = await ask(gursFilter(parsed), 120);
  } else {
    features = parsed.name ? await ask(gursFilter(parsed, { wholeName: true }), 1) : [];
    if (!features.length) features = await ask(gursFilter(parsed), 1);
  }
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const f of features) {
    const a = toAddress(f?.properties, exact, parsed.name);
    if (a && opts.suggest && !exact) a.label = `${a.street}, ${a.postalCode} ${a.city}`.trim();
    if (!a) continue;
    const key = exact ? String(f.properties.EID_HISNA_STEVILKA ?? a.label) : opts.suggest ? `${a.street}|${a.postalCode}` : a.label;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
    if (out.length >= limit) break;
  }
  return out;
}

export {
  OPTION_LABELS,
  zoneFor,
  bracketPrice,
  quoteOptions,
  verifySelection,
  parseCountries,
  normaliseRates,
  distanceKm,
  nearestPoints,
  fold,
  searchPoints,
  d96ToWgs84,
  GURS_ITEMS_URL,
  GURS_ATTRIBUTION,
  parseAddressQuery,
  gursFilter,
  geocodeGurs
};
