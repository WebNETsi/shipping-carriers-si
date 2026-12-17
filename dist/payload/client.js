'use client';
"use client";

// src/payload/client.tsx
import { useCallback, useEffect as useEffect2, useMemo, useState as useState2 } from "react";
import { useConfig as useConfig2, useDocumentInfo, useTranslation as useTranslation2 } from "@payloadcms/ui";

// src/payload/settingsFields.tsx
import { useEffect, useId, useRef, useState } from "react";
import { SelectInput, useConfig, useField, useForm, useFormFields, useTranslation } from "@payloadcms/ui";
import { jsx, jsxs } from "react/jsx-runtime";
var pickLabel = (l, lang) => l && typeof l === "object" ? l[lang] ?? l.en ?? Object.values(l)[0] ?? "" : l ?? "";
function SettingSelect(props) {
  const { field, options = [], multiple = false, placeholder, readOnly } = props;
  const path = props.path ?? field?.name;
  const { value, setValue, showError } = useField({ path });
  const { i18n } = useTranslation();
  const lang = String(i18n?.language ?? "sl");
  const list = options.map((o) => ({ label: pickLabel(o.label, lang), value: o.value }));
  const stored = multiple ? String(value ?? "").split(/[\s,;]+/).filter(Boolean) : value ? [String(value)] : [];
  for (const v of stored) if (!list.some((o) => o.value === v)) list.push({ label: v, value: v });
  return /* @__PURE__ */ jsx(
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
      placeholder: pickLabel(placeholder, lang) || void 0,
      style: field?.admin?.width ? { "--field-width": field.admin.width } : void 0,
      value: multiple ? stored : stored[0] ?? "",
      onChange: (sel) => setValue(multiple ? Array.isArray(sel) ? sel.map((s) => s.value).join(", ") : "" : sel?.value ?? "")
    }
  );
}
var TEXT = {
  sl: { label: "Poi\u0161\u010Di naslov", placeholder: "Za\u010Dnite pisati: ulica in hi\u0161na \u0161tevilka, kraj \u2026", none: "Ni zadetkov. Vpi\u0161ite naslov ro\u010Dno v polja spodaj.", failed: "Iskanje trenutno ni mogo\u010De. Vpi\u0161ite naslov ro\u010Dno.", source: "Vir: Geodetska uprava RS, Register naslovov" },
  en: { label: "Find address", placeholder: "Start typing: street and house number, town \u2026", none: "Nothing found. Enter the address by hand in the fields below.", failed: "Search is unavailable right now. Enter the address by hand.", source: "Source: Surveying and Mapping Authority of Slovenia, Register of Addresses" }
};
function AddressSearch(props) {
  const { targets = {}, field } = props;
  const { config } = useConfig();
  const { i18n } = useTranslation();
  const { dispatchFields, setModified } = useForm();
  const t = TEXT[String(i18n?.language ?? "sl")] ?? TEXT.en;
  const [q, setQ] = useState("");
  const [hits, setHits] = useState(null);
  const [state, setState] = useState("idle");
  const [active, setActive] = useState(-1);
  const ctrl = useRef(null);
  const id = useId();
  const own = String(props.path ?? field?.name ?? "");
  const base = own.includes(".") ? own.slice(0, own.lastIndexOf(".") + 1) : "";
  const api = `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}`;
  useEffect(() => {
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
  return /* @__PURE__ */ jsxs("div", { className: "field-type text wps-address-search", style: { position: "relative", marginBottom: "var(--base)" }, children: [
    /* @__PURE__ */ jsx("label", { className: "field-label", htmlFor: id, children: pickLabel(props.label, String(i18n?.language ?? "sl")) || t.label }),
    /* @__PURE__ */ jsx(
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
    hits && hits.length > 0 && /* @__PURE__ */ jsx("ul", { id: `${id}-list`, role: "listbox", style: { listStyle: "none", margin: "4px 0 0", padding: 4, position: "absolute", zIndex: 20, left: 0, right: 0, background: "var(--theme-elevation-0)", border: "1px solid var(--theme-elevation-150)", borderRadius: 4, boxShadow: "0 6px 20px rgba(0,0,0,.12)" }, children: hits.map((h, i) => /* @__PURE__ */ jsx("li", { role: "option", "aria-selected": i === active, children: /* @__PURE__ */ jsx(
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
    /* @__PURE__ */ jsx("div", { className: "field-description", "aria-live": "polite", style: { marginTop: 6 }, children: state === "failed" ? t.failed : hits && hits.length === 0 ? t.none : t.source })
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
    frame: "Predogled e-po\u0161te"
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
    frame: "E-mail preview"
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
@media (min-width:1280px){
  .render-fields:has(> .wps-email-preview){display:grid;grid-template-columns:minmax(0,1fr) minmax(400px,44%);column-gap:calc(var(--base)*1.2);align-items:start}
  .render-fields:has(> .wps-email-preview) > *{grid-column:1;min-width:0}
  .render-fields:has(> .wps-email-preview) > .wps-email-preview{grid-column:2;grid-row:1 / span 40;position:sticky;top:calc(var(--doc-controls-height,0px) + var(--app-header-height,0px) + 16px);margin-bottom:0}
}
@media (prefers-reduced-motion:reduce){.wps-ep-stage{transition:none}}
`;
function EmailPreview(props) {
  const group = props.group ?? "email";
  const { config } = useConfig();
  const { i18n } = useTranslation();
  const t = String(i18n?.language ?? "sl").startsWith("sl") ? PREVIEW_TEXT.sl : PREVIEW_TEXT.en;
  const api = `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}`;
  const id = useId();
  const snapshot = useFormFields(([fields]) => {
    const out = {};
    const prefix = `${group}.`;
    for (const path of Object.keys(fields ?? {})) if (path.startsWith(prefix) && !path.slice(prefix.length).includes(".")) out[path.slice(prefix.length)] = fields[path]?.value ?? null;
    return JSON.stringify(out);
  });
  const [locale, setLocale] = useState("");
  const [phone, setPhone] = useState(false);
  const [data, setData] = useState(null);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");
  const [height, setHeight] = useState(520);
  const ctrl = useRef(null);
  const frame = useRef(null);
  const first = useRef(true);
  useEffect(() => {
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
  useEffect(() => () => ctrl.current?.abort(), []);
  const fit = () => {
    try {
      const doc = frame.current?.contentDocument;
      if (doc?.documentElement) setHeight(Math.min(1400, Math.max(320, doc.documentElement.scrollHeight)));
    } catch {
    }
  };
  useEffect(() => {
    const again = setTimeout(fit, 400);
    return () => clearTimeout(again);
  }, [data?.html, phone]);
  const shown = locale || data?.locale || "sl";
  return /* @__PURE__ */ jsxs("div", { className: "wps-email-preview", children: [
    /* @__PURE__ */ jsx("style", { children: PREVIEW_CSS }),
    /* @__PURE__ */ jsxs("section", { className: "wps-ep-box", "aria-labelledby": `${id}-title`, children: [
      /* @__PURE__ */ jsxs("div", { className: "wps-ep-bar", children: [
        /* @__PURE__ */ jsxs("strong", { id: `${id}-title`, children: [
          t.title,
          data?.customTemplate ? /* @__PURE__ */ jsx("span", { className: "wps-ep-badge", children: t.customBadge }) : null
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "wps-ep-tools", children: [
          /* @__PURE__ */ jsx("select", { "aria-label": t.language, value: shown, onChange: (e) => setLocale(e.target.value), children: PREVIEW_LOCALES.concat(PREVIEW_LOCALES.includes(shown) ? [] : [shown]).map((l) => /* @__PURE__ */ jsx("option", { value: l, children: l.toUpperCase() }, l)) }),
          /* @__PURE__ */ jsxs("span", { className: "wps-ep-seg", children: [
            /* @__PURE__ */ jsx("button", { type: "button", "aria-pressed": !phone, onClick: () => setPhone(false), children: t.desktop }),
            /* @__PURE__ */ jsx("button", { type: "button", "aria-pressed": phone, onClick: () => setPhone(true), children: t.phone })
          ] })
        ] })
      ] }),
      data && /* @__PURE__ */ jsxs("div", { className: "wps-ep-head", children: [
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsxs("span", { children: [
            t.subject,
            ":"
          ] }),
          data.subject
        ] }),
        data.from ? /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsxs("span", { children: [
            t.from,
            ":"
          ] }),
          data.from
        ] }) : null
      ] }),
      /* @__PURE__ */ jsx("div", { className: "wps-ep-stage", "data-busy": state === "loading" && Boolean(data), "aria-busy": state === "loading", children: data ? /* @__PURE__ */ jsx(
        "iframe",
        {
          ref: frame,
          title: t.frame,
          sandbox: "allow-same-origin",
          srcDoc: data.html,
          onLoad: fit,
          style: { height, maxWidth: phone ? 390 : void 0 }
        }
      ) : /* @__PURE__ */ jsx("div", { style: { padding: "48px 0", fontSize: 13, color: "var(--theme-elevation-500)" }, children: state === "failed" ? "" : t.loading }) }),
      state === "failed" && /* @__PURE__ */ jsxs("div", { className: "wps-ep-note", "data-kind": "error", role: "alert", children: [
        t.failed,
        ": ",
        error
      ] }),
      /* @__PURE__ */ jsx("div", { className: "wps-ep-note", "aria-live": "polite", children: data ? data.sample ? t.sample : t.order(`#${data.orderNumber ?? ""}`) : t.hint })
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
  const { i18n } = useTranslation();
  const lang = String(i18n?.language ?? "sl").startsWith("sl") ? "sl" : "en";
  const t = NOTICE_TEXT[lang][props.kind === "sending" ? "sending" : "template"];
  return /* @__PURE__ */ jsxs(
    "div",
    {
      className: "wps-email-notice",
      role: "note",
      style: { display: "flex", gap: 12, alignItems: "flex-start", marginBottom: "var(--base)", padding: "14px 16px", borderRadius: 6, border: "1px solid var(--theme-warning-250, #f1d58a)", borderLeft: "4px solid var(--theme-warning-500, #d9a400)", background: "var(--theme-warning-100, #fff7e0)", color: "var(--theme-warning-850, #5a4100)", fontSize: 13.5, lineHeight: 1.5 },
      children: [
        /* @__PURE__ */ jsxs("svg", { "aria-hidden": "true", width: "20", height: "20", viewBox: "0 0 20 20", style: { flex: "none", marginTop: 1 }, children: [
          /* @__PURE__ */ jsx("path", { d: "M10 2.5 18.5 17h-17L10 2.5Z", fill: "none", stroke: "currentColor", strokeWidth: "1.6", strokeLinejoin: "round" }),
          /* @__PURE__ */ jsx("path", { d: "M10 8v4.2", stroke: "currentColor", strokeWidth: "1.6", strokeLinecap: "round" }),
          /* @__PURE__ */ jsx("circle", { cx: "10", cy: "14.6", r: "1", fill: "currentColor" })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("strong", { style: { display: "block", fontSize: 14.5, marginBottom: 4 }, children: t.title }),
          /* @__PURE__ */ jsx("div", { children: t.body }),
          t.applies ? /* @__PURE__ */ jsx("div", { style: { marginTop: 6, fontWeight: 600 }, children: t.applies }) : null,
          /* @__PURE__ */ jsx("div", { style: { marginTop: 6 }, children: t.end })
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
.wps-carriers small{display:block;font-weight:400;font-size:12px;color:var(--theme-elevation-500)}
@media (prefers-reduced-motion:reduce){.wps-carriers .wps-sw,.wps-carriers .wps-sw::after{transition:none}}
`;
var TAB_BUTTONS = ".wps-carriers ~ .tabs-field > .tabs-field__tabs-wrap > .tabs-field__tabs > .tabs-field__tab-button";
function CarrierSwitch({ id, name, checked, lang }) {
  const { setValue } = useField({ path: `${id}.enabled` });
  return /* @__PURE__ */ jsx("li", { children: /* @__PURE__ */ jsxs("label", { "data-on": checked, children: [
    /* @__PURE__ */ jsx("input", { type: "checkbox", role: "switch", checked, onChange: (e) => setValue(e.target.checked) }),
    /* @__PURE__ */ jsx("span", { className: "wps-sw", "aria-hidden": "true" }),
    /* @__PURE__ */ jsxs("span", { children: [
      name,
      /* @__PURE__ */ jsx("small", { children: checked ? lang === "sl" ? "Vklopljen" : "On" : lang === "sl" ? "Izklopljen" : "Off" })
    ] })
  ] }) });
}
function CarrierSwitches(props) {
  const { i18n } = useTranslation();
  const lang = String(i18n?.language ?? "sl").startsWith("sl") ? "sl" : "en";
  const id = useId();
  const root = useRef(null);
  const carriers = props.carriers ?? [];
  const state = useFormFields(([fields]) => carriers.map((c) => (fields?.[`${c.id}.enabled`]?.value ?? c.on) !== false ? "1" : "0").join(""));
  const off = carriers.filter((c, i) => state[i] === "0" && c.tab);
  useEffect(() => {
    const buttons = root.current?.parentElement?.querySelectorAll(TAB_BUTTONS);
    if (!buttons?.length) return;
    if (off.some((c) => buttons[c.tab - 1]?.classList.contains("tabs-field__tab-button--active"))) buttons[0].click();
  }, [state]);
  return /* @__PURE__ */ jsxs("div", { className: "wps-carriers", role: "group", "aria-labelledby": `${id}-t`, ref: root, children: [
    /* @__PURE__ */ jsx("style", { children: SWITCH_CSS + off.map((c) => `${TAB_BUTTONS}:nth-child(${c.tab}){display:none}`).join("") }),
    /* @__PURE__ */ jsx("div", { className: "field-label", id: `${id}-t`, children: lang === "sl" ? "Prevozniki" : "Carriers" }),
    /* @__PURE__ */ jsx("ul", { children: carriers.map((c, i) => /* @__PURE__ */ jsx(CarrierSwitch, { id: c.id, name: c.name, checked: state[i] === "1", lang }, c.id)) }),
    /* @__PURE__ */ jsx("div", { className: "field-description", style: { marginTop: 8 }, children: lang === "sl" ? "Vklopljen prevoznik ima spodaj svoj zavihek, kjer vpi\u0161ete njegove podatke. Na naro\u010Dilih je na voljo, ko so podatki vpisani. Sprememba velja po shranjevanju." : "A carrier that is on has its own tab below for its details. It is offered on orders once those are entered. The change applies after saving." })
  ] });
}

// src/payload/client.tsx
import { Fragment, jsx as jsx2, jsxs as jsxs2 } from "react/jsx-runtime";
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
var CSS = RULES.map(([selector, rules]) => `${selector}{${rules}}`).join("\n");
function ShippingPanel({ className, styles } = {}) {
  const { id, collectionSlug } = useDocumentInfo();
  const { config } = useConfig2();
  const { i18n } = useTranslation2();
  const lang = String(i18n?.language ?? "sl").toLowerCase().startsWith("sl") ? "sl" : "en";
  const t = T[lang];
  const nf = lang === "sl" ? "sl-SI" : "en-GB";
  const eur = (n) => new Intl.NumberFormat(nf, { style: "currency", currency: "EUR" }).format(Number(n) || 0);
  const when = (d) => d ? new Date(d).toLocaleString(nf, { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "\u2014";
  const base = `${config?.serverURL ?? ""}${config?.routes?.api ?? "/api"}/${collectionSlug}`;
  const api = `${base}/${id}/shipping`;
  const [data, setData] = useState2(null);
  const [loadError, setLoadError] = useState2("");
  const [busy, setBusy] = useState2("");
  const [msg, setMsg] = useState2(null);
  const [form, setForm] = useState2(null);
  const [codOn, setCodOn] = useState2(false);
  const [valueOn, setValueOn] = useState2(false);
  const [addrOpen, setAddrOpen] = useState2(false);
  const [printing, setPrinting] = useState2(false);
  const [pickup, setPickup] = useState2(null);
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
  useEffect2(() => {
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
  const shell = (children) => /* @__PURE__ */ jsxs2("section", { className: className ? `wps ${className}` : "wps", children: [
    styles !== false && /* @__PURE__ */ jsx2("style", { children: CSS }),
    children
  ] });
  if (loadError) {
    return shell(
      /* @__PURE__ */ jsxs2("div", { className: "wps-msg wps-msg-err", children: [
        t.loadFailed,
        " ",
        loadError
      ] })
    );
  }
  if (!data) return shell(/* @__PURE__ */ jsx2("p", { className: "wps-mut", children: t.loading }));
  const state = data.state ?? {};
  const p = state.shipping ?? {};
  const hasParcel = Boolean(state.trackingNumber) && p.status === "ok";
  const shippedWith = carriers.find((c) => c.id === p.carrier);
  const shippedName = data.carrierNames?.[p.carrier] ?? "";
  const fmt = String(data.labelFormat || "a5");
  const recipient = data.defaults?.addressee?.email ?? "";
  const today = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
  const shownCarrier = hasParcel || p.status === "processing" ? shippedWith : current;
  const headBar = /* @__PURE__ */ jsxs2("div", { className: "wps-head", children: [
    /* @__PURE__ */ jsxs2("h4", { children: [
      t.title,
      (hasParcel || p.status === "processing") && shippedName ? ` \xB7 ${shippedName}` : carriers.length === 1 ? ` \xB7 ${carriers[0].name}` : ""
    ] }),
    shownCarrier?.test && /* @__PURE__ */ jsx2("span", { className: "wps-badge", children: t.testServer }),
    /* @__PURE__ */ jsxs2("span", { className: "wps-head-links", children: [
      data.canPreviewEmail && /* @__PURE__ */ jsx2("a", { className: "wps-link", href: `${api}/email-preview`, target: "_blank", rel: "noreferrer", children: t.emailPreview }),
      carriers.filter((c) => c.capabilities?.pickup).map((c) => /* @__PURE__ */ jsxs2(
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
      carriers.filter((c) => c.capabilities?.manifest).map((c) => /* @__PURE__ */ jsxs2("a", { className: "wps-link", href: `${base}/shipping/manifest?carrier=${c.id}&date=${today}`, target: "_blank", rel: "noreferrer", children: [
        t.manifestToday,
        carriers.length > 1 ? ` \xB7 ${c.name}` : "",
        " \u2197"
      ] }, `m-${c.id}`))
    ] })
  ] });
  const head = /* @__PURE__ */ jsxs2(Fragment, { children: [
    headBar,
    (data.problems ?? []).map((m) => /* @__PURE__ */ jsx2("p", { className: "wps-msg wps-warn", children: m }, m))
  ] });
  const note = msg && /* @__PURE__ */ jsx2("div", { className: `wps-msg wps-msg-${msg.tone}`, children: msg.text });
  const pickupForm = pickup && /* @__PURE__ */ jsxs2("div", { className: "wps-pickup", children: [
    /* @__PURE__ */ jsxs2("strong", { children: [
      t.pickupTitle,
      " \xB7 ",
      pickup.name
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "wps-row", children: [
      /* @__PURE__ */ jsxs2("label", { children: [
        t.pickupDate,
        /* @__PURE__ */ jsx2("input", { type: "date", value: pickup.date, onChange: (e) => setPickup({ ...pickup, date: e.target.value }) })
      ] }),
      /* @__PURE__ */ jsxs2("label", { className: "wps-narrow", children: [
        t.pickupFrom,
        /* @__PURE__ */ jsx2("input", { type: "time", value: pickup.from, onChange: (e) => setPickup({ ...pickup, from: e.target.value }) })
      ] }),
      /* @__PURE__ */ jsxs2("label", { className: "wps-narrow", children: [
        t.pickupTo,
        /* @__PURE__ */ jsx2("input", { type: "time", value: pickup.to, onChange: (e) => setPickup({ ...pickup, to: e.target.value }) })
      ] }),
      /* @__PURE__ */ jsxs2("label", { className: "wps-narrow", children: [
        t.pickupParcels,
        /* @__PURE__ */ jsx2("input", { type: "number", min: 1, value: pickup.parcels, onChange: (e) => setPickup({ ...pickup, parcels: Number(e.target.value) }) })
      ] }),
      /* @__PURE__ */ jsxs2("label", { children: [
        t.pickupNote,
        /* @__PURE__ */ jsx2("input", { value: pickup.note, onChange: (e) => setPickup({ ...pickup, note: e.target.value }) })
      ] })
    ] }),
    /* @__PURE__ */ jsxs2("div", { className: "wps-actions", children: [
      /* @__PURE__ */ jsx2("button", { type: "button", className: "wps-btn wps-primary", disabled: !!busy, onClick: sendPickup, children: busy === "pickup" ? t.pickupSending : t.pickupSend }),
      /* @__PURE__ */ jsx2("button", { type: "button", className: "wps-btn", onClick: () => setPickup(null), children: t.close })
    ] })
  ] });
  if (!data.configured) {
    return shell(
      /* @__PURE__ */ jsxs2(Fragment, { children: [
        head,
        /* @__PURE__ */ jsxs2("p", { className: "wps-mut", children: [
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
      /* @__PURE__ */ jsxs2(Fragment, { children: [
        head,
        note,
        pickupForm,
        /* @__PURE__ */ jsxs2("div", { className: "wps-parcel", children: [
          /* @__PURE__ */ jsxs2("div", { className: "wps-tn", children: [
            /* @__PURE__ */ jsx2("span", { children: t.trackingNumber }),
            /* @__PURE__ */ jsx2("strong", { children: state.trackingNumber }),
            /* @__PURE__ */ jsxs2("small", { children: [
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
          /* @__PURE__ */ jsxs2("div", { className: "wps-actions", children: [
            /* @__PURE__ */ jsx2("button", { type: "button", className: "wps-btn wps-primary", disabled: printing, onClick: () => printPdf(`${api}/label?format=${fmt}`), children: printing ? t.preparing : `${t.print} (${fmt.toUpperCase()})` }),
            /* @__PURE__ */ jsx2("a", { className: "wps-btn", href: `${api}/label?format=a5`, target: "_blank", rel: "noreferrer", children: "PDF A5" }),
            /* @__PURE__ */ jsx2("a", { className: "wps-btn", href: `${api}/label?format=a6`, target: "_blank", rel: "noreferrer", children: "A6" }),
            /* @__PURE__ */ jsx2("a", { className: "wps-btn", href: `${api}/label?format=a4`, target: "_blank", rel: "noreferrer", children: t.sheet }),
            state.trackingUrl && /* @__PURE__ */ jsx2("a", { className: "wps-btn", href: state.trackingUrl, target: "_blank", rel: "noreferrer", children: t.track })
          ] }),
          data.canSendTracking && /* @__PURE__ */ jsxs2("div", { className: "wps-mail", children: [
            state.trackingEmailSentAt ? /* @__PURE__ */ jsxs2("p", { children: [
              t.sentOn,
              " ",
              when(state.trackingEmailSentAt),
              recipient ? ` ${t.to} ${recipient}` : "",
              "."
            ] }) : /* @__PURE__ */ jsx2("p", { className: "wps-mut", children: t.notSent }),
            /* @__PURE__ */ jsx2(
              "button",
              {
                type: "button",
                className: `wps-btn ${state.trackingEmailSentAt ? "" : "wps-primary"}`,
                disabled: !!busy,
                onClick: () => (!state.trackingEmailSentAt || window.confirm(t.resendConfirm)) && act("mail", `${api}/send-tracking`, { method: "POST" }, data.trackingSentMessage || t.mailSent),
                children: busy === "mail" ? t.sending : state.trackingEmailSentAt ? t.resend : t.send
              }
            ),
            data.trackingNote && /* @__PURE__ */ jsx2("p", { className: "wps-mut", children: data.trackingNote })
          ] }),
          /* @__PURE__ */ jsx2(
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
      /* @__PURE__ */ jsxs2(Fragment, { children: [
        head,
        note,
        /* @__PURE__ */ jsxs2("div", { className: "wps-parcel", children: [
          /* @__PURE__ */ jsxs2("p", { className: "wps-mut", children: [
            t.processing,
            " (",
            t.submitted,
            " ",
            when(p.submittedAt),
            ")."
          ] }),
          /* @__PURE__ */ jsx2("button", { type: "button", className: "wps-btn wps-primary", disabled: !!busy, onClick: () => act("refresh", `${api}/refresh`, { method: "POST" }, t.gotNumber), children: busy === "refresh" ? t.checking : t.check })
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
    /* @__PURE__ */ jsxs2(Fragment, { children: [
      head,
      note,
      pickupForm,
      /* @__PURE__ */ jsxs2("div", { className: "wps-form", children: [
        p.status === "error" && p.error && /* @__PURE__ */ jsxs2("div", { className: "wps-msg wps-msg-err", children: [
          t.lastFailed,
          " ",
          p.error
        ] }),
        p.status === "cancelled" && /* @__PURE__ */ jsx2("p", { className: "wps-mut", children: t.wasCancelled(p.cancelledNumber, when(p.cancelledAt)) }),
        state.trackingNumber && p.status !== "ok" && /* @__PURE__ */ jsxs2("p", { className: "wps-mut", children: [
          t.manualNumber,
          " ",
          state.trackingNumber
        ] }),
        /* @__PURE__ */ jsxs2("div", { className: "wps-row", children: [
          carriers.length > 1 && /* @__PURE__ */ jsxs2("label", { children: [
            t.carrier,
            /* @__PURE__ */ jsx2("select", { value: form.carrier, onChange: (e) => pickCarrier(e.target.value), children: carriers.map((c) => /* @__PURE__ */ jsx2("option", { value: c.id, children: c.name }, c.id)) })
          ] }),
          /* @__PURE__ */ jsxs2("label", { children: [
            t.service,
            /* @__PURE__ */ jsx2("select", { value: form.service, onChange: (e) => set("service", e.target.value), children: services.map((x) => /* @__PURE__ */ jsxs2("option", { value: x.id, children: [
              x.label,
              x.maxGrams ? ` (${t.upTo} ${(x.maxGrams / 1e3).toLocaleString(nf)} kg)` : ""
            ] }, x.id)) })
          ] }),
          /* @__PURE__ */ jsxs2("label", { children: [
            t.weight,
            /* @__PURE__ */ jsx2("input", { type: "number", min: 1, value: form.weightGrams, onChange: (e) => set("weightGrams", Number(e.target.value)) }),
            data.weightNote && /* @__PURE__ */ jsx2("small", { children: data.weightNote })
          ] }),
          caps.multiParcel && /* @__PURE__ */ jsxs2("label", { className: "wps-narrow", children: [
            t.parcels,
            /* @__PURE__ */ jsx2("input", { type: "number", min: 1, value: form.parcels, onChange: (e) => set("parcels", Number(e.target.value)) })
          ] })
        ] }),
        chosen?.maxGrams && form.weightGrams > chosen.maxGrams && /* @__PURE__ */ jsx2("div", { className: "wps-msg wps-msg-err", children: t.tooHeavy(chosen.label, chosen.maxGrams) }),
        (chosen?.pickupPoint || chosen?.dimensions) && /* @__PURE__ */ jsxs2("div", { className: "wps-row", children: [
          chosen?.pickupPoint && /* @__PURE__ */ jsxs2("label", { children: [
            t.pickupPoint,
            /* @__PURE__ */ jsx2("input", { value: form.pickupPointId, onChange: (e) => set("pickupPointId", e.target.value) })
          ] }),
          chosen?.dimensions && /* @__PURE__ */ jsxs2("label", { children: [
            t.dims,
            /* @__PURE__ */ jsx2("span", { className: "wps-row", children: [0, 1, 2].map((i) => /* @__PURE__ */ jsx2(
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
        /* @__PURE__ */ jsxs2("div", { className: "wps-row", children: [
          caps.cod && /* @__PURE__ */ jsxs2("label", { className: "wps-check", children: [
            /* @__PURE__ */ jsx2("input", { type: "checkbox", checked: codOn && codAllowed, disabled: !codAllowed, onChange: (e) => setCodOn(e.target.checked) }),
            t.codBox
          ] }),
          codOn && codAllowed && /* @__PURE__ */ jsxs2("label", { children: [
            t.codAmount,
            /* @__PURE__ */ jsx2("input", { type: "number", step: "0.01", min: 0, value: form.codAmount, onChange: (e) => set("codAmount", e.target.value) })
          ] }),
          caps.declaredValue && /* @__PURE__ */ jsxs2("label", { className: "wps-check", children: [
            /* @__PURE__ */ jsx2("input", { type: "checkbox", checked: valueOn, onChange: (e) => setValueOn(e.target.checked) }),
            t.valueBox
          ] }),
          valueOn && caps.declaredValue && /* @__PURE__ */ jsxs2("label", { children: [
            t.value,
            /* @__PURE__ */ jsx2("input", { type: "number", step: "0.01", min: 0, value: form.declaredValue, onChange: (e) => set("declaredValue", e.target.value) })
          ] })
        ] }),
        data.payOnDelivery && codAllowed && !codOn && /* @__PURE__ */ jsx2("div", { className: "wps-msg wps-msg-info", children: t.codReminder }),
        options.length > 0 && /* @__PURE__ */ jsx2("div", { className: "wps-services", children: options.map((s) => /* @__PURE__ */ jsxs2("label", { className: "wps-check", children: [
          /* @__PURE__ */ jsx2("input", { type: "checkbox", checked: form.options.includes(s.code), onChange: () => toggleOption(s.code) }),
          s.label,
          " ",
          /* @__PURE__ */ jsx2("code", { children: s.code })
        ] }, s.code)) }),
        data.chosenDelivery && /* @__PURE__ */ jsxs2("p", { className: "wps-mut wps-chosen", children: [
          t.customerChose,
          ": ",
          /* @__PURE__ */ jsx2("b", { children: data.chosenDelivery.label }),
          data.chosenDelivery.pickupPointName ? ` \u2014 ${[data.chosenDelivery.pickupPointName, data.chosenDelivery.pickupPointAddress].filter(Boolean).join(", ")}` : ""
        ] }),
        /* @__PURE__ */ jsxs2("details", { className: "wps-addr", open: addrOpen, onToggle: (e) => setAddrOpen(e.target.open), children: [
          /* @__PURE__ */ jsxs2("summary", { children: [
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
            form.addressee.phone || /* @__PURE__ */ jsx2("b", { className: "wps-warn", children: t.missing })
          ] }),
          /* @__PURE__ */ jsxs2("div", { className: "wps-row", children: [
            /* @__PURE__ */ jsxs2("label", { children: [
              t.name,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.name, onChange: (e) => setA("name", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs2("label", { children: [
              t.name2,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.name2, onChange: (e) => setA("name2", e.target.value) })
            ] })
          ] }),
          /* @__PURE__ */ jsxs2("div", { className: "wps-row", children: [
            /* @__PURE__ */ jsxs2("label", { children: [
              t.street,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.street, onChange: (e) => setA("street", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs2("label", { className: "wps-narrow", children: [
              t.postalCode,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.postalCode, onChange: (e) => setA("postalCode", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs2("label", { children: [
              t.city,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.city, onChange: (e) => setA("city", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs2("label", { className: "wps-narrow", children: [
              t.country,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.country, readOnly: true })
            ] })
          ] }),
          /* @__PURE__ */ jsxs2("div", { className: "wps-row", children: [
            /* @__PURE__ */ jsxs2("label", { children: [
              t.phone,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.phone, onChange: (e) => setA("phone", e.target.value) })
            ] }),
            /* @__PURE__ */ jsxs2("label", { children: [
              t.email,
              /* @__PURE__ */ jsx2("input", { value: form.addressee.email, onChange: (e) => setA("email", e.target.value) })
            ] })
          ] }),
          /* @__PURE__ */ jsxs2("label", { children: [
            t.note,
            /* @__PURE__ */ jsx2("input", { value: form.note, onChange: (e) => set("note", e.target.value) })
          ] })
        ] }),
        /* @__PURE__ */ jsxs2("label", { className: "wps-check", children: [
          /* @__PURE__ */ jsx2("input", { type: "checkbox", checked: form.notifyEmail, onChange: (e) => set("notifyEmail", e.target.checked) }),
          t.notify
        ] }),
        /* @__PURE__ */ jsxs2("div", { className: "wps-actions", children: [
          /* @__PURE__ */ jsx2("button", { type: "button", className: "wps-btn wps-primary", disabled: !!busy, onClick: create, children: busy === "create" ? t.submitting : t.create }),
          /* @__PURE__ */ jsx2("span", { className: "wps-mut", children: t.sameDay })
        ] })
      ] })
    ] })
  );
}
var client_default = ShippingPanel;
export {
  AddressSearch,
  CarrierSwitches,
  EmailPreview,
  EmailTemplateNotice,
  SettingSelect,
  ShippingPanel,
  client_default as default
};
