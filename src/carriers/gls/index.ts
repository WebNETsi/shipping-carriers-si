import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { phoneInternational, splitStreet } from '../../address'
import { ShippingError, ShippingValidationError } from '../../errors'
import { hasRequired, type Carrier, type CarrierClient, type CarrierShipment, type DeliveryState, type Locale, type OptionDef, type PickupPoint, type ServiceDef, type ShipmentRequest } from '../../types'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * GLS Slovenia / Croatia — MyGLS API (JSON over HTTPS).
 * Built from GLS's "MyGLS API" documentation (ver. 25.12.11, change log to
 * 30 March 2026) and the public delivery-point list of the GLS map widget.
 *
 * How the service works, as far as it shapes this adapter:
 *  - Every call is a POST to …/ParcelService.svc/json/<Method> with the login
 *    in the body: Username (the MyGLS e-mail) and Password as the SHA-512
 *    hash of the password, written as an array of bytes.
 *  - `PrintLabels` registers the parcels and returns the label PDF in one
 *    call. Each parcel gets a ParcelId (GLS's internal handle — used to
 *    reprint and delete) and a ParcelNumber (what the customer tracks).
 *  - The sender's address goes with every parcel (PickupAddress), so it is
 *    part of the carrier's settings.
 *  - The house number is its own field and must be digits; "12a" is sent as
 *    12 with "a" in HouseNumberInfo.
 *  - Weight is not sent at all.
 *  - Delivery to a parcel locker / parcel shop is the service PSD with the
 *    delivery point's id, and needs the addressee's name, phone and e-mail.
 *  - A label can be fetched again with GetPrintedLabels, but GLS gives no
 *    guarantee for how long and recommends keeping the PDF — so the label is
 *    stored at creation (`storeLabel`).
 *  - Cash on delivery: CODAmount + CODReference, plus the service code COD
 *    (GLS's advice). The test environment has no COD service, so the code is
 *    left out there.
 *  - Labels: the 100 × 150 mm "ShipIt" label, which replaced the older
 *    85 × 85 mm "Thermo" one.
 *  - Deleting a parcel marks its record as deleted. It does not recall a
 *    parcel GLS has already collected.
 *  - GLS confirmed these points by e-mail on 17 December 2026.
 *  - Errors come back inside a normal answer, as a list of { ErrorCode,
 *    ErrorDescription }.
 */

export class GlsError extends ShippingError {
  constructor(message: string, code?: number | string) {
    super(message, code, 'gls')
    this.name = 'GlsError'
  }
}

export type GlsSender = { name: string; street: string; postalCode: string; city: string; country: string; contactName?: string; phone?: string; email?: string }

export type GlsConfig = {
  /** The MyGLS login e-mail. */
  user: string
  pass: string
  clientNumber: number
  /** SI → api.mygls.si, HR → api.mygls.hr. */
  country: 'SI' | 'HR'
  test: boolean
  baseUrl: string
  sender: GlsSender
  /** {number} is replaced with the parcel number. */
  trackingUrlTemplate: string
  /** Public JSON list of delivery points (the fallback); {country} is replaced with the lower-case country code. */
  pointsUrl: string
  /** `TypeOfPrinter` for labels. Default ShipItThermoPdf (100 × 150 mm). */
  labelType: string
  timeoutMs: number
  fetch?: typeof fetch
}

const HOSTS = { SI: 'mygls.si', HR: 'mygls.hr' }
/**
 * The form GLS's public tracking pages appear to take. GLS has NOT confirmed a
 * direct link (nor whether it wants the number with or without the check
 * digit), so this is not used by default: test it with a real parcel number
 * and enter it as the `trackingUrlTemplate` setting.
 */
export const GLS_TRACKING_URLS = { SI: 'https://gls-group.com/SI/sl/sledenje-posiljk/?match={number}', HR: 'https://gls-group.com/HR/hr/pracenje-posiljaka/?match={number}' }
export const GLS_POINTS_URL = 'https://map.gls-hungary.com/data/deliveryPoints/{country}.json'
const WEBSHOP_ENGINE = 'webnet-shipping-carriers'
/** PDF label formats of the API. ShipItThermoPdf is 100 × 150 mm; Thermo is the older 85 × 85 mm. */
export const GLS_LABEL_TYPES = ['ShipItThermoPdf', 'Thermo', 'A4_2x2', 'A4_4x1', 'Connect']

export function createGlsConfig(o: Partial<Omit<GlsConfig, 'sender'>> & { user: string; pass: string; clientNumber: number | string; sender: Partial<GlsSender> }): GlsConfig {
  if (!o.user || !o.pass) throw new Error('gls: user and pass are required.')
  const clientNumber = Math.trunc(Number(o.clientNumber))
  if (!clientNumber) throw new Error('gls: clientNumber is required.')
  const country = String(o.country || 'SI').toUpperCase() === 'HR' ? 'HR' : 'SI'
  const test = o.test === true
  const baseUrl = o.baseUrl || `https://api.${test ? 'test.' : ''}${HOSTS[country]}/`
  const s = o.sender ?? {}
  if (!s.name || !s.street || !s.postalCode || !s.city) throw new Error('gls: the sender address (name, street, postal code, city) is required.')
  return {
    user: o.user,
    pass: o.pass,
    clientNumber,
    country,
    test,
    baseUrl: baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`,
    sender: { name: s.name, street: s.street, postalCode: s.postalCode, city: s.city, country: String(s.country || country).toUpperCase(), contactName: s.contactName, phone: s.phone, email: s.email },
    trackingUrlTemplate: o.trackingUrlTemplate || '',
    pointsUrl: o.pointsUrl || GLS_POINTS_URL,
    labelType: GLS_LABEL_TYPES.includes(String(o.labelType)) ? String(o.labelType) : 'ShipItThermoPdf',
    timeoutMs: Number(o.timeoutMs) || 30_000,
    fetch: o.fetch,
  }
}

/** The password as GLS wants it: SHA-512, as an array of byte values. */
export const glsPasswordHash = (password: string): number[] => [...createHash('sha512').update(password, 'utf8').digest()]

/** A date in the notation the service uses for DateTime in JSON. */
export const glsDate = (d: Date) => `/Date(${d.getTime()})/`

type GlsErrorInfo = { ErrorCode?: number; ErrorDescription?: string; ClientReferenceList?: string[]; ParcelIdList?: number[] }
const errorsOf = (answer: any, key: string): GlsErrorInfo[] => (Array.isArray(answer?.[key]) ? answer[key] : answer?.[key] ? [answer[key]] : []).filter((e: any) => e && (e.ErrorCode != null || e.ErrorDescription))
/** Login and permission problems — not something the order's data can fix. */
const ACCOUNT_CODES = new Set([14, 15, 27])
const describe = (list: GlsErrorInfo[]) => list.map((e) => `${e.ErrorDescription ?? 'napaka'}${e.ErrorCode != null ? ` (${e.ErrorCode})` : ''}`).join('; ')

/** One raw call: POST <service>.svc/json/<method> with the login added to the body. Returns the parsed answer. */
export async function glsCall(cfg: GlsConfig, method: string, body: Record<string, unknown> = {}, service: 'ParcelService' | 'MasterDataService' = 'ParcelService'): Promise<any> {
  const doFetch = cfg.fetch ?? fetch
  let res: Response
  try {
    res = await doFetch(`${cfg.baseUrl}${service}.svc/json/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ Username: cfg.user, Password: glsPasswordHash(cfg.pass), WebshopEngine: WEBSHOP_ENGINE, ...body }),
      signal: AbortSignal.timeout(cfg.timeoutMs),
    })
  } catch (err) {
    const cause = (err as any)?.cause
    throw new GlsError(`GLS ${method}: povezava ni uspela (${[(err as Error)?.message ?? String(err), cause?.code || cause?.message].filter(Boolean).join(': ')})`)
  }
  const text = await res.text()
  if (res.status === 401 || res.status === 403) throw new GlsError(`GLS ${method}: prijava zavrnjena (HTTP ${res.status}) — preverite e-naslov in geslo za MyGLS.`, res.status)
  try {
    return JSON.parse(text)
  } catch {
    throw new GlsError(`GLS ${method}: nerazumljiv odgovor (HTTP ${res.status}) ${text.slice(0, 200)}`, res.status)
  }
}

/** A PDF from an answer: the service writes bytes as an array of numbers; base64 is accepted too. */
export function glsBytes(v: unknown): Buffer | null {
  if (Array.isArray(v)) return v.length ? Buffer.from(v as number[]) : null
  if (typeof v === 'string' && v.length) return Buffer.from(v, 'base64')
  return null
}

/** GLS status codes (documentation, appendix G) → the package's delivery states. Codes not listed count as "in transit". */
const GLS_STATES: Record<string, DeliveryState> = { '5': 'delivered', '92': 'delivered', '4': 'out_for_delivery', '55': 'ready_for_pickup', '56': 'ready_for_pickup', '59': 'delivered', '23': 'returned', '40': 'returned' }
export const glsState = (code: string | number): DeliveryState => {
  const c = String(code ?? '').trim().replace(/^0+(?=\d)/, '')
  if (!c) return 'unknown'
  return GLS_STATES[c] ?? 'in_transit'
}

export const GLS_SERVICES: (ServiceDef & { sl: string; en: string })[] = [
  { id: 'standard', label: '', sl: 'Dostava na naslov', en: 'Delivery to the address', maxGrams: 40_000 },
  { id: 'psd', label: '', sl: 'GLS Paketomat / Paketna trgovina', en: 'GLS Parcel Locker / Parcel Shop', maxGrams: 40_000, pickupPoint: true },
]

/** Extra services offered in forms. `needs` says what the service takes its value from. */
export const GLS_OPTIONS: (OptionDef & { sl: string; en: string; needs?: 'email' | 'phone' | 'name' })[] = [
  { code: 'FDS', label: '', sl: 'FlexDelivery — obvestilo po e-pošti, kupec lahko prestavi dostavo', en: 'FlexDelivery — e-mail notice, the customer can rearrange delivery', needs: 'email', services: ['standard'] },
  { code: 'FSS', label: '', sl: 'FlexDelivery SMS (skupaj s FlexDelivery)', en: 'FlexDelivery SMS (with FlexDelivery)', needs: 'phone', services: ['standard'] },
  { code: 'SM2', label: '', sl: 'SMS obvestilo pred dostavo', en: 'SMS pre-advice', needs: 'phone' },
  { code: 'CS1', label: '', sl: 'Kurir pred dostavo pokliče', en: 'Courier calls before delivery', needs: 'phone', services: ['standard'] },
  { code: 'AOS', label: '', sl: 'Osebna vročitev naslovniku', en: 'Addressee only', needs: 'name', services: ['standard'] },
  { code: '24H', label: '', sl: 'Zajamčena dostava v 24 urah', en: 'Guaranteed 24-hour delivery', services: ['standard'] },
  { code: 'T12', label: '', sl: 'Ekspres — dostava do 12. ure', en: 'Express — delivery by 12:00', services: ['standard'] },
  { code: 'SAT', label: '', sl: 'Dostava v soboto', en: 'Saturday delivery', services: ['standard'] },
]

/** "12a" → { number: 12, info: "a" }; "12/3" → { number: 12, info: "/3" }. */
export function glsHouseNumber(raw: string): { number: string; info: string } {
  const m = String(raw ?? '').trim().match(/^(\d+)\s*(.*)$/)
  return m ? { number: String(Number(m[1])), info: m[2].trim() } : { number: '', info: String(raw ?? '').trim() }
}

function glsAddress(a: { name: string; name2?: string; street: string; houseNumber?: string; postalCode: string; city: string; country: string; contactName?: string; phone?: string; email?: string }) {
  const split = a.houseNumber ? { street: a.street, number: a.houseNumber } : splitStreet(a.street)
  const hn = glsHouseNumber(split.number)
  const country = String(a.country || 'SI').toUpperCase()
  return {
    Name: [a.name, a.name2].filter(Boolean).join(', ').slice(0, 100),
    Street: split.street,
    HouseNumber: hn.number,
    HouseNumberInfo: hn.info,
    City: a.city,
    ZipCode: String(a.postalCode).replace(/\s+/g, ''),
    CountryIsoCode: country,
    ContactName: a.contactName || a.name,
    ContactPhone: a.phone ? `+${phoneInternational(a.phone, country)}` : '',
    ContactEmail: a.email ?? '',
  }
}

/** The `ServiceList` for a request. `codService: false` leaves the COD service code out (the test environment does not have it). */
export function glsServiceList(req: ShipmentRequest, opts: { codService?: boolean } = {}): Record<string, unknown>[] {
  const a = req.addressee
  const country = String(a.country || 'SI').toUpperCase()
  const phone = a.phone ? `+${phoneInternational(a.phone, country)}` : ''
  const codes = new Set(req.options ?? [])
  if (codes.has('FSS')) codes.add('FDS')
  const list: Record<string, unknown>[] = []
  if (req.service === 'psd') list.push({ Code: 'PSD', PSDParameter: { StringValue: String(req.pickupPointId ?? '').trim() } })
  if (req.codAmount && req.codAmount > 0 && opts.codService !== false) list.push({ Code: 'COD' })
  for (const code of codes) {
    const def = GLS_OPTIONS.find((o) => o.code === code)
    if (!def || (def.services && !def.services.includes(req.service))) continue
    if (code === 'FDS') list.push({ Code: 'FDS', FDSParameter: { Value: a.email ?? '' } })
    else if (code === 'FSS') list.push({ Code: 'FSS', FSSParameter: { Value: phone } })
    else if (code === 'SM2') list.push({ Code: 'SM2', SM2Parameter: { Value: phone } })
    else if (code === 'CS1') list.push({ Code: 'CS1', CS1Parameter: { Value: phone } })
    else if (code === 'AOS') list.push({ Code: 'AOS', AOSParameter: { Value: a.name } })
    else list.push({ Code: code })
  }
  if (req.declaredValue && req.declaredValue > 0) list.push({ Code: 'INS', INSParameter: { Value: Math.round(req.declaredValue * 100) / 100 } })
  return list
}

/** One `Parcel` of a PrintLabels request. */
export function glsParcel(req: ShipmentRequest, cfg: Pick<GlsConfig, 'clientNumber' | 'sender'> & { test?: boolean }, now = new Date()): Record<string, unknown> {
  const cod = req.codAmount && req.codAmount > 0 ? Math.round(req.codAmount * 100) / 100 : 0
  return {
    ClientNumber: cfg.clientNumber,
    ClientReference: req.reference,
    Count: Math.max(1, Math.trunc(req.parcels ?? 1)),
    ...(cod ? { CODAmount: cod, CODReference: req.reference.slice(0, 40), CODCurrency: 'EUR' } : {}),
    Content: req.note?.slice(0, 80) || undefined,
    PickupDate: glsDate(now),
    PickupAddress: glsAddress({ ...cfg.sender, name: cfg.sender.name }),
    DeliveryAddress: glsAddress(req.addressee),
    ServiceList: glsServiceList(req, { codService: !cfg.test }),
  }
}

const POINT_TYPES: Record<string, string> = { 'parcel-locker': 'locker', 'parcel-shop': 'parcelshop' }

/** The public delivery-point list (as the GLS map widget uses it) → pickup points. Only points that accept deliveries. */
export function glsPointsFromJson(data: any): PickupPoint[] {
  const out: PickupPoint[] = []
  for (const it of data?.items ?? []) {
    const id = String(it?.id ?? '').trim()
    if (!id || !it?.name) continue
    const features: string[] = Array.isArray(it.features) ? it.features : []
    if (features.length && !features.includes('delivery')) continue
    const loc = Array.isArray(it.location) ? it.location : []
    const c = it.contact ?? {}
    out.push({
      id,
      name: String(it.name),
      type: POINT_TYPES[String(it.type)] ?? 'parcelshop',
      street: c.address || undefined,
      postalCode: c.postalCode ? String(c.postalCode) : undefined,
      city: c.city || undefined,
      country: c.countryCode ? String(c.countryCode).toUpperCase() : undefined,
      lat: Number.isFinite(Number(loc[0])) ? Number(loc[0]) : undefined,
      lng: Number.isFinite(Number(loc[1])) ? Number(loc[1]) : undefined,
      cod: features.includes('acceptsCash') || features.includes('acceptsCard'),
    })
  }
  return out
}

/**
 * The answer of MasterDataService / GetDeliveryPoints → pickup points. `Data`
 * is GZIP-compressed JSON (a list of delivery points) written as bytes.
 * Returns null when the answer does not hold a usable list.
 */
export function glsPointsFromMasterData(answer: any): PickupPoint[] | null {
  const raw = glsBytes(answer?.Data)
  if (!raw) return null
  let list: any
  try {
    list = JSON.parse((raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw).toString('utf8'))
  } catch {
    return null
  }
  if (!Array.isArray(list)) return null
  const out: PickupPoint[] = []
  for (const p of list) {
    const id = String(p?.Id ?? '').trim()
    const a = p?.Address ?? {}
    if (!id || p?.IsActive === false) continue
    const type = Number(p.DeliveryPointType)
    out.push({
      id,
      name: String(a.Name || id),
      type: type === 2 ? 'locker' : 'parcelshop',
      street: [a.Street, [a.HouseNumber, a.HouseNumberInfo].filter((x) => x !== undefined && x !== null && x !== '').join('')].filter(Boolean).join(' ') || undefined,
      postalCode: a.ZipCode ? String(a.ZipCode) : undefined,
      city: a.City || undefined,
      country: a.CountryIsoCode ? String(a.CountryIsoCode).toUpperCase() : undefined,
      lat: Number.isFinite(Number(p.Latitude)) && p.Latitude != null ? Number(p.Latitude) : undefined,
      lng: Number.isFinite(Number(p.Longitude)) && p.Longitude != null ? Number(p.Longitude) : undefined,
      // Payment on collection: by card, or through whoever handles cash there. Unknown → assume yes; the order check uses the stored value.
      cod: p.CardPaymentAllowed === false && !p.CodHandler ? false : true,
    })
  }
  return out
}

function client(cfg: GlsConfig): CarrierClient {
  const track = (n: string) => (n && cfg.trackingUrlTemplate ? cfg.trackingUrlTemplate.replace('{number}', encodeURIComponent(n)) : '')
  const ids = (ref: string) => String(ref ?? '').split(',').map((x) => Number(x.trim())).filter((n) => Number.isFinite(n) && n > 0)
  const printArgs = { PrintPosition: 1, ShowPrintDialog: false, TypeOfPrinter: cfg.labelType }

  const self: CarrierClient = {
    test: cfg.test,
    services: (locale: Locale = 'sl') => GLS_SERVICES.map(({ sl, en, ...s }) => ({ ...s, label: locale === 'en' ? en : sl })),
    options: (locale: Locale = 'sl') => GLS_OPTIONS.map(({ sl, en, needs: _needs, ...o }) => ({ ...o, label: locale === 'en' ? en : sl })),
    suggestService: () => 'standard',

    validate: (req, locale = 'sl') => {
      const en = locale === 'en'
      const e: string[] = []
      const a = req.addressee
      const def = GLS_SERVICES.find((s) => s.id === req.service)
      if (!def) e.push(en ? 'Choose a GLS delivery type.' : 'Izberite vrsto dostave GLS.')
      if (def?.maxGrams && req.weightGrams > def.maxGrams) e.push(en ? `GLS takes at most ${def.maxGrams / 1000} kg per parcel.` : `GLS sprejme največ ${def.maxGrams / 1000} kg na paket.`)
      if (!a.name?.trim()) e.push(en ? 'The addressee name is missing.' : 'Manjka ime naslovnika.')
      if (!a.street?.trim()) e.push(en ? 'The addressee street is missing.' : 'Manjka naslov naslovnika.')
      else {
        const hn = glsHouseNumber(a.houseNumber || splitStreet(a.street).number)
        if (!hn.number || hn.number === '0') e.push(en ? 'GLS needs a house number — add it to the street.' : 'GLS zahteva hišno številko — dopišite jo k ulici.')
      }
      if (!a.postalCode?.trim()) e.push(en ? 'The postal code is missing.' : 'Manjka poštna številka.')
      if (!a.city?.trim()) e.push(en ? 'The city is missing.' : 'Manjka kraj.')
      if (!a.country?.trim()) e.push(en ? 'The country is missing.' : 'Manjka država.')
      if (req.codAmount && req.codAmount < 0) e.push(en ? 'The cash-on-delivery amount cannot be negative.' : 'Znesek odkupnine ne more biti negativen.')
      const n = req.parcels ?? 1
      if (!Number.isInteger(n) || n < 1 || n > 99) e.push(en ? 'The number of parcels must be 1–99.' : 'Število paketov mora biti 1–99.')
      if (req.declaredValue && req.declaredValue > 0 && n > 1) e.push(en ? 'Insurance is possible for a single parcel only.' : 'Zavarovanje je mogoče samo za en paket.')
      if (req.service === 'psd') {
        if (!req.pickupPointId?.trim()) e.push(en ? 'Enter the code of the GLS parcel locker / parcel shop.' : 'Vpišite oznako GLS paketomata oziroma paketne trgovine.')
        if (!a.phone?.trim()) e.push(en ? 'Delivery to a parcel locker needs the addressee’s phone.' : 'Za dostavo v paketomat je potreben telefon naslovnika.')
        if (!a.email?.trim()) e.push(en ? 'Delivery to a parcel locker needs the addressee’s e-mail.' : 'Za dostavo v paketomat je potrebna e-pošta naslovnika.')
      }
      const codes = new Set(req.options ?? [])
      if (codes.has('FSS')) codes.add('FDS')
      for (const code of codes) {
        const o = GLS_OPTIONS.find((x) => x.code === code)
        if (!o || (o.services && !o.services.includes(req.service))) continue
        if (o.needs === 'email' && !a.email?.trim()) e.push(en ? `${code} needs the addressee’s e-mail.` : `Storitev ${code} potrebuje e-pošto naslovnika.`)
        if (o.needs === 'phone' && !a.phone?.trim()) e.push(en ? `${code} needs the addressee’s phone.` : `Storitev ${code} potrebuje telefon naslovnika.`)
      }
      return [...new Set(e)]
    },

    create: async (req, opts = {}): Promise<CarrierShipment> => {
      const problems = self.validate(req, opts.locale)
      if (problems.length) throw new ShippingValidationError(problems, 'gls')
      const answer = await glsCall(cfg, 'PrintLabels', { ParcelList: [glsParcel(req, cfg)], ...printArgs })
      const errors = errorsOf(answer, 'PrintLabelsErrorList')
      const info: any[] = Array.isArray(answer?.PrintLabelsInfoList) ? answer.PrintLabelsInfoList : []
      if (errors.length && !info.length) {
        if (errors.some((x) => ACCOUNT_CODES.has(Number(x.ErrorCode)))) throw new GlsError(`GLS je zavrnil prijavo ali pravice računa: ${describe(errors)}`, errors[0].ErrorCode)
        // A refusal of the data is a result, not a crash.
        return { state: 'error', ref: '', parcels: [], error: describe(errors) }
      }
      const parcelIds = info.map((i) => Number(i?.ParcelId)).filter((n) => n > 0)
      const numbers = info.map((i) => (i?.ParcelNumber != null ? String(i.ParcelNumber) : '')).filter(Boolean)
      if (!parcelIds.length || !numbers.length) throw new GlsError(`GLS ni vrnil številke paketa${errors.length ? `: ${describe(errors)}` : '.'}`)
      const ref = parcelIds.join(',')
      await opts.onSubmitted?.(ref)
      const label = glsBytes(answer?.Labels)
      if (!label) throw new GlsError(`GLS je paket sprejel (${numbers.join(', ')}), nalepke pa ni vrnil${errors.length ? `: ${describe(errors)}` : '.'}`)
      const parcels = numbers.map((n) => ({ trackingNumber: n, trackingUrl: track(n) }))
      return { state: 'ok', ref, parcels, trackingNumber: parcels[0].trackingNumber, trackingUrl: parcels[0].trackingUrl, label }
    },

    label: async ({ ref }) => {
      const list = ids(ref)
      if (!list.length) throw new GlsError('GLS: pošiljka nima oznake paketa (ParcelId).')
      const answer = await glsCall(cfg, 'GetPrintedLabels', { ParcelIdList: list, ...printArgs })
      const label = glsBytes(answer?.Labels)
      if (!label) {
        const errors = errorsOf(answer, 'GetPrintedLabelsErrorList')
        throw new GlsError(`GLS nalepke ni vrnil${errors.length ? `: ${describe(errors)}` : '.'} Uporabite shranjeno nalepko.`, errors[0]?.ErrorCode)
      }
      return label
    },

    cancel: async ({ ref }) => {
      const list = ids(ref)
      if (!list.length) throw new GlsError('GLS: pošiljka nima oznake paketa (ParcelId).')
      const answer = await glsCall(cfg, 'DeleteLabels', { ParcelIdList: list })
      const errors = errorsOf(answer, 'DeleteLabelsErrorList')
      const done: any[] = Array.isArray(answer?.SuccessfullyDeletedList) ? answer.SuccessfullyDeletedList : []
      if (errors.length && done.length < list.length) throw new GlsError(`GLS paketa ni preklical: ${describe(errors)}`, errors[0].ErrorCode)
    },

    status: async (trackingNumber) => {
      const answer = await glsCall(cfg, 'GetParcelStatuses', { ParcelNumber: Number(trackingNumber), ReturnPOD: false, LanguageIsoCode: cfg.country === 'HR' ? 'HR' : 'SL' })
      const errors = errorsOf(answer, 'GetParcelStatusErrors')
      const list: any[] = Array.isArray(answer?.ParcelStatusList) ? answer.ParcelStatusList : []
      if (!list.length) {
        if (errors.length) throw new GlsError(`GLS: ${describe(errors)}`, errors[0].ErrorCode)
        return ''
      }
      const when = (s: any) => Number(String(s?.StatusDate ?? '').match(/-?\d+/)?.[0] ?? 0)
      const latest = [...list].sort((x, y) => when(y) - when(x))[0]
      return [latest?.StatusDescription, latest?.DepotCity].filter(Boolean).join(' — ') || String(latest?.StatusCode ?? '')
    },

    track: async ({ trackingNumbers }) => {
      const answer = await glsCall(cfg, 'GetParcelStatuses', { ParcelNumber: Number(trackingNumbers[0]), ReturnPOD: false, LanguageIsoCode: cfg.country === 'HR' ? 'HR' : 'SL' })
      const errors = errorsOf(answer, 'GetParcelStatusErrors')
      const list: any[] = Array.isArray(answer?.ParcelStatusList) ? answer.ParcelStatusList : []
      if (!list.length) {
        if (errors.length) throw new GlsError(`GLS: ${describe(errors)}`, errors[0].ErrorCode)
        return { state: 'unknown', text: '' }
      }
      const when = (x: any) => Number(String(x?.StatusDate ?? '').match(/-?\d+/)?.[0] ?? 0)
      const latest = [...list].sort((x, y) => when(y) - when(x))[0]
      const code = String(latest?.StatusCode ?? '').replace(/^0+(?=\d)/, '')
      const ms = when(latest)
      return {
        state: glsState(code),
        text: [latest?.StatusDescription, latest?.DepotCity].filter(Boolean).join(' — ') || code,
        code,
        ...(ms > 0 ? { at: new Date(ms).toISOString() } : {}),
      }
    },

    createReturn: async (r, opts = {}) => {
      const en = opts.locale === 'en'
      const a = r.from
      const problems: string[] = []
      if (!a.name?.trim() || !a.street?.trim() || !a.postalCode?.trim() || !a.city?.trim()) problems.push(en ? 'The customer\u2019s name and full address are needed.' : 'Potrebna sta ime in celoten naslov kupca.')
      if (!a.phone?.trim()) problems.push(en ? 'GLS needs the customer\u2019s phone for a return.' : 'GLS za vračilo potrebuje telefon kupca.')
      if (r.kind === 'label' && cfg.country !== 'SI') problems.push(en ? 'GLS offers the return label for parcel shops (ShopReturn) in Slovenia only.' : 'Nalepko za vračilo prek paketnega mesta (ShopReturn) GLS ponuja samo v Sloveniji.')
      if (problems.length) throw new ShippingValidationError(problems, 'gls')
      // The customer is where the parcel starts (PickupAddress), the shop where it goes (DeliveryAddress).
      //  - SRS, ShopReturn: the customer hands it in at a GLS parcel shop with the label.
      //  - PRS, Pick&Return: the courier collects it at the customer's address.
      const parcel = {
        ClientNumber: cfg.clientNumber,
        ClientReference: r.reference,
        Count: Math.max(1, Math.trunc(r.parcels ?? 1)),
        Content: r.note?.slice(0, 80) || undefined,
        PickupDate: glsDate(r.pickupDate ? new Date(`${r.pickupDate}T08:00:00`) : new Date()),
        PickupAddress: glsAddress({ ...a, country: a.country || cfg.country }),
        DeliveryAddress: glsAddress({ ...cfg.sender, name: cfg.sender.name }),
        ServiceList: [{ Code: r.kind === 'pickup' ? 'PRS' : 'SRS' }],
      }
      const answer = await glsCall(cfg, 'PrintLabels', { ParcelList: [parcel], ...printArgs })
      const errors = errorsOf(answer, 'PrintLabelsErrorList')
      const info: any[] = Array.isArray(answer?.PrintLabelsInfoList) ? answer.PrintLabelsInfoList : []
      const parcelIds = info.map((i) => Number(i?.ParcelId)).filter((n) => n > 0)
      const numbers = info.map((i) => (i?.ParcelNumber != null ? String(i.ParcelNumber) : '')).filter(Boolean)
      if (!parcelIds.length || !numbers.length) throw new GlsError(`GLS ni sprejel vračila${errors.length ? `: ${describe(errors)}` : '.'}`, errors[0]?.ErrorCode)
      const label = glsBytes(answer?.Labels) ?? undefined
      return { kind: r.kind, trackingNumber: numbers[0], trackingUrl: track(numbers[0]) || undefined, ref: parcelIds.join(','), ...(label ? { label } : {}) }
    },

    pickupPoints: async () => {
      // GLS recommends its own list for production; the public list of the map widget is the fallback.
      try {
        const own = glsPointsFromMasterData(await glsCall(cfg, 'GetDeliveryPoints', { CountryIsoCode: cfg.country }, 'MasterDataService'))
        if (own?.length) return own
      } catch {
        /* fall back to the public list */
      }
      const url = cfg.pointsUrl.replace('{country}', cfg.country.toLowerCase())
      let res: Response
      try {
        res = await (cfg.fetch ?? fetch)(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(cfg.timeoutMs) })
      } catch (err) {
        throw new GlsError(`GLS seznam prevzemnih mest: povezava ni uspela (${(err as Error).message})`)
      }
      if (!res.ok) throw new GlsError(`GLS seznam prevzemnih mest: HTTP ${res.status}`, res.status)
      let data: any
      try {
        data = await res.json()
      } catch {
        throw new GlsError('GLS seznam prevzemnih mest: nerazumljiv odgovor.')
      }
      return glsPointsFromJson(data)
    },

    check: async () => {
      // A read-only call that needs a valid login: parcels printed in the last minute.
      const now = new Date()
      const answer = await glsCall(cfg, 'GetParcelList', { PrintDateFrom: glsDate(new Date(now.getTime() - 60_000)), PrintDateTo: glsDate(now) })
      const errors = errorsOf(answer, 'GetParcelListErrors').filter((x) => ACCOUNT_CODES.has(Number(x.ErrorCode)) || Number(x.ErrorCode) >= 1000)
      if (errors.length) throw new GlsError(`GLS je zavrnil prijavo: ${describe(errors)}`, errors[0].ErrorCode)
      return `GLS ${cfg.country} (${cfg.baseUrl}) accepted the login for ${cfg.user}.`
    },

    trackingUrl: track,
  }
  return self
}

export const gls = (): Carrier => {
  const def: Carrier = {
    id: 'gls',
    name: 'GLS',
    homeCountry: 'SI',
    capabilities: { cod: true, declaredValue: true, multiParcel: true, manifest: false, pickup: false, refresh: false, storeLabel: true, pickupPoints: true, pickupDelivery: true, status: true, returns: { label: true, pickup: true } },
    settings: [
      { name: 'env', type: 'select', env: 'GLS_ENV', default: 'production', label: { sl: 'Okolje', en: 'Environment' }, options: [{ label: 'Produkcija (api.mygls)', value: 'production' }, { label: 'Test (api.test.mygls)', value: 'test' }] },
      { name: 'user', type: 'text', env: 'GLS_USER', required: true, label: { sl: 'E-naslov za MyGLS', en: 'MyGLS e-mail' }, help: { sl: 'Enako kot za prijavo v MyGLS. API dostop mora vklopiti GLS.', en: 'The same as the MyGLS login. API access has to be switched on by GLS.' } },
      { name: 'pass', type: 'secret', env: 'GLS_PASS', required: true, label: { sl: 'Geslo', en: 'Password' } },
      { name: 'clientNumber', type: 'number', env: 'GLS_CLIENT_NUMBER', required: true, label: { sl: 'Številka stranke (Client Number)', en: 'Client number' } },
      { name: 'country', type: 'select', env: 'GLS_COUNTRY', default: 'SI', label: { sl: 'Država računa', en: 'Account country' }, options: [{ label: 'Slovenija (mygls.si)', value: 'SI' }, { label: 'Hrvaška (mygls.hr)', value: 'HR' }] },
      { name: 'senderName', type: 'text', shared: 'name', env: 'GLS_SENDER_NAME', required: true, label: { sl: 'Pošiljatelj — naziv', en: 'Sender — name' }, help: { sl: 'Naslov, kjer GLS prevzame pakete. Natisnjen je na nalepki.', en: 'Where GLS collects the parcels. Printed on the label.' } },
      { name: 'senderSearch', type: 'addressSearch', label: { sl: 'Poišči naslov pošiljatelja', en: 'Find the sender address' }, targets: { street: 'senderStreet', postalCode: 'senderPostalCode', city: 'senderCity' } },
      { name: 'senderStreet', type: 'text', shared: 'street', env: 'GLS_SENDER_STREET', required: true, label: { sl: 'Pošiljatelj — ulica in hišna številka', en: 'Sender — street and house number' } },
      { name: 'senderPostalCode', type: 'text', shared: 'postalCode', env: 'GLS_SENDER_POSTAL_CODE', required: true, label: { sl: 'Pošiljatelj — poštna številka', en: 'Sender — postal code' } },
      { name: 'senderCity', type: 'text', shared: 'city', env: 'GLS_SENDER_CITY', required: true, label: { sl: 'Pošiljatelj — kraj', en: 'Sender — city' } },
      { name: 'senderContact', type: 'text', shared: 'contact', env: 'GLS_SENDER_CONTACT', label: { sl: 'Pošiljatelj — kontaktna oseba', en: 'Sender — contact person' } },
      { name: 'senderPhone', type: 'text', shared: 'phone', env: 'GLS_SENDER_PHONE', label: { sl: 'Pošiljatelj — telefon', en: 'Sender — phone' } },
      { name: 'senderEmail', type: 'text', shared: 'email', env: 'GLS_SENDER_EMAIL', label: { sl: 'Pošiljatelj — e-pošta', en: 'Sender — e-mail' } },
      { name: 'labelType', type: 'select', env: 'GLS_LABEL_TYPE', default: 'ShipItThermoPdf', label: { sl: 'Vrsta nalepke', en: 'Label type' }, options: [{ label: 'ShipIt 100 × 150 mm', value: 'ShipItThermoPdf' }, { label: 'Thermo 85 × 85 mm (starejša)', value: 'Thermo' }] },
      { name: 'trackingUrlTemplate', type: 'text', env: 'GLS_TRACKING_URL', label: { sl: 'Povezava za sledenje', en: 'Tracking link' }, help: { sl: 'Uporabite {number} za številko paketa. GLS uradne oblike povezave ni potrdil — preizkusite jo s pravo številko paketa, npr. https://gls-group.com/SI/sl/sledenje-posiljk/?match={number}. Brez nje e-pošta nima gumba za sledenje.', en: 'Use {number} for the parcel number. GLS has not confirmed an official link — test it with a real parcel number first. Without it the e-mail has no tracking button.' } },
      { name: 'baseUrl', type: 'text', env: 'GLS_API_URL', label: { sl: 'URL servisa (neobvezno)', en: 'Service URL (optional)' } },
    ],
    isConfigured: (s) => hasRequired(def, s),
    connect: (s, extra) =>
      client(
        createGlsConfig({
          user: String(s.user ?? ''),
          pass: String(s.pass ?? ''),
          clientNumber: s.clientNumber,
          country: s.country,
          test: String(s.env ?? 'production') === 'test',
          baseUrl: s.baseUrl || undefined,
          sender: { name: s.senderName, street: s.senderStreet, postalCode: s.senderPostalCode, city: s.senderCity, country: s.country, contactName: s.senderContact, phone: s.senderPhone, email: s.senderEmail },
          trackingUrlTemplate: s.trackingUrlTemplate || undefined,
          pointsUrl: s.pointsUrl || undefined,
          labelType: s.labelType,
          timeoutMs: Number(s.timeoutMs) || undefined,
          fetch: extra?.fetch,
        }),
      ),
  }
  return def
}
