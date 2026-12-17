import { money, phoneInternational, splitStreet } from '../../address'
import { ShippingError, ShippingValidationError } from '../../errors'
import { isPdf, pdfPageCount } from '../../labels'
import { hasRequired, type Carrier, type CarrierClient, type DeliveryState, type Locale, type OptionDef, type ServiceDef, type ShipmentRequest } from '../../types'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * DPD Slovenia / DPD Croatia — EasyShip web service
 * ("DPD EasyShip Webservice User Manual", version 2.2, 3 June 2026).
 *
 *   import { dpd } from '@webnetsi/shipping-carriers/dpd'
 *
 * How it behaves (and how this adapter deals with it):
 *  - Every call is a POST/GET with the parameters in the query string and HTTP
 *    Basic auth — the same user and password as the EasyShip web portal.
 *  - The manual names no test environment: calls create real parcels.
 *  - A label can be printed only while the parcel is "created". Printing
 *    triggers the data transfer to DPD (every 2 minutes), and after that a
 *    print request returns an EMPTY PDF. So `create()` prints the label right
 *    away and returns it; the caller must store it (`storeLabel` capability).
 *  - `delete` works only for unprinted labels, `cancel` after printing — since
 *    labels are always printed here, `cancel()` uses cancel.
 *  - COD is part of the parcel type (D-COD, D-COD-B2C, D-B2C-COD-PSD). The
 *    service ids exposed here are the plain types; the COD variant is chosen
 *    automatically when `codAmount` is set.
 *  - The house number is a separate mandatory field; it is split off the street.
 */

export class DpdError extends ShippingError {
  constructor(message: string, code?: number | string) {
    super(message, code, 'dpd')
    this.name = 'DpdError'
  }
}

export type DpdConfig = {
  user: string
  pass: string
  /** SI → easyship.si, HR → easyship.hr. */
  country: 'SI' | 'HR'
  baseUrl: string
  /** {number} is replaced with the parcel number. */
  trackingUrlTemplate: string
  /** How COD is spread over several parcels: firstonly (default), avg or all. */
  codSplit: 'firstonly' | 'avg' | 'all'
  timeoutMs: number
  fetch?: typeof fetch
}

const BASES = { SI: 'https://easyship.si/api/', HR: 'https://easyship.hr/api/' }
/** DPD's public tracking page. Confirm the exact form with DPD; override with the `trackingUrlTemplate` setting. */
export const DPD_TRACKING_URL = 'https://www.dpdgroup.com/si/mydpd/my-parcels/track?parcelNumber={number}'

export function createDpdConfig(o: Partial<DpdConfig> & { user: string; pass: string }): DpdConfig {
  if (!o.user || !o.pass) throw new Error('dpd: user and pass are required.')
  const country = String(o.country || 'SI').toUpperCase() === 'HR' ? 'HR' : 'SI'
  const baseUrl = o.baseUrl || BASES[country]
  return {
    user: o.user,
    pass: o.pass,
    country,
    baseUrl: baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`,
    trackingUrlTemplate: o.trackingUrlTemplate || DPD_TRACKING_URL.replace('/si/', `/${country.toLowerCase()}/`),
    codSplit: o.codSplit === 'avg' || o.codSplit === 'all' ? o.codSplit : 'firstonly',
    timeoutMs: Number(o.timeoutMs) || 30_000,
    fetch: o.fetch,
  }
}

type Params = Record<string, string | number | undefined | null | (string | number)[]>

function query(params: Params): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    if (Array.isArray(v)) for (const x of v) q.append(k, String(x))
    else q.append(k, String(v))
  }
  return q.toString()
}

/** One raw call. Returns the Response; throws DpdError when the service cannot be reached or refuses the login. */
export async function dpdCall(cfg: DpdConfig, method: 'GET' | 'POST', route: string, params: Params = {}): Promise<Response> {
  const doFetch = cfg.fetch ?? fetch
  const qs = query(params)
  let res: Response
  try {
    res = await doFetch(`${cfg.baseUrl}${route}${qs ? `?${qs}` : ''}`, {
      method,
      headers: { Authorization: `Basic ${Buffer.from(`${cfg.user}:${cfg.pass}`).toString('base64')}` },
      signal: AbortSignal.timeout(cfg.timeoutMs),
    })
  } catch (err) {
    const cause = (err as any)?.cause
    throw new DpdError(`DPD ${route}: povezava ni uspela (${[(err as Error)?.message ?? String(err), cause?.code || cause?.message].filter(Boolean).join(': ')})`)
  }
  if (res.status === 401 || res.status === 403) throw new DpdError(`DPD ${route}: prijava zavrnjena (HTTP ${res.status}) — preverite uporabniško ime in geslo za EasyShip.`, res.status)
  return res
}

async function json(cfg: DpdConfig, method: 'GET' | 'POST', route: string, params: Params): Promise<any> {
  const res = await dpdCall(cfg, method, route, params)
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    throw new DpdError(`DPD ${route}: nerazumljiv odgovor (HTTP ${res.status}) ${text.slice(0, 200)}`, res.status)
  }
}

/** Plain parcel types offered in forms; the COD variant is picked from `COD_TYPE` when there is an amount. */
export const DPD_SERVICES: (ServiceDef & { sl: string; en: string; b2c: boolean })[] = [
  { id: 'D-B2C', label: '', sl: 'DPD Home (zasebni naslov)', en: 'DPD Home (private address)', maxGrams: 31_500, b2c: true },
  { id: 'D', label: '', sl: 'DPD Business (podjetje)', en: 'DPD Business (company)', maxGrams: 31_500, b2c: false },
  { id: 'D-B2C-PSD', label: '', sl: 'DPD Pickup (prevzemno mesto / paketomat)', en: 'DPD Pickup (parcel shop / locker)', maxGrams: 20_000, b2c: true, pickupPoint: true, dimensions: true },
  { id: 'D-TYRE', label: '', sl: 'Pnevmatike (podjetje)', en: 'Tyres (company)', b2c: false, cod: false },
  { id: 'D-TYRE-B2C', label: '', sl: 'Pnevmatike (zasebni naslov)', en: 'Tyres (private address)', b2c: true, cod: false },
  { id: 'PAL', label: '', sl: 'Paleta', en: 'Pallet', b2c: false, cod: false, dimensions: true },
]
const COD_TYPE: Record<string, string> = { D: 'D-COD', 'D-B2C': 'D-COD-B2C', 'D-B2C-PSD': 'D-B2C-COD-PSD' }

export const DPD_OPTIONS: (OptionDef & { sl: string; en: string })[] = [
  { code: 'return_of_document', label: '', sl: 'Vračilo dokumentov', en: 'Return of documents', services: ['D', 'D-B2C'] },
]

const kg = (grams: number) => {
  const v = Math.max(0.1, grams / 1000)
  return v >= 100 ? String(Math.round(v)) : v.toFixed(1)
}

const dim = (d?: [number, number, number]) => (d ? d.map((n) => String(Math.round(Math.min(999, Math.max(0, n)))).padStart(3, '0')).join('') : undefined)

/** The query parameters of /parcel/import for a request. Exported for tests and for inspecting what would be sent. */
export function dpdImportParams(req: ShipmentRequest, cfg: Pick<DpdConfig, 'codSplit'>): Params {
  const a = req.addressee
  const def = DPD_SERVICES.find((s) => s.id === req.service)
  const split = a.houseNumber ? { street: a.street, number: a.houseNumber } : splitStreet(a.street)
  const cod = req.codAmount && req.codAmount > 0 ? money(req.codAmount) : 0
  const parcels = Math.max(1, Math.round(req.parcels ?? 1))
  return {
    name1: a.name.trim().slice(0, 35),
    name2: (a.name2 || '').trim().slice(0, 35),
    street: split.street.slice(0, 35),
    rPropNum: split.number.slice(0, 8),
    city: a.city.trim().slice(0, 35),
    country: a.country.toUpperCase(),
    pcode: a.postalCode.trim(),
    email: a.email || '',
    phone: phoneInternational(a.phone, a.country),
    sender_remark: (req.note || '').slice(0, 50),
    weight: Array.from({ length: parcels }, () => kg(req.weightGrams)),
    num_of_parcel: parcels,
    order_number: req.reference.slice(0, 20),
    parcel_type: cod ? (COD_TYPE[req.service] ?? req.service) : req.service,
    ...(cod ? { parcel_cod_type: cfg.codSplit, cod_amount: cod.toFixed(2), cod_purpose: req.reference.replace(/\s+/g, '').slice(0, 14) } : {}),
    ...(def?.b2c ? { predict: 1 } : {}),
    ...(req.options?.includes('return_of_document') ? { return_of_document: 1 } : {}),
    pudo_id: req.pickupPointId,
    dimension: dim(req.dimensionsCm),
  }
}

/** DPD's parcel statuses (manual v2.2, chapter 4) → the package's delivery states. */
const DPD_STATES: Record<string, DeliveryState> = {
  CREATED: 'created', NOT_YET_PRINTED: 'created', PRINTED: 'created', PREPARED_TO_SEND: 'created', SENT: 'created',
  DRIVERS_PICK_UP: 'in_transit', PICK_UP: 'in_transit', HUB_SCAN: 'in_transit', LOADING: 'in_transit', CONSOLIDATION: 'in_transit', INBOUND: 'in_transit', WAREHOUSE: 'in_transit',
  CUSTOMS_CLEARANCE_PROCESS: 'in_transit', EXPORT_IMPORT_CLEARED: 'in_transit', ADDITIONAL_INFORMATION: 'in_transit',
  OUT_FOR_DELIVERY: 'out_for_delivery',
  DELIVERED_BY_DRIVER_TO_DPD_PARCELSHOP: 'ready_for_pickup',
  DELIVERED: 'delivered',
  DELIVERY_ATTEMPT_NOT_SUCCESSFUL: 'problem', DRIVERS_RETURN: 'problem', INBOUND_EXCEPTION: 'problem',
  RETURN_TO_SENDER: 'returned', SYSTEM_RETURN: 'returned',
  CANCELLED: 'cancelled', CANCELLED_SENT: 'cancelled', DELETED: 'cancelled', PREPARED_TO_CANCEL: 'cancelled',
}
export const dpdState = (status: string): DeliveryState => DPD_STATES[String(status).trim().toUpperCase().replace(/[\s-]+/g, '_')] ?? 'unknown'

function client(cfg: DpdConfig): CarrierClient {
  const track = (n: string) => cfg.trackingUrlTemplate.replace('{number}', encodeURIComponent(n))

  const print = async (numbers: string[]): Promise<Buffer> => {
    const res = await dpdCall(cfg, 'POST', 'parcel/print', { parcels: numbers.join(','), format: 'PDF_A6' })
    const buf = Buffer.from(await res.arrayBuffer())
    if (!isPdf(buf)) {
      let msg = buf.toString('utf8').slice(0, 300)
      try {
        msg = JSON.parse(buf.toString('utf8')).errlog || msg
      } catch {
        /* not JSON */
      }
      throw new DpdError(`DPD ni vrnil nalepke: ${msg || `HTTP ${res.status}`}`)
    }
    if ((await pdfPageCount(buf)) === 0 || buf.length < 700) {
      throw new DpdError('DPD je vrnil prazno nalepko — podatki o paketu so že poslani, zato nalepke ni več mogoče prevzeti. Uporabite shranjeno nalepko.', 'empty-label')
    }
    return buf
  }

  const self: CarrierClient = {
    test: false,
    services: (locale: Locale = 'sl') => DPD_SERVICES.map(({ sl, en, b2c: _b2c, ...s }) => ({ ...s, label: locale === 'en' ? en : sl })),
    options: (locale: Locale = 'sl') => DPD_OPTIONS.map(({ sl, en, ...o }) => ({ ...o, label: locale === 'en' ? en : sl })),
    suggestService: () => 'D-B2C',
    validate: (req, locale = 'sl') => {
      const en = locale === 'en'
      const e: string[] = []
      const a = req.addressee
      const def = DPD_SERVICES.find((s) => s.id === req.service)
      if (!def) e.push(en ? 'Choose a DPD parcel type.' : 'Izberite vrsto paketa DPD.')
      if (!req.weightGrams || req.weightGrams <= 0) e.push(en ? 'Enter the parcel weight (in grams).' : 'Vpišite maso paketa (v gramih).')
      if (def?.maxGrams && req.weightGrams > def.maxGrams) e.push(en ? `${def.en} takes at most ${def.maxGrams / 1000} kg per parcel.` : `${def.sl} sprejme največ ${(def.maxGrams / 1000).toLocaleString('sl-SI')} kg na paket.`)
      if (!a.name?.trim()) e.push(en ? 'The addressee name is missing.' : 'Manjka ime naslovnika.')
      if (!a.street?.trim()) e.push(en ? 'The addressee street is missing.' : 'Manjka naslov naslovnika.')
      else if (!(a.houseNumber || splitStreet(a.street).number)) e.push(en ? 'DPD needs a house number — add it to the street.' : 'DPD zahteva hišno številko — dopišite jo k ulici.')
      if (!a.postalCode?.trim()) e.push(en ? 'The postal code is missing.' : 'Manjka poštna številka.')
      if (!a.city?.trim()) e.push(en ? 'The city is missing.' : 'Manjka kraj.')
      if (!/^[A-Za-z]{2}$/.test(a.country || '')) e.push(en ? 'The country must be a two-letter code.' : 'Država mora biti dvočrkovna koda.')
      const abroad = String(a.country).toUpperCase() !== cfg.country
      if ((def?.b2c || abroad) && !a.phone?.trim() && !a.email?.trim()) e.push(en ? 'DPD needs a phone or an e-mail for the addressee.' : 'DPD potrebuje telefon ali e-pošto naslovnika.')
      if (def?.b2c && !a.phone?.trim()) e.push(en ? 'A mobile phone is needed for the Predict notification.' : 'Za obvestilo Predict je potreben mobilni telefon naslovnika.')
      if (req.codAmount && req.codAmount > 0 && !COD_TYPE[req.service]) e.push(en ? 'Cash on delivery is not available for this parcel type.' : 'Odkupnina za to vrsto paketa ni na voljo.')
      if (req.codAmount && req.codAmount < 0) e.push(en ? 'The cash-on-delivery amount cannot be negative.' : 'Znesek odkupnine ne more biti negativen.')
      if (def?.pickupPoint && !req.pickupPointId?.trim()) e.push(en ? 'Enter the pickup point id (pudo_id).' : 'Vpišite oznako prevzemnega mesta (pudo_id).')
      if (def?.dimensions && !req.dimensionsCm) e.push(en ? 'Enter the parcel dimensions (cm).' : 'Vpišite dimenzije paketa (cm).')
      const n = req.parcels ?? 1
      if (!Number.isInteger(n) || n < 1 || n > 99) e.push(en ? 'The number of parcels must be 1–99.' : 'Število paketov mora biti 1–99.')
      return e
    },
    create: async (req, opts = {}) => {
      const problems = self.validate(req, opts.locale)
      if (problems.length) throw new ShippingValidationError(problems, 'dpd')
      const r = await json(cfg, 'POST', 'parcel/import', dpdImportParams(req, cfg))
      const numbers: string[] = Array.isArray(r?.pl_number) ? r.pl_number.map(String).filter(Boolean) : []
      if (r?.status !== 'ok' || !numbers.length) {
        return { state: 'error', ref: '', parcels: [], error: String(r?.errlog || (opts.locale === 'en' ? 'DPD refused the parcel.' : 'DPD je zavrnil paket.')) }
      }
      const ref = numbers.join(',')
      await opts.onSubmitted?.(ref)
      // Print now: it is the only moment the label is available.
      const label = await print(numbers)
      const parcels = numbers.map((n) => ({ trackingNumber: n, trackingUrl: track(n) }))
      return { state: 'ok', ref, parcels, trackingNumber: parcels[0].trackingNumber, trackingUrl: parcels[0].trackingUrl, label }
    },
    label: ({ trackingNumbers }) => print(trackingNumbers),
    cancel: async ({ trackingNumbers }) => {
      const list = trackingNumbers.join(',')
      // Unprinted parcels can be deleted; printed ones (the normal case here) are cancelled.
      const d = await json(cfg, 'POST', 'parcel/delete', { parcels: list })
      if (/\d+ deleted/.test(String(d?.status)) && !d?.errlog) return
      const c = await json(cfg, 'POST', 'parcel/cancel', { parcels: list })
      if (!/\d+ cancelled/.test(String(c?.status)) || c?.errlog) throw new DpdError(`DPD paketa ni preklical: ${c?.errlog || c?.status || 'neznana napaka'}`)
    },
    manifest: async ({ date }) => {
      const res = await dpdCall(cfg, 'POST', 'parcel/manifest', { type: 'manifest', date })
      const buf = Buffer.from(await res.arrayBuffer())
      if (!isPdf(buf)) throw new DpdError(`DPD ni vrnil popisa (manifest) za ${date}: ${buf.toString('utf8').slice(0, 200) || `HTTP ${res.status}`}`)
      return buf
    },
    requestPickup: async (p) => {
      if (!p.address) throw new DpdError('Za naročilo prevzema DPD je potreben naslov prevzema (pošiljatelj).')
      const stamp = (d: Date) => {
        const z = (n: number) => String(n).padStart(2, '0')
        return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}`
      }
      const r = await json(cfg, 'POST', 'pickupdiff/import', {
        name: p.address.name.slice(0, 35),
        street: p.address.street.slice(0, 35),
        postal: p.address.postalCode,
        city: p.address.city.slice(0, 35),
        contact: (p.address.contact || '').slice(0, 35),
        phone: (p.address.phone || '').slice(0, 20),
        parcels: p.parcels,
        remark: (p.note || '').slice(0, 50),
        date_from: stamp(p.from),
        date_to: stamp(p.to),
      })
      if (Number(r?.code) !== 0 || !r?.dispref) throw new DpdError(`DPD ni sprejel naročila prevzema: ${r?.message || r?.errlog || 'neznana napaka'}`, r?.code)
      return { ref: String(r.dispref) }
    },
    cancelPickup: async (ref) => {
      const r = await json(cfg, 'POST', 'pickupdiff/cancel', { dispref: ref })
      if (Number(r?.code) !== 0) throw new DpdError(`DPD ni preklical naročila prevzema: ${r?.message || 'neznana napaka'}`, r?.code)
    },
    status: async (n) => String((await json(cfg, 'GET', 'parcel/status', { parcel_number: n }))?.parcel_status ?? 'UNKNOWN'),
    track: async ({ trackingNumbers }) => {
      const text = String((await json(cfg, 'GET', 'parcel/status', { parcel_number: trackingNumbers[0] }))?.parcel_status ?? 'UNKNOWN')
      return { state: dpdState(text), text, code: text }
    },
    createReturn: async (r, opts = {}) => {
      const en = opts.locale === 'en'
      const a = r.from
      const parts = splitStreet(a.street)
      const house = a.houseNumber || parts.number
      const problems: string[] = []
      if (!a.name?.trim()) problems.push(en ? 'The customer name is missing.' : 'Manjka ime kupca.')
      if (!parts.street?.trim() || !house) problems.push(en ? 'DPD needs the customer\u2019s street with a house number.' : 'DPD zahteva ulico kupca s hišno številko.')
      if (!a.postalCode?.trim() || !a.city?.trim()) problems.push(en ? 'The customer\u2019s postal code and city are needed.' : 'Potrebna sta poštna številka in kraj kupca.')
      if (!(r.weightGrams > 0)) problems.push(en ? 'Enter the weight of the return parcel.' : 'Vpišite maso paketa za vračilo.')
      const phone = phoneInternational(a.phone, a.country)
      if (r.kind === 'pickup') {
        // Chapter 9, "Collection request": the courier collects at the customer's (c…) and delivers to the shop (r…).
        if (!phone) problems.push(en ? 'DPD needs the customer\u2019s phone for a collection.' : 'DPD za prevzem pri kupcu potrebuje telefon kupca.')
        const to = r.to
        const toParts = splitStreet(to?.street ?? '')
        if (!to?.name || !toParts.street || !toParts.number || !to.postalCode || !to.city || !to.phone) problems.push(en ? 'Enter the shop\u2019s address with a house number and phone (settings → Splošno → sender address).' : 'Vpišite naslov trgovine s hišno številko in telefonom (Nastavitve dostave → Splošno → Naslov pošiljatelja).')
        if (problems.length) throw new ShippingValidationError(problems, 'dpd')
        const res = await json(cfg, 'POST', 'collection_request/import', {
          cname: a.name.slice(0, 35), cname1: (a.name2 || '').slice(0, 35), cstreet: parts.street.slice(0, 35), cPropertyNumber: String(house).slice(0, 8), ccity: a.city.slice(0, 35), cpostal: a.postalCode, ccountry: String(a.country || cfg.country).toUpperCase(), cphone: phone, cemail: (a.email || '').slice(0, 30),
          info1: r.reference.slice(0, 30), info2: (r.note || '').slice(0, 30),
          rname: to!.name.slice(0, 35), rname2: (to!.contact || '').slice(0, 35), rstreet: toParts.street.slice(0, 35), rPropertyNumber: String(toParts.number).slice(0, 8), rcity: to!.city.slice(0, 35), rpostal: to!.postalCode, rcountry: String(to!.country || cfg.country).toUpperCase(), rphone: phoneInternational(to!.phone ?? '', to!.country || cfg.country), remail: (to!.email || '').slice(0, 30),
          num_of_parcel: Math.max(1, Math.trunc(r.parcels ?? 1)), weight: kg(r.weightGrams), pickup_date: r.pickupDate ? r.pickupDate.replace(/-/g, '') : undefined,
        })
        const ref = String(res?.reference ?? '').replace(/^\[|\]$/g, '')
        if (String(res?.status).toUpperCase() !== 'OK' || !ref) throw new DpdError(`DPD ni sprejel naročila prevzema pri kupcu: ${res?.errlog || res?.status || 'neznana napaka'}`, res?.code)
        return { kind: 'pickup', trackingNumber: '', ref, note: en ? 'DPD assigns the parcel number on the day of collection.' : 'DPD številko paketa dodeli na dan prevzema.' }
      }
      // Chapter 17, "Return label generation": the customer becomes the sender and hands the parcel in at a DPD pickup point.
      if (!phone && !a.email?.trim()) problems.push(en ? 'DPD needs the customer\u2019s phone or e-mail for a return label.' : 'DPD za nalepko za vračilo potrebuje telefon ali e-pošto kupca.')
      if (problems.length) throw new ShippingValidationError(problems, 'dpd')
      const res = await json(cfg, 'POST', 'parcel/import/return', {
        name1: a.name.slice(0, 35), name2: (a.name2 || '').slice(0, 35), street: parts.street.slice(0, 35), rPropNum: String(house).slice(0, 8), city: a.city.slice(0, 35), country: String(a.country || cfg.country).toUpperCase(), pcode: a.postalCode,
        email: (a.email || '').slice(0, 50), phone, sender_remark: (r.note || '').slice(0, 50), weight: kg(r.weightGrams), num_of_parcel: Math.max(1, Math.trunc(r.parcels ?? 1)), order_number: r.reference.slice(0, 20),
      })
      const numbers: string[] = Array.isArray(res?.pl_number) ? res.pl_number.map(String).filter(Boolean) : []
      if (res?.status !== 'ok' || !numbers.length) throw new DpdError(`DPD ni ustvaril nalepke za vračilo: ${res?.errlog || 'neznana napaka'}`)
      const label = await print(numbers)
      return { kind: 'label', trackingNumber: numbers[0], trackingUrl: track(numbers[0]), ref: numbers.join(','), label }
    },
    check: async () => {
      // A harmless lookup that needs a valid login: is 1000 / 10000 a postal code of the home country?
      const r = await json(cfg, 'POST', 'cities/search/post_code', cfg.country === 'HR' ? { buCode: '028', postCode: '10000' } : { buCode: '026', postCode: '1000' })
      if (Number(r?.status) !== 200) throw new DpdError(`DPD je zavrnil preverjanje: ${r?.message || JSON.stringify(r).slice(0, 200)}`)
      return `DPD EasyShip ${cfg.country} (${cfg.baseUrl}) accepted the credentials. Note: there is no test environment — created parcels are real.`
    },
    trackingUrl: track,
  }
  return self
}

export const dpd = (): Carrier => {
  const def: Carrier = {
    id: 'dpd',
    name: 'DPD',
    homeCountry: 'SI',
    capabilities: { cod: true, declaredValue: false, multiParcel: true, manifest: true, pickup: true, refresh: false, storeLabel: true, pickupPoints: false, pickupDelivery: true, status: true, returns: { label: true, pickup: true } },
    settings: [
      { name: 'user', type: 'text', env: 'DPD_USER', required: true, label: { sl: 'Uporabniško ime (EasyShip)', en: 'User (EasyShip)' }, help: { sl: 'Enako kot za prijavo v portal EasyShip.', en: 'The same as the EasyShip portal login.' } },
      { name: 'pass', type: 'secret', env: 'DPD_PASS', required: true, label: { sl: 'Geslo', en: 'Password' } },
      { name: 'country', type: 'select', env: 'DPD_COUNTRY', default: 'SI', label: { sl: 'Država računa', en: 'Account country' }, options: [{ label: 'Slovenija (easyship.si)', value: 'SI' }, { label: 'Hrvaška (easyship.hr)', value: 'HR' }] },
      { name: 'codSplit', type: 'select', env: 'DPD_COD_SPLIT', default: 'firstonly', label: { sl: 'Odkupnina pri več paketih', en: 'COD with several parcels' }, options: [{ label: 'Celoten znesek na prvem paketu', value: 'firstonly' }, { label: 'Enakomerno razdeljeno', value: 'avg' }, { label: 'Celoten znesek na vsakem paketu', value: 'all' }] },
      { name: 'trackingUrlTemplate', type: 'text', env: 'DPD_TRACKING_URL', label: { sl: 'Povezava za sledenje (neobvezno)', en: 'Tracking link (optional)' }, help: { sl: 'Uporabite {number} za številko paketa.', en: 'Use {number} for the parcel number.' } },
      { name: 'baseUrl', type: 'text', env: 'DPD_API_URL', label: { sl: 'URL servisa (neobvezno)', en: 'Service URL (optional)' } },
    ],
    isConfigured: (s) => hasRequired(def, s),
    connect: (s, extra) =>
      client(
        createDpdConfig({
          user: String(s.user ?? ''),
          pass: String(s.pass ?? ''),
          country: s.country,
          baseUrl: s.baseUrl || undefined,
          trackingUrlTemplate: s.trackingUrlTemplate || undefined,
          codSplit: s.codSplit,
          timeoutMs: Number(s.timeoutMs) || undefined,
          fetch: extra?.fetch,
        }),
      ),
  }
  return def
}
