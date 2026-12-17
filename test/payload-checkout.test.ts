import { describe, expect, it, vi } from 'vitest'
import { ShippingValidationError, type Carrier, type CarrierClient, type PickupPoint } from '../src'
import { dpd } from '../src/carriers/dpd/index'
import { expressOne } from '../src/carriers/expressone/index'
import { gls } from '../src/carriers/gls/index'
import { posta } from '../src/carriers/posta/index'
import { shippingCheckout, shippingPlugin, type ShippingPluginOptions } from '../src/payload'
import { createLimiter } from '../src/payload/checkout'

/* eslint-disable @typescript-eslint/no-explicit-any */

function carrier(id: string, over: any = {}, points?: PickupPoint[]): Carrier {
  const client: CarrierClient = {
    test: false,
    services: () => [{ id: 'std', label: 'Standard' }, { id: 'parcelshop', label: 'Shop', pickupPoint: true }, { id: 'locker', label: 'Locker', pickupPoint: true }],
    options: () => [],
    suggestService: () => 'std',
    validate: () => [],
    create: async () => ({ state: 'ok', ref: 'R', parcels: [] }),
    label: async () => Buffer.from(''),
    cancel: async () => {},
    check: async () => 'ok',
    trackingUrl: () => '',
    ...(points ? { pickupPoints: async () => points } : {}),
  }
  return {
    id,
    name: id.toUpperCase(),
    homeCountry: 'SI',
    capabilities: { cod: true, declaredValue: true, multiParcel: true, manifest: false, pickup: false, refresh: false, storeLabel: false, pickupPoints: Boolean(points), status: false, pickupDelivery: true, ...over },
    settings: [{ name: 'key', type: 'text', env: `${id.toUpperCase()}_KEY_T`, required: true, label: { sl: 'Ključ', en: 'Key' } }],
    isConfigured: (s) => Boolean(s.key),
    connect: () => client,
  }
}

const zoneSI = { countries: 'SI', brackets: [{ upToKg: 2, price: 3.9 }, { upToKg: 31.5, price: 6.9 }], freeOver: 80 }
const door = { enabled: true, zones: [zoneSI], cod: true, codFee: 1.5, daysFrom: 1, daysTo: 2 }
const pickup = { enabled: true, zones: [{ countries: 'SI', brackets: [{ upToKg: 20, price: 2.9 }] }], cod: true }

const LJ = { id: 'LJ01', name: 'Paketomat Šiška', type: 'locker', street: 'Celovška cesta 150', postalCode: '1000', city: 'Ljubljana', lat: 46.0689, lng: 14.4897, cod: true }
const KR = { id: 'KR01', name: 'Petrol Kranj', type: 'parcelshop', street: 'Koroška cesta 1', postalCode: '4000', city: 'Kranj', lat: 46.2437, lng: 14.3557, cod: false }
const MB = { id: 'MB01', name: 'Paketomat Tabor', type: 'locker', postalCode: '2000', city: 'Maribor', lat: 46.5486, lng: 15.6459 }

/** An in-memory Payload with the plugin applied: globals, the pickup-point collection, root endpoints. */
function setup(opts: Partial<ShippingPluginOptions> & { global?: any; user?: any; staff?: boolean } = {}) {
  const { global, user, staff, ...plugin } = opts
  const a = carrier('aaa', {}, [LJ, KR])
  const b = carrier('bbb', { pickupDelivery: false })
  const config = shippingPlugin({ carriers: [a, b], mapOrder: () => ({ addressee: { name: 'Janez' }, weightGrams: 1000 }), access: () => staff !== false, ...plugin } as ShippingPluginOptions)({
    collections: [{ slug: 'orders', fields: [] }],
  } as any) as any
  const rows: any[] = []
  let seq = 0
  const match = (d: any, where: any): boolean => {
    if (!where) return true
    if (where.and) return where.and.every((w: any) => match(d, w))
    return Object.entries(where).every(([k, cond]: any) => d[k] === cond.equals)
  }
  const writes = { create: 0, update: 0 }
  const payload: any = {
    secret: 's',
    config,
    collections: { orders: { config: config.collections[0] } },
    findGlobal: async () => structuredClone(global ?? { aaa: { key: 'k', door, pickup }, bbb: { key: 'k', door: { ...door, zones: [{ ...zoneSI, brackets: [{ upToKg: 31.5, price: 4.5 }] }] }, pickup } }),
    find: async ({ where }: any) => ({ docs: rows.filter((d) => match(d, where)).map((d) => structuredClone(d)) }),
    create: async ({ data }: any) => (writes.create++, rows.push({ id: ++seq, ...data }), rows.at(-1)),
    update: async ({ id, data }: any) => (writes.update++, Object.assign(rows.find((d) => d.id === id), data)),
    findByID: async () => ({ id: 7, delivery: { carrier: 'aaa', type: 'pickup', pickupPointId: 'LJ01', pickupPointType: 'locker', label: 'Prevzem — AAA', pickupPointName: 'Paketomat Šiška', pickupPointAddress: 'Celovška cesta 150, 1000 Ljubljana' } }),
  }
  const call = async (method: string, path: string, body?: any, query = '', ip = '1.1.1.1') => {
    const ep = config.endpoints.find((e: any) => e.method === method && e.path === path)
    if (!ep) throw new Error(`no endpoint ${method} ${path}`)
    const res: Response = await ep.handler({ payload, user: user === undefined ? { id: 1 } : user, url: `http://localhost/api${path}${query}`, headers: new Headers({ 'x-forwarded-for': ip }), json: async () => body ?? {}, context: {} })
    return { status: res.status, body: await res.json(), res }
  }
  return { config, payload, rows, writes, call, checkout: () => shippingCheckout(payload), a, b }
}

describe('plugin config with checkout', () => {
  it('adds the pickup-point collection, the delivery group, root endpoints and price lists on each carrier tab', () => {
    const out = shippingPlugin({ carriers: [posta(), dpd(), expressOne()], mapOrder: () => ({ addressee: {} }) })({ collections: [{ slug: 'orders', fields: [] }], endpoints: [{ path: '/mine', method: 'get', handler: () => new Response('') }] } as any) as any
    expect(out.collections.map((c: any) => c.slug)).toEqual(['orders', 'shipping-pickup-points'])
    expect(out.collections[0].fields.map((f: any) => f.name)).toContain('delivery')
    expect(out.endpoints.map((e: any) => `${e.method} ${e.path}`)).toEqual(['get /mine', 'get /shipping/address-search', 'get /shipping/carrier-status', 'post /shipping/carrier-check', 'post /shipping/email-preview', 'post /shipping/email-test', 'post /shipping/options', 'get /shipping/pickup-points', 'get /shipping/geocode', 'post /shipping/pickup-points/sync', 'post /shipping/pickup-points/import'])
    const tabs = out.globals[0].fields[1].tabs
    const groups = (tab: any) => tab.fields.filter((f: any) => f.type === 'collapsible').map((f: any) => f.fields[0].name)
    // Pošta has no parcel-locker service in this package, so no pickup price list.
    expect(groups(tabs[1])).toEqual(['door'])
    expect(groups(tabs[2])).toEqual(['door', 'pickup'])
    expect(groups(tabs[3])).toEqual(['door', 'pickup'])
    expect(JSON.stringify(out.globals[0].fields)).not.toContain('"type":"select"')
    expect(JSON.stringify(out.collections[1].fields)).not.toContain('"type":"select"')
  })

  it('checkout: false adds none of it; a taken slug fails loudly; endpoints: false keeps only the staff routes', () => {
    const base = () => ({ collections: [{ slug: 'orders', fields: [] }] }) as any
    const off = shippingPlugin({ carriers: [dpd()], mapOrder: () => ({ addressee: {} }), checkout: false })(base()) as any
    expect(off.collections).toHaveLength(1)
    expect(off.endpoints.map((e: any) => e.path)).toEqual(['/shipping/address-search', '/shipping/carrier-status', '/shipping/carrier-check', '/shipping/email-preview', '/shipping/email-test'])
    expect(off.collections[0].fields.map((f: any) => f.name)).not.toContain('delivery')
    expect(off.globals[0].fields[1].tabs[1].fields.some((f: any) => f.type === 'collapsible')).toBe(false)
    expect(() => shippingCheckout({ config: off } as any).options({ country: 'SI', weightGrams: 1, value: 1 })).toThrow(/switched off/)
    expect(() => shippingCheckout({ config: {} } as any)).toThrow(/not in this Payload config/)
    const taken = { collections: [{ slug: 'orders', fields: [] }, { slug: 'shipping-pickup-points', fields: [] }] } as any
    expect(() => shippingPlugin({ carriers: [dpd()], mapOrder: () => ({ addressee: {} }) })(taken)).toThrow(/already exists/)
    const priv = shippingPlugin({ carriers: [dpd()], mapOrder: () => ({ addressee: {} }), checkout: { endpoints: false, pointsSlug: 'tocke' } })(base()) as any
    expect(priv.endpoints.map((e: any) => e.path)).toEqual(['/shipping/address-search', '/shipping/carrier-status', '/shipping/carrier-check', '/shipping/email-preview', '/shipping/email-test', '/shipping/pickup-points/sync', '/shipping/pickup-points/import'])
    expect(priv.collections[1].slug).toBe('tocke')
  })

  it('the pickup-point collection is closed to the public API', async () => {
    const s = setup({ staff: false })
    const c = s.config.collections[1]
    for (const op of ['read', 'create', 'update', 'delete']) expect(await c.access[op]({ req: { user: null } })).toBe(false)
  })
})

describe('settings screen helpers', () => {
  it('zone countries are picked from a list and stored as text; the address search is for staff and suggests streets', async () => {
    const out = shippingPlugin({ carriers: [gls()], mapOrder: () => ({ addressee: {} }) })({ collections: [{ slug: 'orders', fields: [] }] } as any) as any
    const glsTab = out.globals[0].fields[1].tabs[1].fields
    const zones = glsTab.find((f: any) => f.type === 'collapsible').fields[0].fields.find((f: any) => f.name === 'zones')
    const countries = zones.fields[0]
    expect(countries).toMatchObject({ name: 'countries', type: 'text', required: true })
    expect(countries.admin.components.Field.clientProps).toMatchObject({ multiple: true })
    expect(countries.admin.components.Field.clientProps.options.slice(0, 2).map((o: any) => o.value)).toEqual(['SI', 'HR'])
    expect(countries.validate('SI, HR, *')).toBe(true)
    expect(countries.validate('')).toMatch(/obvezno/)
    // GLS's sender address gets the search box too, wired to its own field names.
    expect(glsTab.find((f: any) => f.name === 'senderSearch')).toMatchObject({ type: 'ui', admin: { components: { Field: { clientProps: { targets: { street: 'senderStreet', postalCode: 'senderPostalCode', city: 'senderCity' } } } } } })
    expect(gls().isConfigured({ user: 'a', pass: 'b', clientNumber: 1, senderName: 'T', senderStreet: 'U 1', senderPostalCode: '1000', senderCity: 'L' })).toBe(true)

    const ep = out.endpoints.find((e: any) => e.path === '/shipping/address-search')
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: URL) => {
      asked.push(url.searchParams.get('filter')!)
      const row = (street: string, hs: number, pc: number, city: string) => ({ properties: { ULICA_NAZIV: street, NASELJE_NAZIV: city, HS_STEVILKA: hs, POSTNI_OKOLIS_SIFRA: pc, POSTNI_OKOLIS_NAZIV: city, E: 457926, N: 107195, EID_HISNA_STEVILKA: `${street}${hs}` } })
      return new Response(JSON.stringify({ features: [row('Celovška cesta', 1, 1000, 'Ljubljana'), row('Celovška cesta', 3, 1000, 'Ljubljana'), row('Celovška cesta', 492, 1210, 'Ljubljana - Šentvid'), row('Celovška ulica', 2, 2000, 'Maribor')] }))
    })
    const call = async (user: any, q: string) => {
      const res: Response = await ep.handler({ user, payload: { collections: { orders: { config: out.collections[0] } } }, url: `http://x/api/shipping/address-search?q=${encodeURIComponent(q)}` })
      return { status: res.status, body: await res.json() }
    }
    expect((await call(null, 'Celovška')).status).toBe(403)
    const r = await call({ id: 1 }, 'Celovška')
    expect(r.body.results.map((x: any) => x.label)).toEqual(['Celovška cesta, 1000 Ljubljana', 'Celovška cesta, 1210 Ljubljana - Šentvid', 'Celovška ulica, 2000 Maribor'])
    expect(r.body.attribution).toContain('Register naslovov')
    await call({ id: 1 }, 'Celovška')
    expect(asked).toHaveLength(1)
    expect((await call({ id: 1 }, 'Ce')).body.results).toEqual([])
    vi.unstubAllGlobals()
  })
})

describe('delivery options', () => {
  it('come from the price lists on the settings screen, for carriers that can actually ship', async () => {
    const s = setup()
    const o = await s.checkout().options({ country: 'SI', weightGrams: 1500, value: 40 })
    expect(o.map((x) => `${x.id}=${x.price}`)).toEqual(['aaa:pickup=2.9', 'aaa:door=3.9', 'bbb:door=4.5'])
    // bbb has a pickup price list saved, but cannot deliver to pickup points.
    expect(o.some((x) => x.id === 'bbb:pickup')).toBe(false)

    // A carrier without credentials, or switched off, is not offered even with prices entered.
    const partial = setup({ global: { aaa: { door }, bbb: { key: 'k', enabled: false, door } } })
    expect(await partial.checkout().options({ country: 'SI', weightGrams: 1500, value: 40 })).toEqual([])
  })

  it('price lists from code are laid over the screen', async () => {
    const s = setup({ checkout: { rates: ({ carrier: c }) => (c.id === 'aaa' ? { door: { enabled: true, zones: [{ countries: ['SI'], brackets: [{ upToKg: 30, price: 1 }] }] } } : null) } })
    const o = await s.checkout().options({ country: 'SI', weightGrams: 1500, value: 40 })
    expect(o.map((x) => `${x.id}=${x.price}`)).toEqual(['aaa:door=1', 'aaa:pickup=2.9', 'bbb:door=4.5'])
  })

  it('the public endpoint ignores a free-delivery flag sent by the browser', async () => {
    const s = setup()
    const r = await s.call('post', '/shipping/options', { country: 'si', weightGrams: 1500, value: 40, freeShipping: true, payOnDelivery: true, locale: 'en' })
    expect(r.status).toBe(200)
    expect(r.body.options.map((x: any) => [x.id, x.price, x.total])).toEqual([['aaa:pickup', 2.9, 2.9], ['aaa:door', 3.9, 5.4], ['bbb:door', 4.5, 6]])
    expect(r.body.options[1].label).toBe('Home delivery — AAA')
    // Your own server code may apply it.
    expect((await s.checkout().options({ country: 'SI', weightGrams: 1500, value: 40, freeShipping: true }))[0].price).toBe(0)
    // Garbage in: no crash, no options.
    expect((await s.call('post', '/shipping/options', { country: 'SI', weightGrams: 'x', value: -5 })).body.options).toHaveLength(3)
    expect((await s.call('post', '/shipping/options', { country: 'ZZ' })).body.options).toEqual([])
  })
})

describe('pickup points', () => {
  it('sync pulls the carrier list into the collection, then only writes what changed', async () => {
    const s = setup()
    expect(await s.checkout().sync('aaa')).toEqual({ created: 2, updated: 0, deactivated: 0, total: 2 })
    expect(s.rows.map((r) => [r.carrier, r.code, r.active, r.cod])).toEqual([['aaa', 'LJ01', true, true], ['aaa', 'KR01', true, false]])
    expect(await s.checkout().sync('aaa')).toEqual({ created: 0, updated: 0, deactivated: 0, total: 2 })
    expect(s.writes).toEqual({ create: 2, update: 0 })
    await expect(s.checkout().sync('bbb')).rejects.toThrow('seznama prevzemnih mest ne ponuja prek vmesnika')
    await expect(s.checkout().sync('zzz')).rejects.toThrow('ni nastavljen')
  })

  it('import stores a list from elsewhere; replace retires what is no longer on it and never wipes on an empty list', async () => {
    const s = setup()
    expect(await s.checkout().importPoints('bbb', [LJ, KR, { id: '', name: 'no id' } as any, { id: 'X', name: '' } as any])).toMatchObject({ created: 2, total: 2 })
    expect(await s.checkout().importPoints('bbb', [{ ...LJ, name: 'Paketomat Šiška 2' }, MB], { replace: true })).toEqual({ created: 1, updated: 1, deactivated: 1, total: 2 })
    expect(s.rows.filter((r) => r.carrier === 'bbb').map((r) => [r.code, r.active, r.name])).toEqual([['LJ01', true, 'Paketomat Šiška 2'], ['KR01', false, 'Petrol Kranj'], ['MB01', true, 'Paketomat Tabor']])
    await expect(s.checkout().importPoints('bbb', [], { replace: true })).rejects.toThrow('prazen')
    await expect(s.checkout().importPoints('zzz', [LJ])).rejects.toThrow('Neznan prevoznik')
    // A point that comes back on a later list is reactivated.
    expect(await s.checkout().importPoints('bbb', [KR])).toMatchObject({ updated: 1 })
  })

  it('finds the nearest to coordinates, or to an address through the geocoder, or by text', async () => {
    const geocode = vi.fn(async ({ query }: any) => (query.startsWith('Celovška') ? [{ lat: 46.1032, lng: 14.4558, label: 'Celovška cesta 492, 1210 Ljubljana - Šentvid' } as any] : []))
    const s = setup({ checkout: { geocode } })
    await s.checkout().sync('aaa')
    const near = await s.checkout().points({ carrier: 'aaa', lat: 46.24, lng: 14.36 })
    expect(near.points.map((p) => p.id)).toEqual(['KR01', 'LJ01'])
    expect(near.points[0].distanceKm).toBeLessThan(1)

    const byAddress = await s.call('get', '/shipping/pickup-points', undefined, '?carrier=aaa&q=' + encodeURIComponent('Celovška cesta 492'))
    expect(byAddress.body.points.map((p: any) => p.id)).toEqual(['LJ01', 'KR01'])
    expect(byAddress.body.origin).toMatchObject({ label: 'Celovška cesta 492, 1210 Ljubljana - Šentvid' })
    // Same query again: answered from the cache.
    await s.call('get', '/shipping/pickup-points', undefined, '?carrier=aaa&q=' + encodeURIComponent('Celovška cesta 492'))
    expect(geocode).toHaveBeenCalledTimes(1)

    // Not an address the geocoder knows: text match instead.
    expect((await s.checkout().points({ carrier: 'aaa', q: 'kranj' })).points.map((p) => p.id)).toEqual(['KR01'])
    // Paying on delivery: points that do not take cash are left out.
    expect((await s.checkout().points({ carrier: 'aaa', lat: 46.24, lng: 14.36, payOnDelivery: true })).points.map((p) => p.id)).toEqual(['LJ01'])
    expect((await s.checkout().points({ carrier: 'aaa' })).points).toEqual([])
    expect((await s.checkout().points({ carrier: 'nope', q: 'kranj' })).points).toEqual([])
  })

  it('a geocoder outage falls back to text search instead of failing the checkout', async () => {
    const s = setup({ checkout: { geocode: async () => { throw new Error('down') } } })
    await s.checkout().sync('aaa')
    expect((await s.checkout().points({ carrier: 'aaa', q: 'Ljubljana' })).points.map((p) => p.id)).toEqual(['LJ01'])
    const off = setup({ checkout: { geocode: false } })
    expect(await off.checkout().geocode('Celovška cesta 492')).toEqual({ results: [] })
  })

  it('sync and import need staff access; the public routes are rate-limited per address', async () => {
    const anon = setup({ user: null })
    expect((await anon.call('post', '/shipping/pickup-points/sync', { carrier: 'aaa' })).status).toBe(403)
    expect((await anon.call('post', '/shipping/pickup-points/import', { carrier: 'aaa', points: [LJ] })).status).toBe(403)
    expect(anon.rows).toHaveLength(0)
    const customer = setup({ staff: false })
    expect((await customer.call('post', '/shipping/pickup-points/sync', { carrier: 'aaa' })).status).toBe(403)
    const staff = setup()
    expect((await staff.call('post', '/shipping/pickup-points/sync', { carrier: 'aaa' })).body).toMatchObject({ ok: true, created: 2 })
    expect((await staff.call('post', '/shipping/pickup-points/import', { carrier: 'aaa' })).status).toBe(400)

    const limited = setup({ checkout: { rateLimit: 2, geocode: false } })
    expect((await limited.call('get', '/shipping/geocode', undefined, '?q=ab')).status).toBe(200)
    expect((await limited.call('post', '/shipping/options', { country: 'SI' })).status).toBe(200)
    const third = await limited.call('get', '/shipping/pickup-points', undefined, '?carrier=aaa&q=x')
    expect(third.status).toBe(429)
    expect(third.res.headers.get('Retry-After')).toBe('60')
    expect((await limited.call('post', '/shipping/options', { country: 'SI' }, '', '2.2.2.2')).status).toBe(200)
    const none = createLimiter(0)
    expect([1, 2, 3].map(() => none('x'))).toEqual([true, true, true])
  })
})

describe('verify — the check when the order is placed', () => {
  it('returns the valid price and the data to store with the order', async () => {
    const s = setup()
    await s.checkout().sync('aaa')
    const v = await s.checkout().verify({ cart: { country: 'SI', weightGrams: 1500, value: 40 }, optionId: 'aaa:pickup', pickupPointId: ' LJ01 ' })
    expect(v.option.price).toBe(2.9)
    expect(v.delivery).toEqual({
      optionId: 'aaa:pickup', carrier: 'aaa', type: 'pickup', label: 'Prevzem v paketomatu ali na prevzemnem mestu — AAA', price: 2.9, codFee: 0,
      pickupPointId: 'LJ01', pickupPointType: 'locker', pickupPointName: 'Paketomat Šiška', pickupPointAddress: 'Celovška cesta 150, 1000 Ljubljana',
    })
    const d = await s.checkout().verify({ cart: { country: 'SI', weightGrams: 1500, value: 40, payOnDelivery: true }, optionId: 'aaa:door' })
    expect(d.delivery).toMatchObject({ price: 3.9, codFee: 1.5, pickupPointId: null, pickupPointName: null })
  })

  it('refuses a pickup point that is not on the list or does not take cash, and an option that does not fit the cart', async () => {
    const s = setup()
    await s.checkout().sync('aaa')
    const cart = { country: 'SI', weightGrams: 1500, value: 40 }
    await expect(s.checkout().verify({ cart, optionId: 'aaa:pickup', pickupPointId: 'NOPE' })).rejects.toThrow('ni več na voljo')
    await expect(s.checkout().verify({ cart: { ...cart, payOnDelivery: true }, optionId: 'aaa:pickup', pickupPointId: 'KR01' })).rejects.toThrow('ne omogoča plačila po povzetju')
    await expect(s.checkout().verify({ cart, optionId: 'aaa:pickup' })).rejects.toBeInstanceOf(ShippingValidationError)
    await expect(s.checkout().verify({ cart: { ...cart, weightGrams: 25_000 }, optionId: 'aaa:pickup', pickupPointId: 'LJ01' })).rejects.toThrow('ni na voljo')
    await expect(s.checkout().verify({ cart, optionId: 'bbb:pickup', pickupPointId: 'LJ01', locale: 'en' })).rejects.toThrow('not available')
  })

  it('without a stored list (not imported yet) the pickup code is taken as given', async () => {
    const s = setup()
    const v = await s.checkout().verify({ cart: { country: 'SI', weightGrams: 1500, value: 40 }, optionId: 'aaa:pickup', pickupPointId: 'SI12345' })
    expect(v.delivery).toMatchObject({ pickupPointId: 'SI12345', pickupPointName: null })
  })
})

describe('the order panel', () => {
  it('preselects the carrier, the pickup point and a matching service from what the customer chose', async () => {
    const s = setup()
    const ep = s.config.collections[0].endpoints.find((e: any) => e.method === 'get' && e.path === '/:id/shipping')
    const res = await ep.handler({ payload: s.payload, user: { id: 1 }, routeParams: { id: '7' }, url: 'http://x/api/orders/7/shipping', i18n: { language: 'sl' }, context: {} })
    const body = await res.json()
    expect(body.carrier).toBe('aaa')
    expect(body.defaults.pickupPointId).toBe('LJ01')
    expect(body.carriers.find((c: any) => c.id === 'aaa').service).toBe('locker')
    expect(body.carriers.find((c: any) => c.id === 'bbb').service).toBe('std')
    expect(body.chosenDelivery).toEqual({ label: 'Prevzem — AAA', pickupPointName: 'Paketomat Šiška', pickupPointAddress: 'Celovška cesta 150, 1000 Ljubljana' })
  })
})
