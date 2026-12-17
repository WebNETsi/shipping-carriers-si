import { describe, expect, it } from 'vitest'
import { ShippingError, ShippingValidationError } from '../src'
import {
  bracketPrice, d96ToWgs84, distanceKm, geocodeGurs, gursFilter, nearestPoints, normaliseRates, parseAddressQuery, parseCountries, quoteOptions, searchPoints, verifySelection, zoneFor,
  type CarrierRates, type RatedCarrier,
} from '../src/checkout'

/* eslint-disable @typescript-eslint/no-explicit-any */

const caps = (over: any = {}) => ({ cod: true, declaredValue: true, multiParcel: true, manifest: false, pickup: false, refresh: false, storeLabel: false, pickupPoints: false, status: false, pickupDelivery: true, ...over })
const SI = { countries: ['SI'], brackets: [{ upToKg: 2, price: 3.9 }, { upToKg: 10, price: 5.5 }, { upToKg: 31.5, price: 8.9 }], freeOver: 80, freeMaxKg: 20 }
const EU = { countries: ['HR', 'AT'], brackets: [{ upToKg: 5, price: 12 }, { upToKg: 30, price: 19 }] }
const dpdRates: CarrierRates = {
  door: { enabled: true, zones: [SI, EU], codFee: 1.5, daysFrom: 1, daysTo: 2 },
  pickup: { enabled: true, zones: [{ countries: ['SI'], brackets: [{ upToKg: 20, price: 2.9 }], freeOver: 50 }], cod: false, maxKg: 15 },
}
const dpd: RatedCarrier = { carrier: { id: 'dpd', name: 'DPD', capabilities: caps() }, rates: dpdRates }
const posta: RatedCarrier = {
  carrier: { id: 'posta', name: 'Pošta Slovenije', capabilities: caps({ pickupDelivery: false }) },
  rates: { door: { enabled: true, zones: [{ countries: ['SI'], brackets: [{ upToKg: 31.5, price: 4.5 }] }, { countries: ['*'], brackets: [{ upToKg: 30, price: 25 }] }], codFee: 1.2 }, pickup: { enabled: true, zones: [SI] } },
}
const cart = (over: any = {}) => ({ country: 'SI', weightGrams: 1500, value: 40, ...over })
const ids = (o: any[]) => o.map((x) => `${x.id}=${x.total}`)

describe('quoteOptions', () => {
  it('prices each carrier and delivery type by weight bracket, cheapest first', () => {
    const o = quoteOptions({ cart: cart(), carriers: [posta, dpd] })
    expect(ids(o)).toEqual(['dpd:pickup=2.9', 'dpd:door=3.9', 'posta:door=4.5'])
    expect(o[0]).toMatchObject({ carrier: 'dpd', type: 'pickup', label: 'Prevzem v paketomatu ali na prevzemnem mestu — DPD', needsPickupPoint: true, free: false, codAvailable: false, codFee: 0, amountToFree: 10 })
    expect(o[1]).toMatchObject({ label: 'Dostava na dom — DPD', needsPickupPoint: false, codAvailable: true, codFee: 1.5, days: { from: 1, to: 2 }, amountToFree: 40, listPrice: 3.9 })
    expect(o[2].amountToFree).toBeUndefined()
    // The bracket limit is inclusive; the next gram is the next bracket.
    expect(quoteOptions({ cart: cart({ weightGrams: 2000 }), carriers: [dpd] }).find((x) => x.id === 'dpd:door')!.price).toBe(3.9)
    expect(quoteOptions({ cart: cart({ weightGrams: 2001 }), carriers: [dpd] }).find((x) => x.id === 'dpd:door')!.price).toBe(5.5)
    expect(quoteOptions({ cart: cart(), carriers: [dpd], locale: 'hr' })[1].label).toBe('Dostava na adresu — DPD')
  })

  it('a carrier that cannot deliver to pickup points is never offered for it, whatever the price list says', () => {
    expect(quoteOptions({ cart: cart(), carriers: [posta] }).map((o) => o.id)).toEqual(['posta:door'])
  })

  it('hides what cannot work: too heavy, country not served, bulky goods to a locker, switched off', () => {
    expect(ids(quoteOptions({ cart: cart({ weightGrams: 16_000 }), carriers: [dpd] }))).toEqual(['dpd:door=8.9'])
    expect(quoteOptions({ cart: cart({ weightGrams: 32_000 }), carriers: [dpd, posta] })).toEqual([])
    expect(ids(quoteOptions({ cart: cart({ country: 'hr' }), carriers: [dpd, posta] }))).toEqual(['dpd:door=12', 'posta:door=25'])
    expect(ids(quoteOptions({ cart: cart({ country: 'DE' }), carriers: [dpd, posta] }))).toEqual(['posta:door=25'])
    expect(ids(quoteOptions({ cart: cart({ bulky: true, value: 500 }), carriers: [dpd] }))).toEqual(['dpd:door=3.9'])
    expect(quoteOptions({ cart: cart(), carriers: [{ ...dpd, rates: { door: { ...dpdRates.door!, enabled: false } } }, { ...posta, rates: null }] })).toEqual([])
  })

  it('free delivery: over the amount and within the weight limit, or by coupon — never for bulky goods', () => {
    const free = quoteOptions({ cart: cart({ value: 80 }), carriers: [dpd] })
    expect(free.map((o) => [o.id, o.price, o.free, o.listPrice])).toEqual([['dpd:door', 0, true, 3.9], ['dpd:pickup', 0, true, 2.9]])
    expect(free[0].amountToFree).toBeUndefined()
    // 25 kg is over the 20 kg limit for free delivery: full price, and no "spend X more" hint.
    const heavy = quoteOptions({ cart: cart({ value: 500, weightGrams: 25_000 }), carriers: [dpd] })[0]
    expect(heavy).toMatchObject({ price: 8.9, free: false })
    expect(heavy.amountToFree).toBeUndefined()
    expect(quoteOptions({ cart: cart({ freeShipping: true }), carriers: [posta] })[0]).toMatchObject({ price: 0, free: true, listPrice: 4.5 })
    expect(quoteOptions({ cart: cart({ freeShipping: true, bulky: true }), carriers: [posta] })[0]).toMatchObject({ price: 4.5, free: false })
  })

  it('pay on delivery: options without COD drop out and the fee is added to the total', () => {
    const o = quoteOptions({ cart: cart({ payOnDelivery: true }), carriers: [dpd, posta] })
    expect(o.map((x) => [x.id, x.price, x.total])).toEqual([['dpd:door', 3.9, 5.4], ['posta:door', 4.5, 5.7]])
    const noCod = { ...dpd, carrier: { ...dpd.carrier, capabilities: caps({ cod: false }) } }
    expect(quoteOptions({ cart: cart({ payOnDelivery: true }), carriers: [noCod] })).toEqual([])
    expect(quoteOptions({ cart: cart(), carriers: [noCod] })[1]).toMatchObject({ id: 'dpd:door', codAvailable: false, codFee: 0 })
  })
})

describe('verifySelection', () => {
  it('returns the option with the price that is valid now, and refuses what is not available', () => {
    expect(verifySelection({ cart: cart(), carriers: [dpd], optionId: 'dpd:door' })).toMatchObject({ id: 'dpd:door', price: 3.9 })
    expect(verifySelection({ cart: cart(), carriers: [dpd], optionId: 'dpd:pickup', pickupPointId: 'LJ01' }).price).toBe(2.9)
    expect(() => verifySelection({ cart: cart(), carriers: [dpd], optionId: 'dpd:pickup', pickupPointId: ' ' })).toThrow('Izberite paketomat oziroma prevzemno mesto.')
    // A locker chosen while paying by card, then switched to pay-on-delivery: no longer valid.
    expect(() => verifySelection({ cart: cart({ payOnDelivery: true }), carriers: [dpd], optionId: 'dpd:pickup', pickupPointId: 'LJ01' })).toThrow(ShippingValidationError)
    expect(() => verifySelection({ cart: cart(), carriers: [dpd], optionId: 'gls:door', locale: 'en' })).toThrow('not available for this order')
  })
})

describe('price list helpers', () => {
  it('zones, brackets and country lists', () => {
    expect(zoneFor([SI, EU], 'at')).toBe(EU)
    expect(zoneFor([SI, EU], 'DE')).toBeNull()
    expect(bracketPrice([{ upToKg: 10, price: 5 }, { upToKg: 2, price: 3 }], 1)).toBe(3)
    expect(bracketPrice([{ upToKg: 2, price: 3 }], 2.01)).toBeNull()
    expect(parseCountries('si, HR;at  *')).toEqual(['SI', 'HR', 'AT', '*'])
  })

  it('normaliseRates cleans what the settings screen saved', () => {
    const r = normaliseRates({
      door: { enabled: true, label: ' ', zones: [{ countries: 'SI, hr', brackets: [{ upToKg: 2, price: 3.9 }, { upToKg: null, price: 1 }, {}], freeOver: '80' }, { countries: '', brackets: [{ upToKg: 5, price: 1 }] }, { countries: 'AT', brackets: [] }], codFee: '1.5' },
      pickup: { enabled: true, zones: [] },
    })
    expect(r.door).toMatchObject({ enabled: true, codFee: 1.5, cod: true, zones: [{ countries: ['SI', 'HR'], brackets: [{ upToKg: 2, price: 3.9 }], freeOver: 80 }] })
    expect(r.pickup!.enabled).toBe(false)
    expect(normaliseRates(undefined)).toEqual({ door: undefined, pickup: undefined })
    expect(quoteOptions({ cart: cart(), carriers: [{ carrier: dpd.carrier, rates: r }] })[0].label).toBe('Dostava na dom — DPD')
  })
})

describe('pickup points', () => {
  const points = [
    { id: 'LJ01', name: 'Paketomat Šiška', street: 'Celovška cesta 150', postalCode: '1000', city: 'Ljubljana', lat: 46.0689, lng: 14.4897 },
    { id: 'KR01', name: 'Petrol Kranj', street: 'Koroška cesta 1', postalCode: '4000', city: 'Kranj', lat: 46.2437, lng: 14.3557 },
    { id: 'MB01', name: 'Paketomat Tabor', street: 'Ulica heroja Šlandra 2', postalCode: '2000', city: 'Maribor', lat: 46.5486, lng: 15.6459 },
    { id: 'XX00', name: 'Brez koordinat', postalCode: '1000', city: 'Ljubljana' },
  ]

  it('distance and nearest', () => {
    expect(distanceKm({ lat: 46.0569, lng: 14.5058 }, { lat: 46.5547, lng: 15.6459 })).toBeGreaterThan(100)
    expect(distanceKm({ lat: 46.0569, lng: 14.5058 }, { lat: 46.5547, lng: 15.6459 })).toBeLessThan(110)
    const near = nearestPoints(points, { lat: 46.1032, lng: 14.4558 }, 2)
    expect(near.map((p) => p.id)).toEqual(['LJ01', 'KR01'])
    expect(near[0].distanceKm).toBeGreaterThan(4)
    expect(near[0].distanceKm).toBeLessThan(5)
  })

  it('text search ignores diacritics and prefers postal code and town', () => {
    expect(searchPoints(points, 'siska').map((p) => p.id)).toEqual(['LJ01'])
    expect(searchPoints(points, '1000').map((p) => p.id)).toEqual(['XX00', 'LJ01'])
    expect(searchPoints(points, 'paketomat maribor').map((p) => p.id)).toEqual(['MB01'])
    expect(searchPoints(points, 'ljubljana celovska').map((p) => p.id)).toEqual(['LJ01'])
    expect(searchPoints(points, '  ')).toEqual([])
    expect(searchPoints(points, 'celje')).toEqual([])
  })

  it('converts the national grid to latitude / longitude', () => {
    // On the central meridian the longitude is exactly 15°.
    expect(d96ToWgs84(500000, 100000).lng).toBe(15)
    // Celovška cesta 492, Ljubljana — E/N as the register returns them.
    const p = d96ToWgs84(457926, 107195)
    expect(p.lat).toBeCloseTo(46.1032, 3)
    expect(p.lng).toBeCloseTo(14.4558, 3)
  })
})

describe('GURS address search', () => {
  it('parses what people type', () => {
    expect(parseAddressQuery('Celovška cesta 492a, 1210 Ljubljana')).toEqual({ name: 'Celovška cesta', number: 492, suffix: 'a', postalCode: '1210', place: 'Ljubljana' })
    expect(parseAddressQuery('Trnje 10 4220')).toEqual({ name: 'Trnje', number: 10, postalCode: '4220' })
    expect(parseAddressQuery('  Cesta 1. maja  5 ,Kranj ')).toEqual({ name: 'Cesta 1. maja', number: 5, place: 'Kranj' })
    expect(parseAddressQuery('4220')).toEqual({ name: '', postalCode: '4220' })
    expect(parseAddressQuery('Škofja Loka')).toEqual({ name: 'Škofja Loka' })
    expect(parseAddressQuery('1000 Ljubljana')).toEqual({ name: '', postalCode: '1000', place: 'Ljubljana' })
  })

  it('builds a filter that user input cannot break out of', () => {
    expect(gursFilter(parseAddressQuery('Celovška cesta 492a, 1210 Ljubljana'))).toBe("(ULICA_NAZIV ILIKE 'Celovška cesta%' OR NASELJE_NAZIV ILIKE 'Celovška cesta%') AND HS_STEVILKA=492 AND HS_DODATEK ILIKE 'a' AND POSTNI_OKOLIS_SIFRA=1210")
    expect(gursFilter(parseAddressQuery('Trnje 10, Škofja Loka'))).toContain("POSTNI_OKOLIS_NAZIV ILIKE 'Škofja Loka%'")
    expect(gursFilter(parseAddressQuery('4220'))).toBe('POSTNI_OKOLIS_SIFRA=4220')
    const evil = gursFilter(parseAddressQuery("x' OR 1=1 --% 5"))!
    expect(evil).toContain("ILIKE 'x'' OR 1=1 --%'")
    expect(evil.match(/(?<!')'(?!')/g)).toHaveLength(4)
    expect(gursFilter(parseAddressQuery('Kranj'), { wholeName: true })).toBe("(NASELJE_NAZIV ILIKE 'Kranj' OR POSTNI_OKOLIS_NAZIV ILIKE 'Kranj' OR ULICA_NAZIV ILIKE 'Kranj')")
    expect(gursFilter(parseAddressQuery('a'))).toBeNull()
    expect(gursFilter(parseAddressQuery(''))).toBeNull()
  })

  const feature = (over: any = {}) => ({ type: 'Feature', geometry: null, properties: { ULICA_NAZIV: 'Celovška cesta', HS_STEVILKA: 492, HS_DODATEK: null, NASELJE_NAZIV: 'Ljubljana', POSTNI_OKOLIS_SIFRA: 1210, POSTNI_OKOLIS_NAZIV: 'Ljubljana - Šentvid', ST_STANOVANJA: null, E: 457926, N: 107195, EID_HISNA_STEVILKA: '100400000129172874', ...over } })

  it('returns the house with coordinates, one result per house even when it has many flats', async () => {
    let asked = ''
    const fetchFake: any = async (url: URL) => {
      asked = String(url)
      return new Response(JSON.stringify({ type: 'FeatureCollection', features: [feature({ ST_STANOVANJA: 1 }), feature({ ST_STANOVANJA: 2 }), feature({ HS_DODATEK: 'A', EID_HISNA_STEVILKA: '2', E: 457930 }), feature({ E: null, EID_HISNA_STEVILKA: '3' })] }))
    }
    const r = await geocodeGurs('Celovška cesta 492, Ljubljana', { fetch: fetchFake })
    const u = new URL(asked)
    expect(u.origin + u.pathname).toBe('https://ipi.eprostor.gov.si/wfs-si-gurs-rn/ogc/features/collections/SI.GURS.RN:REGISTER_NASLOVOV/items')
    expect(u.searchParams.get('filter-lang')).toBe('cql-text')
    expect(u.searchParams.get('filter')).toContain('HS_STEVILKA=492')
    expect(r.map((a) => a.label)).toEqual(['Celovška cesta 492, 1210 Ljubljana - Šentvid', 'Celovška cesta 492a, 1210 Ljubljana - Šentvid'])
    expect(r[0]).toMatchObject({ street: 'Celovška cesta', houseNumber: '492', postalCode: '1210', city: 'Ljubljana - Šentvid', exact: true })
    expect(r[0].lat).toBeCloseTo(46.1032, 3)
  })

  it('a settlement without streets, a bare postal code, nothing found, and an outage', async () => {
    const village: any = async () => new Response(JSON.stringify({ features: [feature({ ULICA_NAZIV: null, NASELJE_NAZIV: 'Trnje', HS_STEVILKA: 10, POSTNI_OKOLIS_SIFRA: 4220, POSTNI_OKOLIS_NAZIV: 'Škofja Loka' })] }))
    expect((await geocodeGurs('Trnje 10, 4220', { fetch: village }))[0].label).toBe('Trnje 10, 4220 Škofja Loka')
    let limit = ''
    const area: any = async (url: URL) => ((limit = url.searchParams.get('limit')!), new Response(JSON.stringify({ features: [feature()] })))
    const a = await geocodeGurs('1210', { fetch: area })
    expect(limit).toBe('1')
    expect(a[0]).toMatchObject({ exact: false, houseNumber: '', label: '1210 Ljubljana - Šentvid' })
    // A town: the whole name is tried first, so "Kranj" does not land in "Kranjska Gora"; a prefix only if that finds nothing.
    const filters: string[] = []
    const town: any = async (url: URL) => {
      const f = url.searchParams.get('filter')!
      filters.push(f)
      return new Response(JSON.stringify({ features: f.includes("ILIKE 'Kranj'") ? [feature({ ULICA_NAZIV: 'Koroška cesta', NASELJE_NAZIV: 'Kranj', POSTNI_OKOLIS_SIFRA: 4000, POSTNI_OKOLIS_NAZIV: 'Kranj' })] : [] }))
    }
    expect((await geocodeGurs('Kranj', { fetch: town }))[0]).toMatchObject({ city: 'Kranj', exact: false, label: '4000 Kranj' })
    expect(filters).toHaveLength(1)
    filters.length = 0
    const prefixOnly: any = async (url: URL) => {
      const f = url.searchParams.get('filter')!
      filters.push(f)
      return new Response(JSON.stringify({ features: f.includes("'Celovška%'") ? [feature()] : [] }))
    }
    expect((await geocodeGurs('Celovška', { fetch: prefixOnly }))[0].label).toBe('Celovška cesta, 1210 Ljubljana - Šentvid')
    expect(filters).toHaveLength(2)
    // With a house number, the street or settlement named exactly comes before one that merely starts the same.
    const two: any = async () => new Response(JSON.stringify({ features: [feature({ ULICA_NAZIV: 'Trnjeva ulica', HS_STEVILKA: 10, EID_HISNA_STEVILKA: 'a' }), feature({ ULICA_NAZIV: null, NASELJE_NAZIV: 'Trnje', HS_STEVILKA: 10, EID_HISNA_STEVILKA: 'b', POSTNI_OKOLIS_SIFRA: 4220, POSTNI_OKOLIS_NAZIV: 'Škofja Loka' })] }))
    expect((await geocodeGurs('Trnje 10', { fetch: two })).map((a) => a.label)).toEqual(['Trnje 10, 4220 Škofja Loka', 'Trnjeva ulica 10, 1210 Ljubljana - Šentvid'])
    expect(await geocodeGurs('Neobstoječa 1', { fetch: (async () => new Response('{"features":[]}')) as any })).toEqual([])
    let called = false
    expect(await geocodeGurs('x', { fetch: (async () => ((called = true), new Response('{}'))) as any })).toEqual([])
    expect(called).toBe(false)
    await expect(geocodeGurs('Trnje 10', { fetch: (async () => new Response('down', { status: 503 })) as any })).rejects.toThrow(ShippingError)
    await expect(geocodeGurs('Trnje 10', { fetch: (async () => { throw new Error('timeout') }) as any })).rejects.toThrow('Register naslovov (GURS) ni dosegljiv')
  })
})
