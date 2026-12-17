/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * The contract every carrier implements. A carrier is a *definition* (what it
 * can do, which settings it needs) plus `connect(settings)`, which returns a
 * client bound to one set of credentials. Nothing reads `process.env` except
 * `settingsFromEnv()`.
 */

export type Locale = 'sl' | 'en'

export type Address = {
  name: string
  /** Second name line — usually the company or contact person. */
  name2?: string
  /** Street with the house number ("Celovška cesta 492"). Carriers that need the number apart split it themselves. */
  street: string
  /** Only when it is known separately; otherwise it is taken from `street`. */
  houseNumber?: string
  postalCode: string
  city: string
  /** ISO 3166 alpha-2. */
  country: string
  phone: string
  email?: string
}

export type ShipmentRequest = {
  /** Carrier-specific service / parcel type id — one of `client.services()`. */
  service: string
  /** Weight of ONE parcel in grams. */
  weightGrams: number
  /** Number of parcels in the shipment. Default 1. */
  parcels?: number
  /** Cash on delivery for the whole shipment; 0 / omitted = none. */
  codAmount?: number | null
  /** Declared / insured value. */
  declaredValue?: number | null
  /** Extra service codes — from `client.options()`. */
  options: string[]
  addressee: Address
  /** Your order number — shown on tracking and on the COD payment. */
  reference: string
  /** Invoice number for parcels abroad. */
  invoice?: string
  /** Parcel shop / locker id, for services with `pickupPoint: true`. */
  pickupPointId?: string
  /** Length, width, height in cm, for services with `dimensions: true`. */
  dimensionsCm?: [number, number, number]
  /** Delivery instructions for the courier. */
  note?: string
}

export type ShipmentParcel = { trackingNumber: string; trackingUrl: string }

export type CarrierShipment = {
  /**
   * ok          created, `parcels` hold the tracking numbers
   * processing  the carrier has not finished yet — call `refresh(ref)` later
   * error       the carrier refused the data, see `error`
   */
  state: 'ok' | 'processing' | 'error'
  /** The carrier's handle for this shipment (Pošta: submission GUID; DPD: parcel numbers; Express One: shipment id). Keep it. */
  ref: string
  parcels: ShipmentParcel[]
  trackingNumber?: string
  trackingUrl?: string
  error?: string
  /** Number of the handover list, when the carrier assigns one at creation. */
  processNumber?: number | string
  /** The A6 label PDF, when the carrier hands it over at creation. */
  label?: Buffer
}

export type ServiceDef = {
  id: string
  label: string
  maxGrams?: number
  /** true: home country only · false: abroad only · undefined: both. */
  domestic?: boolean
  /** Cash on delivery is possible. Default true. */
  cod?: boolean
  /** Needs `pickupPointId`. */
  pickupPoint?: boolean
  /** Needs `dimensionsCm`. */
  dimensions?: boolean
}

export type OptionDef = { code: string; label: string; services?: string[] }

export type PickupPoint = {
  id: string
  name: string
  /** ISO alpha-2. */
  country?: string
  type?: string
  street?: string
  postalCode?: string
  city?: string
  lat?: number
  lng?: number
  cod?: boolean
}

export type ShipmentHandle = { ref: string; trackingNumbers: string[] }

export type PickupRequest = {
  from: Date
  to: Date
  parcels?: number
  note?: string
  /** Where the courier collects. Carriers that know the sender from the account ignore it. */
  address?: { name: string; street: string; postalCode: string; city: string; contact?: string; phone?: string }
  /** Limit the pickup to these shipments, where the carrier supports it. */
  refs?: string[]
}

/** Where a parcel is, in terms every carrier can be mapped to. `unknown` = the carrier's wording could not be placed. */
export type DeliveryState = 'created' | 'in_transit' | 'out_for_delivery' | 'ready_for_pickup' | 'delivered' | 'returned' | 'problem' | 'cancelled' | 'unknown'

export const DELIVERY_STATES: DeliveryState[] = ['created', 'in_transit', 'out_for_delivery', 'ready_for_pickup', 'delivered', 'returned', 'problem', 'cancelled', 'unknown']

/** States after which a parcel is no longer asked about. */
export const FINAL_DELIVERY_STATES: DeliveryState[] = ['delivered', 'returned', 'cancelled']

export type TrackingStatus = {
  state: DeliveryState
  /** The status as the carrier words it. */
  text: string
  /** The carrier's own code, when it has one. */
  code?: string
  /** When the carrier recorded it (ISO), when it says. */
  at?: string
}

/**
 * A return: the customer sends goods back to the shop.
 *  - `label`  — a label the customer puts on the parcel and hands in at the carrier's point
 *  - `pickup` — the courier collects the parcel at the customer's address
 */
export type ReturnRequest = {
  kind: 'label' | 'pickup'
  /** The customer: who sends the parcel back. */
  from: Address
  /** The shop: where it goes. Carriers that know it from the account ignore it. */
  to?: { name: string; street: string; postalCode: string; city: string; country?: string; contact?: string; phone?: string; email?: string }
  weightGrams: number
  parcels?: number
  /** Your reference, e.g. the order number. */
  reference: string
  /** Tracking number of the parcel being returned, when known. */
  originalTrackingNumber?: string
  /** Preferred collection day (YYYY-MM-DD) for `pickup`. */
  pickupDate?: string
  note?: string
}

export type ReturnResult = {
  kind: 'label' | 'pickup'
  /** Empty when the carrier assigns the number later (DPD collection requests: on the day of collection). */
  trackingNumber: string
  trackingUrl?: string
  /** The carrier's handle for the return (parcel ids, a collection reference). */
  ref: string
  /** The label as an A6 PDF, for `label` returns (and pickups where the carrier hands one out). */
  label?: Buffer
  /** Something the staff should know, in the requested language. */
  note?: string
}

export type CarrierCapabilities = {
  cod: boolean
  declaredValue: boolean
  /** Several parcels in one shipment. */
  multiParcel: boolean
  /** A daily handover list / manifest PDF. */
  manifest: boolean
  /** The manifest call needs the `ref` of one of that day's shipments. */
  manifestNeedsRef?: boolean
  /** Courier pickup can be ordered through the API. */
  pickup: boolean
  /** Creation can come back `processing`. */
  refresh: boolean
  /** The label can be fetched only once — it must be stored at creation. */
  storeLabel: boolean
  pickupPoints: boolean
  /** Delivery to a parcel shop / locker is possible (the carrier has a service with `pickupPoint: true`). */
  pickupDelivery?: boolean
  status: boolean
  /** Returns the carrier can create through its service. Absent = none. */
  returns?: { label?: boolean; pickup?: boolean }
}

/** One setting a carrier needs. Drives the Payload settings screen and `settingsFromEnv()`. */
export type SettingField = {
  name: string
  label: { sl: string; en: string }
  /** `addressSearch` is not a setting: it is a search box on the settings screen that fills the fields named in `targets`. */
  type: 'text' | 'secret' | 'number' | 'checkbox' | 'select' | 'addressSearch'
  targets?: { street?: string; postalCode?: string; city?: string }
  options?: { label: string; value: string }[]
  /** Environment variable that supplies it when the settings screen is empty. */
  env?: string
  default?: string | number | boolean
  required?: boolean
  /**
   * The same thing is already entered once for the whole shop (the sender address on the general
   * tab of the settings screen): when this field is empty, that value is used. Names the part of
   * the shop's address it takes.
   */
  shared?: 'name' | 'street' | 'postalCode' | 'city' | 'contact' | 'phone' | 'email'
  help?: { sl: string; en: string }
}

export type CarrierSettings = Record<string, any>

export type CarrierClient = {
  /** true when talking to the carrier's test environment. */
  test: boolean
  services(locale?: Locale): ServiceDef[]
  options(locale?: Locale): OptionDef[]
  /** A sensible default service for the weight and destination. */
  suggestService(args: { grams: number; country: string }): string
  /** Problems the carrier would reject anyway — in plain Slovenian (or English). Empty = send it. */
  validate(req: ShipmentRequest, locale?: Locale): string[]
  create(req: ShipmentRequest, opts?: { locale?: Locale; onSubmitted?: (ref: string) => void | Promise<void>; waitMs?: number }): Promise<CarrierShipment>
  refresh?(ref: string, opts?: { locale?: Locale; waitMs?: number }): Promise<CarrierShipment>
  /** The label as an A6 PDF, one page per parcel. */
  label(shipment: ShipmentHandle): Promise<Buffer>
  /** The carrier's own A4 sheet, when it has one (otherwise the package lays A6 labels out itself). */
  labelA4?(shipment: ShipmentHandle): Promise<Buffer>
  cancel(shipment: ShipmentHandle): Promise<void>
  manifest?(args: { date: string; ref?: string }): Promise<Buffer>
  requestPickup?(req: PickupRequest): Promise<{ ref: string; document?: Buffer }>
  cancelPickup?(ref: string): Promise<void>
  /** Latest tracking status as the carrier words it. */
  status?(trackingNumber: string): Promise<string>
  /** Latest tracking status with a state the package understands. Preferred over `status` when present. */
  track?(shipment: ShipmentHandle): Promise<TrackingStatus>
  /** Create a return (see `capabilities.returns`). */
  createReturn?(req: ReturnRequest, opts?: { locale?: Locale }): Promise<ReturnResult>
  pickupPoints?(): Promise<PickupPoint[]>
  /** Verifies the credentials without creating anything. Returns a short description of what answered. */
  check(): Promise<string>
  trackingUrl(trackingNumber: string): string
}

export type Carrier = {
  id: string
  /** Display name, also used in the tracking e-mail. */
  name: string
  /** ISO alpha-2 of the country whose domestic services it offers. */
  homeCountry: string
  capabilities: CarrierCapabilities
  settings: SettingField[]
  /** Are the required settings present? */
  isConfigured(settings: CarrierSettings): boolean
  connect(settings: CarrierSettings, extra?: { fetch?: typeof fetch }): CarrierClient
}

/** Settings for a carrier from environment variables, using each field's `env` name and default. */
export function settingsFromEnv(carrier: Pick<Carrier, 'settings'>, env: Record<string, string | undefined> = process.env): CarrierSettings {
  const out: CarrierSettings = {}
  for (const f of carrier.settings) {
    if (f.type === 'addressSearch') continue
    const raw = f.env ? env[f.env] : undefined
    if (raw == null || raw === '') {
      if (f.default !== undefined) out[f.name] = f.default
      continue
    }
    out[f.name] = f.type === 'number' ? Number(raw) : f.type === 'checkbox' ? /^(1|true|yes|on)$/i.test(raw) : raw
  }
  return out
}

/** Name of the switch on a carrier's settings: "use the shop's sender address" (on unless saved as false). */
export const USE_SHOP_SENDER = 'useShopSender'

/** Does the carrier take its sender address from the shop's? True unless switched off; false for a carrier with no `shared` settings. */
export const usesShopSender = (carrier: Pick<Carrier, 'settings'>, saved: Record<string, unknown> | null | undefined): boolean =>
  carrier.settings.some((f) => f.shared) && saved?.[USE_SHOP_SENDER] !== false

/**
 * Fills the settings a carrier shares with the shop (`shared` fields) from the shop's own address.
 * By default only where the carrier's setting is still empty; with `prefer` the shop's value wins
 * wherever the shop has one (the carrier's own value is then only a fallback).
 */
export function fillShared(carrier: Pick<Carrier, 'settings'>, settings: CarrierSettings, shop: Record<string, unknown> | null | undefined, opts?: { prefer?: boolean }): CarrierSettings {
  if (!shop) return settings
  const out = { ...settings }
  for (const f of carrier.settings) {
    if (!f.shared) continue
    const own = out[f.name]
    const fromShop = shop[f.shared]
    const has = fromShop !== undefined && fromShop !== null && fromShop !== ''
    if (has && (opts?.prefer || own === undefined || own === null || own === '')) out[f.name] = fromShop
  }
  return out
}

/** `overrides` on top of `base`, ignoring empty values — so an empty field on the settings screen falls back to the environment. */
export function mergeSettings(base: CarrierSettings, overrides: CarrierSettings | null | undefined): CarrierSettings {
  const out = { ...base }
  for (const [k, v] of Object.entries(overrides ?? {})) {
    if (v === null || v === undefined || v === '') continue
    out[k] = v
  }
  return out
}

/** True when every `required` setting has a value. */
export const hasRequired = (carrier: Pick<Carrier, 'settings'>, s: CarrierSettings) =>
  carrier.settings.filter((f) => f.required).every((f) => s[f.name] !== undefined && s[f.name] !== null && s[f.name] !== '' && !(f.type === 'number' && !Number(s[f.name])))
