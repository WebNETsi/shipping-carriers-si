import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { PickupPoint } from '../types'
import type { PickupPointWithDistance } from './points'
import type { Cart, DeliveryOption } from './rates'
import { checkoutTexts, type CheckoutTexts } from './texts'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Checkout components for the storefront. Plain React, no dependency on
 * Payload's admin. They talk to the plugin's public endpoints
 * (`/api/shipping/options`, `/api/shipping/pickup-points`).
 *
 * Markup uses `wsc-*` classes. A small default stylesheet is included; pass
 * `styles={false}` to drop it and style the classes yourself, or override the
 * `--wsc-*` variables on `.wsc`.
 */

export type CheckoutCart = Pick<Cart, 'country' | 'weightGrams' | 'value' | 'payOnDelivery' | 'bulky'>

/** The map is optional and uses Leaflet, which your project installs and hands over: `{ leaflet: () => import('leaflet') }` (also import `leaflet/dist/leaflet.css`). */
export type MapConfig = {
  leaflet: () => Promise<any>
  /** Default: OpenStreetMap's tile server. For a busy shop use a tile provider you have an agreement with. */
  tileUrl?: string
  attribution?: string
  /** Colour of the pins. Default: `--wsc-accent`'s fallback #111827. */
  color?: string
}

export type DeliverySelection = {
  optionId: string
  option: DeliveryOption
  /** Set for options that need a pickup point, once the customer has chosen one. */
  pickupPoint: PickupPoint | null
  /** true when the choice is complete (a pickup option has its point). */
  complete: boolean
}

const CSS = `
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
`
const Styles = ({ on }: { on: boolean }) => (on ? <style data-wsc="">{CSS}</style> : null)

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
const money = (n: number, locale: string, currency: string) => {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(n)
  } catch {
    return `${n.toFixed(2)} ${currency}`
  }
}
const pointAddress = (p: PickupPoint) => [p.street, [p.postalCode, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')

// ─────────────────────────────── options hook ───────────────────────────────

export type UseDeliveryOptions = { options: DeliveryOption[]; loading: boolean; error: boolean; reload: () => void }

/** Fetches the delivery options for a cart and refetches when the cart changes. */
export function useDeliveryOptions(args: { cart: CheckoutCart; apiUrl?: string; locale?: string; skip?: boolean }): UseDeliveryOptions {
  const { cart, apiUrl = '/api', locale = 'sl', skip = false } = args
  const [state, setState] = useState<{ options: DeliveryOption[]; loading: boolean; error: boolean }>({ options: [], loading: !skip, error: false })
  const [tick, setTick] = useState(0)
  const key = JSON.stringify([cart.country, cart.weightGrams, cart.value, Boolean(cart.payOnDelivery), Boolean(cart.bulky), locale, apiUrl])
  useEffect(() => {
    if (skip) return
    const ctrl = new AbortController()
    setState((s) => ({ ...s, loading: true, error: false }))
    fetch(`${apiUrl}/shipping/options`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ country: cart.country, weightGrams: cart.weightGrams, value: cart.value, payOnDelivery: Boolean(cart.payOnDelivery), bulky: Boolean(cart.bulky), locale }),
      signal: ctrl.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status))
        const d = await r.json()
        setState({ options: Array.isArray(d.options) ? d.options : [], loading: false, error: false })
      })
      .catch((e) => {
        if (e?.name !== 'AbortError') setState({ options: [], loading: false, error: true })
      })
    return () => ctrl.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick, skip])
  return { ...state, reload: useCallback(() => setTick((n) => n + 1), []) }
}

// ───────────────────────────────── the map ─────────────────────────────────

function PointsMap(props: { map: MapConfig; points: PickupPointWithDistance[]; origin?: { lat: number; lng: number } | null; selectedId?: string; onSelect: (p: PickupPoint) => void; label: string }) {
  const { map, points, origin, selectedId, onSelect, label } = props
  const el = useRef<HTMLDivElement>(null)
  const inst = useRef<{ L: any; map: any; layer: any } | null>(null)
  const [ready, setReady] = useState(false)
  const select = useRef(onSelect)
  select.current = onSelect

  useEffect(() => {
    let gone = false
    map
      .leaflet()
      .then((mod) => {
        if (gone || !el.current) return
        const L = mod?.default ?? mod
        const m = L.map(el.current, { scrollWheelZoom: false }).setView([46.12, 14.82], 8)
        L.tileLayer(map.tileUrl ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: map.attribution ?? '© OpenStreetMap', maxZoom: 19 }).addTo(m)
        inst.current = { L, map: m, layer: L.layerGroup().addTo(m) }
        setReady(true)
      })
      .catch(() => undefined)
    return () => {
      gone = true
      inst.current?.map.remove()
      inst.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const i = inst.current
    if (!ready || !i) return
    i.layer.clearLayers()
    const color = map.color ?? '#111827'
    const coords: [number, number][] = []
    for (const p of points) {
      if (typeof p.lat !== 'number' || typeof p.lng !== 'number') continue
      const on = p.id === selectedId
      const marker = i.L.circleMarker([p.lat, p.lng], { radius: on ? 10 : 7, color, weight: on ? 3 : 1.5, fillColor: on ? color : '#fff', fillOpacity: 1 })
      marker.bindTooltip(p.name)
      marker.on('click', () => select.current(p))
      marker.addTo(i.layer)
      coords.push([p.lat, p.lng])
    }
    if (origin) i.L.circleMarker([origin.lat, origin.lng], { radius: 5, color: '#2563eb', weight: 2, fillColor: '#2563eb', fillOpacity: 0.4 }).addTo(i.layer)
    const sel = points.find((p) => p.id === selectedId && typeof p.lat === 'number')
    if (sel) i.map.setView([sel.lat, sel.lng], Math.max(i.map.getZoom?.() ?? 0, 14))
    else if (coords.length) i.map.fitBounds(origin ? [...coords.slice(0, 6), [origin.lat, origin.lng]] : coords, { padding: [24, 24], maxZoom: 15 })
  }, [ready, points, origin, selectedId, map.color])

  return <div ref={el} className="wsc-map" role="application" aria-label={label} />
}

// ─────────────────────────────── pickup picker ───────────────────────────────

export type PickupPointPickerProps = {
  /** Carrier id — the first part of the option id. */
  carrier: string
  value?: PickupPoint | null
  onChange: (point: PickupPoint | null) => void
  /** The customer's delivery address, to start with the nearest points: "Celovška cesta 492, 1210 Ljubljana". */
  address?: string
  country?: string
  payOnDelivery?: boolean
  apiUrl?: string
  locale?: string
  limit?: number
  map?: MapConfig
  texts?: Partial<CheckoutTexts>
  className?: string
  styles?: boolean
}

type PointsState = { points: PickupPointWithDistance[]; origin: ({ lat: number; lng: number; label?: string }) | null; attribution?: string; status: 'idle' | 'loading' | 'done' | 'error' }

/** Search box, list of the nearest parcel shops / lockers, and (optionally) a map. */
export function PickupPointPicker(props: PickupPointPickerProps) {
  const { carrier, value, onChange, address, country = 'SI', payOnDelivery, apiUrl = '/api', locale = 'sl', limit = 20, map, className, styles = true } = props
  const t = useMemo(() => checkoutTexts(locale, props.texts), [locale, props.texts])
  const [query, setQuery] = useState(address ?? '')
  const [state, setState] = useState<PointsState>({ points: [], origin: null, status: 'idle' })
  const [note, setNote] = useState('')
  const [open, setOpen] = useState(!value)
  const ctrl = useRef<AbortController | null>(null)
  const inputId = useId()

  const load = useCallback(
    (params: Record<string, string>) => {
      ctrl.current?.abort()
      const c = new AbortController()
      ctrl.current = c
      setNote('')
      setState((s) => ({ ...s, status: 'loading' }))
      const qs = new URLSearchParams({ carrier, country, limit: String(limit), ...(payOnDelivery ? { cod: '1' } : {}), ...params })
      fetch(`${apiUrl}/shipping/pickup-points?${qs}`, { signal: c.signal })
        .then(async (r) => {
          if (!r.ok) throw new Error(String(r.status))
          const d = await r.json()
          setState({ points: Array.isArray(d.points) ? d.points : [], origin: d.origin ?? null, attribution: d.attribution, status: 'done' })
        })
        .catch((e) => {
          if (e?.name !== 'AbortError') setState({ points: [], origin: null, status: 'error' })
        })
    },
    [apiUrl, carrier, country, limit, payOnDelivery],
  )

  // Start from the customer's address; search again when the carrier or the payment method changes.
  useEffect(() => {
    const q = (query || address || '').trim()
    if (q.length >= 2) load({ q })
    else setState({ points: [], origin: null, status: 'idle' })
    return () => ctrl.current?.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, address])

  // The chosen point may stop being valid (carrier changed, or it takes no cash and the customer now pays on delivery).
  useEffect(() => {
    if (value && payOnDelivery && value.cod === false) onChange(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payOnDelivery])

  const submit = (e?: React.FormEvent | React.KeyboardEvent) => {
    e?.preventDefault()
    if (query.trim().length >= 2) load({ q: query.trim() })
  }
  const locate = () => {
    if (!('geolocation' in navigator)) return setNote(t.locationFailed)
    navigator.geolocation.getCurrentPosition(
      (pos) => load({ lat: String(pos.coords.latitude), lng: String(pos.coords.longitude) }),
      () => setNote(t.locationFailed),
      { timeout: 8000, maximumAge: 300_000 },
    )
  }
  const choose = (p: PickupPoint) => {
    onChange(p)
    setOpen(false)
  }
  const typeName = (p: PickupPoint) => (p.type === 'locker' || p.type === 'safebox' ? t.locker : p.type ? t.parcelshop : '')

  if (value && !open) {
    return (
      <div className={['wsc', 'wsc-picker', className].filter(Boolean).join(' ')}>
        <Styles on={styles} />
        <div className="wsc-chosen">
          <span>
            <span className="wsc-point-name">{value.name}</span>
            <span className="wsc-muted">{pointAddress(value)}</span>
          </span>
          <button type="button" className="wsc-btn" onClick={() => setOpen(true)}>
            {t.change}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className={['wsc', 'wsc-picker', className].filter(Boolean).join(' ')}>
      <Styles on={styles} />
      {/* Not a <form>: the picker usually sits inside the checkout form, and forms cannot nest. */}
      <div className="wsc-search" role="search">
        <label htmlFor={inputId} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
          {t.searchPlaceholder}
        </label>
        <input
          id={inputId}
          type="search"
          value={query}
          placeholder={t.searchPlaceholder}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit(e)
          }}
        />
        <button type="button" className="wsc-btn wsc-btn-primary" onClick={() => submit()} disabled={state.status === 'loading'}>
          {state.status === 'loading' ? t.searching : t.search}
        </button>
        <button type="button" className="wsc-btn" onClick={locate}>
          {t.useLocation}
        </button>
      </div>

      <div aria-live="polite">
        {note && <p className="wsc-error">{note}</p>}
        {state.status === 'error' && <p className="wsc-error">{t.error}</p>}
        {state.status === 'done' && !state.points.length && <p className="wsc-muted">{t.noPoints}</p>}
        {state.status === 'done' && state.points.length > 0 && state.origin?.label && <p className="wsc-muted">{fill(t.nearTo, { label: state.origin.label })}</p>}
      </div>

      {state.points.length > 0 && (
        <div className="wsc-picker-body" data-map={Boolean(map)}>
          <ul className="wsc-points">
            {state.points.map((p) => (
              <li key={p.id}>
                <button type="button" className="wsc-point" aria-pressed={value?.id === p.id} onClick={() => choose(p)}>
                  <span>
                    <span className="wsc-point-name">{p.name}</span>
                    <span className="wsc-muted">
                      {[typeName(p), pointAddress(p), !payOnDelivery && p.cod === false ? t.noCod : ''].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  {typeof p.distanceKm === 'number' && <span className="wsc-muted wsc-point-dist">{p.distanceKm < 10 ? p.distanceKm.toFixed(1) : Math.round(p.distanceKm)} km</span>}
                </button>
              </li>
            ))}
          </ul>
          {map && <PointsMap map={map} points={state.points} origin={state.origin} selectedId={value?.id} onSelect={choose} label={t.map} />}
        </div>
      )}
      {state.attribution && state.points.length > 0 && <p className="wsc-muted wsc-attribution">{state.attribution}</p>}
    </div>
  )
}

// ─────────────────────────────── option list ───────────────────────────────

export type DeliveryOptionsProps = {
  cart: CheckoutCart
  /** Controlled value: the selected option id and pickup point. */
  value?: { optionId?: string | null; pickupPoint?: PickupPoint | null } | null
  onChange: (selection: DeliverySelection | null) => void
  /** The customer's address, passed to the pickup picker. */
  address?: string
  apiUrl?: string
  locale?: string
  currency?: string
  /** Select the cheapest option when nothing is selected yet. Default true. */
  autoSelect?: boolean
  map?: MapConfig
  texts?: Partial<CheckoutTexts>
  className?: string
  styles?: boolean
  /** Name of the radio group. Default `delivery`. */
  name?: string
  /** Options you fetched yourself (server component, own route) — skips the request. */
  options?: DeliveryOption[]
}

/** Radio list of the delivery options with prices; a pickup option opens the pickup-point picker. */
export function DeliveryOptions(props: DeliveryOptionsProps) {
  const { cart, value, onChange, address, apiUrl = '/api', locale = 'sl', currency = 'EUR', autoSelect = true, map, className, styles = true, name = 'delivery' } = props
  const t = useMemo(() => checkoutTexts(locale, props.texts), [locale, props.texts])
  const fetched = useDeliveryOptions({ cart, apiUrl, locale, skip: Boolean(props.options) })
  const options = props.options ?? fetched.options
  const selectedId = value?.optionId ?? null
  const point = value?.pickupPoint ?? null
  const emit = useRef(onChange)
  emit.current = onChange

  const pick = useCallback((o: DeliveryOption, p: PickupPoint | null) => {
    const usable = o.needsPickupPoint ? p : null
    emit.current({ optionId: o.id, option: o, pickupPoint: usable, complete: !o.needsPickupPoint || Boolean(usable) })
  }, [])

  // Keep the parent in step when the options change under the selection: prices
  // move with the cart, and an option can disappear (weight, country, payment).
  const signature = options.map((o) => `${o.id}:${o.total}`).join('|')
  useEffect(() => {
    if (!props.options && (fetched.loading || fetched.error)) return
    const current = options.find((o) => o.id === selectedId)
    if (current) pick(current, point)
    else if (selectedId) emit.current(null)
    else if (autoSelect && options[0]) pick(options[0], null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, fetched.loading, fetched.error])

  const cls = ['wsc', 'wsc-options', className].filter(Boolean).join(' ')
  if (!props.options && fetched.loading && !options.length) {
    return (
      <div className={cls} aria-busy="true">
        <Styles on={styles} />
        <p className="wsc-muted">{t.loading}</p>
      </div>
    )
  }
  if (!props.options && fetched.error) {
    return (
      <div className={cls}>
        <Styles on={styles} />
        <p className="wsc-error" role="alert">
          {t.error}{' '}
          <button type="button" className="wsc-btn" onClick={fetched.reload}>
            {t.retry}
          </button>
        </p>
      </div>
    )
  }
  if (!options.length) {
    return (
      <div className={cls}>
        <Styles on={styles} />
        <p className="wsc-muted">{t.none}</p>
      </div>
    )
  }

  return (
    <div className={cls} role="radiogroup">
      <Styles on={styles} />
      {options.map((o) => {
        const on = o.id === selectedId
        const days = o.days ? fill(o.days.from === o.days.to ? t.day : t.days, o.days) : ''
        const meta = [days, !o.free && o.amountToFree && o.amountToFree > 0 ? fill(t.amountToFree, { amount: money(o.amountToFree, locale, currency) }) : '', cart.payOnDelivery && o.codFee > 0 ? fill(t.codFee, { amount: money(o.codFee, locale, currency) }) : ''].filter(Boolean)
        return (
          <div key={o.id} className="wsc-option" data-selected={on} data-option={o.id}>
            <label className="wsc-option-head">
              <input type="radio" name={name} value={o.id} checked={on} onChange={() => pick(o, o.id === selectedId ? point : null)} />
              <span className="wsc-option-main">
                <span className="wsc-option-label">{o.label}</span>
                {meta.length > 0 && <span className="wsc-option-meta" style={{ display: 'block' }}>{meta.join(' · ')}</span>}
              </span>
              <span className="wsc-option-price">{o.free ? t.free : money(o.price, locale, currency)}</span>
            </label>
            {on && o.needsPickupPoint && (
              <div className="wsc-option-body">
                {!point && <p className="wsc-muted">{t.choosePoint}</p>}
                <PickupPointPicker
                  carrier={o.carrier}
                  value={point}
                  onChange={(p) => pick(o, p)}
                  address={address}
                  country={cart.country}
                  payOnDelivery={cart.payOnDelivery}
                  apiUrl={apiUrl}
                  locale={locale}
                  map={map}
                  texts={props.texts}
                  styles={false}
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

export { CHECKOUT_TEXTS, checkoutTexts, type CheckoutTexts } from './texts'
export type { DeliveryOption, PickupPoint }
