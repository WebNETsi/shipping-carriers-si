import type { CollectionConfig, Endpoint, Field, Payload, PayloadRequest } from 'payload'
import {
  geocodeGurs,
  GURS_ATTRIBUTION,
  nearestPoints,
  normaliseRates,
  quoteOptions,
  searchPoints,
  verifySelection,
  type CarrierRates,
  type Cart,
  type DeliveryOption,
  type GeocodedAddress,
  type LatLng,
  type PickupPointWithDistance,
  type RatedCarrier,
} from '../checkout'
import { ShippingError, ShippingValidationError, type Carrier, type PickupPoint } from '../index'
import { choiceField, COUNTRY_OPTIONS } from './fields'
import { loadSettings, resolveCarriers } from './settings'
import type { Doc, ResolvedOptions } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Checkout for the storefront: which delivery options a cart has and what
 * they cost, the list of parcel shops and lockers, and address search.
 *
 * The same functions back the public endpoints and are available to your own
 * server code through `shippingCheckout(payload)`.
 */

// ───────────────────────────── settings fields ─────────────────────────────

const L = (sl: string, en: string) => ({ sl, en })

function ratesGroup(name: 'door' | 'pickup', carrier: Carrier): Field {
  const door = name === 'door'
  return {
    type: 'collapsible',
    label: door ? L('Cenik — dostava na dom', 'Price list — home delivery') : L('Cenik — prevzem v paketomatu / na prevzemnem mestu', 'Price list — parcel locker / parcel shop'),
    admin: { initCollapsed: true },
    fields: [
      {
        name,
        type: 'group',
        label: false,
        fields: [
          {
            type: 'row',
            fields: [
              { name: 'enabled', type: 'checkbox', defaultValue: false, label: L('Ponudi kupcem v košarici', 'Offer at checkout'), admin: { width: '40%' } },
              {
                name: 'label',
                type: 'text',
                label: L('Ime v košarici (neobvezno)', 'Name at checkout (optional)'),
                admin: { width: '60%', description: L(`Prazno = »${door ? 'Dostava na dom' : 'Prevzem v paketomatu ali na prevzemnem mestu'} — ${carrier.name}« v jeziku kupca.`, `Empty = the default name with “${carrier.name}”, in the customer’s language.`) },
              },
            ],
          },
          {
            name: 'zones',
            type: 'array',
            label: L('Območja in cene', 'Zones and prices'),
            labels: { singular: L('Območje', 'Zone'), plural: L('Območja', 'Zones') },
            admin: { description: L('Vsako območje je skupina držav z istim cenikom. Država brez območja nima te dostave.', 'A zone is a group of countries with one price list. A country in no zone does not get this delivery.') },
            fields: [
              choiceField({
                name: 'countries',
                label: L('Države', 'Countries'),
                required: true,
                multiple: true,
                allowOther: true,
                options: COUNTRY_OPTIONS,
                description: L('Izberite eno ali več držav z istim cenikom. »Vse ostale države« zajame vse, ki niso v nobenem drugem območju.', 'Pick one or more countries that share this price list. “Every other country” covers all that are in no other zone.'),
              }),
              {
                name: 'brackets',
                type: 'array',
                label: L('Cene po teži', 'Prices by weight'),
                labels: { singular: L('Razred', 'Bracket'), plural: L('Razredi', 'Brackets') },
                admin: { description: L('Velja prvi razred, v katerega paket še sodi. Težjega paketa od zadnjega razreda ta dostava ne sprejme.', 'The first bracket the parcel fits into applies. A parcel heavier than the last bracket cannot use this delivery.') },
                fields: [
                  {
                    type: 'row',
                    fields: [
                      { name: 'upToKg', type: 'number', required: true, min: 0, label: L('Do teže (kg)', 'Up to (kg)'), admin: { width: '50%', step: 0.1 } },
                      { name: 'price', type: 'number', required: true, min: 0, label: L('Cena (€)', 'Price (€)'), admin: { width: '50%', step: 0.01 } },
                    ],
                  },
                ],
              },
              {
                type: 'row',
                fields: [
                  { name: 'freeOver', type: 'number', min: 0, label: L('Brezplačno nad zneskom (€)', 'Free over (€)'), admin: { width: '50%', description: L('0 ali prazno = nikoli brezplačno.', '0 or empty = never free.') } },
                  { name: 'freeMaxKg', type: 'number', min: 0, label: L('Brezplačno le do teže (kg)', 'Free only up to (kg)'), admin: { width: '50%', description: L('0 ali prazno = brez omejitve.', '0 or empty = no limit.') } },
                ],
              },
            ],
          },
          {
            type: 'row',
            fields: [
              ...(carrier.capabilities.cod
                ? ([
                    { name: 'cod', type: 'checkbox', defaultValue: true, label: L('Dovoli plačilo po povzetju', 'Allow cash on delivery'), admin: { width: '25%' } },
                    { name: 'codFee', type: 'number', min: 0, label: L('Doplačilo za povzetje (€)', 'COD surcharge (€)'), admin: { width: '25%', step: 0.01 } },
                  ] as Field[])
                : []),
              { name: 'maxKg', type: 'number', min: 0, label: L('Največja teža (kg)', 'Maximum weight (kg)'), admin: { width: '20%', description: L('Prazno = po ceniku.', 'Empty = by the price list.') } },
              { name: 'daysFrom', type: 'number', min: 0, label: L('Rok dostave od (dni)', 'Delivery from (days)'), admin: { width: '15%' } },
              { name: 'daysTo', type: 'number', min: 0, label: L('do (dni)', 'to (days)'), admin: { width: '15%' } },
            ],
          },
        ],
      },
    ],
  } as Field
}

/** The price-list fields of one carrier's settings tab. */
export const ratesFields = (carrier: Carrier): Field[] => [ratesGroup('door', carrier), ...(carrier.capabilities.pickupDelivery ? [ratesGroup('pickup', carrier)] : [])]

// ───────────────────────── order field + collection ─────────────────────────

/** What the customer chose at checkout — written by your order code from `verify()`, read by the shipping panel. */
export const deliveryField = (name = 'delivery'): Field => ({
  name,
  type: 'group',
  label: L('Izbrana dostava', 'Chosen delivery'),
  admin: { readOnly: true },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'optionId', type: 'text', label: L('Način', 'Option'), admin: { width: '25%' } },
        { name: 'carrier', type: 'text', label: L('Prevoznik', 'Carrier'), admin: { width: '25%' } },
        { name: 'type', type: 'text', label: L('Vrsta', 'Type'), admin: { width: '25%' } },
        { name: 'label', type: 'text', label: L('Ime', 'Name'), admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'price', type: 'number', label: L('Cena dostave (€)', 'Delivery price (€)'), admin: { width: '25%' } },
        { name: 'codFee', type: 'number', label: L('Doplačilo za povzetje (€)', 'COD surcharge (€)'), admin: { width: '25%' } },
        { name: 'pickupPointId', type: 'text', label: L('Oznaka prevzemnega mesta', 'Pickup point code'), admin: { width: '25%' } },
        { name: 'pickupPointType', type: 'text', label: L('Vrsta prevzemnega mesta', 'Pickup point type'), admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'pickupPointName', type: 'text', label: L('Prevzemno mesto', 'Pickup point'), admin: { width: '50%' } },
        { name: 'pickupPointAddress', type: 'text', label: L('Naslov prevzemnega mesta', 'Pickup point address'), admin: { width: '50%' } },
      ],
    },
  ],
})

/** Parcel shops and lockers, per carrier. Filled by "sync" (carriers with an API list) or "import" (a list you got from the carrier). */
export function pickupPointsCollection(o: ResolvedOptions, access: (args: { req: PayloadRequest }) => boolean | Promise<boolean>): CollectionConfig {
  return {
    slug: o.checkout!.pointsSlug,
    labels: { singular: L('Prevzemno mesto', 'Pickup point'), plural: L('Prevzemna mesta', 'Pickup points') },
    admin: { useAsTitle: 'name', defaultColumns: ['name', 'carrier', 'code', 'postalCode', 'city', 'active'], ...(o.settings?.group ? { group: o.settings.group } : {}) },
    // The storefront reads through the plugin's endpoint, not through the collection's API.
    access: { read: access as any, create: access as any, update: access as any, delete: access as any },
    fields: [
      {
        type: 'row',
        fields: [
          choiceField({ name: 'carrier', label: L('Prevoznik', 'Carrier'), required: true, index: true, width: '25%', options: o.carriers.map((c) => ({ label: c.name, value: c.id })) }),
          { name: 'code', type: 'text', required: true, index: true, label: L('Oznaka pri prevozniku', 'Carrier code'), admin: { width: '25%' } },
          choiceField({ name: 'type', label: L('Vrsta', 'Type'), width: '25%', allowOther: true, options: [{ value: 'locker', label: L('Paketomat', 'Parcel locker') }, { value: 'parcelshop', label: L('Prevzemno mesto', 'Parcel shop') }] }),
          { name: 'active', type: 'checkbox', defaultValue: true, index: true, label: L('Aktivno', 'Active'), admin: { width: '25%' } },
        ],
      },
      { name: 'name', type: 'text', required: true, label: L('Ime', 'Name') },
      {
        type: 'row',
        fields: [
          { name: 'street', type: 'text', label: L('Naslov', 'Street'), admin: { width: '40%' } },
          { name: 'postalCode', type: 'text', index: true, label: L('Poštna številka', 'Postal code'), admin: { width: '20%' } },
          { name: 'city', type: 'text', label: L('Kraj', 'City'), admin: { width: '25%' } },
          { name: 'country', type: 'text', defaultValue: 'SI', label: L('Država', 'Country'), admin: { width: '15%' } },
        ],
      },
      {
        type: 'row',
        fields: [
          { name: 'lat', type: 'number', label: L('Zemljepisna širina', 'Latitude'), admin: { width: '25%', step: 0.000001 } },
          { name: 'lng', type: 'number', label: L('Zemljepisna dolžina', 'Longitude'), admin: { width: '25%', step: 0.000001 } },
          { name: 'cod', type: 'checkbox', defaultValue: true, label: L('Plačilo po povzetju', 'Cash on delivery'), admin: { width: '25%' } },
          { name: 'syncedAt', type: 'date', label: L('Osveženo', 'Synced'), admin: { width: '25%', readOnly: true } },
        ],
      },
    ],
  }
}

// ──────────────────────────────── the service ────────────────────────────────

export type DeliverySelection = { cart: Cart; optionId: string; pickupPointId?: string | null; locale?: string }
export type VerifiedDelivery = {
  option: DeliveryOption
  point: PickupPoint | null
  /** Ready to store in the order's delivery group. */
  delivery: Doc
}
export type PointsQuery = { carrier: string; lat?: number; lng?: number; q?: string; country?: string; limit?: number; payOnDelivery?: boolean }
export type PointsResult = { points: PickupPointWithDistance[]; origin?: (LatLng & { label?: string }) | null; attribution?: string }

export type ShippingCheckout = {
  /** The delivery options for a cart, cheapest first. */
  options(cart: Cart, opts?: { locale?: string; req?: PayloadRequest }): Promise<DeliveryOption[]>
  /** The check to run on the server when the order is placed. Throws `ShippingValidationError` with a message for the customer. */
  verify(sel: DeliverySelection, opts?: { req?: PayloadRequest }): Promise<VerifiedDelivery>
  /** Pickup points of a carrier: nearest to coordinates or to an address, or matching a text. */
  points(q: PointsQuery): Promise<PointsResult>
  geocode(query: string, country?: string): Promise<{ results: GeocodedAddress[]; attribution?: string }>
  /** Pull the list from the carrier's API into the collection. */
  sync(carrierId: string, opts?: { req?: PayloadRequest }): Promise<{ created: number; updated: number; deactivated: number; total: number }>
  /** Store a list you got from the carrier some other way. `replace` deactivates stored points that are not in the list. */
  importPoints(carrierId: string, points: PickupPoint[], opts?: { replace?: boolean }): Promise<{ created: number; updated: number; deactivated: number; total: number }>
}

const POINTS_TTL = 10 * 60_000
const GEOCODE_TTL = 24 * 60 * 60_000
const GEOCODE_MAX = 2000

const toPoint = (d: Doc): PickupPoint => ({
  id: String(d.code),
  name: String(d.name ?? ''),
  type: d.type || undefined,
  street: d.street || undefined,
  postalCode: d.postalCode || undefined,
  city: d.city || undefined,
  country: d.country || undefined,
  lat: typeof d.lat === 'number' ? d.lat : undefined,
  lng: typeof d.lng === 'number' ? d.lng : undefined,
  cod: d.cod !== false,
})

export function createCheckout(o: ResolvedOptions, payload: Payload): ShippingCheckout {
  if (!o.checkout) throw new Error('@webnetsi/shipping-carriers: checkout is switched off (checkout: false).')
  const ck = o.checkout
  const pointsCache = new Map<string, { at: number; points: PickupPoint[] }>()
  const geoCache = new Map<string, { at: number; results: GeocodedAddress[] }>()
  const fakeReq = (req?: PayloadRequest) => req ?? ({ payload, context: {} } as unknown as PayloadRequest)

  const rated = async (req: PayloadRequest): Promise<RatedCarrier[]> => {
    const saved = await loadSettings(o, req)
    const carriers = await resolveCarriers(o, req, saved)
    const out: RatedCarrier[] = []
    for (const rc of carriers) {
      // Only carriers that can actually ship: enabled and with working settings.
      if (!rc.client) continue
      const screen = normaliseRates(saved?.[rc.carrier.id])
      const code = (await ck.rates?.({ req, carrier: rc.carrier })) ?? null
      out.push({ carrier: rc.carrier, rates: code ? ({ ...screen, ...Object.fromEntries(Object.entries(code).filter(([, v]) => v)) } as CarrierRates) : screen })
    }
    return out
  }

  const storedPoints = async (carrierId: string): Promise<PickupPoint[]> => {
    const hit = pointsCache.get(carrierId)
    if (hit && Date.now() - hit.at < POINTS_TTL) return hit.points
    const r = await payload.find({
      collection: ck.pointsSlug as any,
      where: { and: [{ carrier: { equals: carrierId } }, { active: { equals: true } }] },
      limit: 20000,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    const points = (r.docs as Doc[]).map(toPoint)
    pointsCache.set(carrierId, { at: Date.now(), points })
    return points
  }

  const geocode: ShippingCheckout['geocode'] = async (query, country = 'SI') => {
    const q = String(query ?? '').trim().slice(0, 120)
    const c = String(country || 'SI').toUpperCase()
    if (q.length < 2 || ck.geocode === false) return { results: [] }
    const key = `${c}|${q.toLowerCase()}`
    const hit = geoCache.get(key)
    const gurs = !ck.geocode && c === 'SI'
    const attribution = gurs ? GURS_ATTRIBUTION : undefined
    if (hit && Date.now() - hit.at < GEOCODE_TTL) return { results: hit.results, attribution }
    let results: GeocodedAddress[] = []
    if (ck.geocode) results = await ck.geocode({ query: q, country: c })
    else if (gurs) results = await geocodeGurs(q)
    if (geoCache.size >= GEOCODE_MAX) geoCache.delete(geoCache.keys().next().value as string)
    geoCache.set(key, { at: Date.now(), results })
    return { results, attribution }
  }

  const points: ShippingCheckout['points'] = async (q) => {
    const carrierId = String(q.carrier ?? '')
    if (!o.carriers.some((c) => c.id === carrierId)) return { points: [] }
    const limit = Math.min(Math.max(Math.trunc(Number(q.limit) || 20), 1), 100)
    let all = await storedPoints(carrierId)
    if (q.country) all = all.filter((p) => !p.country || p.country.toUpperCase() === String(q.country).toUpperCase())
    if (q.payOnDelivery) all = all.filter((p) => p.cod !== false)
    const lat = Number(q.lat)
    const lng = Number(q.lng)
    if (q.lat != null && q.lng != null && Number.isFinite(lat) && Number.isFinite(lng)) return { points: nearestPoints(all, { lat, lng }, limit), origin: { lat, lng } }
    const text = String(q.q ?? '').trim()
    if (!text) return { points: [] }
    // An address first: the nearest points to where the customer lives. If the
    // address is not found (or the register is down), fall back to matching the text.
    try {
      const g = await geocode(text, q.country ?? 'SI')
      const hit = g.results[0]
      if (hit) return { points: nearestPoints(all, hit, limit), origin: { lat: hit.lat, lng: hit.lng, label: hit.label }, attribution: g.attribution }
    } catch {
      /* fall through to the text search */
    }
    return { points: searchPoints(all, text, limit), origin: null }
  }

  const upsert = async (carrierId: string, list: PickupPoint[], replace: boolean) => {
    if (!o.carriers.some((c) => c.id === carrierId)) throw new ShippingError(`Neznan prevoznik »${carrierId}«.`)
    const clean = new Map<string, PickupPoint>()
    for (const p of list ?? []) {
      const id = String(p?.id ?? '').trim()
      if (id && String(p.name ?? '').trim()) clean.set(id, { ...p, id })
    }
    if (replace && !clean.size) throw new ShippingError('Seznam prevzemnih mest je prazen — obstoječa mesta ostanejo nespremenjena.')
    const existing = await payload.find({ collection: ck.pointsSlug as any, where: { carrier: { equals: carrierId } }, limit: 50000, pagination: false, depth: 0, overrideAccess: true })
    const byCode = new Map((existing.docs as Doc[]).map((d) => [String(d.code), d]))
    const now = new Date().toISOString()
    let created = 0
    let updated = 0
    let deactivated = 0
    for (const p of clean.values()) {
      const data = {
        carrier: carrierId,
        code: p.id,
        name: String(p.name).trim(),
        type: p.type ?? null,
        street: p.street ?? null,
        postalCode: p.postalCode ?? null,
        city: p.city ?? null,
        country: (p.country || 'SI').toUpperCase(),
        lat: Number.isFinite(Number(p.lat)) && p.lat != null ? Number(p.lat) : null,
        lng: Number.isFinite(Number(p.lng)) && p.lng != null ? Number(p.lng) : null,
        cod: p.cod !== false,
        active: true,
        syncedAt: now,
      }
      const old = byCode.get(p.id)
      if (!old) {
        await payload.create({ collection: ck.pointsSlug as any, data: data as any, overrideAccess: true })
        created++
      } else {
        const same = (['name', 'type', 'street', 'postalCode', 'city', 'country', 'lat', 'lng'] as const).every((k) => (old[k] ?? null) === (data[k] ?? null)) && old.cod !== false === data.cod && old.active === true
        if (!same) {
          await payload.update({ collection: ck.pointsSlug as any, id: old.id, data: data as any, overrideAccess: true })
          updated++
        }
      }
    }
    if (replace) {
      for (const [code, d] of byCode) {
        if (!clean.has(code) && d.active !== false) {
          await payload.update({ collection: ck.pointsSlug as any, id: d.id, data: { active: false } as any, overrideAccess: true })
          deactivated++
        }
      }
    }
    pointsCache.delete(carrierId)
    return { created, updated, deactivated, total: clean.size }
  }

  return {
    options: async (cart, opts = {}) => quoteOptions({ cart, carriers: await rated(fakeReq(opts.req)), locale: opts.locale }),

    verify: async (sel, opts = {}) => {
      const option = verifySelection({ ...sel, carriers: await rated(fakeReq(opts.req)) })
      let point: PickupPoint | null = null
      if (option.needsPickupPoint) {
        const en = (sel.locale ?? 'sl') !== 'sl'
        const id = String(sel.pickupPointId).trim()
        const list = await storedPoints(option.carrier)
        point = list.find((p) => p.id === id) ?? null
        // With a stored list the point must be on it; without one (list not imported yet) the code is taken as given.
        if (list.length && !point) throw new ShippingValidationError([en ? 'The chosen pickup point is no longer available. Please choose another.' : 'Izbrano prevzemno mesto ni več na voljo. Izberite drugega.'])
        if (point && sel.cart.payOnDelivery && point.cod === false) throw new ShippingValidationError([en ? 'This pickup point does not accept cash on delivery.' : 'To prevzemno mesto ne omogoča plačila po povzetju.'])
      }
      return {
        option,
        point,
        delivery: {
          optionId: option.id,
          carrier: option.carrier,
          type: option.type,
          label: option.label,
          price: option.price,
          codFee: sel.cart.payOnDelivery ? option.codFee : 0,
          pickupPointId: option.needsPickupPoint ? String(sel.pickupPointId).trim() : null,
          pickupPointType: point?.type ?? null,
          pickupPointName: point?.name ?? null,
          pickupPointAddress: point ? [point.street, [point.postalCode, point.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') : null,
        },
      }
    },

    points,
    geocode,

    sync: async (carrierId, opts = {}) => {
      const req = fakeReq(opts.req)
      const rc = (await resolveCarriers(o, req, await loadSettings(o, req))).find((c) => c.carrier.id === carrierId)
      if (!rc?.client) throw new ShippingError(`Prevoznik »${carrierId}« ni nastavljen.`)
      if (!rc.client.pickupPoints) throw new ShippingError(`${rc.carrier.name} seznama prevzemnih mest ne ponuja prek vmesnika. Uvozite seznam, ki ga dobite od prevoznika.`)
      return upsert(carrierId, await rc.client.pickupPoints(), true)
    },

    importPoints: (carrierId, list, opts = {}) => upsert(carrierId, list, opts.replace === true),
  }
}

/** Key under `config.custom` where the plugin leaves its resolved options. */
export const CUSTOM_KEY = 'shippingCarriers'
const instances = new WeakMap<object, ShippingCheckout>()

/**
 * The checkout functions for your own server code (order creation, a cart
 * route, a script):
 *
 *   const checkout = shippingCheckout(payload)
 *   const { option, delivery } = await checkout.verify({ cart, optionId, pickupPointId })
 */
export function shippingCheckout(payload: Payload): ShippingCheckout {
  const hit = instances.get(payload)
  if (hit) return hit
  const o = (payload.config as any)?.custom?.[CUSTOM_KEY] as ResolvedOptions | undefined
  if (!o) throw new Error('@webnetsi/shipping-carriers: shippingPlugin is not in this Payload config.')
  const made = createCheckout(o, payload)
  instances.set(payload, made)
  return made
}

// ──────────────────────────────── endpoints ────────────────────────────────

/**
 * `GET /api/shipping/address-search?q=` — the address search box on the
 * settings screen (GURS). For staff only; always present, whether or not the
 * storefront checkout is switched on.
 */
export function addressSearchEndpoint(staff: (args: { req: PayloadRequest }) => boolean | Promise<boolean>): Endpoint {
  const cache = new Map<string, { at: number; results: GeocodedAddress[] }>()
  return {
    path: '/shipping/address-search',
    method: 'get',
    handler: async (req) => {
      if (!req.user || !(await staff({ req }))) return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403, headers: { 'Content-Type': 'application/json' } })
      const q = (new URL(req.url ?? 'http://x').searchParams.get('q') ?? '').trim().slice(0, 120)
      const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
      if (q.length < 3) return send({ results: [] })
      const key = q.toLowerCase()
      const hit = cache.get(key)
      if (hit && Date.now() - hit.at < GEOCODE_TTL) return send({ results: hit.results, attribution: GURS_ATTRIBUTION })
      try {
        const results = await geocodeGurs(q, { limit: 8, suggest: true })
        if (cache.size >= 500) cache.delete(cache.keys().next().value as string)
        cache.set(key, { at: Date.now(), results })
        return send({ results, attribution: GURS_ATTRIBUTION })
      } catch (err) {
        return send({ error: (err as Error).message, results: [] }, 502)
      }
    },
  }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

const ipOf = (req: PayloadRequest) => {
  const h = req.headers
  return (h?.get?.('x-forwarded-for')?.split(',')[0] || h?.get?.('x-real-ip') || 'unknown').trim()
}

/** A small fixed-window limiter per IP — enough to stop a script hammering the address register through your site. */
export function createLimiter(perMinute: number) {
  const hits = new Map<string, { start: number; n: number }>()
  return (key: string): boolean => {
    if (!(perMinute > 0)) return true
    const now = Date.now()
    const h = hits.get(key)
    if (!h || now - h.start >= 60_000) {
      if (hits.size > 5000) hits.clear()
      hits.set(key, { start: now, n: 1 })
      return true
    }
    h.n++
    return h.n <= perMinute
  }
}

const localeIn = (v: unknown) => (typeof v === 'string' && /^[a-z]{2}$/i.test(v) ? v.toLowerCase() : 'sl')
const numIn = (v: unknown, max: number) => Math.min(Math.max(Number(v) || 0, 0), max)

/**
 * Root endpoints (`/api/shipping/…`). The first three are public — they are
 * what the storefront calls; the last two need the same access as the settings.
 */
export function checkoutEndpoints(o: ResolvedOptions, staff: (args: { req: PayloadRequest }) => boolean | Promise<boolean>): Endpoint[] {
  const allow = createLimiter(o.checkout!.rateLimit)
  const limited = (req: PayloadRequest) => (allow(ipOf(req)) ? null : json({ error: 'Too many requests.' }, 429, { 'Retry-After': '60' }))
  const body = async (req: PayloadRequest): Promise<Doc> => {
    try {
      return ((await (req as any).json?.()) ?? {}) as Doc
    } catch {
      return {}
    }
  }
  const failure = (err: unknown) => {
    if (err instanceof ShippingValidationError) return json({ error: err.message, problems: err.problems }, 400)
    if (err instanceof ShippingError) return json({ error: err.message }, 502)
    return json({ error: 'Napaka pri izračunu dostave.' }, 500)
  }

  const publicEndpoints: Endpoint[] = [
    {
      path: '/shipping/options',
      method: 'post',
      handler: async (req) => {
        const stop = limited(req)
        if (stop) return stop
        const b = await body(req)
        // Only what a browser may decide. A coupon's free delivery is applied by your server code, not by a request field.
        const cart: Cart = {
          country: String(b.country || 'SI').slice(0, 2).toUpperCase(),
          weightGrams: numIn(b.weightGrams, 10_000_000),
          value: numIn(b.value, 100_000_000),
          payOnDelivery: b.payOnDelivery === true,
          bulky: b.bulky === true,
        }
        try {
          return json({ options: await shippingCheckout(req.payload).options(cart, { locale: localeIn(b.locale), req }) })
        } catch (err) {
          return failure(err)
        }
      },
    },
    {
      path: '/shipping/pickup-points',
      method: 'get',
      handler: async (req) => {
        const stop = limited(req)
        if (stop) return stop
        const p = new URL(req.url ?? 'http://x').searchParams
        try {
          return json(
            await shippingCheckout(req.payload).points({
              carrier: p.get('carrier') ?? '',
              lat: p.has('lat') ? Number(p.get('lat')) : undefined,
              lng: p.has('lng') ? Number(p.get('lng')) : undefined,
              q: (p.get('q') ?? '').slice(0, 120),
              country: (p.get('country') ?? '').slice(0, 2) || undefined,
              limit: Number(p.get('limit')) || undefined,
              payOnDelivery: p.get('cod') === '1',
            }),
          )
        } catch (err) {
          return failure(err)
        }
      },
    },
    {
      path: '/shipping/geocode',
      method: 'get',
      handler: async (req) => {
        const stop = limited(req)
        if (stop) return stop
        const p = new URL(req.url ?? 'http://x').searchParams
        try {
          return json(await shippingCheckout(req.payload).geocode(p.get('q') ?? '', p.get('country') ?? 'SI'))
        } catch (err) {
          return failure(err)
        }
      },
    },
  ]

  const staffEndpoints: Endpoint[] = [
    {
      path: '/shipping/pickup-points/sync',
      method: 'post',
      handler: async (req) => {
        if (!req.user || !(await staff({ req }))) return json({ error: 'Forbidden' }, 403)
        const b = await body(req)
        try {
          return json({ ok: true, ...(await shippingCheckout(req.payload).sync(String(b.carrier ?? ''), { req })) })
        } catch (err) {
          return failure(err)
        }
      },
    },
    {
      path: '/shipping/pickup-points/import',
      method: 'post',
      handler: async (req) => {
        if (!req.user || !(await staff({ req }))) return json({ error: 'Forbidden' }, 403)
        const b = await body(req)
        if (!Array.isArray(b.points)) return json({ error: 'Body: { carrier, points: [{ id, name, street, postalCode, city, country, lat, lng, type, cod }], replace? }' }, 400)
        try {
          return json({ ok: true, ...(await shippingCheckout(req.payload).importPoints(String(b.carrier ?? ''), b.points, { replace: b.replace === true })) })
        } catch (err) {
          return failure(err)
        }
      },
    },
  ]

  return [...(o.checkout!.endpoints ? publicEndpoints : []), ...staffEndpoints]
}
