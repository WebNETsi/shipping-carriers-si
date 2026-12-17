import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { SelectInput, TextInput, useAuth, useConfig, useField, useForm, useFormFields, useFormModified, useTranslation } from '@payloadcms/ui'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Field components for the settings screen.
 *
 * SettingSelect  a dropdown for a field that is stored as plain text. The
 *                settings avoid Payload's `select` type on purpose (it becomes
 *                a Postgres enum, and every new option would need a schema
 *                change), so the dropdown is only how the text is entered.
 * AddressSearch  finds a Slovenian address in the Register of Addresses (GURS)
 *                and fills the street / postal code / city fields beside it.
 * EmailTemplateNotice  a notice on the E-pošta tab when the project's code decides the e-mail.
 * EmailPreview   the tracking e-mail drawn from the E-pošta tab as it stands in
 *                the form, redrawn as the fields change.
 */

type Label = string | Record<string, string> | undefined
const pickLabel = (l: Label, lang: string): string => (l && typeof l === 'object' ? (l[lang] ?? l.en ?? Object.values(l)[0] ?? '') : (l ?? ''))

/* ---------- shared between the components on the screen ---------- */

/**
 * What an empty field falls back to ("Iz okolja: …", "Privzeto: …"), shown as its grey placeholder.
 * Our own components read it from here; for Payload's own inputs it is written to the element.
 */
const hints = new Map<string, string>()
const hintSubs = new Set<() => void>()
const subscribeHints = (fn: () => void) => (hintSubs.add(fn), () => void hintSubs.delete(fn))

function setHints(prefix: string, entries: Record<string, string>) {
  for (const k of [...hints.keys()]) if (k.startsWith(prefix)) hints.delete(k)
  for (const [k, v] of Object.entries(entries)) if (v) hints.set(prefix + k, v)
  hintSubs.forEach((fn) => fn())
  if (typeof document === 'undefined') return
  for (const [k, v] of Object.entries(entries)) {
    const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`input[name="${prefix}${k}"],textarea[name="${prefix}${k}"]`)
    if (el && !el.dataset.wpsOwn) el.placeholder = v
  }
}
const useHint = (path: string): string => useSyncExternalStore(subscribeHints, () => hints.get(path) ?? '', () => '')

type Status = {
  id: string
  name: string
  enabled: boolean
  configured: boolean
  test: boolean | null
  missing: { name: string; label: { sl: string; en: string } }[]
  problem?: string
  hints: Record<string, { source: 'code' | 'env' | 'general' | 'default'; value?: string }>
}

/** Carrier status from the server (saved settings), fetched once and shared by the switches and the tabs. */
let statuses: Status[] | null = null
let statusLoad: Promise<void> | null = null
const statusSubs = new Set<() => void>()
const subscribeStatus = (fn: () => void) => (statusSubs.add(fn), () => void statusSubs.delete(fn))
function loadStatus(api: string): Promise<void> {
  statusLoad ??= fetch(`${api}/shipping/carrier-status`, { credentials: 'include' })
    .then(async (r) => {
      if (!r.ok) return
      const d = await r.json()
      statuses = Array.isArray(d.carriers) ? d.carriers : null
      statusSubs.forEach((fn) => fn())
    })
    .catch(() => {})
    .finally(() => {
      statusLoad = null
    })
  return statusLoad
}

/** Status of all carriers; loaded when first needed and again after each save. */
function useCarrierStatus(api: string): Status[] | null {
  const data = useSyncExternalStore(subscribeStatus, () => statuses, () => null)
  const modified = useFormModified()
  const was = useRef<boolean | null>(null)
  useEffect(() => {
    // First mount, and every time the form goes from "changed" back to "saved".
    if (was.current === null ? !statuses : was.current && !modified) void loadStatus(api)
    was.current = modified
  }, [modified, api])
  return data
}

const useLang = (): 'sl' | 'en' => {
  const { i18n } = useTranslation()
  return String(i18n?.language ?? 'sl').startsWith('sl') ? 'sl' : 'en'
}
const useApi = (): string => {
  const { config } = useConfig()
  return `${config?.serverURL ?? ''}${config?.routes?.api ?? '/api'}`
}

export type SettingSelectProps = {
  options?: { label: Label; value: string }[]
  /** Several values, stored as one comma-separated text ("SI, HR"). */
  multiple?: boolean
  placeholder?: Label
}

export function SettingSelect(props: SettingSelectProps & { field?: any; path?: string; readOnly?: boolean }) {
  const { field, options = [], multiple = false, placeholder, readOnly } = props
  const path = props.path ?? field?.name
  const { value, setValue, showError } = useField<string>({ path })
  const { i18n } = useTranslation()
  const lang = String(i18n?.language ?? 'sl')
  // When the value comes from the environment or from code, say so instead of naming the built-in default.
  const hint = useHint(path)

  const list = options.map((o) => ({ label: pickLabel(o.label, lang), value: o.value }))
  const stored = multiple ? String(value ?? '').split(/[\s,;]+/).filter(Boolean) : value ? [String(value)] : []
  // A stored value that is not among the options (typed earlier, or from another version) stays selectable.
  for (const v of stored) if (!list.some((o) => o.value === v)) list.push({ label: v, value: v })

  return (
    <SelectInput
      path={path}
      name={field?.name ?? path}
      label={field?.label}
      description={field?.admin?.description}
      required={field?.required}
      readOnly={readOnly || field?.admin?.readOnly}
      showError={showError}
      options={list}
      hasMany={multiple}
      isClearable
      placeholder={hint || pickLabel(placeholder, lang) || undefined}
      // Payload's rows size their fields through this variable.
      style={field?.admin?.width ? ({ '--field-width': field.admin.width } as React.CSSProperties) : undefined}
      value={(multiple ? stored : (stored[0] ?? '')) as any}
      onChange={(sel: any) => setValue(multiple ? (Array.isArray(sel) ? sel.map((s) => s.value).join(', ') : '') : (sel?.value ?? ''))}
    />
  )
}

export type AddressSearchProps = {
  /** Names of the sibling fields to fill. Default `street`, `postalCode`, `city`. */
  targets?: { street?: string; postalCode?: string; city?: string }
  label?: Label
}

type Hit = { label: string; street: string; houseNumber: string; postalCode: string; city: string }

const TEXT: Record<string, { label: string; placeholder: string; none: string; failed: string; source: string }> = {
  sl: { label: 'Poišči naslov', placeholder: 'Začnite pisati: ulica in hišna številka, kraj …', none: 'Ni zadetkov. Vpišite naslov ročno v polja spodaj.', failed: 'Iskanje trenutno ni mogoče. Vpišite naslov ročno.', source: 'Vir: Geodetska uprava RS, Register naslovov' },
  en: { label: 'Find address', placeholder: 'Start typing: street and house number, town …', none: 'Nothing found. Enter the address by hand in the fields below.', failed: 'Search is unavailable right now. Enter the address by hand.', source: 'Source: Surveying and Mapping Authority of Slovenia, Register of Addresses' },
}

export function AddressSearch(props: AddressSearchProps & { field?: any; path?: string }) {
  const { targets = {}, field } = props
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const { dispatchFields, setModified } = useForm()
  const t = TEXT[String(i18n?.language ?? 'sl')] ?? TEXT.en
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Hit[] | null>(null)
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')
  const [active, setActive] = useState(-1)
  const ctrl = useRef<AbortController | null>(null)
  const id = useId()

  // The fields to fill sit next to this one: same path, last segment swapped.
  const own = String(props.path ?? field?.name ?? '')
  const base = own.includes('.') ? own.slice(0, own.lastIndexOf('.') + 1) : ''
  const api = `${config?.serverURL ?? ''}${config?.routes?.api ?? '/api'}`

  useEffect(() => {
    const text = q.trim()
    if (text.length < 3) {
      setHits(null)
      setState('idle')
      return
    }
    const timer = setTimeout(() => {
      ctrl.current?.abort()
      const c = new AbortController()
      ctrl.current = c
      setState('loading')
      fetch(`${api}/shipping/address-search?q=${encodeURIComponent(text)}`, { credentials: 'include', signal: c.signal })
        .then(async (r) => {
          if (!r.ok) throw new Error(String(r.status))
          const d = await r.json()
          setHits(Array.isArray(d.results) ? d.results : [])
          setActive(-1)
          setState('idle')
        })
        .catch((e) => {
          if (e?.name !== 'AbortError') {
            setHits(null)
            setState('failed')
          }
        })
    }, 350)
    return () => clearTimeout(timer)
  }, [q, api])

  const choose = (h: Hit) => {
    const set = (name: string, value: string) => dispatchFields({ type: 'UPDATE', path: `${base}${name}`, value })
    set(targets.street ?? 'street', [h.street, h.houseNumber].filter(Boolean).join(' '))
    set(targets.postalCode ?? 'postalCode', h.postalCode)
    set(targets.city ?? 'city', h.city)
    setModified(true)
    setQ('')
    setHits(null)
  }

  return (
    <div className="field-type text wps-address-search" data-wps-path={own} style={{ position: 'relative', marginBottom: 'var(--base)' }}>
      <label className="field-label" htmlFor={id}>
        {pickLabel(props.label, String(i18n?.language ?? 'sl')) || t.label}
      </label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        value={q}
        placeholder={t.placeholder}
        role="combobox"
        aria-expanded={Boolean(hits?.length)}
        aria-controls={`${id}-list`}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (!hits?.length) return
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(a + 1, hits.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(a - 1, 0))
          } else if (e.key === 'Enter' && active >= 0) {
            e.preventDefault()
            choose(hits[active])
          } else if (e.key === 'Escape') setHits(null)
        }}
        style={{ width: '100%', padding: '0 15px', height: 40, border: '1px solid var(--theme-elevation-150)', borderRadius: 'var(--style-radius-s, 3px)', background: 'var(--theme-input-bg, var(--theme-elevation-0))', color: 'var(--theme-elevation-800)', font: 'inherit' }}
      />
      {hits && hits.length > 0 && (
        <ul id={`${id}-list`} role="listbox" style={{ listStyle: 'none', margin: '4px 0 0', padding: 4, position: 'absolute', zIndex: 20, left: 0, right: 0, background: 'var(--theme-elevation-0)', border: '1px solid var(--theme-elevation-150)', borderRadius: 4, boxShadow: '0 6px 20px rgba(0,0,0,.12)' }}>
          {hits.map((h, i) => (
            <li key={`${h.label}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(h)}
                onMouseEnter={() => setActive(i)}
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', border: 0, borderRadius: 3, background: i === active ? 'var(--theme-elevation-100)' : 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer' }}
              >
                {h.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="field-description" aria-live="polite" style={{ marginTop: 6 }}>
        {state === 'failed' ? t.failed : hits && hits.length === 0 ? t.none : t.source}
      </div>
    </div>
  )
}

export type EmailPreviewProps = {
  /** Field name of the tab the look fields live in. Default 'email'. */
  group?: string
}

const PREVIEW_LOCALES = ['sl', 'en', 'de', 'hr', 'sr', 'mk']

const PREVIEW_TEXT = {
  sl: {
    title: 'Predogled e-pošte',
    hint: 'Tako bo videti e-pošta s številko za sledenje. Predogled se osveži sam, ko spremenite polje — tudi pred shranjevanjem.',
    language: 'Jezik',
    desktop: 'Računalnik',
    phone: 'Telefon',
    subject: 'Zadeva',
    from: 'Od',
    loading: 'Osvežujem …',
    failed: 'Predogleda ni bilo mogoče pripraviti',
    customBadge: 'Lastna predloga',
    sample: 'Vzorčni podatki — v trgovini še ni naročila.',
    order: (n: string) => `Vzorec s podatki naročila ${n}. Nič se ne pošlje.`,
    frame: 'Predogled e-pošte',
    testLabel: 'Pošlji testno e-pošto na',
    testButton: 'Pošlji test',
    testSending: 'Pošiljam …',
    testHint: 'Pošlje ta predogled (z oznako [TEST] v zadevi) prek poštnega strežnika spletne strani. Tako preverite, ali pošta res prispe in kdo je naveden kot pošiljatelj.',
    testSent: (to: string, from: string) => `Poslano na ${to}${from ? ` (pošiljatelj: ${from})` : ''}. Preverite prejeto pošto in mapo z vsiljeno pošto.`,
  },
  en: {
    title: 'E-mail preview',
    hint: 'How the tracking e-mail will look. It redraws when you change a field, before you save.',
    language: 'Language',
    desktop: 'Desktop',
    phone: 'Phone',
    subject: 'Subject',
    from: 'From',
    loading: 'Updating…',
    failed: 'The preview could not be made',
    customBadge: 'Own template',
    sample: 'Sample data: the shop has no orders yet.',
    order: (n: string) => `Sample with the data of order ${n}. Nothing is sent.`,
    frame: 'E-mail preview',
    testLabel: 'Send a test e-mail to',
    testButton: 'Send test',
    testSending: 'Sending…',
    testHint: 'Sends this preview (marked [TEST] in the subject) through the site\u2019s mail server, so you can check that mail arrives and who is shown as the sender.',
    testSent: (to: string, from: string) => `Sent to ${to}${from ? ` (sender: ${from})` : ''}. Check the inbox and the spam folder.`,
  },
}

const PREVIEW_CSS = `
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
`

type Preview = { subject: string; html: string; locale: string; from?: string | null; customTemplate?: boolean; sample?: boolean; orderNumber?: string | number | null; defaults?: Record<string, { value: string; source: 'code' | 'default' | 'site' | 'template' }> }

/**
 * Live preview of the tracking e-mail on the settings screen. Reads the tab's
 * fields from the form (unsaved values too), asks the server to render the
 * e-mail the same way a real send does, and shows it in a frame. On a wide
 * screen it sits beside the fields and stays in view while you scroll.
 */
export function EmailPreview(props: EmailPreviewProps) {
  const group = props.group ?? 'email'
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const t = String(i18n?.language ?? 'sl').startsWith('sl') ? PREVIEW_TEXT.sl : PREVIEW_TEXT.en
  const api = `${config?.serverURL ?? ''}${config?.routes?.api ?? '/api'}`
  const id = useId()

  // One string, so the component redraws only when one of the tab's own fields changes.
  const snapshot = useFormFields(([fields]) => {
    const out: Record<string, unknown> = {}
    const prefix = `${group}.`
    for (const path of Object.keys(fields ?? {})) if (path.startsWith(prefix) && !path.slice(prefix.length).includes('.')) out[path.slice(prefix.length)] = (fields as any)[path]?.value ?? null
    return JSON.stringify(out)
  })

  const [locale, setLocale] = useState('')
  const [phone, setPhone] = useState(false)
  const [data, setData] = useState<Preview | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [error, setError] = useState('')
  const [height, setHeight] = useState(520)
  const ctrl = useRef<AbortController | null>(null)
  const frame = useRef<HTMLIFrameElement | null>(null)
  const first = useRef(true)

  useEffect(() => {
    const timer = setTimeout(
      () => {
        first.current = false
        ctrl.current?.abort()
        const c = new AbortController()
        ctrl.current = c
        setState('loading')
        fetch(`${api}/shipping/email-preview`, {
          method: 'POST',
          credentials: 'include',
          signal: c.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: JSON.parse(snapshot), ...(locale ? { locale } : {}) }),
        })
          .then(async (r) => {
            const d = await r.json().catch(() => ({}))
            if (!r.ok) throw new Error(d?.error || String(r.status))
            setData(d)
            setError('')
            setState('ready')
          })
          .catch((e) => {
            if (e?.name === 'AbortError') return
            setError(String(e?.message ?? e))
            setState('failed')
          })
      },
      first.current ? 0 : 450,
    )
    return () => clearTimeout(timer)
  }, [snapshot, locale, api])

  useEffect(() => () => ctrl.current?.abort(), [])

  const fit = () => {
    try {
      const doc = frame.current?.contentDocument
      if (doc?.documentElement) setHeight(Math.min(1400, Math.max(320, doc.documentElement.scrollHeight)))
    } catch {
      /* keep the last height */
    }
  }
  useEffect(() => {
    const again = setTimeout(fit, 400) // once more after the logo has loaded
    return () => clearTimeout(again)
  }, [data?.html, phone])

  // Show in each empty field what it falls back to (set in code, the template's default, the site-wide sender),
  // so nobody has to guess whether a value is already set elsewhere.
  const defaultsKey = JSON.stringify(data?.defaults ?? {})
  useEffect(() => {
    const sl = String(i18n?.language ?? 'sl').startsWith('sl')
    const label = { code: sl ? 'Iz kode' : 'From code', default: sl ? 'Privzeto' : 'Default', site: sl ? 'Iz nastavitev spletne strani' : 'From the site settings', template: sl ? 'Določa predloga trgovine' : 'Set by the shop\u2019s template' }
    setHints(`${group}.`, Object.fromEntries(Object.entries(data?.defaults ?? {}).map(([field, d]) => [field, d.value ? `${label[d.source]}: ${d.value}` : label[d.source]])))
  }, [defaultsKey, group])

  // Send the previewed e-mail to one address, to check the mail server and the sender.
  const { user } = useAuth()
  const [to, setTo] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState<{ ok: boolean; text: string } | null>(null)
  const sendTest = () => {
    const address = (to || String((user as any)?.email ?? '')).trim()
    setSending(true)
    setSent(null)
    fetch(`${api}/shipping/email-test`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: JSON.parse(snapshot), to: address, ...(locale ? { locale } : {}) }) })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        setSent(r.ok ? { ok: true, text: t.testSent(String(d.sentTo ?? address), d.from ? String(d.from) : '') } : { ok: false, text: String(d?.error || r.status) })
      })
      .catch((e) => setSent({ ok: false, text: String(e?.message ?? e) }))
      .finally(() => setSending(false))
  }

  const shown = locale || data?.locale || 'sl'

  return (
    <div className="wps-email-preview">
      <style>{PREVIEW_CSS}</style>
      <section className="wps-ep-box" aria-labelledby={`${id}-title`}>
        <div className="wps-ep-bar">
          <strong id={`${id}-title`}>
            {t.title}
            {data?.customTemplate ? <span className="wps-ep-badge">{t.customBadge}</span> : null}
          </strong>
          <div className="wps-ep-tools">
            <select aria-label={t.language} value={shown} onChange={(e) => setLocale(e.target.value)}>
              {PREVIEW_LOCALES.concat(PREVIEW_LOCALES.includes(shown) ? [] : [shown]).map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>
            <span className="wps-ep-seg">
              <button type="button" aria-pressed={!phone} onClick={() => setPhone(false)}>
                {t.desktop}
              </button>
              <button type="button" aria-pressed={phone} onClick={() => setPhone(true)}>
                {t.phone}
              </button>
            </span>
          </div>
        </div>
        {data && (
          <div className="wps-ep-head">
            <div>
              <span>{t.subject}:</span>
              {data.subject}
            </div>
            {data.from ? (
              <div>
                <span>{t.from}:</span>
                {data.from}
              </div>
            ) : null}
          </div>
        )}
        <div className="wps-ep-stage" data-busy={state === 'loading' && Boolean(data)} aria-busy={state === 'loading'}>
          {data ? (
            <iframe
              ref={frame}
              title={t.frame}
              // No scripts, no navigation: the links in the preview are not live.
              sandbox="allow-same-origin"
              srcDoc={data.html}
              onLoad={fit}
              style={{ height, maxWidth: phone ? 390 : undefined }}
            />
          ) : (
            <div style={{ padding: '48px 0', fontSize: 13, color: 'var(--theme-elevation-500)' }}>{state === 'failed' ? '' : t.loading}</div>
          )}
        </div>
        {state === 'failed' && (
          <div className="wps-ep-note" data-kind="error" role="alert">
            {t.failed}: {error}
          </div>
        )}
        <div className="wps-ep-note" aria-live="polite">
          {data ? (data.sample ? t.sample : t.order(`#${data.orderNumber ?? ''}`)) : t.hint}
        </div>
        <div className="wps-ep-send">
          <label htmlFor={`${id}-to`}>{t.testLabel}</label>
          <div>
            <input id={`${id}-to`} type="email" value={to} placeholder={String((user as any)?.email ?? 'ime@domena.si')} onChange={(e) => setTo(e.target.value)} autoComplete="off" />
            <button type="button" onClick={sendTest} disabled={sending || !data}>
              {sending ? t.testSending : t.testButton}
            </button>
          </div>
          <div className="wps-ep-sendhint">{t.testHint}</div>
          {sent && (
            <div className="wps-ep-note" data-kind={sent.ok ? 'ok' : 'error'} role="status" style={{ border: 0, borderRadius: 4, marginTop: 8 }}>
              {sent.text}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}

export type EmailTemplateNoticeProps = {
  /** 'template' = the project has its own template; 'sending' = the project sends the e-mail itself. */
  kind?: 'template' | 'sending'
}

const NOTICE_TEXT = {
  sl: {
    template: {
      title: 'Ta trgovina uporablja lastno predlogo e-pošte',
      body: 'Videz e-pošte s številko za sledenje je določen v kodi trgovine. Polja za videz na tej strani (ime, logotip, barve, pisava, noga) nanjo ne vplivajo, razen če jih predloga sama prebere.',
      applies: 'Vedno veljajo: Pošiljatelj (From), Odgovor na (Reply-To) in Skrita kopija (Bcc).',
      end: 'Predogled kaže e-pošto, kot jo trgovina dejansko pošlje. Za spremembo videza se obrnite na razvijalca.',
    },
    sending: {
      title: 'Ta trgovina pošilja e-pošto s številko za sledenje sama',
      body: 'Pošiljanje je urejeno v kodi trgovine, zato polja na tej strani nanj ne vplivajo in predogled tukaj ni na voljo.',
      applies: '',
      end: 'Za spremembo e-pošte se obrnite na razvijalca.',
    },
  },
  en: {
    template: {
      title: 'This shop uses its own e-mail template',
      body: 'The look of the tracking e-mail is set in the shop\u2019s code. The look fields on this page (name, logo, colours, font, footer) do not change it unless that template reads them.',
      applies: 'Always applied: From, Reply-To and Bcc.',
      end: 'The preview shows the e-mail as the shop really sends it. Ask the developer to change its look.',
    },
    sending: {
      title: 'This shop sends the tracking e-mail itself',
      body: 'Sending is handled in the shop\u2019s code, so the fields on this page do not affect it and there is no preview here.',
      applies: '',
      end: 'Ask the developer to change the e-mail.',
    },
  },
}

/** Shown at the top of the E-pošta tab so nobody fills in fields that the project's own code overrides. */
export function EmailTemplateNotice(props: EmailTemplateNoticeProps) {
  const { i18n } = useTranslation()
  const lang = String(i18n?.language ?? 'sl').startsWith('sl') ? 'sl' : 'en'
  const t = NOTICE_TEXT[lang][props.kind === 'sending' ? 'sending' : 'template']
  return (
    <div
      className="wps-email-notice"
      role="note"
      style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 'var(--base)', padding: '14px 16px', borderRadius: 6, border: '1px solid var(--theme-warning-250, #f1d58a)', borderLeft: '4px solid var(--theme-warning-500, #d9a400)', background: 'var(--theme-warning-100, #fff7e0)', color: 'var(--theme-warning-850, #5a4100)', fontSize: 13.5, lineHeight: 1.5 }}
    >
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" style={{ flex: 'none', marginTop: 1 }}>
        <path d="M10 2.5 18.5 17h-17L10 2.5Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10 8v4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="14.6" r="1" fill="currentColor" />
      </svg>
      <div>
        <strong style={{ display: 'block', fontSize: 14.5, marginBottom: 4 }}>{t.title}</strong>
        <div>{t.body}</div>
        {t.applies ? <div style={{ marginTop: 6, fontWeight: 600 }}>{t.applies}</div> : null}
        <div style={{ marginTop: 6 }}>{t.end}</div>
      </div>
    </div>
  )
}

export type CarrierSwitchesProps = {
  /** `on` = the starting value when nothing is saved yet; `tab` = position of the carrier's tab (1-based). */
  carriers?: { id: string; name: string; on: boolean; tab?: number }[]
}

const SWITCH_CSS = `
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
`

const TAB_BUTTONS = '.wps-carriers ~ .tabs-field > .tabs-field__tabs-wrap > .tabs-field__tabs > .tabs-field__tab-button'

function CarrierSwitch({ id, name, checked, lang, status }: { id: string; name: string; checked: boolean; lang: 'sl' | 'en'; status?: Status }) {
  const { setValue } = useField<boolean>({ path: `${id}.enabled` })
  return (
    <li>
      <label data-on={checked}>
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => setValue(e.target.checked)} />
        <span className="wps-sw" aria-hidden="true" />
        <span>
          {name}
          <small data-state={!checked ? 'off' : !status ? 'on' : status.problem || !status.configured ? 'todo' : 'ready'} title={checked && status && !status.configured ? status.missing.map((m) => m.label[lang]).join(', ') : undefined}>
            {switchText(checked, status, lang)}
          </small>
        </span>
      </label>
    </li>
  )
}

/** The line under a carrier's name: off, ready (and whether it is the test server), or what is still missing. */
function switchText(checked: boolean, status: Status | undefined, lang: 'sl' | 'en'): string {
  const sl = lang === 'sl'
  if (!checked) return sl ? 'Izklopljen' : 'Off'
  if (!status) return sl ? 'Vklopljen' : 'On'
  if (status.problem) return sl ? 'Geslo je treba vpisati znova' : 'The password must be entered again'
  // Only the count here, so the boxes stay the same size; the carrier's tab names the fields.
  if (!status.configured) return (sl ? 'Manjkajo podatki' : 'Details missing') + (status.missing.length ? ` (${status.missing.length})` : '')
  return (sl ? 'Pripravljen' : 'Ready') + (status.test ? (sl ? ' · testno okolje' : ' · test server') : '')
}

/**
 * Carriers with an on/off switch each, above the tabs. A switch is the
 * carrier's own `<id>.enabled` field, so nothing new is stored. The tab of a
 * carrier that is off is hidden from view; its fields stay in the form, so
 * what was entered there is kept.
 */
export function CarrierSwitches(props: CarrierSwitchesProps) {
  const { i18n } = useTranslation()
  const lang = String(i18n?.language ?? 'sl').startsWith('sl') ? 'sl' : 'en'
  const id = useId()
  const root = useRef<HTMLDivElement | null>(null)
  const carriers = props.carriers ?? []
  const status = useCarrierStatus(useApi())
  // One string, so this redraws only when a switch changes.
  const state = useFormFields(([fields]) => carriers.map((c) => (((fields as any)?.[`${c.id}.enabled`]?.value ?? c.on) !== false ? '1' : '0')).join(''))
  const off = carriers.filter((c, i) => state[i] === '0' && c.tab)

  // If the tab being looked at has just been hidden, go back to the first one.
  useEffect(() => {
    const buttons = root.current?.parentElement?.querySelectorAll<HTMLButtonElement>(TAB_BUTTONS)
    if (!buttons?.length) return
    if (off.some((c) => buttons[c.tab! - 1]?.classList.contains('tabs-field__tab-button--active'))) buttons[0].click()
  }, [state])

  return (
    <div className="wps-carriers" role="group" aria-labelledby={`${id}-t`} ref={root}>
      <style>{SWITCH_CSS + off.map((c) => `${TAB_BUTTONS}:nth-child(${c.tab}){display:none}`).join('')}</style>
      <div className="field-label" id={`${id}-t`}>
        {lang === 'sl' ? 'Prevozniki' : 'Carriers'}
      </div>
      <ul>
        {carriers.map((c, i) => (
          <CarrierSwitch key={c.id} id={c.id} name={c.name} checked={state[i] === '1'} lang={lang} status={status?.find((x) => x.id === c.id)} />
        ))}
      </ul>
      <div className="field-description" style={{ marginTop: 8 }}>
        {lang === 'sl'
          ? 'Vklopljen prevoznik ima spodaj svoj zavihek, kjer vpišete njegove podatke. Na naročilih je na voljo, ko so podatki vpisani. Sprememba velja po shranjevanju.'
          : 'A carrier that is on has its own tab below for its details. It is offered on orders once those are entered. The change applies after saving.'}
      </div>
    </div>
  )
}

export type CarrierToolsProps = {
  /** Carrier id (= the tab's field name). */
  carrier?: string
  carrierName?: string
  /** Names of the carrier's settings, read from the form for the connection check. */
  fields?: string[]
}

const TOOLS_CSS = `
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
`

const TOOLS_TEXT = {
  sl: {
    ready: 'Pripravljen',
    todo: 'Manjkajo podatki',
    off: 'Izklopljen',
    unknown: 'Stanje se nalaga …',
    test: 'Testno okolje',
    testNote: 'Prevoznik je nastavljen na testno okolje: pošiljke in nalepke niso prave. Pred pravo odpremo preklopite na produkcijo.',
    check: 'Preveri povezavo',
    checking: 'Preverjam …',
    ok: 'Povezava deluje.',
    failed: 'Povezava ni uspela',
    legend: 'Polja z * so obvezna, da prevoznik deluje (vrednost lahko pride tudi iz okolja – to piše sivo v praznem polju). Stanje zgoraj velja za shranjene nastavitve; »Preveri povezavo« preizkusi tudi še neshranjene vnose.',
    hint: { env: 'Iz okolja (.env)', envSecret: 'Nastavljeno v okolju (.env)', general: 'Z zavihka Splošno', default: 'Privzeto', code: 'Iz kode', codeSecret: 'Nastavljeno v kodi' },
  },
  en: {
    ready: 'Ready',
    todo: 'Details missing',
    off: 'Off',
    unknown: 'Loading status…',
    test: 'Test server',
    testNote: 'This carrier is set to its test server: shipments and labels are not real. Switch to production before shipping for real.',
    check: 'Check the connection',
    checking: 'Checking…',
    ok: 'The connection works.',
    failed: 'The connection failed',
    legend: 'Fields with * are needed for the carrier to work (the value may also come from the environment; an empty field says so in grey). The status above is for the saved settings; "Check the connection" also tries entries that are not saved yet.',
    hint: { env: 'From the environment (.env)', envSecret: 'Set in the environment (.env)', general: 'From the General tab', default: 'Default', code: 'From code', codeSecret: 'Set in code' },
  },
}

/**
 * Top of a carrier's tab: whether the carrier is ready and what is missing, a warning while it
 * points at the test server, and a button that tries the credentials as they stand in the form.
 * It also fills each empty field's grey placeholder with where its value comes from instead.
 */
export function CarrierTools(props: CarrierToolsProps) {
  const carrier = props.carrier ?? ''
  const lang = useLang()
  const t = TOOLS_TEXT[lang]
  const api = useApi()
  const status = useCarrierStatus(api)?.find((x) => x.id === carrier)
  const names = props.fields ?? []
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string; test?: boolean } | null>(null)

  // The carrier's fields as they stand in the form, as one string (redraw only when one of them changes).
  const snapshot = useFormFields(([fields]) => JSON.stringify(Object.fromEntries(names.map((n) => [n, (fields as any)?.[`${carrier}.${n}`]?.value ?? null]))))
  const on = useFormFields(([fields]) => (fields as any)?.[`${carrier}.enabled`]?.value)

  const hintsKey = JSON.stringify(status?.hints ?? {})
  useEffect(() => {
    const h = TOOLS_TEXT[lang].hint
    setHints(
      `${carrier}.`,
      Object.fromEntries(
        Object.entries(status?.hints ?? {}).map(([field, x]) => [field, x.source === 'default' ? `${h.default}: ${x.value ?? ''}` : x.value ? `${h[x.source]}: ${x.value}` : x.source === 'env' ? h.envSecret : h.codeSecret]),
      ),
    )
  }, [hintsKey, carrier, lang])

  const check = () => {
    setBusy(true)
    setResult(null)
    fetch(`${api}/shipping/carrier-check`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ carrier, values: JSON.parse(snapshot) }) })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        setResult(d?.ok ? { ok: true, text: String(d.message ?? ''), test: Boolean(d.test) } : { ok: false, text: String(d?.message || d?.error || r.status) })
      })
      .catch((e) => setResult({ ok: false, text: String(e?.message ?? e) }))
      .finally(() => setBusy(false))
  }

  const kind = on === false || (on == null && status && !status.enabled) ? 'off' : !status ? 'off' : status.problem || !status.configured ? 'todo' : 'ready'
  const missing = status?.missing.map((m) => m.label[lang]).join(', ')

  return (
    <div className="wps-tools">
      <style>{TOOLS_CSS}</style>
      <div className="wps-tools-row">
        <div className="wps-tools-state" aria-live="polite">
          <span>{props.carrierName ?? carrier}</span>
          <span className="wps-pill" data-kind={kind}>
            {!status ? t.unknown : kind === 'off' ? t.off : kind === 'ready' ? t.ready : t.todo + (missing ? `: ${missing}` : '')}
          </span>
          {status?.test ? (
            <span className="wps-pill" data-kind="test">
              {t.test}
            </span>
          ) : null}
        </div>
        <button type="button" onClick={check} disabled={busy}>
          {busy ? t.checking : t.check}
        </button>
      </div>
      {status?.problem ? (
        <div className="wps-tools-msg" data-kind="error" role="alert">
          {status.problem}
        </div>
      ) : null}
      {status?.test ? (
        <div className="wps-tools-msg" data-kind="warn">
          {t.testNote}
        </div>
      ) : null}
      {result ? (
        <div className="wps-tools-msg" data-kind={result.ok ? 'ok' : 'error'} role="status">
          <strong>{result.ok ? t.ok : `${t.failed}:`}</strong> {result.text}
        </div>
      ) : null}
      <div className="wps-tools-legend">{t.legend}</div>
    </div>
  )
}

/** #abc → #aabbcc; anything that is not a hex colour → null. */
const hex6 = (v: unknown): string | null => {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(v ?? '').trim())
  if (!m) return null
  return m[1].length === 3 ? `#${m[1].split('').map((c) => c + c).join('')}`.toLowerCase() : `#${m[1]}`.toLowerCase()
}

/**
 * A colour field: the text input (so #rrggbb or any CSS colour can be typed or pasted) with a
 * swatch beside it that opens the browser's colour picker. Stored as plain text.
 */
export function ColorField(props: { field?: any; path?: string; readOnly?: boolean }) {
  const { field } = props
  const path = props.path ?? field?.name
  const { value, setValue, showError } = useField<string>({ path })
  const hint = useHint(path)
  const lang = useLang()
  // The swatch shows the typed colour, else the one the field falls back to.
  const shown = hex6(value) ?? hex6(hint.split(': ').pop()) ?? '#ffffff'
  const readOnly = Boolean(props.readOnly || field?.admin?.readOnly)
  return (
    <TextInput
      path={path}
      label={field?.label}
      description={field?.admin?.description}
      required={field?.required}
      readOnly={readOnly}
      showError={showError}
      value={value ?? ''}
      placeholder={hint || '#rrggbb'}
      className="wps-color"
      style={field?.admin?.width ? ({ '--field-width': field.admin.width } as React.CSSProperties) : undefined}
      onChange={(e: any) => setValue(e?.target?.value ?? '')}
      AfterInput={
        <React.Fragment>
          <style>{`.wps-color input[type="text"],.wps-color input:not([type]){padding-right:46px}.wps-color .wps-swatch{position:absolute;right:6px;top:6px;width:32px;height:28px;padding:0;border:1px solid var(--theme-elevation-250);border-radius:4px;background:none;cursor:pointer}.wps-color .wps-swatch::-webkit-color-swatch-wrapper{padding:2px}.wps-color .wps-swatch::-webkit-color-swatch{border:0;border-radius:2px}.wps-color .wps-swatch:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}`}</style>
          <input className="wps-swatch" type="color" value={shown} disabled={readOnly} aria-label={lang === 'sl' ? 'Izberi barvo' : 'Pick a colour'} onChange={(e) => setValue(e.target.value)} />
        </React.Fragment>
      }
    />
  )
}

export type LabelHelpProps = {
  /** Slug of the orders collection (the test label is served from its endpoints). */
  collection?: string
  /** Field name of the general tab. Default 'general'. */
  group?: string
}

const LABEL_CSS = `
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
`

const LABEL_TEXT = {
  sl: {
    a5: ['A5 — ena nalepka na list', 'Vsaka nalepka na svojem listu A5. Za samolepilne liste A5 ali tiskalnik s papirjem A5.'],
    a5x2: ['A5 × 2 — dve nalepki na list A4', 'Dve nalepki A5 druga ob drugi na listu A4. Za liste A4 z dvema nalepkama A5 in navaden pisarniški tiskalnik. Pri eni sami nalepki ostane druga polovica prosta – list obrnite in ga uporabite še enkrat.'],
    a6: ['A6 — 105 × 148 mm', 'Velikost prevoznikove nalepke. Za termalni tiskalnik nalepk (10 × 15 cm).'],
    a4: ['A4 — 4 nalepke na list', 'Do štiri nalepke na enem listu A4 s samolepilnimi nalepkami. Varčno pri več paketih.'],
    test: 'Natisni testno nalepko',
    testHint: 'Vzorec v izbranem formatu in z vpisanim robom – brez pošiljke. Preverite, ali se okvir natisne cel in na pravem mestu.',
    saved: 'Vsaka nalepka se ob prvem tisku shrani, zato ponovni tisk ni odvisen od prevoznika.',
  },
  en: {
    a5: ['A5 — one label per sheet', 'Each label on its own A5 page. For A5 sticker sheets or a printer loaded with A5 paper.'],
    a5x2: ['A5 × 2 — two labels per A4 sheet', 'Two A5 labels side by side on an A4 sheet. For A4 sheets with two A5 stickers and an ordinary office printer. With a single label the other half stays free: turn the sheet round and use it again.'],
    a6: ['A6 — 105 × 148 mm', 'The carrier\u2019s own label size. For a thermal label printer (10 × 15 cm).'],
    a4: ['A4 — 4 labels per sheet', 'Up to four labels on one A4 sticker sheet. Economical with several parcels.'],
    test: 'Print a test label',
    testHint: 'A sample in the chosen format and with the entered margin, without a shipment. Check that the frame prints whole and in the right place.',
    saved: 'Every label is stored when first printed, so a reprint does not depend on the carrier.',
  },
}

/** Small pictures of how the label sits on the paper. */
const LabelPicture = ({ format }: { format: 'a5' | 'a5x2' | 'a6' | 'a4' }) => {
  const paper = { fill: 'var(--theme-elevation-0)', stroke: 'var(--theme-elevation-400)', strokeWidth: 1 }
  const label = { fill: 'var(--theme-elevation-150)', stroke: 'var(--theme-elevation-500)', strokeWidth: 1 }
  if (format === 'a6')
    return (
      <svg width="44" height="56" viewBox="0 0 44 56" aria-hidden="true">
        <rect x="8" y="6" width="28" height="40" rx="1.5" {...label} />
      </svg>
    )
  if (format === 'a5')
    return (
      <svg width="44" height="56" viewBox="0 0 44 56" aria-hidden="true">
        <rect x="6" y="6" width="32" height="44" rx="1.5" {...paper} />
        <rect x="9" y="9" width="26" height="38" rx="1" {...label} />
      </svg>
    )
  if (format === 'a5x2')
    return (
      <svg width="64" height="56" viewBox="0 0 64 56" aria-hidden="true">
        <rect x="2" y="7" width="60" height="42" rx="1.5" {...paper} />
        <rect x="5" y="10" width="26" height="36" rx="1" {...label} />
        <rect x="33" y="10" width="26" height="36" rx="1" {...label} />
      </svg>
    )
  return (
    <svg width="44" height="56" viewBox="0 0 44 56" aria-hidden="true">
      <rect x="4" y="2" width="36" height="52" rx="1.5" {...paper} />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={i % 2 ? 23 : 7} y={i < 2 ? 5 : 29} width="14" height="22" rx="1" {...label} />
      ))}
    </svg>
  )
}

/** Under the label settings: what each format looks like on paper, and a test print with the values as they stand in the form. */
export function LabelHelp(props: LabelHelpProps) {
  const lang = useLang()
  const t = LABEL_TEXT[lang]
  const api = useApi()
  const group = props.group ?? 'general'
  const format = useFormFields(([fields]) => String((fields as any)?.[`${group}.labelFormat`]?.value || 'a5'))
  const margin = useFormFields(([fields]) => (fields as any)?.[`${group}.labelMarginMm`]?.value)
  const url = `${api}/${props.collection ?? 'orders'}/shipping/test-label?format=${encodeURIComponent(format)}${margin === null || margin === undefined || margin === '' ? '' : `&margin=${encodeURIComponent(String(margin))}`}`
  return (
    <div className="wps-labels">
      <style>{LABEL_CSS}</style>
      <ul>
        {(['a5', 'a5x2', 'a6', 'a4'] as const).map((f) => (
          <li key={f} data-on={format === f}>
            <LabelPicture format={f} />
            <span>
              <strong>{t[f][0]}</strong>
              {t[f][1]}
            </span>
          </li>
        ))}
      </ul>
      <div className="wps-labels-row">
        <a href={url} target="_blank" rel="noreferrer">
          {t.test}
        </a>
        <span>{t.testHint}</span>
      </div>
      <div className="field-description" style={{ marginTop: 8 }}>
        {t.saved}
      </div>
    </div>
  )
}


/* ---------- a carrier's sender address taken from the shop's ---------- */

export type SharedSenderProps = { carrier?: string; carrierName?: string; toggle?: string; hide?: string[] }

const SHARED_TEXT = {
  sl: {
    used: (c: string) => `${c} kot pošiljatelja uporablja naslov z zavihka Splošno:`,
    none: 'Naslov pošiljatelja na zavihku Splošno še ni vpisan ali ni popoln (naziv, ulica, poštna številka, kraj). Vpišite ga tam.',
    own: (c: string) => `Spodaj vpišite naslov, s katerega odhajajo paketi za ${c}. Polje, ki ga pustite prazno, vzame vrednost z zavihka Splošno.`,
  },
  en: {
    used: (c: string) => `${c} uses the address from the General tab as the sender:`,
    none: 'The sender address on the General tab is not entered yet or is incomplete (name, street, postal code, city). Enter it there.',
    own: (c: string) => `Enter below the address ${c} parcels leave from. A field left empty takes the value from the General tab.`,
  },
}

/**
 * Sits under a carrier's "use the sender address from the General tab" switch. While the switch is
 * on it shows that address (as it stands in the form) and hides the carrier's own sender fields;
 * they stay in the form, so what was typed there is kept for when the switch is turned off.
 */
export function SharedSender(props: SharedSenderProps) {
  const carrier = props.carrier ?? ''
  const lang = useLang()
  const t = SHARED_TEXT[lang]
  const on = useFormFields(([fields]) => (fields as any)?.[`${carrier}.${props.toggle ?? 'useShopSender'}`]?.value !== false)
  // The shop's address as one string, so this redraws only when it changes.
  const shop = useFormFields(([fields]) => JSON.stringify(['name', 'street', 'postalCode', 'city', 'contact', 'phone', 'email'].map((k) => String((fields as any)?.[`general.sender.${k}`]?.value ?? '').trim())))
  const [name, street, postalCode, city, contact, phone, email] = JSON.parse(shop) as string[]
  const complete = Boolean(name && street && postalCode && city)
  const q = (n: string) => `${carrier}.${n}`.replace(/["\\]/g, '')
  // Payload's own inputs carry the field path as their name; our address search carries it as data-wps-path.
  const css = on ? (props.hide ?? []).map((n) => `:is(.field-type.text,.field-type.number,.field-type.textarea):has(input[name="${q(n)}"]),[data-wps-path="${q(n)}"]`).join(',') + '{display:none}' : ''
  return (
    <div className="field-type wps-shared-sender" style={{ marginBottom: 'var(--base)' }}>
      {css ? <style>{css}</style> : null}
      <div className="field-description" style={{ margin: 0, display: 'block' }} aria-live="polite">
        {!on ? (
          t.own(props.carrierName ?? carrier)
        ) : complete ? (
          <>
            {t.used(props.carrierName ?? carrier)}
            <strong style={{ display: 'block', marginTop: 4, color: 'var(--theme-elevation-800)' }}>{[name, street, `${postalCode} ${city}`, contact, phone, email].filter(Boolean).join(', ')}</strong>
          </>
        ) : (
          <span style={{ color: 'var(--theme-warning-600, #b45309)' }}>{t.none}</span>
        )}
      </div>
    </div>
  )
}
