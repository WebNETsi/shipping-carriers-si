'use client';

// src/checkout/client.tsx
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

// src/checkout/texts.ts
var CHECKOUT_TEXTS = {
  sl: {
    loading: "Nalagam na\u010Dine dostave \u2026",
    error: "Na\u010Dinov dostave ni bilo mogo\u010De nalo\u017Eiti.",
    retry: "Poskusi znova",
    none: "Za to naro\u010Dilo in dr\u017Eavo ni na voljo nobenega na\u010Dina dostave.",
    free: "Brezpla\u010Dno",
    day: "{from} delovni dan",
    days: "{from}\u2013{to} delovnih dni",
    amountToFree: "\u0160e {amount} do brezpla\u010Dne dostave",
    codFee: "+ {amount} za pla\u010Dilo po povzetju",
    choosePoint: "Izberite prevzemno mesto",
    searchPlaceholder: "Naslov, kraj ali po\u0161tna \u0161tevilka",
    search: "I\u0161\u010Di",
    useLocation: "Uporabi mojo lokacijo",
    locationFailed: "Lokacije ni bilo mogo\u010De dolo\u010Diti. Vpi\u0161ite naslov ali kraj.",
    searching: "I\u0161\u010Dem \u2026",
    noPoints: "Ni zadetkov. Poskusite z drugim krajem ali po\u0161tno \u0161tevilko.",
    nearTo: "Najbli\u017Eja prevzemna mesta: {label}",
    selected: "Izbrano",
    select: "Izberi",
    change: "Spremeni",
    noCod: "brez pla\u010Dila po povzetju",
    locker: "Paketomat",
    parcelshop: "Prevzemno mesto",
    map: "Zemljevid prevzemnih mest"
  },
  en: {
    loading: "Loading delivery options \u2026",
    error: "The delivery options could not be loaded.",
    retry: "Try again",
    none: "No delivery option is available for this order and country.",
    free: "Free",
    day: "{from} working day",
    days: "{from}\u2013{to} working days",
    amountToFree: "{amount} more for free delivery",
    codFee: "+ {amount} for cash on delivery",
    choosePoint: "Choose a pickup point",
    searchPlaceholder: "Address, town or postal code",
    search: "Search",
    useLocation: "Use my location",
    locationFailed: "Your location could not be determined. Enter an address or town.",
    searching: "Searching \u2026",
    noPoints: "Nothing found. Try another town or postal code.",
    nearTo: "Nearest pickup points: {label}",
    selected: "Selected",
    select: "Select",
    change: "Change",
    noCod: "no cash on delivery",
    locker: "Parcel locker",
    parcelshop: "Parcel shop",
    map: "Map of pickup points"
  },
  de: {
    loading: "Lieferoptionen werden geladen \u2026",
    error: "Die Lieferoptionen konnten nicht geladen werden.",
    retry: "Erneut versuchen",
    none: "F\xFCr diese Bestellung und dieses Land ist keine Lieferoption verf\xFCgbar.",
    free: "Kostenlos",
    day: "{from} Werktag",
    days: "{from}\u2013{to} Werktage",
    amountToFree: "Noch {amount} bis zur kostenlosen Lieferung",
    codFee: "+ {amount} f\xFCr Nachnahme",
    choosePoint: "Abholort w\xE4hlen",
    searchPlaceholder: "Adresse, Ort oder Postleitzahl",
    search: "Suchen",
    useLocation: "Meinen Standort verwenden",
    locationFailed: "Ihr Standort konnte nicht ermittelt werden. Geben Sie eine Adresse oder einen Ort ein.",
    searching: "Suche \u2026",
    noPoints: "Nichts gefunden. Versuchen Sie einen anderen Ort oder eine andere Postleitzahl.",
    nearTo: "N\xE4chstgelegene Abholorte: {label}",
    selected: "Ausgew\xE4hlt",
    select: "W\xE4hlen",
    change: "\xC4ndern",
    noCod: "keine Nachnahme",
    locker: "Paketstation",
    parcelshop: "Paketshop",
    map: "Karte der Abholorte"
  },
  hr: {
    loading: "U\u010Ditavam na\u010Dine dostave \u2026",
    error: "Na\u010Dine dostave nije bilo mogu\u0107e u\u010Ditati.",
    retry: "Poku\u0161aj ponovno",
    none: "Za ovu narud\u017Ebu i dr\u017Eavu nema dostupnog na\u010Dina dostave.",
    free: "Besplatno",
    day: "{from} radni dan",
    days: "{from}\u2013{to} radnih dana",
    amountToFree: "Jo\u0161 {amount} do besplatne dostave",
    codFee: "+ {amount} za pla\u0107anje pouze\u0107em",
    choosePoint: "Odaberite mjesto preuzimanja",
    searchPlaceholder: "Adresa, mjesto ili po\u0161tanski broj",
    search: "Tra\u017Ei",
    useLocation: "Koristi moju lokaciju",
    locationFailed: "Lokaciju nije bilo mogu\u0107e odrediti. Upi\u0161ite adresu ili mjesto.",
    searching: "Tra\u017Eim \u2026",
    noPoints: "Nema rezultata. Poku\u0161ajte s drugim mjestom ili po\u0161tanskim brojem.",
    nearTo: "Najbli\u017Ea mjesta preuzimanja: {label}",
    selected: "Odabrano",
    select: "Odaberi",
    change: "Promijeni",
    noCod: "bez pla\u0107anja pouze\u0107em",
    locker: "Paketomat",
    parcelshop: "Mjesto preuzimanja",
    map: "Karta mjesta preuzimanja"
  },
  sr: {
    loading: "U\u010Ditavam na\u010Dine dostave \u2026",
    error: "Na\u010Dine dostave nije bilo mogu\u0107e u\u010Ditati.",
    retry: "Poku\u0161aj ponovo",
    none: "Za ovu porud\u017Ebinu i dr\u017Eavu nema dostupnog na\u010Dina dostave.",
    free: "Besplatno",
    day: "{from} radni dan",
    days: "{from}\u2013{to} radnih dana",
    amountToFree: "Jo\u0161 {amount} do besplatne dostave",
    codFee: "+ {amount} za pla\u0107anje pouze\u0107em",
    choosePoint: "Izaberite mesto preuzimanja",
    searchPlaceholder: "Adresa, mesto ili po\u0161tanski broj",
    search: "Tra\u017Ei",
    useLocation: "Koristi moju lokaciju",
    locationFailed: "Lokaciju nije bilo mogu\u0107e odrediti. Upi\u0161ite adresu ili mesto.",
    searching: "Tra\u017Eim \u2026",
    noPoints: "Nema rezultata. Poku\u0161ajte sa drugim mestom ili po\u0161tanskim brojem.",
    nearTo: "Najbli\u017Ea mesta preuzimanja: {label}",
    selected: "Izabrano",
    select: "Izaberi",
    change: "Promeni",
    noCod: "bez pla\u0107anja pouze\u0107em",
    locker: "Paketomat",
    parcelshop: "Paket \u0161op",
    map: "Mapa mesta preuzimanja"
  },
  mk: {
    loading: "\u0421\u0435 \u0432\u0447\u0438\u0442\u0443\u0432\u0430\u0430\u0442 \u043D\u0430\u0447\u0438\u043D\u0438\u0442\u0435 \u043D\u0430 \u0434\u043E\u0441\u0442\u0430\u0432\u0430 \u2026",
    error: "\u041D\u0430\u0447\u0438\u043D\u0438\u0442\u0435 \u043D\u0430 \u0434\u043E\u0441\u0442\u0430\u0432\u0430 \u043D\u0435 \u043C\u043E\u0436\u0435\u0430 \u0434\u0430 \u0441\u0435 \u0432\u0447\u0438\u0442\u0430\u0430\u0442.",
    retry: "\u041E\u0431\u0438\u0434\u0438 \u0441\u0435 \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E",
    none: "\u0417\u0430 \u043E\u0432\u0430\u0430 \u043D\u0430\u0440\u0430\u0447\u043A\u0430 \u0438 \u0434\u0440\u0436\u0430\u0432\u0430 \u043D\u0435\u043C\u0430 \u0434\u043E\u0441\u0442\u0430\u043F\u0435\u043D \u043D\u0430\u0447\u0438\u043D \u043D\u0430 \u0434\u043E\u0441\u0442\u0430\u0432\u0430.",
    free: "\u0411\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u043E",
    day: "{from} \u0440\u0430\u0431\u043E\u0442\u0435\u043D \u0434\u0435\u043D",
    days: "{from}\u2013{to} \u0440\u0430\u0431\u043E\u0442\u043D\u0438 \u0434\u0435\u043D\u0430",
    amountToFree: "\u0423\u0448\u0442\u0435 {amount} \u0434\u043E \u0431\u0435\u0441\u043F\u043B\u0430\u0442\u043D\u0430 \u0434\u043E\u0441\u0442\u0430\u0432\u0430",
    codFee: "+ {amount} \u0437\u0430 \u043F\u043B\u0430\u045C\u0430\u045A\u0435 \u043F\u0440\u0438 \u0434\u043E\u0441\u0442\u0430\u0432\u0430",
    choosePoint: "\u0418\u0437\u0431\u0435\u0440\u0435\u0442\u0435 \u043C\u0435\u0441\u0442\u043E \u0437\u0430 \u043F\u043E\u0434\u0438\u0433\u043D\u0443\u0432\u0430\u045A\u0435",
    searchPlaceholder: "\u0410\u0434\u0440\u0435\u0441\u0430, \u043C\u0435\u0441\u0442\u043E \u0438\u043B\u0438 \u043F\u043E\u0448\u0442\u0435\u043D\u0441\u043A\u0438 \u0431\u0440\u043E\u0458",
    search: "\u0411\u0430\u0440\u0430\u0458",
    useLocation: "\u041A\u043E\u0440\u0438\u0441\u0442\u0438 \u0458\u0430 \u043C\u043E\u0458\u0430\u0442\u0430 \u043B\u043E\u043A\u0430\u0446\u0438\u0458\u0430",
    locationFailed: "\u041B\u043E\u043A\u0430\u0446\u0438\u0458\u0430\u0442\u0430 \u043D\u0435 \u043C\u043E\u0436\u0435\u0448\u0435 \u0434\u0430 \u0441\u0435 \u043E\u0434\u0440\u0435\u0434\u0438. \u0412\u043D\u0435\u0441\u0435\u0442\u0435 \u0430\u0434\u0440\u0435\u0441\u0430 \u0438\u043B\u0438 \u043C\u0435\u0441\u0442\u043E.",
    searching: "\u0411\u0430\u0440\u0430\u043C \u2026",
    noPoints: "\u041D\u0435\u043C\u0430 \u0440\u0435\u0437\u0443\u043B\u0442\u0430\u0442\u0438. \u041E\u0431\u0438\u0434\u0435\u0442\u0435 \u0441\u0435 \u0441\u043E \u0434\u0440\u0443\u0433\u043E \u043C\u0435\u0441\u0442\u043E \u0438\u043B\u0438 \u043F\u043E\u0448\u0442\u0435\u043D\u0441\u043A\u0438 \u0431\u0440\u043E\u0458.",
    nearTo: "\u041D\u0430\u0458\u0431\u043B\u0438\u0441\u043A\u0438 \u043C\u0435\u0441\u0442\u0430 \u0437\u0430 \u043F\u043E\u0434\u0438\u0433\u043D\u0443\u0432\u0430\u045A\u0435: {label}",
    selected: "\u0418\u0437\u0431\u0440\u0430\u043D\u043E",
    select: "\u0418\u0437\u0431\u0435\u0440\u0438",
    change: "\u041F\u0440\u043E\u043C\u0435\u043D\u0438",
    noCod: "\u0431\u0435\u0437 \u043F\u043B\u0430\u045C\u0430\u045A\u0435 \u043F\u0440\u0438 \u0434\u043E\u0441\u0442\u0430\u0432\u0430",
    locker: "\u041F\u0430\u043A\u0435\u0442\u043E\u043C\u0430\u0442",
    parcelshop: "\u041F\u0443\u043D\u043A\u0442 \u0437\u0430 \u043F\u043E\u0434\u0438\u0433\u043D\u0443\u0432\u0430\u045A\u0435",
    map: "\u041C\u0430\u043F\u0430 \u043D\u0430 \u043C\u0435\u0441\u0442\u0430 \u0437\u0430 \u043F\u043E\u0434\u0438\u0433\u043D\u0443\u0432\u0430\u045A\u0435"
  }
};
var checkoutTexts = (locale, overrides) => ({ ...CHECKOUT_TEXTS[String(locale ?? "sl").slice(0, 2).toLowerCase()] ?? CHECKOUT_TEXTS.en, ...overrides ?? {} });

// src/checkout/client.tsx
import { jsx, jsxs } from "react/jsx-runtime";
var CSS = `
.wsc{--wsc-accent:#111827;--wsc-on-accent:#fff;--wsc-border:#d1d5db;--wsc-muted:#6b7280;--wsc-radius:8px;--wsc-bg:#fff;--wsc-selected:#f3f4f6;display:flex;flex-direction:column;gap:10px;font:inherit}
.wsc-option{display:block;border:1px solid var(--wsc-border);border-radius:var(--wsc-radius);background:var(--wsc-bg)}
.wsc-option[data-selected=true]{border-color:var(--wsc-accent);box-shadow:0 0 0 1px var(--wsc-accent)}
.wsc-option-head{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;cursor:pointer}
.wsc-option-head input{margin-top:3px;accent-color:var(--wsc-accent)}
.wsc-option-main{flex:1;min-width:0}
.wsc-option-label{font-weight:600}
.wsc-option-meta,.wsc-muted{color:var(--wsc-muted);font-size:.875em}
.wsc-option-price{font-weight:600;white-space:nowrap}
.wsc-option-body{padding:0 14px 14px}
.wsc-picker{display:flex;flex-direction:column;gap:10px}
.wsc-search{display:flex;gap:8px;flex-wrap:wrap}
.wsc-search input{flex:1;min-width:180px;padding:9px 11px;border:1px solid var(--wsc-border);border-radius:var(--wsc-radius);font:inherit}
.wsc-btn{padding:9px 14px;border:1px solid var(--wsc-border);border-radius:var(--wsc-radius);background:var(--wsc-bg);font:inherit;cursor:pointer}
.wsc-btn-primary{background:var(--wsc-accent);border-color:var(--wsc-accent);color:var(--wsc-on-accent)}
.wsc-btn[disabled]{opacity:.6;cursor:default}
.wsc-picker-body{display:grid;gap:10px}
.wsc-picker-body[data-map=true]{grid-template-columns:minmax(0,1fr) minmax(0,1.2fr)}
@media (max-width:640px){.wsc-picker-body[data-map=true]{grid-template-columns:1fr}}
.wsc-points{list-style:none;margin:0;padding:0;max-height:320px;overflow:auto;border:1px solid var(--wsc-border);border-radius:var(--wsc-radius)}
.wsc-point{display:flex;gap:10px;justify-content:space-between;align-items:center;width:100%;padding:10px 12px;border:0;border-bottom:1px solid var(--wsc-border);background:none;text-align:left;font:inherit;cursor:pointer}
.wsc-points li:last-child .wsc-point{border-bottom:0}
.wsc-point[aria-pressed=true]{background:var(--wsc-selected)}
.wsc-point-name{font-weight:600;display:block}
.wsc-point-dist{white-space:nowrap}
.wsc-map{min-height:320px;border:1px solid var(--wsc-border);border-radius:var(--wsc-radius);overflow:hidden}
.wsc-chosen{display:flex;gap:10px;justify-content:space-between;align-items:center;padding:10px 12px;border:1px solid var(--wsc-border);border-radius:var(--wsc-radius);background:var(--wsc-selected)}
.wsc-error{color:#b91c1c}
`;
var Styles = ({ on }) => on ? /* @__PURE__ */ jsx("style", { "data-wsc": "", children: CSS }) : null;
var fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
var money = (n, locale, currency) => {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
};
var pointAddress = (p) => [p.street, [p.postalCode, p.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
function useDeliveryOptions(args) {
  const { cart, apiUrl = "/api", locale = "sl", skip = false } = args;
  const [state, setState] = useState({ options: [], loading: !skip, error: false });
  const [tick, setTick] = useState(0);
  const key = JSON.stringify([cart.country, cart.weightGrams, cart.value, Boolean(cart.payOnDelivery), Boolean(cart.bulky), locale, apiUrl]);
  useEffect(() => {
    if (skip) return;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: false }));
    fetch(`${apiUrl}/shipping/options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ country: cart.country, weightGrams: cart.weightGrams, value: cart.value, payOnDelivery: Boolean(cart.payOnDelivery), bulky: Boolean(cart.bulky), locale }),
      signal: ctrl.signal
    }).then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      setState({ options: Array.isArray(d.options) ? d.options : [], loading: false, error: false });
    }).catch((e) => {
      if (e?.name !== "AbortError") setState({ options: [], loading: false, error: true });
    });
    return () => ctrl.abort();
  }, [key, tick, skip]);
  return { ...state, reload: useCallback(() => setTick((n) => n + 1), []) };
}
function PointsMap(props) {
  const { map, points, origin, selectedId, onSelect, label } = props;
  const el = useRef(null);
  const inst = useRef(null);
  const [ready, setReady] = useState(false);
  const select = useRef(onSelect);
  select.current = onSelect;
  useEffect(() => {
    let gone = false;
    map.leaflet().then((mod) => {
      if (gone || !el.current) return;
      const L = mod?.default ?? mod;
      const m = L.map(el.current, { scrollWheelZoom: false }).setView([46.12, 14.82], 8);
      L.tileLayer(map.tileUrl ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: map.attribution ?? "\xA9 OpenStreetMap", maxZoom: 19 }).addTo(m);
      inst.current = { L, map: m, layer: L.layerGroup().addTo(m) };
      setReady(true);
    }).catch(() => void 0);
    return () => {
      gone = true;
      inst.current?.map.remove();
      inst.current = null;
    };
  }, []);
  useEffect(() => {
    const i = inst.current;
    if (!ready || !i) return;
    i.layer.clearLayers();
    const color = map.color ?? "#111827";
    const coords = [];
    for (const p of points) {
      if (typeof p.lat !== "number" || typeof p.lng !== "number") continue;
      const on = p.id === selectedId;
      const marker = i.L.circleMarker([p.lat, p.lng], { radius: on ? 10 : 7, color, weight: on ? 3 : 1.5, fillColor: on ? color : "#fff", fillOpacity: 1 });
      marker.bindTooltip(p.name);
      marker.on("click", () => select.current(p));
      marker.addTo(i.layer);
      coords.push([p.lat, p.lng]);
    }
    if (origin) i.L.circleMarker([origin.lat, origin.lng], { radius: 5, color: "#2563eb", weight: 2, fillColor: "#2563eb", fillOpacity: 0.4 }).addTo(i.layer);
    const sel = points.find((p) => p.id === selectedId && typeof p.lat === "number");
    if (sel) i.map.setView([sel.lat, sel.lng], Math.max(i.map.getZoom?.() ?? 0, 14));
    else if (coords.length) i.map.fitBounds(origin ? [...coords.slice(0, 6), [origin.lat, origin.lng]] : coords, { padding: [24, 24], maxZoom: 15 });
  }, [ready, points, origin, selectedId, map.color]);
  return /* @__PURE__ */ jsx("div", { ref: el, className: "wsc-map", role: "application", "aria-label": label });
}
function PickupPointPicker(props) {
  const { carrier, value, onChange, address, country = "SI", payOnDelivery, apiUrl = "/api", locale = "sl", limit = 20, map, className, styles = true } = props;
  const t = useMemo(() => checkoutTexts(locale, props.texts), [locale, props.texts]);
  const [query, setQuery] = useState(address ?? "");
  const [state, setState] = useState({ points: [], origin: null, status: "idle" });
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(!value);
  const ctrl = useRef(null);
  const inputId = useId();
  const load = useCallback(
    (params) => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setNote("");
      setState((s) => ({ ...s, status: "loading" }));
      const qs = new URLSearchParams({ carrier, country, limit: String(limit), ...payOnDelivery ? { cod: "1" } : {}, ...params });
      fetch(`${apiUrl}/shipping/pickup-points?${qs}`, { signal: c.signal }).then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        setState({ points: Array.isArray(d.points) ? d.points : [], origin: d.origin ?? null, attribution: d.attribution, status: "done" });
      }).catch((e) => {
        if (e?.name !== "AbortError") setState({ points: [], origin: null, status: "error" });
      });
    },
    [apiUrl, carrier, country, limit, payOnDelivery]
  );
  useEffect(() => {
    const q = (query || address || "").trim();
    if (q.length >= 2) load({ q });
    else setState({ points: [], origin: null, status: "idle" });
    return () => ctrl.current?.abort();
  }, [load, address]);
  useEffect(() => {
    if (value && payOnDelivery && value.cod === false) onChange(null);
  }, [payOnDelivery]);
  const submit = (e) => {
    e?.preventDefault();
    if (query.trim().length >= 2) load({ q: query.trim() });
  };
  const locate = () => {
    if (!("geolocation" in navigator)) return setNote(t.locationFailed);
    navigator.geolocation.getCurrentPosition(
      (pos) => load({ lat: String(pos.coords.latitude), lng: String(pos.coords.longitude) }),
      () => setNote(t.locationFailed),
      { timeout: 8e3, maximumAge: 3e5 }
    );
  };
  const choose = (p) => {
    onChange(p);
    setOpen(false);
  };
  const typeName = (p) => p.type === "locker" || p.type === "safebox" ? t.locker : p.type ? t.parcelshop : "";
  if (value && !open) {
    return /* @__PURE__ */ jsxs("div", { className: ["wsc", "wsc-picker", className].filter(Boolean).join(" "), children: [
      /* @__PURE__ */ jsx(Styles, { on: styles }),
      /* @__PURE__ */ jsxs("div", { className: "wsc-chosen", children: [
        /* @__PURE__ */ jsxs("span", { children: [
          /* @__PURE__ */ jsx("span", { className: "wsc-point-name", children: value.name }),
          /* @__PURE__ */ jsx("span", { className: "wsc-muted", children: pointAddress(value) })
        ] }),
        /* @__PURE__ */ jsx("button", { type: "button", className: "wsc-btn", onClick: () => setOpen(true), children: t.change })
      ] })
    ] });
  }
  return /* @__PURE__ */ jsxs("div", { className: ["wsc", "wsc-picker", className].filter(Boolean).join(" "), children: [
    /* @__PURE__ */ jsx(Styles, { on: styles }),
    /* @__PURE__ */ jsxs("div", { className: "wsc-search", role: "search", children: [
      /* @__PURE__ */ jsx("label", { htmlFor: inputId, style: { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }, children: t.searchPlaceholder }),
      /* @__PURE__ */ jsx(
        "input",
        {
          id: inputId,
          type: "search",
          value: query,
          placeholder: t.searchPlaceholder,
          autoComplete: "off",
          onChange: (e) => setQuery(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter") submit(e);
          }
        }
      ),
      /* @__PURE__ */ jsx("button", { type: "button", className: "wsc-btn wsc-btn-primary", onClick: () => submit(), disabled: state.status === "loading", children: state.status === "loading" ? t.searching : t.search }),
      /* @__PURE__ */ jsx("button", { type: "button", className: "wsc-btn", onClick: locate, children: t.useLocation })
    ] }),
    /* @__PURE__ */ jsxs("div", { "aria-live": "polite", children: [
      note && /* @__PURE__ */ jsx("p", { className: "wsc-error", children: note }),
      state.status === "error" && /* @__PURE__ */ jsx("p", { className: "wsc-error", children: t.error }),
      state.status === "done" && !state.points.length && /* @__PURE__ */ jsx("p", { className: "wsc-muted", children: t.noPoints }),
      state.status === "done" && state.points.length > 0 && state.origin?.label && /* @__PURE__ */ jsx("p", { className: "wsc-muted", children: fill(t.nearTo, { label: state.origin.label }) })
    ] }),
    state.points.length > 0 && /* @__PURE__ */ jsxs("div", { className: "wsc-picker-body", "data-map": Boolean(map), children: [
      /* @__PURE__ */ jsx("ul", { className: "wsc-points", children: state.points.map((p) => /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("button", { type: "button", className: "wsc-point", "aria-pressed": value?.id === p.id, onClick: () => choose(p), children: [
        /* @__PURE__ */ jsxs("span", { children: [
          /* @__PURE__ */ jsx("span", { className: "wsc-point-name", children: p.name }),
          /* @__PURE__ */ jsx("span", { className: "wsc-muted", children: [typeName(p), pointAddress(p), !payOnDelivery && p.cod === false ? t.noCod : ""].filter(Boolean).join(" \xB7 ") })
        ] }),
        typeof p.distanceKm === "number" && /* @__PURE__ */ jsxs("span", { className: "wsc-muted wsc-point-dist", children: [
          p.distanceKm < 10 ? p.distanceKm.toFixed(1) : Math.round(p.distanceKm),
          " km"
        ] })
      ] }) }, p.id)) }),
      map && /* @__PURE__ */ jsx(PointsMap, { map, points: state.points, origin: state.origin, selectedId: value?.id, onSelect: choose, label: t.map })
    ] }),
    state.attribution && state.points.length > 0 && /* @__PURE__ */ jsx("p", { className: "wsc-muted wsc-attribution", children: state.attribution })
  ] });
}
function DeliveryOptions(props) {
  const { cart, value, onChange, address, apiUrl = "/api", locale = "sl", currency = "EUR", autoSelect = true, map, className, styles = true, name = "delivery" } = props;
  const t = useMemo(() => checkoutTexts(locale, props.texts), [locale, props.texts]);
  const fetched = useDeliveryOptions({ cart, apiUrl, locale, skip: Boolean(props.options) });
  const options = props.options ?? fetched.options;
  const selectedId = value?.optionId ?? null;
  const point = value?.pickupPoint ?? null;
  const emit = useRef(onChange);
  emit.current = onChange;
  const pick = useCallback((o, p) => {
    const usable = o.needsPickupPoint ? p : null;
    emit.current({ optionId: o.id, option: o, pickupPoint: usable, complete: !o.needsPickupPoint || Boolean(usable) });
  }, []);
  const signature = options.map((o) => `${o.id}:${o.total}`).join("|");
  useEffect(() => {
    if (!props.options && (fetched.loading || fetched.error)) return;
    const current = options.find((o) => o.id === selectedId);
    if (current) pick(current, point);
    else if (selectedId) emit.current(null);
    else if (autoSelect && options[0]) pick(options[0], null);
  }, [signature, fetched.loading, fetched.error]);
  const cls = ["wsc", "wsc-options", className].filter(Boolean).join(" ");
  if (!props.options && fetched.loading && !options.length) {
    return /* @__PURE__ */ jsxs("div", { className: cls, "aria-busy": "true", children: [
      /* @__PURE__ */ jsx(Styles, { on: styles }),
      /* @__PURE__ */ jsx("p", { className: "wsc-muted", children: t.loading })
    ] });
  }
  if (!props.options && fetched.error) {
    return /* @__PURE__ */ jsxs("div", { className: cls, children: [
      /* @__PURE__ */ jsx(Styles, { on: styles }),
      /* @__PURE__ */ jsxs("p", { className: "wsc-error", role: "alert", children: [
        t.error,
        " ",
        /* @__PURE__ */ jsx("button", { type: "button", className: "wsc-btn", onClick: fetched.reload, children: t.retry })
      ] })
    ] });
  }
  if (!options.length) {
    return /* @__PURE__ */ jsxs("div", { className: cls, children: [
      /* @__PURE__ */ jsx(Styles, { on: styles }),
      /* @__PURE__ */ jsx("p", { className: "wsc-muted", children: t.none })
    ] });
  }
  return /* @__PURE__ */ jsxs("div", { className: cls, role: "radiogroup", children: [
    /* @__PURE__ */ jsx(Styles, { on: styles }),
    options.map((o) => {
      const on = o.id === selectedId;
      const days = o.days ? fill(o.days.from === o.days.to ? t.day : t.days, o.days) : "";
      const meta = [days, !o.free && o.amountToFree && o.amountToFree > 0 ? fill(t.amountToFree, { amount: money(o.amountToFree, locale, currency) }) : "", cart.payOnDelivery && o.codFee > 0 ? fill(t.codFee, { amount: money(o.codFee, locale, currency) }) : ""].filter(Boolean);
      return /* @__PURE__ */ jsxs("div", { className: "wsc-option", "data-selected": on, "data-option": o.id, children: [
        /* @__PURE__ */ jsxs("label", { className: "wsc-option-head", children: [
          /* @__PURE__ */ jsx("input", { type: "radio", name, value: o.id, checked: on, onChange: () => pick(o, o.id === selectedId ? point : null) }),
          /* @__PURE__ */ jsxs("span", { className: "wsc-option-main", children: [
            /* @__PURE__ */ jsx("span", { className: "wsc-option-label", children: o.label }),
            meta.length > 0 && /* @__PURE__ */ jsx("span", { className: "wsc-option-meta", style: { display: "block" }, children: meta.join(" \xB7 ") })
          ] }),
          /* @__PURE__ */ jsx("span", { className: "wsc-option-price", children: o.free ? t.free : money(o.price, locale, currency) })
        ] }),
        on && o.needsPickupPoint && /* @__PURE__ */ jsxs("div", { className: "wsc-option-body", children: [
          !point && /* @__PURE__ */ jsx("p", { className: "wsc-muted", children: t.choosePoint }),
          /* @__PURE__ */ jsx(
            PickupPointPicker,
            {
              carrier: o.carrier,
              value: point,
              onChange: (p) => pick(o, p),
              address,
              country: cart.country,
              payOnDelivery: cart.payOnDelivery,
              apiUrl,
              locale,
              map,
              texts: props.texts,
              styles: false
            }
          )
        ] })
      ] }, o.id);
    })
  ] });
}
export {
  CHECKOUT_TEXTS,
  DeliveryOptions,
  PickupPointPicker,
  checkoutTexts,
  useDeliveryOptions
};
