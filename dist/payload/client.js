'use client';
"use client";

// src/payload/client.tsx
import { useCallback, useEffect as useEffect3, useMemo, useState as useState3 } from "react";
import { useConfig as useConfig3, useDocumentInfo, useTranslation as useTranslation3 } from "@payloadcms/ui";

// src/payload/bulk.tsx
import { useEffect, useRef, useState } from "react";
import { useConfig, useSelection, useTranslation } from "@payloadcms/ui";
import { jsx, jsxs } from "react/jsx-runtime";
var TEXT = {
  sl: {
    open: (n) => `Po\u0161iljke za izbrana naro\u010Dila (${n})`,
    hint: "Ozna\u010Dite naro\u010Dila v seznamu, nato tukaj pregledate, ustvarite po\u0161iljke in natisnete vse nalepke naenkrat.",
    title: "Po\u0161iljke za izbrana naro\u010Dila",
    close: "Zapri",
    order: "Naro\u010Dilo",
    addressee: "Naslovnik",
    carrier: "Prevoznik",
    service: "Storitev",
    weight: "Masa (g)",
    parcels: "Paketov",
    cod: "Odkupnina",
    state: "Stanje",
    loading: "Nalagam \u2026",
    ready: "Pripravljeno",
    shipped: "Po\u0161iljka obstaja",
    created: "Ustvarjeno",
    processing: "Prevoznik \u0161e obdeluje",
    working: "Po\u0161iljam \u2026",
    notConfigured: "Noben prevoznik ni nastavljen",
    create: (n) => `Ustvari po\u0161iljke (${n})`,
    creating: (i, n) => `Ustvarjam ${i} od ${n} \u2026`,
    print: (n) => `Natisni nalepke (${n})`,
    printing: "Pripravljam nalepke \u2026",
    include: "Vklju\u010Di naro\u010Dilo",
    summary: (ok, bad) => `Ustvarjeno: ${ok}${bad ? ` \xB7 ni uspelo: ${bad} (razlog je v vrstici)` : ""}.`,
    confirm: (n) => `Ustvarim ${n} po\u0161iljk pri prevoznikih? Vsaka je prava po\u0161iljka.`,
    tooMany: "Naenkrat lahko obdelate najve\u010D 100 naro\u010Dil.",
    reload: "Osve\u017Ei seznam naro\u010Dil"
  },
  en: {
    open: (n) => `Shipments for the selected orders (${n})`,
    hint: "Tick orders in the list, then review them here, create the shipments and print all labels at once.",
    title: "Shipments for the selected orders",
    close: "Close",
    order: "Order",
    addressee: "Addressee",
    carrier: "Carrier",
    service: "Service",
    weight: "Weight (g)",
    parcels: "Parcels",
    cod: "COD",
    state: "State",
    loading: "Loading\u2026",
    ready: "Ready",
    shipped: "Shipment exists",
    created: "Created",
    processing: "The carrier is still processing",
    working: "Sending\u2026",
    notConfigured: "No carrier is configured",
    create: (n) => `Create shipments (${n})`,
    creating: (i, n) => `Creating ${i} of ${n}\u2026`,
    print: (n) => `Print labels (${n})`,
    printing: "Preparing the labels\u2026",
    include: "Include the order",
    summary: (ok, bad) => `Created: ${ok}${bad ? ` \xB7 failed: ${bad} (the reason is in the row)` : ""}.`,
    confirm: (n) => `Create ${n} shipments at the carriers? Each one is a real shipment.`,
    tooMany: "At most 100 orders can be handled at a time.",
    reload: "Refresh the order list"
  }
};
var CSS = `
.wps-bulk{margin:0 0 calc(var(--base)*.8)}
.wps-bulk-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
.wps-bulk-bar span{font-size:12.5px;color:var(--theme-elevation-500)}
.wps-bulk button,.wps-bulk select,.wps-bulk input[type="number"]{font:inherit;font-size:13px;height:32px;border:1px solid var(--theme-elevation-250);border-radius:4px;background:var(--theme-elevation-0);color:var(--theme-elevation-800)}
.wps-bulk button{padding:0 14px;font-weight:600;cursor:pointer}
.wps-bulk button:disabled{opacity:.5;cursor:default}
.wps-bulk button.wps-go{background:var(--theme-elevation-800);border-color:var(--theme-elevation-800);color:var(--theme-elevation-0)}
.wps-bulk select{padding:0 6px;max-width:190px}
.wps-bulk input[type="number"]{padding:0 6px;width:84px}
.wps-bulk button:focus-visible,.wps-bulk select:focus-visible,.wps-bulk input:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}
.wps-bulk-panel{margin-top:12px;border:1px solid var(--theme-elevation-150);border-radius:6px;background:var(--theme-elevation-0)}
.wps-bulk-head{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid var(--theme-elevation-150)}
.wps-bulk-head strong{font-size:14px}
.wps-bulk-scroll{overflow-x:auto}
.wps-bulk table{width:100%;border-collapse:collapse;font-size:13px}
.wps-bulk th,.wps-bulk td{padding:8px 10px;text-align:left;vertical-align:middle;border-bottom:1px solid var(--theme-elevation-100)}
.wps-bulk th{font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.03em;color:var(--theme-elevation-500);white-space:nowrap}
.wps-bulk td small{display:block;color:var(--theme-elevation-500)}
.wps-bulk-state[data-kind="ok"]{color:var(--theme-success-700,#166534);font-weight:600}
.wps-bulk-state[data-kind="err"]{color:var(--theme-error-600,#b42318)}
.wps-bulk-state[data-kind="mut"]{color:var(--theme-elevation-500)}
.wps-bulk-foot{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 12px}
.wps-bulk-foot span{font-size:13px;color:var(--theme-elevation-600)}
`;
function BulkShipping(props) {
  const collection = props.collection ?? "orders";
  const { config } = useConfig();
  const { i18n } = useTranslation();
  const t = String(i18n?.language ?? "sl").startsWith("sl") ? TEXT.sl : TEXT.en;
  const api = `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}/${collection}`;
  const selection = useSelection();
  const ids = Array.isArray(selection?.selectedIDs) ? selection.selectedIDs : typeof selection?.getSelectedIds === "function" ? selection.getSelectedIds() : [];
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState(null);
  const [changed, setChanged] = useState(false);
  const run = useRef(0);
  const patch = (id, p) => setRows((list) => list.map((r) => r.id === id ? { ...r, ...p } : r));
  const start = () => {
    setNote(ids.length > 100 ? { kind: "err", text: t.tooMany } : null);
    const list = ids.slice(0, 100);
    setRows(list.map((id) => ({ id, loading: true, include: true, carrier: "", service: "", weightGrams: "", parcels: "1" })));
    setOpen(true);
    const mine = ++run.current;
    const queue = [...list];
    const worker = async () => {
      for (let id = queue.shift(); id !== void 0; id = queue.shift()) {
        try {
          const r = await fetch(`${api}/${id}/shipping`, { credentials: "include" });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d?.error || r.statusText);
          if (mine !== run.current) return;
          const first = (d.carriers ?? []).find((c) => c.id === d.carrier) ?? d.carriers?.[0];
          const shipped = Boolean(d.state?.trackingNumber) && d.state?.shipping?.status === "ok";
          patch(id, {
            loading: false,
            data: d,
            carrier: first?.id ?? "",
            service: first?.service ?? "",
            weightGrams: String(d.defaults?.weightGrams ?? ""),
            parcels: String(d.defaults?.parcels ?? 1),
            trackingNumber: shipped ? String(d.state.trackingNumber) : void 0,
            include: !shipped && Boolean(d.configured),
            result: shipped ? { kind: "mut", text: `${t.shipped}: ${d.state.trackingNumber}` } : d.state?.shipping?.status === "processing" ? { kind: "mut", text: t.processing } : !d.configured ? { kind: "err", text: t.notConfigured } : void 0
          });
        } catch (e) {
          if (mine === run.current) patch(id, { loading: false, include: false, error: e.message, result: { kind: "err", text: e.message } });
        }
      }
    };
    void Promise.all([worker(), worker(), worker(), worker()]);
  };
  useEffect(() => () => void run.current++, []);
  const todo = rows.filter((r) => r.include && !r.loading && !r.trackingNumber && r.data?.configured && r.data?.state?.shipping?.status !== "processing");
  const printable = rows.filter((r) => r.trackingNumber);
  const createAll = async () => {
    if (!todo.length || !window.confirm(t.confirm(todo.length))) return;
    setNote(null);
    let ok = 0;
    let bad = 0;
    let i = 0;
    for (const row of todo) {
      setBusy(t.creating(++i, todo.length));
      patch(row.id, { result: { kind: "mut", text: t.working } });
      try {
        const r = await fetch(`${api}/${row.id}/shipping`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...row.data.defaults, carrier: row.carrier, service: row.service, weightGrams: Math.round(Number(row.weightGrams) || 0), parcels: Math.max(1, Math.round(Number(row.parcels) || 1)) })
        });
        const d = await r.json().catch(() => ({}));
        if (r.status === 202) {
          patch(row.id, { include: false, result: { kind: "mut", text: t.processing } });
          continue;
        }
        if (!r.ok) throw new Error(d?.error || r.statusText);
        ok++;
        patch(row.id, { include: false, trackingNumber: String(d.trackingNumber ?? ""), result: { kind: "ok", text: `${t.created}: ${d.trackingNumber ?? ""}${d.warning ? ` \u2014 ${d.warning}` : ""}` } });
      } catch (e) {
        bad++;
        patch(row.id, { result: { kind: "err", text: e.message } });
      }
    }
    setBusy("");
    setChanged(true);
    setNote({ kind: bad ? "err" : "ok", text: t.summary(ok, bad) });
  };
  const printAll = async () => {
    setBusy(t.printing);
    setNote(null);
    try {
      const r = await fetch(`${api}/shipping/labels?ids=${printable.map((x) => encodeURIComponent(String(x.id))).join(",")}`, { credentials: "include" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d?.error || r.statusText);
      }
      window.open(URL.createObjectURL(await r.blob()), "_blank");
    } catch (e) {
      setNote({ kind: "err", text: e.message });
    } finally {
      setBusy("");
    }
  };
  const a = (r) => r.data?.defaults?.addressee ?? {};
  const carriersOf = (r) => r.data?.carriers ?? [];
  const servicesOf = (r) => carriersOf(r).find((c) => c.id === r.carrier)?.services ?? [];
  return /* @__PURE__ */ jsxs("div", { className: "wps-bulk", children: [
    /* @__PURE__ */ jsx("style", { children: CSS }),
    /* @__PURE__ */ jsxs("div", { className: "wps-bulk-bar", children: [
      /* @__PURE__ */ jsx("button", { type: "button", onClick: start, disabled: !ids.length || Boolean(busy), children: t.open(ids.length) }),
      !ids.length && /* @__PURE__ */ jsx("span", { children: t.hint })
    ] }),
    open && /* @__PURE__ */ jsxs("div", { className: "wps-bulk-panel", role: "region", "aria-label": t.title, children: [
      /* @__PURE__ */ jsxs("div", { className: "wps-bulk-head", children: [
        /* @__PURE__ */ jsx("strong", { children: t.title }),
        /* @__PURE__ */ jsx("button", { type: "button", onClick: () => setOpen(false), disabled: Boolean(busy), children: t.close })
      ] }),
      /* @__PURE__ */ jsx("div", { className: "wps-bulk-scroll", children: /* @__PURE__ */ jsxs("table", { children: [
        /* @__PURE__ */ jsx("thead", { children: /* @__PURE__ */ jsxs("tr", { children: [
          /* @__PURE__ */ jsx("th", { "aria-label": t.include }),
          /* @__PURE__ */ jsx("th", { children: t.order }),
          /* @__PURE__ */ jsx("th", { children: t.addressee }),
          /* @__PURE__ */ jsx("th", { children: t.carrier }),
          /* @__PURE__ */ jsx("th", { children: t.service }),
          /* @__PURE__ */ jsx("th", { children: t.weight }),
          /* @__PURE__ */ jsx("th", { children: t.parcels }),
          /* @__PURE__ */ jsx("th", { children: t.cod }),
          /* @__PURE__ */ jsx("th", { children: t.state })
        ] }) }),
        /* @__PURE__ */ jsx("tbody", { children: rows.map((r) => {
          const locked = Boolean(busy) || r.loading || Boolean(r.trackingNumber) || !r.data?.configured;
          return /* @__PURE__ */ jsxs("tr", { children: [
            /* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx("input", { type: "checkbox", "aria-label": `${t.include} #${r.id}`, checked: r.include, disabled: locked, onChange: (e) => patch(r.id, { include: e.target.checked }) }) }),
            /* @__PURE__ */ jsxs("td", { children: [
              "#",
              r.id
            ] }),
            /* @__PURE__ */ jsxs("td", { children: [
              a(r).name,
              /* @__PURE__ */ jsx("small", { children: [a(r).street, [a(r).postalCode, a(r).city].filter(Boolean).join(" "), a(r).country].filter(Boolean).join(", ") })
            ] }),
            /* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx(
              "select",
              {
                "aria-label": `${t.carrier} #${r.id}`,
                value: r.carrier,
                disabled: locked,
                onChange: (e) => {
                  const c = carriersOf(r).find((x) => x.id === e.target.value);
                  patch(r.id, { carrier: e.target.value, service: c?.service ?? c?.services?.[0]?.id ?? "" });
                },
                children: carriersOf(r).map((c) => /* @__PURE__ */ jsxs("option", { value: c.id, children: [
                  c.name,
                  c.test ? " (test)" : ""
                ] }, c.id))
              }
            ) }),
            /* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx("select", { "aria-label": `${t.service} #${r.id}`, value: r.service, disabled: locked, onChange: (e) => patch(r.id, { service: e.target.value }), children: servicesOf(r).map((s) => /* @__PURE__ */ jsx("option", { value: s.id, children: s.label }, s.id)) }) }),
            /* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx("input", { type: "number", min: 0, "aria-label": `${t.weight} #${r.id}`, value: r.weightGrams, disabled: locked, onChange: (e) => patch(r.id, { weightGrams: e.target.value }) }) }),
            /* @__PURE__ */ jsx("td", { children: /* @__PURE__ */ jsx("input", { type: "number", min: 1, max: 99, "aria-label": `${t.parcels} #${r.id}`, value: r.parcels, disabled: locked, style: { width: 60 }, onChange: (e) => patch(r.id, { parcels: e.target.value }) }) }),
            /* @__PURE__ */ jsx("td", { children: Number(r.data?.defaults?.codAmount) > 0 ? `${Number(r.data.defaults.codAmount).toFixed(2)} \u20AC` : "\u2014" }),
            /* @__PURE__ */ jsx("td", { className: "wps-bulk-state", "data-kind": r.loading ? "mut" : r.result?.kind ?? "ok", children: r.loading ? t.loading : r.result?.text ?? t.ready })
          ] }, String(r.id));
        }) })
      ] }) }),
      /* @__PURE__ */ jsxs("div", { className: "wps-bulk-foot", children: [
        /* @__PURE__ */ jsx("button", { type: "button", className: "wps-go", onClick: createAll, disabled: !todo.length || Boolean(busy), children: t.create(todo.length) }),
        /* @__PURE__ */ jsx("button", { type: "button", onClick: printAll, disabled: !printable.length || Boolean(busy), children: t.print(printable.length) }),
        changed && !busy && /* @__PURE__ */ jsx("button", { type: "button", onClick: () => window.location.reload(), children: t.reload }),
        /* @__PURE__ */ jsx("span", { role: "status", "aria-live": "polite", style: note?.kind === "err" ? { color: "var(--theme-error-600,#b42318)" } : void 0, children: busy || note?.text || "" })
      ] })
    ] })
  ] });
}

// src/payload/settingsFields.tsx
import React2, { useEffect as useEffect2, useId, useRef as useRef2, useState as useState2, useSyncExternalStore } from "react";
import { SelectInput, TextInput, useAuth, useConfig as useConfig2, useField, useForm, useFormFields, useFormModified, useTranslation as useTranslation2 } from "@payloadcms/ui";
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
var pickLabel = (l, lang) => l && typeof l === "object" ? l[lang] ?? l.en ?? Object.values(l)[0] ?? "" : l ?? "";
var hints = /* @__PURE__ */ new Map();
var hintSubs = /* @__PURE__ */ new Set();
var subscribeHints = (fn) => (hintSubs.add(fn), () => void hintSubs.delete(fn));
function setHints(prefix, entries) {
  for (const k of [...hints.keys()]) if (k.startsWith(prefix)) hints.delete(k);
  for (const [k, v] of Object.entries(entries)) if (v) hints.set(prefix + k, v);
  hintSubs.forEach((fn) => fn());
  if (typeof document === "undefined") return;
  for (const [k, v] of Object.entries(entries)) {
    const el = document.querySelector(`input[name="${prefix}${k}"],textarea[name="${prefix}${k}"]`);
    if (el && !el.dataset.wpsOwn) el.placeholder = v;
  }
}
var useHint = (path) => useSyncExternalStore(subscribeHints, () => hints.get(path) ?? "", () => "");
var statuses = null;
var statusLoad = null;
var statusSubs = /* @__PURE__ */ new Set();
var subscribeStatus = (fn) => (statusSubs.add(fn), () => void statusSubs.delete(fn));
function loadStatus(api) {
  statusLoad ??= fetch(`${api}/shipping/carrier-status`, { credentials: "include" }).then(async (r) => {
    if (!r.ok) return;
    const d = await r.json();
    statuses = Array.isArray(d.carriers) ? d.carriers : null;
    statusSubs.forEach((fn) => fn());
  }).catch(() => {
  }).finally(() => {
    statusLoad = null;
  });
  return statusLoad;
}
function useCarrierStatus(api) {
  const data = useSyncExternalStore(subscribeStatus, () => statuses, () => null);
  const modified = useFormModified();
  const was = useRef2(null);
  useEffect2(() => {
    if (was.current === null ? !statuses : was.current && !modified) void loadStatus(api);
    was.current = modified;
  }, [modified, api]);
  return data;
}
var useLang = () => {
  const { i18n } = useTranslation2();
  return String(i18n?.language ?? "sl").startsWith("sl") ? "sl" : "en";
};
var useApi = () => {
  const { config } = useConfig2();
  return `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}`;
};
function SettingSelect(props) {
  const { field, options = [], multiple = false, placeholder, readOnly } = props;
  const path = props.path ?? field?.name;
  const { value, setValue, showError } = useField({ path });
  const { i18n } = useTranslation2();
  const lang = String(i18n?.language ?? "sl");
  const hint = useHint(path);
  const list = options.map((o) => ({ label: pickLabel(o.label, lang), value: o.value }));
  const stored = multiple ? String(value ?? "").split(/[\s,;]+/).filter(Boolean) : value ? [String(value)] : [];
  for (const v of stored) if (!list.some((o) => o.value === v)) list.push({ label: v, value: v });
  return /* @__PURE__ */ jsx2(
    SelectInput,
    {
      path,
      name: field?.name ?? path,
      label: field?.label,
      description: field?.admin?.description,
      required: field?.required,
      readOnly: readOnly || field?.admin?.readOnly,
      showError,
      options: list,
      hasMany: multiple,
      isClearable: true,
      placeholder: hint || pickLabel(placeholder, lang) || void 0,
      style: field?.admin?.width ? { "--field-width": field.admin.width } : void 0,
      value: multiple ? stored : stored[0] ?? "",
      onChange: (sel) => setValue(multiple ? Array.isArray(sel) ? sel.map((s) => s.value).join(", ") : "" : sel?.value ?? "")
    }
  );
}
var TEXT2 = {
  sl: { label: "Poi\u0161\u010Di naslov", placeholder: "Za\u010Dnite pisati: ulica in hi\u0161na \u0161tevilka, kraj \u2026", none: "Ni zadetkov. Vpi\u0161ite naslov ro\u010Dno v polja spodaj.", failed: "Iskanje trenutno ni mogo\u010De. Vpi\u0161ite naslov ro\u010Dno.", source: "Vir: Geodetska uprava RS, Register naslovov" },
  en: { label: "Find address", placeholder: "Start typing: street and house number, town \u2026", none: "Nothing found. Enter the address by hand in the fields below.", failed: "Search is unavailable right now. Enter the address by hand.", source: "Source: Surveying and Mapping Authority of Slovenia, Register of Addresses" }
};
function AddressSearch(props) {
  const { targets = {}, field } = props;
  const { config } = useConfig2();
  const { i18n } = useTranslation2();
  const { dispatchFields, setModified } = useForm();
  const t = TEXT2[String(i18n?.language ?? "sl")] ?? TEXT2.en;
  const [q, setQ] = useState2("");
  const [hits, setHits] = useState2(null);
  const [state, setState] = useState2("idle");
  const [active, setActive] = useState2(-1);
  const ctrl = useRef2(null);
  const id = useId();
  const own = String(props.path ?? field?.name ?? "");
  const base = own.includes(".") ? own.slice(0, own.lastIndexOf(".") + 1) : "";
  const api = `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}`;
  useEffect2(() => {
    const text = q.trim();
    if (text.length < 3) {
      setHits(null);
      setState("idle");
      return;
    }
    const timer = setTimeout(() => {
      ctrl.current?.abort();
      const c = new AbortController();
      ctrl.current = c;
      setState("loading");
      fetch(`${api}/shipping/address-search?q=${encodeURIComponent(text)}`, { credentials: "include", signal: c.signal }).then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const d = await r.json();
        setHits(Array.isArray(d.results) ? d.results : []);
        setActive(-1);
        setState("idle");
      }).catch((e) => {
        if (e?.name !== "AbortError") {
          setHits(null);
          setState("failed");
        }
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [q, api]);
  const choose = (h) => {
    const set = (name, value) => dispatchFields({ type: "UPDATE", path: `${base}${name}`, value });
    set(targets.street ?? "street", [h.street, h.houseNumber].filter(Boolean).join(" "));
    set(targets.postalCode ?? "postalCode", h.postalCode);
    set(targets.city ?? "city", h.city);
    setModified(true);
    setQ("");
    setHits(null);
  };
  return /* @__PURE__ */ jsxs2("div", { className: "field-type text wps-address-search", "data-wps-path": own, style: { position: "relative", marginBottom: "var(--base)" }, children: [
    /* @__PURE__ */ jsx2("label", { className: "field-label", htmlFor: id, children: pickLabel(props.label, String(i18n?.language ?? "sl")) || t.label }),
    /* @__PURE__ */ jsx2(
      "input",
      {
        id,
        type: "search",
        autoComplete: "off",
        value: q,
        placeholder: t.placeholder,
        role: "combobox",
        "aria-expanded": Boolean(hits?.length),
        "aria-controls": `${id}-list`,
        onChange: (e) => setQ(e.target.value),
        onKeyDown: (e) => {
          if (!hits?.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, hits.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            choose(hits[active]);
          } else if (e.key === "Escape") setHits(null);
        },
        style: { width: "100%", padding: "0 15px", height: 40, border: "1px solid var(--theme-elevation-150)", borderRadius: "var(--style-radius-s, 3px)", background: "var(--theme-input-bg, var(--theme-elevation-0))", color: "var(--theme-elevation-800)", font: "inherit" }
      }
    ),
    hits && hits.length > 0 && /* @__PURE__ */ jsx2("ul", { id: `${id}-list`, role: "listbox", style: { listStyle: "none", margin: "4px 0 0", padding: 4, position: "absolute", zIndex: 20, left: 0, right: 0, background: "var(--theme-elevation-0)", border: "1px solid var(--theme-elevation-150)", borderRadius: 4, boxShadow: "0 6px 20px rgba(0,0,0,.12)" }, children: hits.map((h, i) => /* @__PURE__ */ jsx2("li", { role: "option", "aria-selected": i === active, children: /* @__PURE__ */ jsx2(
      "button",
      {
        type: "button",
        onMouseDown: (e) => e.preventDefault(),
        onClick: () => choose(h),
        onMouseEnter: () => setActive(i),
        style: { display: "block", width: "100%", textAlign: "left", padding: "8px 10px", border: 0, borderRadius: 3, background: i === active ? "var(--theme-elevation-100)" : "transparent", color: "inherit", font: "inherit", cursor: "pointer" },
        children: h.label
      }
    ) }, `${h.label}-${i}`)) }),
    /* @__PURE__ */ jsx2("div", { className: "field-description", "aria-live": "polite", style: { marginTop: 6 }, children: state === "failed" ? t.failed : hits && hits.length === 0 ? t.none : t.source })
  ] });
}
var PREVIEW_LOCALES = ["sl", "en", "de", "hr", "sr", "mk"];
var PREVIEW_TEXT = {
  sl: {
    title: "Predogled e-po\u0161te",
    hint: "Tako bo videti e-po\u0161ta s \u0161tevilko za sledenje. Predogled se osve\u017Ei sam, ko spremenite polje \u2014 tudi pred shranjevanjem.",
    language: "Jezik",
    desktop: "Ra\u010Dunalnik",
    phone: "Telefon",
    subject: "Zadeva",
    from: "Od",
    loading: "Osve\u017Eujem \u2026",
    failed: "Predogleda ni bilo mogo\u010De pripraviti",
    customBadge: "Lastna predloga",
    sample: "Vzor\u010Dni podatki \u2014 v trgovini \u0161e ni naro\u010Dila.",
    order: (n) => `Vzorec s podatki naro\u010Dila ${n}. Ni\u010D se ne po\u0161lje.`,
    frame: "Predogled e-po\u0161te",
    testLabel: "Po\u0161lji testno e-po\u0161to na",
    testButton: "Po\u0161lji test",
    testSending: "Po\u0161iljam \u2026",
    testHint: "Po\u0161lje ta predogled (z oznako [TEST] v zadevi) prek po\u0161tnega stre\u017Enika spletne strani. Tako preverite, ali po\u0161ta res prispe in kdo je naveden kot po\u0161iljatelj.",
    testSent: (to, from) => `Poslano na ${to}${from ? ` (po\u0161iljatelj: ${from})` : ""}. Preverite prejeto po\u0161to in mapo z vsiljeno po\u0161to.`
  },
  en: {
    title: "E-mail preview",
    hint: "How the tracking e-mail will look. It redraws when you change a field, before you save.",
    language: "Language",
    desktop: "Desktop",
    phone: "Phone",
    subject: "Subject",
    from: "From",
    loading: "Updating\u2026",
    failed: "The preview could not be made",
    customBadge: "Own template",
    sample: "Sample data: the shop has no orders yet.",
    order: (n) => `Sample with the data of order ${n}. Nothing is sent.`,
    frame: "E-mail preview",
    testLabel: "Send a test e-mail to",
    testButton: "Send test",
    testSending: "Sending\u2026",
    testHint: "Sends this preview (marked [TEST] in the subject) through the site\u2019s mail server, so you can check that mail arrives and who is shown as the sender.",
    testSent: (to, from) => `Sent to ${to}${from ? ` (sender: ${from})` : ""}. Check the inbox and the spam folder.`
  }
};
var PREVIEW_CSS = `
.wps-email-preview{margin-bottom:var(--base)}
.wps-ep-box{border:1px solid var(--theme-elevation-150);border-radius:6px;background:var(--theme-elevation-0);overflow:hidden}
.wps-ep-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;padding:10px 12px;border-bottom:1px solid var(--theme-elevation-150)}
.wps-ep-bar strong{font-size:14px}
.wps-ep-badge{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:var(--theme-warning-100,#fff7e0);color:var(--theme-warning-800,#6b4e00);border:1px solid var(--theme-warning-250,#f1d58a);vertical-align:1px}
.wps-ep-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.wps-ep-tools select,.wps-ep-seg button{height:30px;font:inherit;font-size:13px;color:var(--theme-elevation-800);background:var(--theme-elevation-0);border:1px solid var(--theme-elevation-200);border-radius:4px;padding:0 10px;cursor:pointer}
.wps-ep-seg{display:inline-flex}
.wps-ep-seg button:first-child{border-radius:4px 0 0 4px}
.wps-ep-seg button:last-child{border-radius:0 4px 4px 0;margin-left:-1px}
.wps-ep-seg button[aria-pressed="true"]{background:var(--theme-elevation-800);color:var(--theme-elevation-0);border-color:var(--theme-elevation-800)}
.wps-ep-tools select:focus-visible,.wps-ep-seg button:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}
.wps-ep-head{padding:8px 12px;font-size:13px;line-height:1.5;border-bottom:1px solid var(--theme-elevation-150);color:var(--theme-elevation-800);overflow-wrap:anywhere}
.wps-ep-head span{color:var(--theme-elevation-500);margin-right:6px}
.wps-ep-stage{background:var(--theme-elevation-100);padding:12px;display:flex;justify-content:center;align-items:flex-start;transition:opacity .15s;max-height:max(360px,calc(100vh - 330px));overflow:auto}
.wps-ep-stage[data-busy="true"]{opacity:.55}
.wps-ep-stage iframe{display:block;width:100%;border:0;background:#fff;border-radius:4px}
.wps-ep-note{padding:8px 12px;font-size:12.5px;line-height:1.45;color:var(--theme-elevation-600);border-top:1px solid var(--theme-elevation-150)}
.wps-ep-note[data-kind="warn"]{background:var(--theme-warning-100,#fff7e0);color:var(--theme-warning-800,#6b4e00)}
.wps-ep-note[data-kind="error"]{background:var(--theme-error-100,#fdecec);color:var(--theme-error-750,#8a1f1f)}
.wps-ep-note[data-kind="ok"]{background:var(--theme-success-100,#e7f6ec);color:var(--theme-success-800,#14532d)}
.wps-ep-send{padding:10px 12px 12px;border-top:1px solid var(--theme-elevation-150)}
.wps-ep-send label{display:block;font-size:13px;font-weight:600;margin-bottom:6px;color:var(--theme-elevation-800)}
.wps-ep-send > div:first-of-type{display:flex;gap:8px}
.wps-ep-send input{flex:1;min-width:0;height:34px;padding:0 10px;font:inherit;font-size:13px;color:var(--theme-elevation-800);background:var(--theme-input-bg,var(--theme-elevation-0));border:1px solid var(--theme-elevation-200);border-radius:4px}
.wps-ep-send button{flex:none;height:34px;padding:0 14px;font:inherit;font-size:13px;font-weight:600;color:var(--theme-elevation-0);background:var(--theme-elevation-800);border:1px solid var(--theme-elevation-800);border-radius:4px;cursor:pointer}
.wps-ep-send button:disabled{opacity:.55;cursor:default}
.wps-ep-send input:focus-visible,.wps-ep-send button:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}
.wps-ep-sendhint{margin-top:6px;font-size:12px;line-height:1.45;color:var(--theme-elevation-500)}
@media (min-width:1280px){
  .render-fields:has(> .wps-email-preview){display:grid;grid-template-columns:minmax(0,1fr) minmax(400px,44%);column-gap:calc(var(--base)*1.2);align-items:start}
  .render-fields:has(> .wps-email-preview) > *{grid-column:1;min-width:0}
  .render-fields:has(> .wps-email-preview) > .wps-email-preview{grid-column:2;grid-row:1 / span 40;position:sticky;top:calc(var(--doc-controls-height,0px) + var(--app-header-height,0px) + 16px);margin-bottom:0}
}
@media (prefers-reduced-motion:reduce){.wps-ep-stage{transition:none}}
`;
function EmailPreview(props) {
  const group = props.group ?? "email";
  const { config } = useConfig2();
  const { i18n } = useTranslation2();
  const t = String(i18n?.language ?? "sl").startsWith("sl") ? PREVIEW_TEXT.sl : PREVIEW_TEXT.en;
  const api = `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}`;
  const id = useId();
  const snapshot = useFormFields(([fields]) => {
    const out = {};
    const prefix = `${group}.`;
    for (const path of Object.keys(fields ?? {})) if (path.startsWith(prefix) && !path.slice(prefix.length).includes(".")) out[path.slice(prefix.length)] = fields[path]?.value ?? null;
    return JSON.stringify(out);
  });
  const [locale, setLocale] = useState2("");
  const [phone, setPhone] = useState2(false);
  const [data, setData] = useState2(null);
  const [state, setState] = useState2("loading");
  const [error, setError] = useState2("");
  const [height, setHeight] = useState2(520);
  const ctrl = useRef2(null);
  const frame = useRef2(null);
  const first = useRef2(true);
  useEffect2(() => {
    const timer = setTimeout(
      () => {
        first.current = false;
        ctrl.current?.abort();
        const c = new AbortController();
        ctrl.current = c;
        setState("loading");
        fetch(`${api}/shipping/email-preview`, {
          method: "POST",
          credentials: "include",
          signal: c.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: JSON.parse(snapshot), ...locale ? { locale } : {} })
        }).then(async (r) => {
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d?.error || String(r.status));
          setData(d);
          setError("");
          setState("ready");
        }).catch((e) => {
          if (e?.name === "AbortError") return;
          setError(String(e?.message ?? e));
          setState("failed");
        });
      },
      first.current ? 0 : 450
    );
    return () => clearTimeout(timer);
  }, [snapshot, locale, api]);
  useEffect2(() => () => ctrl.current?.abort(), []);
  const fit = () => {
    try {
      const doc = frame.current?.contentDocument;
      if (doc?.documentElement) setHeight(Math.min(1400, Math.max(320, doc.documentElement.scrollHeight)));
    } catch {
    }
  };
  useEffect2(() => {
    const again = setTimeout(fit, 400);
    return () => clearTimeout(again);
  }, [data?.html, phone]);
  const defaultsKey = JSON.stringify(data?.defaults ?? {});
  useEffect2(() => {
    const sl = String(i18n?.language ?? "sl").startsWith("sl");
    const label = { code: sl ? "Iz kode" : "From code", default: sl ? "Privzeto" : "Default", site: sl ? "Iz nastavitev spletne strani" : "From the site settings", template: sl ? "Dolo\u010Da predloga trgovine" : "Set by the shop\u2019s template" };
    setHints(`${group}.`, Object.fromEntries(Object.entries(data?.defaults ?? {}).map(([field, d]) => [field, d.value ? `${label[d.source]}: ${d.value}` : label[d.source]])));
  }, [defaultsKey, group]);
  const { user } = useAuth();
  const [to, setTo] = useState2("");
  const [sending, setSending] = useState2(false);
  const [sent, setSent] = useState2(null);
  const sendTest = () => {
    const address = (to || String(user?.email ?? "")).trim();
    setSending(true);
    setSent(null);
    fetch(`${api}/shipping/email-test`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: JSON.parse(snapshot), to: address, ...locale ? { locale } : {} }) }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      setSent(r.ok ? { ok: true, text: t.testSent(String(d.sentTo ?? address), d.from ? String(d.from) : "") } : { ok: false, text: String(d?.error || r.status) });
    }).catch((e) => setSent({ ok: false, text: String(e?.message ?? e) })).finally(() => setSending(false));
  };
  const shown = locale || data?.locale || "sl";
  return /* @__PURE__ */ jsxs2("div", { className: "wps-email-preview", children: [
    /* @__PURE__ */ jsx2("style", { children: PREVIEW_CSS }),
    /* @__PURE__ */ jsxs2("section", { className: "wps-ep-box", "aria-labelledby": `${id}-title`, children: [
      /* @__PURE__ */ jsxs2("div", { className: "wps-ep-bar", children: [
        /* @__PURE__ */ jsxs2("strong", { id: `${id}-title`, children: [
          t.title,
          data?.customTemplate ? /* @__PURE__ */ jsx2("span", { className: "wps-ep-badge", children: t.customBadge }) : null
        ] }),
        /* @__PURE__ */ jsxs2("div", { className: "wps-ep-tools", children: [
          /* @__PURE__ */ jsx2("select", { "aria-label": t.language, value: shown, onChange: (e) => setLocale(e.target.value), children: PREVIEW_LOCALES.concat(PREVIEW_LOCALES.includes(shown) ? [] : [shown]).map((l) => /* @__PURE__ */ jsx2("option", { value: l, children: l.toUpperCase() }, l)) }),
          /* @__PURE__ */ jsxs2("span", { className: "wps-ep-seg", children: [
            /* @__PURE__ */ jsx2("button", { type: "button", "aria-pressed": !phone, onClick: () => setPhone(false), children: t.desktop }),
            /* @__PURE__ */ jsx2("button", { type: "button", "aria-pressed": phone, onClick: () => setPhone(true), children: t.phone })
          ] })
        ] })
      ] }),
      data && /* @__PURE__ */ jsxs2("div", { className: "wps-ep-head", children: [
        /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsxs2("span", { children: [
            t.subject,
            ":"
          ] }),
          data.subject
        ] }),
        data.from ? /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsxs2("span", { children: [
            t.from,
            ":"
          ] }),
          data.from
        ] }) : null
      ] }),
      /* @__PURE__ */ jsx2("div", { className: "wps-ep-stage", "data-busy": state === "loading" && Boolean(data), "aria-busy": state === "loading", children: data ? /* @__PURE__ */ jsx2(
        "iframe",
        {
          ref: frame,
          title: t.frame,
          sandbox: "allow-same-origin",
          srcDoc: data.html,
          onLoad: fit,
          style: { height, maxWidth: phone ? 390 : void 0 }
        }
      ) : /* @__PURE__ */ jsx2("div", { style: { padding: "48px 0", fontSize: 13, color: "var(--theme-elevation-500)" }, children: state === "failed" ? "" : t.loading }) }),
      state === "failed" && /* @__PURE__ */ jsxs2("div", { className: "wps-ep-note", "data-kind": "error", role: "alert", children: [
        t.failed,
        ": ",
        error
      ] }),
      /* @__PURE__ */ jsx2("div", { className: "wps-ep-note", "aria-live": "polite", children: data ? data.sample ? t.sample : t.order(`#${data.orderNumber ?? ""}`) : t.hint }),
      /* @__PURE__ */ jsxs2("div", { className: "wps-ep-send", children: [
        /* @__PURE__ */ jsx2("label", { htmlFor: `${id}-to`, children: t.testLabel }),
        /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2("input", { id: `${id}-to`, type: "email", value: to, placeholder: String(user?.email ?? "ime@domena.si"), onChange: (e) => setTo(e.target.value), autoComplete: "off" }),
          /* @__PURE__ */ jsx2("button", { type: "button", onClick: sendTest, disabled: sending || !data, children: sending ? t.testSending : t.testButton })
        ] }),
        /* @__PURE__ */ jsx2("div", { className: "wps-ep-sendhint", children: t.testHint }),
        sent && /* @__PURE__ */ jsx2("div", { className: "wps-ep-note", "data-kind": sent.ok ? "ok" : "error", role: "status", style: { border: 0, borderRadius: 4, marginTop: 8 }, children: sent.text })
      ] })
    ] })
  ] });
}
var NOTICE_TEXT = {
  sl: {
    template: {
      title: "Ta trgovina uporablja lastno predlogo e-po\u0161te",
      body: "Videz e-po\u0161te s \u0161tevilko za sledenje je dolo\u010Den v kodi trgovine. Polja za videz na tej strani (ime, logotip, barve, pisava, noga) nanjo ne vplivajo, razen \u010De jih predloga sama prebere.",
      applies: "Vedno veljajo: Po\u0161iljatelj (From), Odgovor na (Reply-To) in Skrita kopija (Bcc).",
      end: "Predogled ka\u017Ee e-po\u0161to, kot jo trgovina dejansko po\u0161lje. Za spremembo videza se obrnite na razvijalca."
    },
    sending: {
      title: "Ta trgovina po\u0161ilja e-po\u0161to s \u0161tevilko za sledenje sama",
      body: "Po\u0161iljanje je urejeno v kodi trgovine, zato polja na tej strani nanj ne vplivajo in predogled tukaj ni na voljo.",
      applies: "",
      end: "Za spremembo e-po\u0161te se obrnite na razvijalca."
    }
  },
  en: {
    template: {
      title: "This shop uses its own e-mail template",
      body: "The look of the tracking e-mail is set in the shop\u2019s code. The look fields on this page (name, logo, colours, font, footer) do not change it unless that template reads them.",
      applies: "Always applied: From, Reply-To and Bcc.",
      end: "The preview shows the e-mail as the shop really sends it. Ask the developer to change its look."
    },
    sending: {
      title: "This shop sends the tracking e-mail itself",
      body: "Sending is handled in the shop\u2019s code, so the fields on this page do not affect it and there is no preview here.",
      applies: "",
      end: "Ask the developer to change the e-mail."
    }
  }
};
function EmailTemplateNotice(props) {
  const { i18n } = useTranslation2();
  const lang = String(i18n?.language ?? "sl").startsWith("sl") ? "sl" : "en";
  const t = NOTICE_TEXT[lang][props.kind === "sending" ? "sending" : "template"];
  return /* @__PURE__ */ jsxs2(
    "div",
    {
      className: "wps-email-notice",
      role: "note",
      style: { display: "flex", gap: 12, alignItems: "flex-start", marginBottom: "var(--base)", padding: "14px 16px", borderRadius: 6, border: "1px solid var(--theme-warning-250, #f1d58a)", borderLeft: "4px solid var(--theme-warning-500, #d9a400)", background: "var(--theme-warning-100, #fff7e0)", color: "var(--theme-warning-850, #5a4100)", fontSize: 13.5, lineHeight: 1.5 },
      children: [
        /* @__PURE__ */ jsxs2("svg", { "aria-hidden": "true", width: "20", height: "20", viewBox: "0 0 20 20", style: { flex: "none", marginTop: 1 }, children: [
          /* @__PURE__ */ jsx2("path", { d: "M10 2.5 18.5 17h-17L10 2.5Z", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinejoin: "round" }),
          /* @__PURE__ */ jsx2("path", { d: "M10 8v4.2", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" }),
          /* @__PURE__ */ jsx2("circle", { cx: "10", cy: "14.6", r: "1", fill: "currentColor" })
        ] }),
        /* @__PURE__ */ jsxs2("div", { children: [
          /* @__PURE__ */ jsx2("strong", { style: { display: "block", fontSize: 14.5, marginBottom: 4 }, children: t.title }),
          /* @__PURE__ */ jsx2("div", { children: t.body }),
          t.applies ? /* @__PURE__ */ jsx2("div", { style: { marginTop: 6, fontWeight: 600 }, children: t.applies }) : null,
          /* @__PURE__ */ jsx2("div", { style: { marginTop: 6 }, children: t.end })
        ] })
      ]
    }
  );
}
var SWITCH_CSS = `
.wps-carriers{margin-bottom:calc(var(--base)*1.2)}
.wps-carriers ul{list-style:none;margin:8px 0 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}
.wps-carriers label{display:flex;align-items:center;gap:12px;padding:12px 14px;border:1px solid var(--theme-elevation-150);border-radius:6px;background:var(--theme-elevation-0);cursor:pointer;font-size:14px;font-weight:600;color:var(--theme-elevation-800)}
.wps-carriers label[data-on="true"]{border-color:var(--theme-success-500,#1f9d55)}
.wps-carriers input{position:absolute;opacity:0;width:1px;height:1px}
.wps-carriers .wps-sw{flex:none;width:38px;height:22px;border-radius:999px;background:var(--theme-elevation-250);position:relative;transition:background .15s}
.wps-carriers .wps-sw::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s}
.wps-carriers input:checked + .wps-sw{background:var(--theme-success-500,#1f9d55)}
.wps-carriers input:checked + .wps-sw::after{transform:translateX(16px)}
.wps-carriers input:focus-visible + .wps-sw{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:2px}
.wps-carriers small{display:block;font-weight:400;font-size:12px;line-height:1.35;color:var(--theme-elevation-500)}
.wps-carriers small[data-state="ready"]{color:var(--theme-success-700,#166534)}
.wps-carriers small[data-state="todo"]{color:var(--theme-warning-800,#8a5a00)}
.wps-carriers label{align-items:flex-start}
.wps-carriers .wps-sw{margin-top:2px}
@media (prefers-reduced-motion:reduce){.wps-carriers .wps-sw,.wps-carriers .wps-sw::after{transition:none}}
`;
var TAB_BUTTONS = ".wps-carriers ~ .tabs-field > .tabs-field__tabs-wrap > .tabs-field__tabs > .tabs-field__tab-button";
function CarrierSwitch({ id, name, checked, lang, status }) {
  const { setValue } = useField({ path: `${id}.enabled` });
  return /* @__PURE__ */ jsx2("li", { children: /* @__PURE__ */ jsxs2("label", { "data-on": checked, children: [
    /* @__PURE__ */ jsx2("input", { type: "checkbox", role: "switch", checked, onChange: (e) => setValue(e.target.checked) }),
    /* @__PURE__ */ jsx2("span", { className: "wps-sw", "aria-hidden": "true" }),
    /* @__PURE__ */ jsxs2("span", { children: [
      name,
      /* @__PURE__ */ jsx2("small", { "data-state": !checked ? "off" : !status ? "on" : status.problem || !status.configured ? "todo" : "ready", title: checked && status && !status.configured ? status.missing.map((m) => m.label[lang]).join(", ") : void 0, children: switchText(checked, status, lang) })
    ] })
  ] }) });
}
function switchText(checked, status, lang) {
  const sl = lang === "sl";
  if (!checked) return sl ? "Izklopljen" : "Off";
  if (!status) return sl ? "Vklopljen" : "On";
  if (status.problem) return sl ? "Geslo je treba vpisati znova" : "The password must be entered again";
  if (!status.configured) return (sl ? "Manjkajo podatki" : "Details missing") + (status.missing.length ? ` (${status.missing.length})` : "");
  return (sl ? "Pripravljen" : "Ready") + (status.test ? sl ? " \xB7 testno okolje" : " \xB7 test server" : "");
}
function CarrierSwitches(props) {
  const { i18n } = useTranslation2();
  const lang = String(i18n?.language ?? "sl").startsWith("sl") ? "sl" : "en";
  const id = useId();
  const root = useRef2(null);
  const carriers = props.carriers ?? [];
  const status = useCarrierStatus(useApi());
  const state = useFormFields(([fields]) => carriers.map((c) => (fields?.[`${c.id}.enabled`]?.value ?? c.on) !== false ? "1" : "0").join(""));
  const off = carriers.filter((c, i) => state[i] === "0" && c.tab);
  useEffect2(() => {
    const buttons = root.current?.parentElement?.querySelectorAll(TAB_BUTTONS);
    if (!buttons?.length) return;
    if (off.some((c) => buttons[c.tab - 1]?.classList.contains("tabs-field__tab-button--active"))) buttons[0].click();
  }, [state]);
  return /* @__PURE__ */ jsxs2("div", { className: "wps-carriers", role: "group", "aria-labelledby": `${id}-t`, ref: root, children: [
    /* @__PURE__ */ jsx2("style", { children: SWITCH_CSS + off.map((c) => `${TAB_BUTTONS}:nth-child(${c.tab}){display:none}`).join("") }),
    /* @__PURE__ */ jsx2("div", { className: "field-label", id: `${id}-t`, children: lang === "sl" ? "Prevozniki" : "Carriers" }),
    /* @__PURE__ */ jsx2("ul", { children: carriers.map((c, i) => /* @__PURE__ */ jsx2(CarrierSwitch, { id: c.id, name: c.name, checked: state[i] === "1", lang, status: status?.find((x) => x.id === c.id) }, c.id)) }),
    /* @__PURE__ */ jsx2("div", { className: "field-description", style: { marginTop: 8 }, children: lang === "sl" ? "Vklopljen prevoznik ima spodaj svoj zavihek, kjer vpi\u0161ete njegove podatke. Na naro\u010Dilih je na voljo, ko so podatki vpisani. Sprememba velja po shranjevanju." : "A carrier that is on has its own tab below for its details. It is offered on orders once those are entered. The change applies after saving." })
  ] });
}
var TOOLS_CSS = `
.wps-tools{margin-bottom:var(--base);padding:12px 14px;border:1px solid var(--theme-elevation-150);border-radius:6px;background:var(--theme-elevation-50)}
.wps-tools-row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between}
.wps-tools-state{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:13.5px;font-weight:600;color:var(--theme-elevation-800)}
.wps-pill{display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;border:1px solid transparent}
.wps-pill[data-kind="ready"]{background:var(--theme-success-100,#e7f6ec);color:var(--theme-success-800,#14532d);border-color:var(--theme-success-250,#b7e2c4)}
.wps-pill[data-kind="todo"],.wps-pill[data-kind="test"]{background:var(--theme-warning-100,#fff7e0);color:var(--theme-warning-800,#6b4e00);border-color:var(--theme-warning-250,#f1d58a)}
.wps-pill[data-kind="off"]{background:var(--theme-elevation-100);color:var(--theme-elevation-600);border-color:var(--theme-elevation-200)}
.wps-tools button{height:34px;padding:0 14px;font:inherit;font-size:13px;font-weight:600;color:var(--theme-elevation-800);background:var(--theme-elevation-0);border:1px solid var(--theme-elevation-250);border-radius:4px;cursor:pointer}
.wps-tools button:disabled{opacity:.55;cursor:default}
.wps-tools button:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}
.wps-tools-msg{margin-top:10px;padding:8px 10px;border-radius:4px;font-size:13px;line-height:1.45;overflow-wrap:anywhere}
.wps-tools-msg[data-kind="ok"]{background:var(--theme-success-100,#e7f6ec);color:var(--theme-success-800,#14532d)}
.wps-tools-msg[data-kind="error"]{background:var(--theme-error-100,#fdecec);color:var(--theme-error-750,#8a1f1f)}
.wps-tools-msg[data-kind="warn"]{background:var(--theme-warning-100,#fff7e0);color:var(--theme-warning-800,#6b4e00)}
.wps-tools-legend{margin-top:10px;font-size:12px;line-height:1.45;color:var(--theme-elevation-500)}
`;
var TOOLS_TEXT = {
  sl: {
    ready: "Pripravljen",
    todo: "Manjkajo podatki",
    off: "Izklopljen",
    unknown: "Stanje se nalaga \u2026",
    test: "Testno okolje",
    testNote: "Prevoznik je nastavljen na testno okolje: po\u0161iljke in nalepke niso prave. Pred pravo odpremo preklopite na produkcijo.",
    check: "Preveri povezavo",
    checking: "Preverjam \u2026",
    ok: "Povezava deluje.",
    failed: "Povezava ni uspela",
    legend: "Polja z * so obvezna, da prevoznik deluje (vrednost lahko pride tudi iz okolja \u2013 to pi\u0161e sivo v praznem polju). Stanje zgoraj velja za shranjene nastavitve; \xBBPreveri povezavo\xAB preizkusi tudi \u0161e neshranjene vnose.",
    hint: { env: "Iz okolja (.env)", envSecret: "Nastavljeno v okolju (.env)", general: "Z zavihka Splo\u0161no", default: "Privzeto", code: "Iz kode", codeSecret: "Nastavljeno v kodi" }
  },
  en: {
    ready: "Ready",
    todo: "Details missing",
    off: "Off",
    unknown: "Loading status\u2026",
    test: "Test server",
    testNote: "This carrier is set to its test server: shipments and labels are not real. Switch to production before shipping for real.",
    check: "Check the connection",
    checking: "Checking\u2026",
    ok: "The connection works.",
    failed: "The connection failed",
    legend: 'Fields with * are needed for the carrier to work (the value may also come from the environment; an empty field says so in grey). The status above is for the saved settings; "Check the connection" also tries entries that are not saved yet.',
    hint: { env: "From the environment (.env)", envSecret: "Set in the environment (.env)", general: "From the General tab", default: "Default", code: "From code", codeSecret: "Set in code" }
  }
};
function CarrierTools(props) {
  const carrier = props.carrier ?? "";
  const lang = useLang();
  const t = TOOLS_TEXT[lang];
  const api = useApi();
  const status = useCarrierStatus(api)?.find((x) => x.id === carrier);
  const names = props.fields ?? [];
  const [busy, setBusy] = useState2(false);
  const [result, setResult] = useState2(null);
  const snapshot = useFormFields(([fields]) => JSON.stringify(Object.fromEntries(names.map((n) => [n, fields?.[`${carrier}.${n}`]?.value ?? null]))));
  const on = useFormFields(([fields]) => fields?.[`${carrier}.enabled`]?.value);
  const hintsKey = JSON.stringify(status?.hints ?? {});
  useEffect2(() => {
    const h = TOOLS_TEXT[lang].hint;
    setHints(
      `${carrier}.`,
      Object.fromEntries(
        Object.entries(status?.hints ?? {}).map(([field, x]) => [field, x.source === "default" ? `${h.default}: ${x.value ?? ""}` : x.value ? `${h[x.source]}: ${x.value}` : x.source === "env" ? h.envSecret : h.codeSecret])
      )
    );
  }, [hintsKey, carrier, lang]);
  const check = () => {
    setBusy(true);
    setResult(null);
    fetch(`${api}/shipping/carrier-check`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ carrier, values: JSON.parse(snapshot) }) }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      setResult(d?.ok ? { ok: true, text: String(d.message ?? ""), test: Boolean(d.test) } : { ok: false, text: String(d?.message || d?.error || r.status) });
    }).catch((e) => setResult({ ok: false, text: String(e?.message ?? e) })).finally(() => setBusy(false));
  };
  const kind = on === false || on == null && status && !status.enabled ? "off" : !status ? "off" : status.problem || !status.configured ? "todo" : "ready";
  const missing = status?.missing.map((m) => m.label[lang]).join(", ");
  return /* @__PURE__ */ jsxs2("div", { className: "wps-tools", children: [
    /* @__PURE__ */ jsx2("style", { children: TOOLS_CSS }),
    /* @__PURE__ */ jsxs2("div", { className: "wps-tools-row", children: [
      /* @__PURE__ */ jsxs2("div", { className: "wps-tools-state", "aria-live": "polite", children: [
        /* @__PURE__ */ jsx2("span", { children: props.carrierName ?? carrier }),
        /* @__PURE__ */ jsx2("span", { className: "wps-pill", "data-kind": kind, children: !status ? t.unknown : kind === "off" ? t.off : kind === "ready" ? t.ready : t.todo + (missing ? `: ${missing}` : "") }),
        status?.test ? /* @__PURE__ */ jsx2("span", { className: "wps-pill", "data-kind": "test", children: t.test }) : null
      ] }),
      /* @__PURE__ */ jsx2("button", { type: "button", onClick: check, disabled: busy, children: busy ? t.checking : t.check })
    ] }),
    status?.problem ? /* @__PURE__ */ jsx2("div", { className: "wps-tools-msg", "data-kind": "error", role: "alert", children: status.problem }) : null,
    status?.test ? /* @__PURE__ */ jsx2("div", { className: "wps-tools-msg", "data-kind": "warn", children: t.testNote }) : null,
    result ? /* @__PURE__ */ jsxs2("div", { className: "wps-tools-msg", "data-kind": result.ok ? "ok" : "error", role: "status", children: [
      /* @__PURE__ */ jsx2("strong", { children: result.ok ? t.ok : `${t.failed}:` }),
      " ",
      result.text
    ] }) : null,
    /* @__PURE__ */ jsx2("div", { className: "wps-tools-legend", children: t.legend })
  ] });
}
var hex6 = (v) => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v ?? "").trim());
  if (!m) return null;
  return m[1].length === 3 ? `#${m[1].split("").map((c) => c + c).join("")}`.toLowerCase() : `#${m[1]}`.toLowerCase();
};
function ColorField(props) {
  const { field } = props;
  const path = props.path ?? field?.name;
  const { value, setValue, showError } = useField({ path });
  const hint = useHint(path);
  const lang = useLang();
  const shown = hex6(value) ?? hex6(hint.split(": ").pop()) ?? "#ffffff";
  const readOnly = Boolean(props.readOnly || field?.admin?.readOnly);
  return /* @__PURE__ */ jsx2(
    TextInput,
    {
      path,
      label: field?.label,
      description: field?.admin?.description,
      required: field?.required,
      readOnly,
      showError,
      value: value ?? "",
      placeholder: hint || "#rrggbb",
      className: "wps-color",
      style: field?.admin?.width ? { "--field-width": field.admin.width } : void 0,
      onChange: (e) => setValue(e?.target?.value ?? ""),
      AfterInput: /* @__PURE__ */ jsxs2(React2.Fragment, { children: [
        /* @__PURE__ */ jsx2("style", { children: `.wps-color input[type="text"],.wps-color input:not([type]){padding-right:46px}.wps-color .wps-swatch{position:absolute;right:6px;top:6px;width:32px;height:28px;padding:0;border:1px solid var(--theme-elevation-250);border-radius:4px;background:none;cursor:pointer}.wps-color .wps-swatch::-webkit-color-swatch-wrapper{padding:2px}.wps-color .wps-swatch::-webkit-color-swatch{border:0;border-radius:2px}.wps-color .wps-swatch:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}` }),
        /* @__PURE__ */ jsx2("input", { className: "wps-swatch", type: "color", value: shown, disabled: readOnly, "aria-label": lang === "sl" ? "Izberi barvo" : "Pick a colour", onChange: (e) => setValue(e.target.value) })
      ] })
    }
  );
}
var LABEL_CSS = `
.wps-labels{margin-bottom:var(--base)}
.wps-labels ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.wps-labels li{display:flex;gap:12px;align-items:center;padding:10px 12px;border:1px solid var(--theme-elevation-150);border-radius:6px;background:var(--theme-elevation-0);font-size:12.5px;line-height:1.4;color:var(--theme-elevation-600)}
.wps-labels li[data-on="true"]{border-color:var(--theme-success-500,#1f9d55);box-shadow:0 0 0 1px var(--theme-success-500,#1f9d55) inset}
.wps-labels li strong{display:block;font-size:13.5px;color:var(--theme-elevation-800)}
.wps-labels svg{flex:none}
.wps-labels-row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-top:10px}
.wps-labels a{display:inline-flex;align-items:center;height:34px;padding:0 14px;font-size:13px;font-weight:600;text-decoration:none;color:var(--theme-elevation-800);background:var(--theme-elevation-0);border:1px solid var(--theme-elevation-250);border-radius:4px}
.wps-labels a:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}
.wps-labels-row span{font-size:12px;color:var(--theme-elevation-500)}
`;
var LABEL_TEXT = {
  sl: {
    a5: ["A5 \u2014 ena nalepka na list", "Vsaka nalepka na svojem listu A5. Za samolepilne liste A5 ali tiskalnik s papirjem A5."],
    a5x2: ["A5 \xD7 2 \u2014 dve nalepki na list A4", "Dve nalepki A5 druga ob drugi na listu A4. Za liste A4 z dvema nalepkama A5 in navaden pisarni\u0161ki tiskalnik. Pri eni sami nalepki ostane druga polovica prosta \u2013 list obrnite in ga uporabite \u0161e enkrat."],
    a6: ["A6 \u2014 105 \xD7 148 mm", "Velikost prevoznikove nalepke. Za termalni tiskalnik nalepk (10 \xD7 15 cm)."],
    a4: ["A4 \u2014 4 nalepke na list", "Do \u0161tiri nalepke na enem listu A4 s samolepilnimi nalepkami. Var\u010Dno pri ve\u010D paketih."],
    test: "Natisni testno nalepko",
    testHint: "Vzorec v izbranem formatu in z vpisanim robom \u2013 brez po\u0161iljke. Preverite, ali se okvir natisne cel in na pravem mestu.",
    saved: "Vsaka nalepka se ob prvem tisku shrani, zato ponovni tisk ni odvisen od prevoznika."
  },
  en: {
    a5: ["A5 \u2014 one label per sheet", "Each label on its own A5 page. For A5 sticker sheets or a printer loaded with A5 paper."],
    a5x2: ["A5 \xD7 2 \u2014 two labels per A4 sheet", "Two A5 labels side by side on an A4 sheet. For A4 sheets with two A5 stickers and an ordinary office printer. With a single label the other half stays free: turn the sheet round and use it again."],
    a6: ["A6 \u2014 105 \xD7 148 mm", "The carrier\u2019s own label size. For a thermal label printer (10 \xD7 15 cm)."],
    a4: ["A4 \u2014 4 labels per sheet", "Up to four labels on one A4 sticker sheet. Economical with several parcels."],
    test: "Print a test label",
    testHint: "A sample in the chosen format and with the entered margin, without a shipment. Check that the frame prints whole and in the right place.",
    saved: "Every label is stored when first printed, so a reprint does not depend on the carrier."
  }
};
var LabelPicture = ({ format }) => {
  const paper = { fill: "var(--theme-elevation-0)", stroke: "var(--theme-elevation-400)", strokeWidth: 1 };
  const label = { fill: "var(--theme-elevation-150)", stroke: "var(--theme-elevation-500)", strokeWidth: 1 };
  if (format === "a6")
    return /* @__PURE__ */ jsx2("svg", { width: "44", height: "56", viewBox: "0 0 44 56", "aria-hidden": "true", children: /* @__PURE__ */ jsx2("rect", { x: "8", y: "6", width: "28", height: "40", rx: "1.5", ...label }) });
  if (format === "a5")
    return /* @__PURE__ */ jsxs2("svg", { width: "44", height: "56", viewBox: "0 0 44 56", "aria-hidden": "true", children: [
      /* @__PURE__ */ jsx2("rect", { x: "6", y: "6", width: "32", height: "44", rx: "1.5", ...paper }),
      /* @__PURE__ */ jsx2("rect", { x: "9", y: "9", width: "26", height: "38", rx: "1", ...label })
    ] });
  if (format === "a5x2")
    return /* @__PURE__ */ jsxs2("svg", { width: "64", height: "56", viewBox: "0 0 64 56", "aria-hidden": "true", children: [
      /* @__PURE__ */ jsx2("rect", { x: "2", y: "7", width: "60", height: "42", rx: "1.5", ...paper }),
      /* @__PURE__ */ jsx2("rect", { x: "5", y: "10", width: "26", height: "36", rx: "1", ...label }),
      /* @__PURE__ */ jsx2("rect", { x: "33", y: "10", width: "26", height: "36", rx: "1", ...label })
    ] });
  return /* @__PURE__ */ jsxs2("svg", { width: "44", height: "56", viewBox: "0 0 44 56", "aria-hidden": "true", children: [
    /* @__PURE__ */ jsx2("rect", { x: "4", y: "2", width: "36", height: "52", rx: "1.5", ...paper }),
    [0, 1, 2, 3].map((i) => /* @__PURE__ */ jsx2("rect", { x: i % 2 ? 23 : 7, y: i < 2 ? 5 : 29, width: "14", height: "22", rx: "1", ...label }, i))
  ] });
};
function LabelHelp(props) {
  const lang = useLang();
  const t = LABEL_TEXT[lang];
  const api = useApi();
  const group = props.group ?? "general";
  const format = useFormFields(([fields]) => String(fields?.[`${group}.labelFormat`]?.value || "a5"));
  const margin = useFormFields(([fields]) => fields?.[`${group}.labelMarginMm`]?.value);
  const url = `${api}/${props.collection ?? "orders"}/shipping/test-label?format=${encodeURIComponent(format)}${margin === null || margin === void 0 || margin === "" ? "" : `&margin=${encodeURIComponent(String(margin))}`}`;
  return /* @__PURE__ */ jsxs2("div", { className: "wps-labels", children: [
    /* @__PURE__ */ jsx2("style", { children: LABEL_CSS }),
    /* @__PURE__ */ jsx2("ul", { children: ["a5", "a5x2", "a6", "a4"].map((f) => /* @__PURE__ */ jsxs2("li", { "data-on": format === f, children: [
      /* @__PURE__ */ jsx2(LabelPicture, { format: f }),
      /* @__PURE__ */ jsxs2("span", { children: [
        /* @__PURE__ */ jsx2("strong", { children: t[f][0] }),
        t[f][1]
      ] })
    ] }, f)) }),
    /* @__PURE__ */ jsxs2("div", { className: "wps-labels-row", children: [
      /* @__PURE__ */ jsx2("a", { href: url, target: "_blank", rel: "noreferrer", children: t.test }),
      /* @__PURE__ */ jsx2("span", { children: t.testHint })
    ] }),
    /* @__PURE__ */ jsx2("div", { className: "field-description", style: { marginTop: 8 }, children: t.saved })
  ] });
}
var SHARED_TEXT = {
  sl: {
    used: (c) => `${c} kot po\u0161iljatelja uporablja naslov z zavihka Splo\u0161no:`,
    none: "Naslov po\u0161iljatelja na zavihku Splo\u0161no \u0161e ni vpisan ali ni popoln (naziv, ulica, po\u0161tna \u0161tevilka, kraj). Vpi\u0161ite ga tam.",
    own: (c) => `Spodaj vpi\u0161ite naslov, s katerega odhajajo paketi za ${c}. Polje, ki ga pustite prazno, vzame vrednost z zavihka Splo\u0161no.`
  },
  en: {
    used: (c) => `${c} uses the address from the General tab as the sender:`,
    none: "The sender address on the General tab is not entered yet or is incomplete (name, street, postal code, city). Enter it there.",
    own: (c) => `Enter below the address ${c} parcels leave from. A field left empty takes the value from the General tab.`
  }
};
function SharedSender(props) {
  const carrier = props.carrier ?? "";
  const lang = useLang();
  const t = SHARED_TEXT[lang];
  const on = useFormFields(([fields]) => fields?.[`${carrier}.${props.toggle ?? "useShopSender"}`]?.value !== false);
  const shop = useFormFields(([fields]) => JSON.stringify(["name", "street", "postalCode", "city", "contact", "phone", "email"].map((k) => String(fields?.[`general.sender.${k}`]?.value ?? "").trim())));
  const [name, street, postalCode, city, contact, phone, email] = JSON.parse(shop);
  const complete = Boolean(name && street && postalCode && city);
  const q = (n) => `${carrier}.${n}`.replace(/["\\]/g, "");
  const css = on ? (props.hide ?? []).map((n) => `:is(.field-type.text,.field-type.number,.field-type.textarea):has(input[name="${q(n)}"]),[data-wps-path="${q(n)}"]`).join(",") + "{display:none}" : "";
  return /* @__PURE__ */ jsxs2("div", { className: "field-type wps-shared-sender", style: { marginBottom: "var(--base)" }, children: [
    css ? /* @__PURE__ */ jsx2("style", { children: css }) : null,
    /* @__PURE__ */ jsx2("div", { className: "field-description", style: { margin: 0, display: "block" }, "aria-live": "polite", children: !on ? t.own(props.carrierName ?? carrier) : complete ? /* @__PURE__ */ jsxs2(Fragment, { children: [
      t.used(props.carrierName ?? carrier),
      /* @__PURE__ */ jsx2("strong", { style: { display: "block", marginTop: 4, color: "var(--theme-elevation-800)" }, children: [name, street, `${postalCode} ${city}`, contact, phone, email].filter(Boolean).join(", ") })
    ] }) : /* @__PURE__ */ jsx2("span", { style: { color: "var(--theme-warning-600, #b45309)" }, children: t.none }) })
  ] });
}

// src/payload/client.tsx
import { Fragment as Fragment2, jsx as jsx3, jsxs as jsxs3 } from "react/jsx-runtime";
var T = {
  sl: {
    title: "Po\u0161iljka",
    testServer: "testno okolje",
    manifestToday: "Popis danes",
    orderPickup: "Naro\u010Di prevzem",
    emailPreview: "Predogled e-po\u0161te \u2197",
    to: "na",
    loading: "Nalagam po\u0161iljko \u2026",
    loadFailed: "Podatkov o po\u0161iljki ni bilo mogo\u010De nalo\u017Eiti:",
    notConfigured: "Noben prevoznik ni nastavljen.",
    notConfiguredSettings: "Vpi\u0161ite podatke v Nastavitve dostave (levi meni).",
    notConfiguredEnv: "Nastavite spremenljivke okolja za prevoznika.",
    stillProcessing: "Prevoznik podatke \u0161e obdeluje. \u010Cez nekaj sekund kliknite \xBBPreveri status\xAB.",
    done: "Opravljeno.",
    created: "Po\u0161iljka je ustvarjena. Natisnite nalepko.",
    cancelled: "Po\u0161iljka je preklicana.",
    gotNumber: "\u0160tevilka za sledenje je prejeta.",
    mailSent: "E-po\u0161ta poslana.",
    printFailed: "Nalepke ni bilo mogo\u010De natisniti:",
    trackingNumber: "\u0160tevilka za sledenje",
    cod: "odkupnina",
    submitted: "oddano",
    parcelsN: "paketov",
    preparing: "Pripravljam \u2026",
    print: "Natisni nalepko",
    sheet: "4\xD7 na A4",
    pair: "2\xD7 A5 na A4",
    track: "Sledenje \u2197",
    sentOn: "\u2713 \u0160tevilka poslana kupcu",
    notSent: "Kupec \u0161tevilke \u0161e ni prejel.",
    resendConfirm: "\u0160tevilka je \u017Ee bila poslana. Po\u0161ljem ponovno?",
    sending: "Po\u0161iljam \u2026",
    resend: "Po\u0161lji ponovno",
    send: "Po\u0161lji \u0161tevilko za sledenje kupcu",
    cancelConfirm: (n) => `Prekli\u010Dem po\u0161iljko ${n} pri prevozniku? Nalepka postane neveljavna.`,
    cancelling: "Preklicujem \u2026",
    cancel: "Prekli\u010Di po\u0161iljko",
    delivery: "Stanje dostave",
    deliveryNone: "\u0161e ni preverjeno",
    checked: "preverjeno",
    refreshStatus: "Osve\u017Ei stanje",
    refreshing: "Preverjam \u2026",
    statusDone: "Stanje dostave je osve\u017Eeno.",
    states: { created: "Oddano prevozniku", in_transit: "Na poti", out_for_delivery: "V dostavi", ready_for_pickup: "\u010Caka na prevzem", delivered: "Dostavljeno", returned: "Vrnjeno po\u0161iljatelju", problem: "Te\u017Eava pri dostavi", cancelled: "Preklicano", unknown: "Neznano" },
    returnTitle: "Vra\u010Dilo",
    returnLabel: "Ustvari nalepko za vra\u010Dilo",
    returnPickup: "Naro\u010Di prevzem pri kupcu",
    returnLabelConfirm: "Ustvarim nalepko za vra\u010Dilo pri prevozniku? Kupec jo nalepi na paket in ga odda na prevzemnem mestu.",
    returnPickupConfirm: "Naro\u010Dim prevzem paketa pri kupcu? Kurir pride na kup\u010Dev naslov.",
    returnCreating: "Ustvarjam \u2026",
    returnDone: "Vra\u010Dilo je ustvarjeno.",
    returnKinds: { label: "nalepka za kupca", pickup: "prevzem pri kupcu" },
    returnPrint: "Nalepka za vra\u010Dilo (PDF)",
    returnSend: "Po\u0161lji nalepko kupcu",
    returnSent: "Nalepka za vra\u010Dilo je poslana kupcu.",
    returnSentOn: "\u2713 Nalepka poslana kupcu",
    returnNoNumber: "\u0161tevilko dodeli prevoznik ob prevzemu",
    processing: "Prevoznik podatke \u0161e obdeluje",
    checking: "Preverjam \u2026",
    check: "Preveri status",
    lastFailed: "Zadnja oddaja ni uspela:",
    wasCancelled: (n, d) => `Po\u0161iljka ${n} je bila preklicana ${d}. Lahko ustvarite novo.`,
    manualNumber: "Ro\u010Dno vpisana \u0161tevilka za sledenje:",
    carrier: "Prevoznik",
    service: "Vrsta po\u0161iljke",
    upTo: "do",
    weight: "Masa paketa (g)",
    parcels: "\u0160tevilo paketov",
    tooHeavy: (label, max) => `${label} sprejme najve\u010D ${max} g \u2014 izberite drugo vrsto.`,
    codBox: "Odkupnina (po povzetju)",
    codAmount: "Znesek odkupnine (\u20AC)",
    valueBox: "Ozna\u010Dena vrednost",
    value: "Vrednost (\u20AC)",
    codReminder: "Naro\u010Dilo je po povzetju \u2014 ali naj bo odkupnina vklju\u010Dena?",
    pickupPoint: "Oznaka prevzemnega mesta",
    dims: "Dimenzije (cm): dol\u017Eina \xD7 \u0161irina \xD7 vi\u0161ina",
    note: "Opomba za kurirja",
    addressee: "Naslovnik",
    customerChose: "Kupec je izbral",
    phoneShort: "tel.",
    missing: "manjka",
    name: "Ime in priimek / naziv",
    name2: "Dodatni naziv (podjetje)",
    street: "Ulica in hi\u0161na \u0161tevilka",
    postalCode: "Po\u0161tna \u0161t.",
    city: "Kraj / po\u0161ta",
    country: "Dr\u017Eava",
    phone: "Telefon (za obvestila in kurirja)",
    email: "E-po\u0161ta",
    notify: "Prevoznik naj kupca obve\u0161\u010Da tudi po e-po\u0161ti",
    submitting: "Oddajam prevozniku \u2026",
    create: "Ustvari po\u0161iljko in nalepko",
    sameDay: "Podatke oddajte na dan, ko paket predate prevozniku.",
    pickupTitle: "Naro\u010Dilo prevzema",
    pickupDate: "Datum",
    pickupFrom: "Od",
    pickupTo: "Do",
    pickupParcels: "\u0160t. paketov",
    pickupNote: "Opomba",
    pickupSend: "Naro\u010Di prevzem",
    pickupSending: "Naro\u010Dam \u2026",
    pickupDone: (ref) => `Prevzem je naro\u010Den (${ref}).`,
    close: "Zapri"
  },
  en: {
    title: "Shipment",
    testServer: "test environment",
    manifestToday: "Today\u2019s handover list",
    orderPickup: "Order pickup",
    emailPreview: "E-mail preview \u2197",
    to: "to",
    loading: "Loading the shipment \u2026",
    loadFailed: "The shipment data could not be loaded:",
    notConfigured: "No carrier is configured.",
    notConfiguredSettings: "Enter the details in Shipping settings (left menu).",
    notConfiguredEnv: "Set the carrier\u2019s environment variables.",
    stillProcessing: "The carrier is still processing the data. Click \u201CCheck status\u201D in a few seconds.",
    done: "Done.",
    created: "The shipment is created. Print the label.",
    cancelled: "The shipment is cancelled.",
    gotNumber: "The tracking number has arrived.",
    mailSent: "E-mail sent.",
    printFailed: "The label could not be printed:",
    trackingNumber: "Tracking number",
    cod: "COD",
    submitted: "submitted",
    parcelsN: "parcels",
    preparing: "Preparing \u2026",
    print: "Print label",
    sheet: "4\xD7 on A4",
    pair: "2\xD7 A5 on A4",
    track: "Tracking \u2197",
    sentOn: "\u2713 Number sent to the customer",
    notSent: "The customer has not received the number yet.",
    resendConfirm: "The number was already sent. Send it again?",
    sending: "Sending \u2026",
    resend: "Send again",
    send: "Send the tracking number to the customer",
    cancelConfirm: (n) => `Cancel shipment ${n} at the carrier? The label becomes void.`,
    cancelling: "Cancelling \u2026",
    cancel: "Cancel shipment",
    delivery: "Delivery status",
    deliveryNone: "not checked yet",
    checked: "checked",
    refreshStatus: "Refresh status",
    refreshing: "Checking \u2026",
    statusDone: "The delivery status is refreshed.",
    states: { created: "Handed to the carrier", in_transit: "In transit", out_for_delivery: "Out for delivery", ready_for_pickup: "Waiting for collection", delivered: "Delivered", returned: "Returned to sender", problem: "Delivery problem", cancelled: "Cancelled", unknown: "Unknown" },
    returnTitle: "Return",
    returnLabel: "Create a return label",
    returnPickup: "Order a collection from the customer",
    returnLabelConfirm: "Create a return label at the carrier? The customer sticks it on the parcel and hands it in at a drop-off point.",
    returnPickupConfirm: "Order a collection at the customer\u2019s address? A courier will call there.",
    returnCreating: "Creating \u2026",
    returnDone: "The return is created.",
    returnKinds: { label: "label for the customer", pickup: "collection from the customer" },
    returnPrint: "Return label (PDF)",
    returnSend: "E-mail the label to the customer",
    returnSent: "The return label was e-mailed to the customer.",
    returnSentOn: "\u2713 Label e-mailed to the customer",
    returnNoNumber: "the carrier assigns the number at collection",
    processing: "The carrier is still processing the data",
    checking: "Checking \u2026",
    check: "Check status",
    lastFailed: "The last submission failed:",
    wasCancelled: (n, d) => `Shipment ${n} was cancelled ${d}. You can create a new one.`,
    manualNumber: "Manually entered tracking number:",
    carrier: "Carrier",
    service: "Parcel type",
    upTo: "up to",
    weight: "Parcel weight (g)",
    parcels: "Number of parcels",
    tooHeavy: (label, max) => `${label} takes at most ${max} g \u2014 choose another type.`,
    codBox: "Cash on delivery",
    codAmount: "COD amount (\u20AC)",
    valueBox: "Declared value",
    value: "Value (\u20AC)",
    codReminder: "This order is paid on delivery \u2014 should COD be included?",
    pickupPoint: "Pickup point id",
    dims: "Dimensions (cm): length \xD7 width \xD7 height",
    note: "Note for the courier",
    addressee: "Addressee",
    customerChose: "The customer chose",
    phoneShort: "tel.",
    missing: "missing",
    name: "Name",
    name2: "Second line (company)",
    street: "Street and house number",
    postalCode: "Postal code",
    city: "City / post office",
    country: "Country",
    phone: "Phone (for notifications and the courier)",
    email: "E-mail",
    notify: "Let the carrier notify the customer by e-mail too",
    submitting: "Submitting to the carrier \u2026",
    create: "Create shipment and label",
    sameDay: "Submit the data on the day you hand the parcel to the carrier.",
    pickupTitle: "Pickup order",
    pickupDate: "Date",
    pickupFrom: "From",
    pickupTo: "To",
    pickupParcels: "Parcels",
    pickupNote: "Note",
    pickupSend: "Order pickup",
    pickupSending: "Ordering \u2026",
    pickupDone: (ref) => `The pickup is ordered (${ref}).`,
    close: "Close"
  }
};
var RULES = [
  [".wps", "--wps-bg:var(--theme-elevation-50);--wps-border:var(--theme-elevation-150);--wps-radius:4px;--wps-text:var(--theme-text);--wps-muted:var(--theme-elevation-600);--wps-accent:var(--theme-elevation-900);--wps-on-accent:var(--theme-elevation-0);--wps-danger:var(--theme-error-500,#c9302c);--wps-field-bg:var(--theme-input-bg,var(--theme-elevation-0));--wps-field-border:var(--theme-elevation-250);--wps-font:inherit;margin:0 0 28px;padding:18px 20px;border:1px solid var(--wps-border);border-radius:var(--wps-radius);background:var(--wps-bg);color:var(--wps-text);font-family:var(--wps-font);display:flex;flex-direction:column;gap:14px;font-size:14px"],
  [".wps h4", "margin:0;font-size:16px;font-weight:700"],
  [".wps-head", "display:flex;align-items:center;gap:12px;flex-wrap:wrap"],
  [".wps-head-links", "margin-left:auto;display:flex;gap:14px;flex-wrap:wrap"],
  [".wps-link", "color:inherit;text-decoration:underline;font-size:13px"],
  [".wps-badge", "padding:2px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--theme-warning-150,#fde9c0);color:var(--theme-warning-800,#7a4b00)"],
  [".wps-msg", "padding:10px 12px;border-radius:var(--wps-radius);border:1px solid var(--theme-elevation-200)"],
  [".wps-msg-ok", "border-color:var(--theme-success-400,#3fa873);background:var(--theme-success-100,#e3f6ec)"],
  [".wps-msg-err", "border-color:var(--theme-error-400,#d9534f);background:var(--theme-error-100,#fbe6e5)"],
  [".wps-msg-info", "border-color:var(--theme-warning-400,#e0a030);background:var(--theme-warning-100,#fdf3dc)"],
  [".wps-mut", "margin:0;color:var(--wps-muted);font-size:13px"],
  [".wps-warn", "color:var(--wps-danger)"],
  [".wps-parcel,.wps-form", "display:flex;flex-direction:column;gap:12px"],
  [".wps-tn", "display:flex;flex-direction:column;gap:2px"],
  [".wps-tn span", "font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--wps-muted)"],
  [".wps-tn strong", "font-size:22px;letter-spacing:.02em"],
  [".wps-tn small", "color:var(--wps-muted)"],
  [".wps-actions", "display:flex;align-items:center;gap:8px;flex-wrap:wrap"],
  [".wps-btn", "display:inline-flex;align-items:center;padding:8px 14px;border:1px solid var(--wps-field-border);border-radius:var(--wps-radius);background:var(--theme-elevation-0);color:var(--wps-text);font:inherit;font-weight:600;cursor:pointer;text-decoration:none;align-self:flex-start"],
  [".wps-btn:hover", "border-color:var(--theme-elevation-500)"],
  [".wps-btn:disabled", "opacity:.55;cursor:default"],
  [".wps-primary", "background:var(--wps-accent);border-color:var(--wps-accent);color:var(--wps-on-accent)"],
  [".wps-danger", "border-color:var(--wps-danger);color:var(--wps-danger)"],
  [".wps-mail", "display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--wps-border)"],
  [".wps-mail p", "margin:0"],
  [".wps-row", "display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end"],
  [".wps-row>label", "flex:1 1 180px"],
  [".wps-row>label.wps-narrow", "flex:0 1 110px"],
  [".wps label", "display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600"],
  [".wps label small", "font-weight:400;color:var(--wps-muted)"],
  [".wps label.wps-check", "flex-direction:row;align-items:center;gap:8px;font-weight:400;flex:0 1 auto"],
  [".wps input:not([type=checkbox]),.wps select", "padding:8px 10px;border:1px solid var(--wps-field-border);border-radius:var(--wps-radius);background:var(--wps-field-bg);color:var(--wps-text);font:inherit;font-weight:400;width:100%"],
  [".wps input[readonly]", "opacity:.7"],
  [".wps-services", "display:flex;flex-direction:column;gap:6px"],
  [".wps code", "font-size:12px;padding:1px 5px;border-radius:3px;background:var(--theme-elevation-100)"],
  [".wps-addr", "border:1px solid var(--wps-border);border-radius:var(--wps-radius);padding:10px 12px"],
  [".wps-addr summary", "cursor:pointer"],
  [".wps-addr[open] summary", "margin-bottom:12px"],
  [".wps-addr .wps-row", "margin-bottom:10px"],
  [".wps-pickup", "border:1px solid var(--wps-border);border-radius:var(--wps-radius);padding:10px 12px;display:flex;flex-direction:column;gap:10px"],
  [".wps-linkbtn", "background:none;border:0;padding:0;color:inherit;text-decoration:underline;font:inherit;font-size:13px;cursor:pointer"]
];
var CSS2 = RULES.map(([selector, rules]) => `${selector}{${rules}}`).join("\n");
function ShippingPanel({ className, styles } = {}) {
  const { id, collectionSlug } = useDocumentInfo();
  const { config } = useConfig3();
  const { i18n } = useTranslation3();
  const lang = String(i18n?.language ?? "sl").toLowerCase().startsWith("sl") ? "sl" : "en";
  const t = T[lang];
  const nf = lang === "sl" ? "sl-SI" : "en-GB";
  const eur = (n) => new Intl.NumberFormat(nf, { style: "currency", currency: "EUR" }).format(Number(n) || 0);
  const when = (d) => d ? new Date(d).toLocaleString(nf, { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "\u2014";
  const base = `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}/${collectionSlug}`;
  const api = `${base}/${id}/shipping`;
  const [data, setData] = useState3(null);
  const [loadError, setLoadError] = useState3("");
  const [busy, setBusy] = useState3("");
  const [msg, setMsg] = useState3(null);
  const [form, setForm] = useState3(null);
  const [codOn, setCodOn] = useState3(false);
  const [valueOn, setValueOn] = useState3(false);
  const [addrOpen, setAddrOpen] = useState3(false);
  const [printing, setPrinting] = useState3(false);
  const [pickup, setPickup] = useState3(null);
  const load = useCallback(async () => {
    if (!id || !collectionSlug) return;
    try {
      const r = await fetch(api, { credentials: "include" });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.error || r.statusText);
      setData(d);
      if (d.defaults) {
        const first = d.carriers.find((c) => c.id === d.carrier) ?? d.carriers[0];
        setForm({ ...d.defaults, carrier: first?.id, service: first?.service, dims: ["", "", ""] });
        setCodOn(Number(d.defaults.codAmount) > 0);
        setAddrOpen(!d.defaults.addressee.phone || !d.defaults.addressee.city);
        setValueOn(false);
      }
    } catch (e) {
      setLoadError(e.message);
    }
  }, [api, id, collectionSlug]);
  useEffect3(() => {
    void load();
  }, [load]);
  const act = async (key, url, init = {}, okText) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await fetch(url, { credentials: "include", ...init });
      const d = await r.json().catch(() => ({}));
      if (r.status === 202) {
        setMsg({ tone: "info", text: d.warning || t.stillProcessing });
        setTimeout(() => window.location.reload(), 1500);
        return;
      }
      if (!r.ok) throw new Error(d?.error || r.statusText);
      setMsg({ tone: d.warning ? "info" : "ok", text: d.warning || okText || t.done });
      setTimeout(() => window.location.reload(), d.warning ? 4e3 : 900);
    } catch (e) {
      setMsg({ tone: "err", text: e.message });
      void load();
    } finally {
      setBusy("");
    }
  };
  const openPdf = (blobUrl, printIt) => {
    if (!printIt) {
      window.open(blobUrl, "_blank");
      return;
    }
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0";
    frame.src = blobUrl;
    frame.onload = () => setTimeout(() => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(blobUrl, "_blank");
      }
      setTimeout(() => {
        frame.remove();
        URL.revokeObjectURL(blobUrl);
      }, 6e4);
    }, 400);
    document.body.appendChild(frame);
  };
  const printPdf = async (url) => {
    setPrinting(true);
    setMsg(null);
    try {
      const r = await fetch(url, { credentials: "include" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d?.error || r.statusText);
      }
      openPdf(URL.createObjectURL(await r.blob()), true);
    } catch (e) {
      setMsg({ tone: "err", text: `${t.printFailed} ${e.message}` });
    } finally {
      setPrinting(false);
    }
  };
  const sendPickup = async () => {
    setBusy("pickup");
    setMsg(null);
    try {
      const r = await fetch(`${base}/shipping/pickup`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pickup)
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d?.error || r.statusText);
      setMsg({ tone: "ok", text: t.pickupDone(d.ref ?? "") });
      setPickup(null);
      if (d.documentBase64) {
        const bytes = Uint8Array.from(atob(d.documentBase64), (c) => c.charCodeAt(0));
        openPdf(URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })), false);
      }
    } catch (e) {
      setMsg({ tone: "err", text: e.message });
    } finally {
      setBusy("");
    }
  };
  const carriers = data?.carriers ?? [];
  const current = useMemo(() => carriers.find((c) => c.id === form?.carrier) ?? carriers[0], [carriers, form?.carrier]);
  const chosen = useMemo(() => (current?.services ?? []).find((s) => s.id === form?.service), [current, form?.service]);
  if (!id) return null;
  const shell = (children) => /* @__PURE__ */ jsxs3("section", { className: className ? `wps ${className}` : "wps", children: [
    styles !== false && /* @__PURE__ */ jsx3("style", { children: CSS2 }),
    children
  ] });
  if (loadError) {
    return shell(
      /* @__PURE__ */ jsxs3("div", { className: "wps-msg wps-msg-err", children: [
        t.loadFailed,
        " ",
        loadError
      ] })
    );
  }
  if (!data) return shell(/* @__PURE__ */ jsx3("p", { className: "wps-mut", children: t.loading }));
  const state = data.state ?? {};
  const p = state.shipping ?? {};
  const hasParcel = Boolean(state.trackingNumber) && p.status === "ok";
  const shippedWith = carriers.find((c) => c.id === p.carrier);
  const shippedName = data.carrierNames?.[p.carrier] ?? "";
  const fmt = String(data.labelFormat || "a5");
  const recipient = data.defaults?.addressee?.email ?? "";
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const shownCarrier = hasParcel || p.status === "processing" ? shippedWith : current;
  const headBar = /* @__PURE__ */ jsxs3("div", { className: "wps-head", children: [
    /* @__PURE__ */ jsxs3("h4", { children: [
      t.title,
      (hasParcel || p.status === "processing") && shippedName ? ` \xB7 ${shippedName}` : carriers.length === 1 ? ` \xB7 ${carriers[0].name}` : ""
    ] }),
    shownCarrier?.test && /* @__PURE__ */ jsx3("span", { className: "wps-badge", children: t.testServer }),
    /* @__PURE__ */ jsxs3("span", { className: "wps-head-links", children: [
      data.canPreviewEmail && /* @__PURE__ */ jsx3("a", { className: "wps-link", href: `${api}/email-preview`, target: "_blank", rel: "noreferrer", children: t.emailPreview }),
      carriers.filter((c) => c.capabilities?.pickup).map((c) => /* @__PURE__ */ jsxs3(
        "button",
        {
          type: "button",
          className: "wps-linkbtn",
          onClick: () => setPickup({ carrier: c.id, name: c.name, date: today, from: "12:00", to: "16:00", parcels: 1, note: "" }),
          children: [
            t.orderPickup,
            carriers.length > 1 ? ` \xB7 ${c.name}` : ""
          ]
        },
        `p-${c.id}`
      )),
      carriers.filter((c) => c.capabilities?.manifest).map((c) => /* @__PURE__ */ jsxs3("a", { className: "wps-link", href: `${base}/shipping/manifest?carrier=${c.id}&date=${today}`, target: "_blank", rel: "noreferrer", children: [
        t.manifestToday,
        carriers.length > 1 ? ` \xB7 ${c.name}` : "",
        " \u2197"
      ] }, `m-${c.id}`))
    ] })
  ] });
  const head = /* @__PURE__ */ jsxs3(Fragment2, { children: [
    headBar,
    (data.problems ?? []).map((m) => /* @__PURE__ */ jsx3("p", { className: "wps-msg wps-warn", children: m }, m))
  ] });
  const note = msg && /* @__PURE__ */ jsx3("div", { className: `wps-msg wps-msg-${msg.tone}`, children: msg.text });
  const pickupForm = pickup && /* @__PURE__ */ jsxs3("div", { className: "wps-pickup", children: [
    /* @__PURE__ */ jsxs3("strong", { children: [
      t.pickupTitle,
      " \xB7 ",
      pickup.name
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "wps-row", children: [
      /* @__PURE__ */ jsxs3("label", { children: [
        t.pickupDate,
        /* @__PURE__ */ jsx3("input", { type: "date", value: pickup.date, onChange: (e) => setPickup({ ...pickup, date: e.target.value }) })
      ] }),
      /* @__PURE__ */ jsxs3("label", { className: "wps-narrow", children: [
        t.pickupFrom,
        /* @__PURE__ */ jsx3("input", { type: "time", value: pickup.from, onChange: (e) => setPickup({ ...pickup, from: e.target.value }) })
      ] }),
      /* @__PURE__ */ jsxs3("label", { className: "wps-narrow", children: [
        t.pickupTo,
        /* @__PURE__ */ jsx3("input", { type: "time", value: pickup.to, onChange: (e) => setPickup({ ...pickup, to: e.target.value }) })
      ] }),
      /* @__PURE__ */ jsxs3("label", { className: "wps-narrow", children: [
        t.pickupParcels,
        /* @__PURE__ */ jsx3("input", { type: "number", min: 1, value: pickup.parcels, onChange: (e) => setPickup({ ...pickup, parcels: Number(e.target.value) }) })
      ] }),
      /* @__PURE__ */ jsxs3("label", { children: [
        t.pickupNote,
        /* @__PURE__ */ jsx3("input", { value: pickup.note, onChange: (e) => setPickup({ ...pickup, note: e.target.value }) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs3("div", { className: "wps-actions", children: [
      /* @__PURE__ */ jsx3("button", { type: "button", className: "wps-btn wps-primary", disabled: !!busy, onClick: sendPickup, children: busy === "pickup" ? t.pickupSending : t.pickupSend }),
      /* @__PURE__ */ jsx3("button", { type: "button", className: "wps-btn", onClick: () => setPickup(null), children: t.close })
    ] })
  ] });
  if (!data.configured) {
    return shell(
      /* @__PURE__ */ jsxs3(Fragment2, { children: [
        head,
        /* @__PURE__ */ jsxs3("p", { className: "wps-mut", children: [
          t.notConfigured,
          " ",
          data.hasSettings ? t.notConfiguredSettings : t.notConfiguredEnv
        ] })
      ] })
    );
  }
  if (hasParcel) {
    const service = (shippedWith?.services ?? []).find((s) => s.id === String(p.service));
    return shell(
      /* @__PURE__ */ jsxs3(Fragment2, { children: [
        head,
        note,
        pickupForm,
        /* @__PURE__ */ jsxs3("div", { className: "wps-parcel", children: [
          /* @__PURE__ */ jsxs3("div", { className: "wps-tn", children: [
            /* @__PURE__ */ jsx3("span", { children: t.trackingNumber }),
            /* @__PURE__ */ jsx3("strong", { children: state.trackingNumber }),
            /* @__PURE__ */ jsxs3("small", { children: [
              service?.label ?? p.service,
              " \xB7 ",
              p.weightGrams,
              " g",
              Number(p.parcels) > 1 ? ` \xB7 ${p.parcels} ${t.parcelsN}` : "",
              p.codAmount > 0 ? ` \xB7 ${t.cod} ${eur(p.codAmount)}` : "",
              p.options ? ` \xB7 ${p.options}` : "",
              " \xB7 ",
              t.submitted,
              " ",
              when(p.submittedAt)
            ] })
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "wps-actions", children: [
            /* @__PURE__ */ jsx3("button", { type: "button", className: "wps-btn wps-primary", disabled: printing, onClick: () => printPdf(`${api}/label?format=${fmt}`), children: printing ? t.preparing : `${t.print} (${fmt === "a5x2" ? t.pair : fmt.toUpperCase()})` }),
            /* @__PURE__ */ jsx3("a", { className: "wps-btn", href: `${api}/label?format=a5`, target: "_blank", rel: "noreferrer", children: "PDF A5" }),
            /* @__PURE__ */ jsx3("a", { className: "wps-btn", href: `${api}/label?format=a5x2`, target: "_blank", rel: "noreferrer", children: t.pair }),
            /* @__PURE__ */ jsx3("a", { className: "wps-btn", href: `${api}/label?format=a6`, target: "_blank", rel: "noreferrer", children: "A6" }),
            /* @__PURE__ */ jsx3("a", { className: "wps-btn", href: `${api}/label?format=a4`, target: "_blank", rel: "noreferrer", children: t.sheet }),
            state.trackingUrl && /* @__PURE__ */ jsx3("a", { className: "wps-btn", href: state.trackingUrl, target: "_blank", rel: "noreferrer", children: t.track })
          ] }),
          data.canSendTracking && /* @__PURE__ */ jsxs3("div", { className: "wps-mail", children: [
            state.trackingEmailSentAt ? /* @__PURE__ */ jsxs3("p", { children: [
              t.sentOn,
              " ",
              when(state.trackingEmailSentAt),
              recipient ? ` ${t.to} ${recipient}` : "",
              "."
            ] }) : /* @__PURE__ */ jsx3("p", { className: "wps-mut", children: t.notSent }),
            /* @__PURE__ */ jsx3(
              "button",
              {
                type: "button",
                className: `wps-btn ${state.trackingEmailSentAt ? "" : "wps-primary"}`,
                disabled: !!busy,
                onClick: () => (!state.trackingEmailSentAt || window.confirm(t.resendConfirm)) && act("mail", `${api}/send-tracking`, { method: "POST" }, data.trackingSentMessage || t.mailSent),
                children: busy === "mail" ? t.sending : state.trackingEmailSentAt ? t.resend : t.send
              }
            ),
            data.trackingNote && /* @__PURE__ */ jsx3("p", { className: "wps-mut", children: data.trackingNote })
          ] }),
          (shippedWith?.capabilities?.status || p.deliveryState) && /* @__PURE__ */ jsxs3("div", { className: "wps-mail", children: [
            /* @__PURE__ */ jsxs3("p", { children: [
              t.delivery,
              ": ",
              /* @__PURE__ */ jsx3("strong", { children: p.deliveryState ? t.states[p.deliveryState] ?? p.deliveryState : t.deliveryNone }),
              p.deliveryStatus ? ` \u2014 ${p.deliveryStatus}` : "",
              p.deliveryCheckedAt ? ` (${t.checked} ${when(p.deliveryCheckedAt)})` : ""
            ] }),
            shippedWith?.capabilities?.status && /* @__PURE__ */ jsx3("button", { type: "button", className: "wps-btn", disabled: !!busy, onClick: () => act("status", `${api}/status`, { method: "POST" }, t.statusDone), children: busy === "status" ? t.refreshing : t.refreshStatus })
          ] }),
          data.canReturn && (p.returnRef || p.returnNumber) ? /* @__PURE__ */ jsxs3("div", { className: "wps-mail", children: [
            /* @__PURE__ */ jsxs3("p", { children: [
              t.returnTitle,
              ": ",
              /* @__PURE__ */ jsx3("strong", { children: p.returnNumber || t.returnNoNumber }),
              " \xB7 ",
              data.carrierNames?.[p.returnCarrier] ?? p.returnCarrier,
              " \xB7 ",
              t.returnKinds[p.returnKind] ?? p.returnKind,
              " \xB7 ",
              when(p.returnCreatedAt),
              p.returnEmailSentAt ? ` \xB7 ${t.returnSentOn} ${when(p.returnEmailSentAt)}` : ""
            ] }),
            p.returnKind === "label" && /* @__PURE__ */ jsxs3("div", { className: "wps-actions", children: [
              /* @__PURE__ */ jsx3("a", { className: "wps-btn", href: `${api}/return/label?format=${fmt}`, target: "_blank", rel: "noreferrer", children: t.returnPrint }),
              data.canMailReturn && recipient && /* @__PURE__ */ jsx3("button", { type: "button", className: "wps-btn", disabled: !!busy, onClick: () => act("returnMail", `${api}/return/send`, { method: "POST" }, t.returnSent), children: busy === "returnMail" ? t.sending : t.returnSend })
            ] })
          ] }) : data.canReturn && (shippedWith?.capabilities?.returns?.label || shippedWith?.capabilities?.returns?.pickup) ? /* @__PURE__ */ jsxs3("div", { className: "wps-mail", children: [
            /* @__PURE__ */ jsx3("p", { className: "wps-mut", children: t.returnTitle }),
            /* @__PURE__ */ jsxs3("div", { className: "wps-actions", children: [
              shippedWith.capabilities.returns.label && /* @__PURE__ */ jsx3(
                "button",
                {
                  type: "button",
                  className: "wps-btn",
                  disabled: !!busy,
                  onClick: () => window.confirm(t.returnLabelConfirm) && act("return", `${api}/return`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "label" }) }, t.returnDone),
                  children: busy === "return" ? t.returnCreating : t.returnLabel
                }
              ),
              shippedWith.capabilities.returns.pickup && /* @__PURE__ */ jsx3(
                "button",
                {
                  type: "button",
                  className: "wps-btn",
                  disabled: !!busy,
                  onClick: () => window.confirm(t.returnPickupConfirm) && act("return", `${api}/return`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "pickup" }) }, t.returnDone),
                  children: busy === "return" ? t.returnCreating : t.returnPickup
                }
              )
            ] })
          ] }) : null,
          /* @__PURE__ */ jsx3(
            "button",
            {
              type: "button",
              className: "wps-btn wps-danger",
              disabled: !!busy,
              onClick: () => window.confirm(t.cancelConfirm(state.trackingNumber)) && act("cancel", `${api}/cancel`, { method: "POST" }, t.cancelled),
              children: busy === "cancel" ? t.cancelling : t.cancel
            }
          )
        ] })
      ] })
    );
  }
  if (p.status === "processing") {
    return shell(
      /* @__PURE__ */ jsxs3(Fragment2, { children: [
        head,
        note,
        /* @__PURE__ */ jsxs3("div", { className: "wps-parcel", children: [
          /* @__PURE__ */ jsxs3("p", { className: "wps-mut", children: [
            t.processing,
            " (",
            t.submitted,
            " ",
            when(p.submittedAt),
            ")."
          ] }),
          /* @__PURE__ */ jsx3("button", { type: "button", className: "wps-btn wps-primary", disabled: !!busy, onClick: () => act("refresh", `${api}/refresh`, { method: "POST" }, t.gotNumber), children: busy === "refresh" ? t.checking : t.check })
        ] })
      ] })
    );
  }
  if (!form || !current) return shell(head);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setA = (k, v) => setForm((f) => ({ ...f, addressee: { ...f.addressee, [k]: v } }));
  const caps = current.capabilities ?? {};
  const domestic = String(form.addressee.country).toUpperCase() === String(current.homeCountry || "SI").toUpperCase();
  const services = current.services.filter((s) => s.domestic === void 0 || s.domestic === domestic);
  const options = current.options.filter((o) => !o.services || o.services.includes(String(form.service)));
  const codAllowed = caps.cod && chosen?.cod !== false;
  const toggleOption = (code) => setForm((f) => ({ ...f, options: f.options.includes(code) ? f.options.filter((c) => c !== code) : [...f.options, code] }));
  const pickCarrier = (cid) => {
    const c = carriers.find((x) => x.id === cid);
    setForm((f) => ({ ...f, carrier: cid, service: c?.service, options: [] }));
  };
  const create = () => act(
    "create",
    api,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        carrier: form.carrier,
        service: form.service,
        weightGrams: Number(form.weightGrams),
        parcels: caps.multiParcel ? Number(form.parcels) || 1 : 1,
        codAmount: codOn && codAllowed ? Number(form.codAmount) : 0,
        declaredValue: valueOn && caps.declaredValue ? Number(form.declaredValue) : 0,
        options: form.options.filter((c) => options.some((o) => o.code === c)),
        notifyEmail: form.notifyEmail,
        addressee: form.addressee,
        pickupPointId: chosen?.pickupPoint ? form.pickupPointId : void 0,
        dimensionsCm: chosen?.dimensions ? form.dims.map(Number) : void 0,
        note: form.note || void 0
      })
    },
    t.created
  );
  return shell(
    /* @__PURE__ */ jsxs3(Fragment2, { children: [
      head,
      note,
      pickupForm,
      /* @__PURE__ */ jsxs3("div", { className: "wps-form", children: [
        p.status === "error" && p.error && /* @__PURE__ */ jsxs3("div", { className: "wps-msg wps-msg-err", children: [
          t.lastFailed,
          " ",
          p.error
        ] }),
        p.status === "cancelled" && /* @__PURE__ */ jsx3("p", { className: "wps-mut", children: t.wasCancelled(p.cancelledNumber, when(p.cancelledAt)) }),
        state.trackingNumber && p.status !== "ok" && /* @__PURE__ */ jsxs3("p", { className: "wps-mut", children: [
          t.manualNumber,
          " ",
          state.trackingNumber
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "wps-row", children: [
          carriers.length > 1 && /* @__PURE__ */ jsxs3("label", { children: [
            t.carrier,
            /* @__PURE__ */ jsx3("select", { value: form.carrier, onChange: (e) => pickCarrier(e.target.value), children: carriers.map((c) => /* @__PURE__ */ jsx3("option", { value: c.id, children: c.name }, c.id)) })
          ] }),
          /* @__PURE__ */ jsxs3("label", { children: [
            t.service,
            /* @__PURE__ */ jsx3("select", { value: form.service, onChange: (e) => set("service", e.target.value), children: services.map((x) => /* @__PURE__ */ jsxs3("option", { value: x.id, children: [
              x.label,
              x.maxGrams ? ` (${t.upTo} ${(x.maxGrams / 1e3).toLocaleString(nf)} kg)` : ""
            ] }, x.id)) })
          ] }),
          /* @__PURE__ */ jsxs3("label", { children: [
            t.weight,
            /* @__PURE__ */ jsx3("input", { type: "number", min: 1, value: form.weightGrams, onChange: (e) => set("weightGrams", Number(e.target.value)) }),
            data.weightNote && /* @__PURE__ */ jsx3("small", { children: data.weightNote })
          ] }),
          caps.multiParcel && /* @__PURE__ */ jsxs3("label", { className: "wps-narrow", children: [
            t.parcels,
            /* @__PURE__ */ jsx3("input", { type: "number", min: 1, value: form.parcels, onChange: (e) => set("parcels", Number(e.target.value)) })
          ] })
        ] }),
        chosen?.maxGrams && form.weightGrams > chosen.maxGrams && /* @__PURE__ */ jsx3("div", { className: "wps-msg wps-msg-err", children: t.tooHeavy(chosen.label, chosen.maxGrams) }),
        (chosen?.pickupPoint || chosen?.dimensions) && /* @__PURE__ */ jsxs3("div", { className: "wps-row", children: [
          chosen?.pickupPoint && /* @__PURE__ */ jsxs3("label", { children: [
            t.pickupPoint,
            /* @__PURE__ */ jsx3("input", { value: form.pickupPointId, onChange: (e) => set("pickupPointId", e.target.value) })
          ] }),
          chosen?.dimensions && /* @__PURE__ */ jsxs3("label", { children: [
            t.dims,
            /* @__PURE__ */ jsx3("span", { className: "wps-row", children: [0, 1, 2].map((i) => /* @__PURE__ */ jsx3(
              "input",
              {
                type: "number",
                min: 1,
                value: form.dims[i],
                onChange: (e) => setForm((f) => ({ ...f, dims: f.dims.map((d, j) => j === i ? e.target.value : d) }))
              },
              i
            )) })
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "wps-row", children: [
          caps.cod && /* @__PURE__ */ jsxs3("label", { className: "wps-check", children: [
            /* @__PURE__ */ jsx3("input", { type: "checkbox", checked: codOn && codAllowed, disabled: !codAllowed, onChange: (e) => setCodOn(e.target.checked) }),
            t.codBox
          ] }),
          codOn && codAllowed && /* @__PURE__ */ jsxs3("label", { children: [
            t.codAmount,
            /* @__PURE__ */ jsx3("input", { type: "number", step: "0.01", min: 0, value: form.codAmount, onChange: (e) => set("codAmount", e.target.value) })
          ] }),
          caps.declaredValue && /* @__PURE__ */ jsxs3("label", { className: "wps-check", children: [
            /* @__PURE__ */ jsx3("input", { type: "checkbox", checked: valueOn, onChange: (e) => setValueOn(e.target.checked) }),
            t.valueBox
          ] }),
          valueOn && caps.declaredValue && /* @__PURE__ */ jsxs3("label", { children: [
            t.value,
            /* @__PURE__ */ jsx3("input", { type: "number", step: "0.01", min: 0, value: form.declaredValue, onChange: (e) => set("declaredValue", e.target.value) })
          ] })
        ] }),
        data.payOnDelivery && codAllowed && !codOn && /* @__PURE__ */ jsx3("div", { className: "wps-msg wps-msg-info", children: t.codReminder }),
        options.length > 0 && /* @__PURE__ */ jsx3("div", { className: "wps-services", children: options.map((s) => /* @__PURE__ */ jsxs3("label", { className: "wps-check", children: [
          /* @__PURE__ */ jsx3("input", { type: "checkbox", checked: form.options.includes(s.code), onChange: () => toggleOption(s.code) }),
          s.label,
          " ",
          /* @__PURE__ */ jsx3("code", { children: s.code })
        ] }, s.code)) }),
        data.chosenDelivery && /* @__PURE__ */ jsxs3("p", { className: "wps-mut wps-chosen", children: [
          t.customerChose,
          ": ",
          /* @__PURE__ */ jsx3("b", { children: data.chosenDelivery.label }),
          data.chosenDelivery.pickupPointName ? ` \u2014 ${[data.chosenDelivery.pickupPointName, data.chosenDelivery.pickupPointAddress].filter(Boolean).join(", ")}` : ""
        ] }),
        /* @__PURE__ */ jsxs3("details", { className: "wps-addr", open: addrOpen, onToggle: (e) => setAddrOpen(e.target.open), children: [
          /* @__PURE__ */ jsxs3("summary", { children: [
            t.addressee,
            ": ",
            form.addressee.name,
            ", ",
            form.addressee.street,
            ", ",
            form.addressee.postalCode,
            " ",
            form.addressee.city,
            " \xB7 ",
            t.phoneShort,
            " ",
            form.addressee.phone || /* @__PURE__ */ jsx3("b", { className: "wps-warn", children: t.missing })
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "wps-row", children: [
            /* @__PURE__ */ jsxs3("label", { children: [
              t.name,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.name, onChange: (e) => setA("name", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs3("label", { children: [
              t.name2,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.name2, onChange: (e) => setA("name2", e.target.value) })
            ] })
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "wps-row", children: [
            /* @__PURE__ */ jsxs3("label", { children: [
              t.street,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.street, onChange: (e) => setA("street", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs3("label", { className: "wps-narrow", children: [
              t.postalCode,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.postalCode, onChange: (e) => setA("postalCode", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs3("label", { children: [
              t.city,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.city, onChange: (e) => setA("city", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs3("label", { className: "wps-narrow", children: [
              t.country,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.country, readOnly: true })
            ] })
          ] }),
          /* @__PURE__ */ jsxs3("div", { className: "wps-row", children: [
            /* @__PURE__ */ jsxs3("label", { children: [
              t.phone,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.phone, onChange: (e) => setA("phone", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs3("label", { children: [
              t.email,
              /* @__PURE__ */ jsx3("input", { value: form.addressee.email, onChange: (e) => setA("email", e.target.value) })
            ] })
          ] }),
          /* @__PURE__ */ jsxs3("label", { children: [
            t.note,
            /* @__PURE__ */ jsx3("input", { value: form.note, onChange: (e) => set("note", e.target.value) })
          ] })
        ] }),
        /* @__PURE__ */ jsxs3("label", { className: "wps-check", children: [
          /* @__PURE__ */ jsx3("input", { type: "checkbox", checked: form.notifyEmail, onChange: (e) => set("notifyEmail", e.target.checked) }),
          t.notify
        ] }),
        /* @__PURE__ */ jsxs3("div", { className: "wps-actions", children: [
          /* @__PURE__ */ jsx3("button", { type: "button", className: "wps-btn wps-primary", disabled: !!busy, onClick: create, children: busy === "create" ? t.submitting : t.create }),
          /* @__PURE__ */ jsx3("span", { className: "wps-mut", children: t.sameDay })
        ] })
      ] })
    ] })
  );
}
var client_default = ShippingPanel;
export {
  AddressSearch,
  BulkShipping,
  CarrierSwitches,
  CarrierTools,
  ColorField,
  EmailPreview,
  EmailTemplateNotice,
  LabelHelp,
  SettingSelect,
  SharedSender,
  ShippingPanel,
  client_default as default
};
