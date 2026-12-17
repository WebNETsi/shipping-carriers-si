import React, { useEffect, useId, useRef, useState } from 'react'
import { SelectInput, useConfig, useField, useForm, useFormFields, useTranslation } from '@payloadcms/ui'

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
      placeholder={pickLabel(placeholder, lang) || undefined}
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
    <div className="field-type text wps-address-search" style={{ position: 'relative', marginBottom: 'var(--base)' }}>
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
@media (min-width:1280px){
  .render-fields:has(> .wps-email-preview){display:grid;grid-template-columns:minmax(0,1fr) minmax(400px,44%);column-gap:calc(var(--base)*1.2);align-items:start}
  .render-fields:has(> .wps-email-preview) > *{grid-column:1;min-width:0}
  .render-fields:has(> .wps-email-preview) > .wps-email-preview{grid-column:2;grid-row:1 / span 40;position:sticky;top:calc(var(--doc-controls-height,0px) + var(--app-header-height,0px) + 16px);margin-bottom:0}
}
@media (prefers-reduced-motion:reduce){.wps-ep-stage{transition:none}}
`

type Preview = { subject: string; html: string; locale: string; from?: string | null; customTemplate?: boolean; sample?: boolean; orderNumber?: string | number | null }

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
.wps-carriers small{display:block;font-weight:400;font-size:12px;color:var(--theme-elevation-500)}
@media (prefers-reduced-motion:reduce){.wps-carriers .wps-sw,.wps-carriers .wps-sw::after{transition:none}}
`

const TAB_BUTTONS = '.wps-carriers ~ .tabs-field > .tabs-field__tabs-wrap > .tabs-field__tabs > .tabs-field__tab-button'

function CarrierSwitch({ id, name, checked, lang }: { id: string; name: string; checked: boolean; lang: 'sl' | 'en' }) {
  const { setValue } = useField<boolean>({ path: `${id}.enabled` })
  return (
    <li>
      <label data-on={checked}>
        <input type="checkbox" role="switch" checked={checked} onChange={(e) => setValue(e.target.checked)} />
        <span className="wps-sw" aria-hidden="true" />
        <span>
          {name}
          <small>{checked ? (lang === 'sl' ? 'Vklopljen' : 'On') : lang === 'sl' ? 'Izklopljen' : 'Off'}</small>
        </span>
      </label>
    </li>
  )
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
          <CarrierSwitch key={c.id} id={c.id} name={c.name} checked={state[i] === '1'} lang={lang} />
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
