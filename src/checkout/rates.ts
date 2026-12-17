import { ShippingValidationError } from '../errors'
import type { Carrier } from '../types'

/**
 * Delivery options and prices for a cart.
 *
 * Every carrier has a price list per delivery type — to the door, or to a
 * parcel shop / locker. A price list is a set of zones (groups of countries);
 * a zone has weight brackets and, optionally, a free-shipping threshold.
 *
 * `quoteOptions` is a pure function: the same cart and price lists always give
 * the same answer. Run it in the browser's name to show the options, and run
 * it again on the server when the order is placed (`verifySelection`) — never
 * trust a price that came back from the browser.
 */

export type DeliveryType = 'door' | 'pickup'

export type RateBracket = {
  /** Upper weight limit of the bracket in kg, inclusive. */
  upToKg: number
  /** Price the customer pays, as you want it shown (with or without VAT — be consistent with your product prices). */
  price: number
}

export type RateZone = {
  /** ISO alpha-2 codes. `*` matches every country not named in another zone. */
  countries: string[]
  brackets: RateBracket[]
  /** Order value from which delivery is free; 0 / undefined = never. */
  freeOver?: number
  /** Free delivery applies only up to this weight in kg; 0 / undefined = no limit. */
  freeMaxKg?: number
}

export type DeliveryRates = {
  enabled: boolean
  /** Replaces the default name of the option ("Dostava na dom — DPD"). */
  label?: string
  zones: RateZone[]
  /** Cash on delivery is offered with this option. Default: what the carrier supports. */
  cod?: boolean
  /** Surcharge when the customer pays on delivery. */
  codFee?: number
  /** Hide the option above this weight (kg), whatever the brackets say. */
  maxKg?: number
  /** Delivery time in working days, for display. */
  daysFrom?: number
  daysTo?: number
}

export type CarrierRates = { door?: DeliveryRates; pickup?: DeliveryRates }

export type Cart = {
  /** Destination, ISO alpha-2. */
  country: string
  /** Total weight, packaging included. */
  weightGrams: number
  /** Value of the goods the free-shipping threshold is compared with. */
  value: number
  /** The customer pays on delivery: options without COD are left out and the COD fee is added. */
  payOnDelivery?: boolean
  /** Bulky / freight goods: never to a parcel shop or locker, never free. */
  bulky?: boolean
  /** A coupon or rule of yours makes delivery free (not for bulky goods). */
  freeShipping?: boolean
}

export type DeliveryOption = {
  /** `<carrier>:<type>`, e.g. `dpd:pickup`. Store it with the order. */
  id: string
  carrier: string
  carrierName: string
  type: DeliveryType
  label: string
  /** Delivery price for this cart (0 when free). */
  price: number
  /** Price by the list, before free delivery was applied. */
  listPrice: number
  free: boolean
  /** How much more the customer must spend for free delivery; undefined when it does not apply. */
  amountToFree?: number
  /** The customer may pay on delivery with this option. */
  codAvailable: boolean
  codFee: number
  /** price + COD fee when the cart is paid on delivery. */
  total: number
  /** A parcel shop / locker has to be chosen. */
  needsPickupPoint: boolean
  days?: { from: number; to: number }
}

export type RatedCarrier = { carrier: Pick<Carrier, 'id' | 'name' | 'capabilities'>; rates: CarrierRates | null | undefined }

export type OptionLabels = { door: string; pickup: string }
export const OPTION_LABELS: Record<string, OptionLabels> = {
  sl: { door: 'Dostava na dom — {carrier}', pickup: 'Prevzem v paketomatu ali na prevzemnem mestu — {carrier}' },
  en: { door: 'Home delivery — {carrier}', pickup: 'Pickup at a parcel locker or parcel shop — {carrier}' },
  de: { door: 'Lieferung nach Hause — {carrier}', pickup: 'Abholung an Paketstation oder Paketshop — {carrier}' },
  hr: { door: 'Dostava na adresu — {carrier}', pickup: 'Preuzimanje u paketomatu ili na prodajnom mjestu — {carrier}' },
  sr: { door: 'Dostava na adresu — {carrier}', pickup: 'Preuzimanje u paketomatu ili na paket šopu — {carrier}' },
  mk: { door: 'Достава на адреса — {carrier}', pickup: 'Подигнување во пакетомат или на пункт — {carrier}' },
}

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

/** The zone a country belongs to: the one that names it, else the `*` zone. */
export function zoneFor(zones: RateZone[] | undefined, country: string): RateZone | null {
  const c = String(country || '').trim().toUpperCase()
  const list = zones ?? []
  return list.find((z) => z.countries.some((x) => x.toUpperCase() === c)) ?? list.find((z) => z.countries.includes('*')) ?? null
}

/** Price for a weight from a zone's brackets; null when the weight is above the last bracket. */
export function bracketPrice(brackets: RateBracket[] | undefined, kg: number): number | null {
  const sorted = [...(brackets ?? [])].filter((b) => num(b.upToKg) > 0).sort((a, b) => a.upToKg - b.upToKg)
  const hit = sorted.find((b) => kg <= b.upToKg + 1e-9)
  return hit ? round2(hit.price) : null
}

function quoteOne(rc: RatedCarrier, type: DeliveryType, cart: Cart, locale: string): DeliveryOption | null {
  const r = rc.rates?.[type]
  const caps = rc.carrier.capabilities
  if (!r?.enabled) return null
  if (type === 'pickup' && (!caps.pickupDelivery || cart.bulky)) return null
  const kg = Math.max(0, num(cart.weightGrams)) / 1000
  if (num(r.maxKg) > 0 && kg > num(r.maxKg)) return null
  const zone = zoneFor(r.zones, cart.country)
  if (!zone) return null
  const listPrice = bracketPrice(zone.brackets, kg)
  if (listPrice === null) return null

  const codAvailable = caps.cod && r.cod !== false
  if (cart.payOnDelivery && !codAvailable) return null

  const freeOver = num(zone.freeOver)
  const weightOk = !(num(zone.freeMaxKg) > 0) || kg <= num(zone.freeMaxKg)
  const byThreshold = freeOver > 0 && weightOk && !cart.bulky && num(cart.value) >= freeOver
  const byCoupon = Boolean(cart.freeShipping) && !cart.bulky
  const free = listPrice === 0 || byThreshold || byCoupon
  const price = free ? 0 : listPrice
  const codFee = codAvailable ? round2(num(r.codFee)) : 0
  const labels = OPTION_LABELS[locale] ?? OPTION_LABELS.en
  const from = num(r.daysFrom)
  const to = num(r.daysTo)

  return {
    id: `${rc.carrier.id}:${type}`,
    carrier: rc.carrier.id,
    carrierName: rc.carrier.name,
    type,
    label: (r.label?.trim() || labels[type]).replace('{carrier}', rc.carrier.name),
    price,
    listPrice,
    free,
    ...(!free && freeOver > 0 && weightOk && !cart.bulky ? { amountToFree: round2(freeOver - num(cart.value)) } : {}),
    codAvailable,
    codFee,
    total: round2(price + (cart.payOnDelivery ? codFee : 0)),
    needsPickupPoint: type === 'pickup',
    ...(from > 0 || to > 0 ? { days: { from: from || to, to: Math.max(to, from) } } : {}),
  }
}

/** Every delivery option that works for the cart, cheapest first (door before pickup at the same price). */
export function quoteOptions(args: { cart: Cart; carriers: RatedCarrier[]; locale?: string }): DeliveryOption[] {
  const out: DeliveryOption[] = []
  for (const rc of args.carriers) {
    for (const type of ['door', 'pickup'] as const) {
      const o = quoteOne(rc, type, args.cart, args.locale ?? 'sl')
      if (o) out.push(o)
    }
  }
  return out.map((o, i) => ({ o, i })).sort((a, b) => a.o.total - b.o.total || a.i - b.i).map((x) => x.o)
}

/**
 * The server-side check at order time: recompute the options for the cart and
 * return the chosen one, with the price that is actually valid. Throws a
 * `ShippingValidationError` (message for the customer) when the option is not
 * available for this cart or the pickup point is missing.
 */
export function verifySelection(args: { cart: Cart; carriers: RatedCarrier[]; optionId: string; pickupPointId?: string | null; locale?: string }): DeliveryOption {
  const en = (args.locale ?? 'sl') !== 'sl'
  const option = quoteOptions(args).find((o) => o.id === args.optionId)
  if (!option) throw new ShippingValidationError([en ? 'The chosen delivery option is not available for this order. Please choose another.' : 'Izbrani način dostave za to naročilo ni na voljo. Izberite drugega.'])
  if (option.needsPickupPoint && !String(args.pickupPointId ?? '').trim()) {
    throw new ShippingValidationError([en ? 'Please choose a parcel locker or parcel shop.' : 'Izberite paketomat oziroma prevzemno mesto.'])
  }
  return option
}

/** `'SI, hr; AT'` → `['SI','HR','AT']`; `*` kept. */
export const parseCountries = (v: unknown): string[] =>
  (Array.isArray(v) ? v : String(v ?? '').split(/[\s,;]+/)).map((x) => String(x).trim().toUpperCase()).filter(Boolean)

/** Price lists as they are saved (settings screen, JSON, your own storage) → clean `CarrierRates`. Tolerant of empty rows. */
export function normaliseRates(raw: any): CarrierRates {
  const one = (r: any): DeliveryRates | undefined => {
    if (!r || typeof r !== 'object') return undefined
    const zones: RateZone[] = (Array.isArray(r.zones) ? r.zones : [])
      .map((z: any) => ({
        countries: parseCountries(z?.countries),
        brackets: (Array.isArray(z?.brackets) ? z.brackets : [])
          .map((b: any) => ({ upToKg: num(b?.upToKg), price: num(b?.price) }))
          .filter((b: RateBracket) => b.upToKg > 0 && b.price >= 0),
        freeOver: num(z?.freeOver),
        freeMaxKg: num(z?.freeMaxKg),
      }))
      .filter((z: RateZone) => z.countries.length && z.brackets.length)
    return {
      enabled: r.enabled === true && zones.length > 0,
      label: typeof r.label === 'string' ? r.label : undefined,
      zones,
      cod: r.cod !== false,
      codFee: num(r.codFee),
      maxKg: num(r.maxKg),
      daysFrom: num(r.daysFrom),
      daysTo: num(r.daysTo),
    }
  }
  return { door: one(raw?.door), pickup: one(raw?.pickup) }
}
