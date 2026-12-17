// src/types.ts
var DELIVERY_STATES = ["created", "in_transit", "out_for_delivery", "ready_for_pickup", "delivered", "returned", "problem", "cancelled", "unknown"];
var FINAL_DELIVERY_STATES = ["delivered", "returned", "cancelled"];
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
var USE_SHOP_SENDER = "useShopSender";
var usesShopSender = (carrier, saved) => carrier.settings.some((f) => f.shared) && saved?.[USE_SHOP_SENDER] !== false;
function fillShared(carrier, settings, shop, opts) {
  if (!shop) return settings;
  const out = { ...settings };
  for (const f of carrier.settings) {
    if (!f.shared) continue;
    const own = out[f.name];
    const fromShop = shop[f.shared];
    const has = fromShop !== void 0 && fromShop !== null && fromShop !== "";
    if (has && (opts?.prefer || own === void 0 || own === null || own === "")) out[f.name] = fromShop;
  }
  return out;
}
function mergeSettings(base, overrides) {
  const out = { ...base };
  for (const [k, v] of Object.entries(overrides ?? {})) {
    if (v === null || v === void 0 || v === "") continue;
    out[k] = v;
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

export {
  DELIVERY_STATES,
  FINAL_DELIVERY_STATES,
  settingsFromEnv,
  USE_SHOP_SENDER,
  usesShopSender,
  fillShared,
  mergeSettings,
  hasRequired,
  splitStreet,
  phoneInternational,
  phoneNational,
  money
};
