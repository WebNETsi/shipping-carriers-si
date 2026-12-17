import { ShippingError } from '../errors'
import { d96ToWgs84, type LatLng } from './points'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Address search for Slovenia in the national Register of Addresses
 * (Register naslovov) of the Surveying and Mapping Authority (GURS).
 *
 * Public OGC API Features service, no key. Data licence: CC BY 4.0 — show the
 * attribution (`GURS_ATTRIBUTION`) wherever results are displayed.
 *
 * Coordinates come as E / N in the national grid (D96/TM) and are converted
 * to latitude / longitude here.
 */

export const GURS_ITEMS_URL = 'https://ipi.eprostor.gov.si/wfs-si-gurs-rn/ogc/features/collections/SI.GURS.RN:REGISTER_NASLOVOV/items'
export const GURS_ATTRIBUTION = 'Vir naslovov: Geodetska uprava Republike Slovenije, Register naslovov'

export type GeocodedAddress = LatLng & {
  /** "Celovška cesta 492, 1210 Ljubljana - Šentvid" */
  label: string
  street: string
  houseNumber: string
  postalCode: string
  /** Name of the postal area. */
  city: string
  settlement: string
  /** true when the house was found; false when only the street / settlement / postal area matched. */
  exact: boolean
}

export type ParsedAddress = { name: string; number?: number; suffix?: string; postalCode?: string; place?: string }

/**
 * "Celovška cesta 492a, 1210 Ljubljana" → { name: 'Celovška cesta', number: 492, suffix: 'a', postalCode: '1210', place: 'Ljubljana' }.
 * A lone "4220" is a postal code; a lone "Škofja Loka" is a name.
 */
export function parseAddressQuery(q: string): ParsedAddress {
  let s = String(q ?? '').replace(/\s+/g, ' ').trim()
  const out: ParsedAddress = { name: '' }
  const pc = s.match(/(?:^|[\s,])(\d{4})(?=$|[\s,])/)
  if (pc) {
    out.postalCode = pc[1]
    const after = s.slice(pc.index! + pc[0].length).replace(/^[\s,]+/, '').trim()
    if (after) out.place = after
    s = s.slice(0, pc.index!).replace(/[\s,]+$/, '').trim()
  } else if (s.includes(',')) {
    const [first, ...rest] = s.split(',')
    out.place = rest.join(' ').trim() || undefined
    s = first.trim()
  }
  const hn = s.match(/^(.*?)[\s]+(\d{1,4})\s*([a-zA-ZčšžČŠŽ])?$/)
  if (hn && hn[1].trim()) {
    out.name = hn[1].trim()
    out.number = Number(hn[2])
    if (hn[3]) out.suffix = hn[3].toLowerCase()
  } else out.name = s
  return out
}

/** A value safe inside a CQL string literal used with ILIKE: quotes doubled, wildcards removed. */
const lit = (v: string) => v.replace(/'/g, "''").replace(/[%_\\]/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * The CQL filter for a parsed query; null when there is nothing to search for.
 * `wholeName` matches the name as a whole — a town or a postal area ("Kranj",
 * not "Kranjska Gora"); otherwise the name is a prefix of a street or settlement.
 */
export function gursFilter(p: ParsedAddress, opts: { wholeName?: boolean } = {}): string | null {
  const parts: string[] = []
  const name = lit(p.name)
  if (name.length >= 2) {
    parts.push(
      opts.wholeName
        ? `(NASELJE_NAZIV ILIKE '${name}' OR POSTNI_OKOLIS_NAZIV ILIKE '${name}' OR ULICA_NAZIV ILIKE '${name}')`
        : `(ULICA_NAZIV ILIKE '${name}%' OR NASELJE_NAZIV ILIKE '${name}%')`,
    )
  }
  if (p.number) parts.push(`HS_STEVILKA=${Math.trunc(p.number)}`)
  if (p.number && p.suffix) parts.push(`HS_DODATEK ILIKE '${lit(p.suffix)}'`)
  if (p.postalCode && /^\d{4}$/.test(p.postalCode)) parts.push(`POSTNI_OKOLIS_SIFRA=${p.postalCode}`)
  else if (p.place && lit(p.place).length >= 2) {
    const place = lit(p.place)
    parts.push(`(POSTNI_OKOLIS_NAZIV ILIKE '${place}%' OR NASELJE_NAZIV ILIKE '${place}%' OR OBCINA_NAZIV ILIKE '${place}%')`)
  }
  return parts.length ? parts.join(' AND ') : null
}

function toAddress(props: any, exact: boolean, askedFor = ''): GeocodedAddress | null {
  const e = Number(props?.E)
  const n = Number(props?.N)
  if (!Number.isFinite(e) || !Number.isFinite(n) || !e || !n) return null
  const settlement = String(props.NASELJE_NAZIV ?? '')
  const street = String(props.ULICA_NAZIV ?? '') || settlement
  const houseNumber = props.HS_STEVILKA != null ? `${props.HS_STEVILKA}${props.HS_DODATEK ? String(props.HS_DODATEK).toLowerCase() : ''}` : ''
  const postalCode = props.POSTNI_OKOLIS_SIFRA != null ? String(props.POSTNI_OKOLIS_SIFRA) : ''
  const city = String(props.POSTNI_OKOLIS_NAZIV ?? '') || settlement
  return {
    ...d96ToWgs84(e, n),
    // Without a house number the row is just some address inside the area: name the street only if a street was asked for.
    label: exact
      ? `${street} ${houseNumber}, ${postalCode} ${city}`.replace(/\s+/g, ' ').trim()
      : [askedFor && String(props.ULICA_NAZIV ?? '').toLowerCase().startsWith(askedFor.toLowerCase()) ? street : '', `${postalCode} ${city}`.trim()].filter(Boolean).join(', '),
    street,
    houseNumber: exact ? houseNumber : '',
    postalCode,
    city,
    settlement,
    exact,
  }
}

export type GeocodeOptions = {
  fetch?: typeof fetch
  limit?: number
  timeoutMs?: number
  url?: string
  /**
   * For a search box that suggests as you type: without a house number, return
   * several streets / settlements that start with the text (instead of one
   * place inside the area).
   */
  suggest?: boolean
}

/**
 * Finds a Slovenian address and returns its coordinates. With a house number
 * the result is that house; without one (a street, a town, a postal code) it
 * is one address inside the area, which is close enough to list the nearest
 * pickup points. Returns [] when nothing matches; throws `ShippingError` when
 * the register cannot be reached.
 */
export async function geocodeGurs(query: string, opts: GeocodeOptions = {}): Promise<GeocodedAddress[]> {
  const parsed = parseAddressQuery(query)
  if (!gursFilter(parsed)) return []
  const exact = Boolean(parsed.number)
  const limit = Math.min(Math.max(opts.limit ?? 5, 1), 20)

  const ask = async (filter: string, rows: number): Promise<any[]> => {
    const url = new URL(opts.url ?? GURS_ITEMS_URL)
    url.searchParams.set('f', 'application/geo+json')
    url.searchParams.set('limit', String(rows))
    url.searchParams.set('filter-lang', 'cql-text')
    url.searchParams.set('filter', filter)
    try {
      const res = await (opts.fetch ?? fetch)(url, { headers: { Accept: 'application/geo+json' }, signal: AbortSignal.timeout(opts.timeoutMs ?? 8000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return ((await res.json()) as any)?.features ?? []
    } catch (err) {
      throw new ShippingError(`Register naslovov (GURS) ni dosegljiv: ${(err as Error).message}`, undefined, 'gurs')
    }
  }

  let features: any[]
  if (exact) {
    // One house has a record per flat, so ask for more rows than results wanted and fold them.
    features = await ask(gursFilter(parsed)!, limit * 8)
    // "Trnje 10" also matches "Trnjeva ulica 10": the street or settlement named exactly goes first.
    const want = parsed.name.toLowerCase()
    const whole = (f: any) => [f?.properties?.ULICA_NAZIV, f?.properties?.NASELJE_NAZIV].some((v) => String(v ?? '').toLowerCase() === want)
    features = [...features.filter(whole), ...features.filter((f) => !whole(f))]
  } else if (opts.suggest && parsed.name) {
    // Suggestions: streets and settlements starting with the text. One row per house comes back, so read a batch and fold it.
    features = await ask(gursFilter(parsed)!, 120)
  } else {
    // A town or postal area by its whole name first ("Kranj" is not "Kranjska Gora"); a prefix only if that finds nothing.
    features = parsed.name ? await ask(gursFilter(parsed, { wholeName: true })!, 1) : []
    if (!features.length) features = await ask(gursFilter(parsed)!, 1)
  }

  const seen = new Set<string>()
  const out: GeocodedAddress[] = []
  for (const f of features) {
    const a = toAddress(f?.properties, exact, parsed.name)
    // A suggestion names the street (or the settlement, where there are no streets) and its postal area.
    if (a && opts.suggest && !exact) a.label = `${a.street}, ${a.postalCode} ${a.city}`.trim()
    if (!a) continue
    const key = exact ? String(f.properties.EID_HISNA_STEVILKA ?? a.label) : opts.suggest ? `${a.street}|${a.postalCode}` : a.label
    if (seen.has(key)) continue
    seen.add(key)
    out.push(a)
    if (out.length >= limit) break
  }
  return out
}
