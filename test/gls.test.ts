import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { fillShared, settingsFromEnv, usesShopSender, ShippingValidationError, type ShipmentRequest } from '../src'
import { gzipSync } from 'node:zlib'
import { gls, GlsError, glsBytes, glsHouseNumber, glsParcel, glsPasswordHash, glsPointsFromJson, glsPointsFromMasterData, glsServiceList, glsState } from '../src/carriers/gls/index'
import { quoteOptions } from '../src/checkout'

/* eslint-disable @typescript-eslint/no-explicit-any */

const SETTINGS = {
  user: 'trgovina@example.si', pass: 'Geslo123!', clientNumber: 380001234, country: 'SI', env: 'production',
  senderName: 'Trgovina d.o.o.', senderStreet: 'Testna ulica 5b', senderPostalCode: '1000', senderCity: 'Ljubljana', senderPhone: '01 234 56 78', senderEmail: 'info@example.si',
}
const req = (over: Partial<ShipmentRequest> = {}): ShipmentRequest => ({
  service: 'standard', weightGrams: 2400, options: [], reference: 'Narocilo 1024',
  addressee: { name: 'Janez Novak', street: 'Celovška cesta 492a', postalCode: '1210', city: 'Ljubljana - Šentvid', country: 'SI', phone: '041 223 441', email: 'janez@example.com' },
  ...over,
})
const PDF = [...Buffer.from('%PDF-1.4 fake label')]

/** A fake MyGLS: records calls, answers by method name. */
function fake(answers: Record<string, any> = {}, settings: any = SETTINGS) {
  const calls: { url: string; method: string; body: any }[] = []
  const fetchFake: any = async (url: string, init: any) => {
    const method = String(url).split('/').pop()!
    const body = init?.body ? JSON.parse(init.body) : undefined
    calls.push({ url: String(url), method, body })
    const a = answers[method]
    const out = typeof a === 'function' ? a(body) : a
    if (out instanceof Response) return out
    return new Response(JSON.stringify(out ?? {}), { status: 200 })
  }
  return { client: gls().connect(settings, { fetch: fetchFake }), calls }
}
const printed = (over: any = {}) => ({ Labels: PDF, PrintLabelsErrorList: [], PrintLabelsInfoList: [{ ClientReference: 'Narocilo 1024', ParcelId: 55667788, ParcelNumber: 90012345678 }], ...over })

describe('GLS — definition and settings', () => {
  it('declares what it can do and what it needs', () => {
    const c = gls()
    expect(c).toMatchObject({ id: 'gls', name: 'GLS', homeCountry: 'SI' })
    expect(c.capabilities).toMatchObject({ cod: true, declaredValue: true, multiParcel: true, pickupDelivery: true, pickupPoints: true, storeLabel: true, pickup: false, manifest: false, status: true })
    expect(c.settings.filter((f) => f.required).map((f) => f.name)).toEqual(['user', 'pass', 'clientNumber', 'senderName', 'senderStreet', 'senderPostalCode', 'senderCity'])
    expect(c.settings.find((f) => f.name === 'pass')!.type).toBe('secret')
    expect(c.isConfigured(SETTINGS)).toBe(true)
    expect(c.isConfigured({ ...SETTINGS, senderCity: '' })).toBe(false)
    expect(c.isConfigured({ ...SETTINGS, clientNumber: 0 })).toBe(false)
    const env = settingsFromEnv(c, { GLS_USER: 'a@b.si', GLS_PASS: 'x', GLS_CLIENT_NUMBER: '380001234', GLS_SENDER_NAME: 'T', GLS_SENDER_STREET: 'U 1', GLS_SENDER_POSTAL_CODE: '1000', GLS_SENDER_CITY: 'Ljubljana' })
    expect(env).toMatchObject({ env: 'production', country: 'SI', clientNumber: 380001234 })
    expect(c.isConfigured(env)).toBe(true)
  })

  it('picks the host by country and environment', async () => {
    const hosts: string[] = []
    for (const s of [{}, { env: 'test' }, { country: 'HR' }, { country: 'hr', env: 'test' }, { baseUrl: 'https://proxy.example/gls' }]) {
      const f = fake({ GetParcelList: {} }, { ...SETTINGS, ...s })
      await f.client.check()
      hosts.push(f.calls[0].url)
      expect(f.client.test).toBe((s as any).env === 'test')
    }
    expect(hosts).toEqual([
      'https://api.mygls.si/ParcelService.svc/json/GetParcelList',
      'https://api.test.mygls.si/ParcelService.svc/json/GetParcelList',
      'https://api.mygls.hr/ParcelService.svc/json/GetParcelList',
      'https://api.test.mygls.hr/ParcelService.svc/json/GetParcelList',
      'https://proxy.example/gls/ParcelService.svc/json/GetParcelList',
    ])
    // GLS has not confirmed a tracking link, so there is none until one is entered.
    expect(gls().connect(SETTINGS).trackingUrl('90012345678')).toBe('')
    expect(gls().connect({ ...SETTINGS, trackingUrlTemplate: 'https://t.example/{number}' }).trackingUrl('1 2')).toBe('https://t.example/1%202')
    expect(() => gls().connect({ ...SETTINGS, senderStreet: '' })).toThrow(/sender address/)
  })
})

describe('GLS — request building', () => {
  it('logs in with the SHA-512 of the password as a byte array, in the body of every call', async () => {
    const f = fake({ PrintLabels: printed() })
    await f.client.create(req())
    const b = f.calls[0].body
    expect(b.Username).toBe('trgovina@example.si')
    expect(b.Password).toEqual([...createHash('sha512').update('Geslo123!').digest()])
    expect(b.Password).toHaveLength(64)
    expect(JSON.stringify(b)).not.toContain('Geslo123!')
    expect(glsPasswordHash('a')).not.toEqual(glsPasswordHash('b'))
    expect(b).toMatchObject({ WebshopEngine: 'webnet-shipping-carriers', TypeOfPrinter: 'ShipItThermoPdf', PrintPosition: 1, ShowPrintDialog: false })
    // The older 85 × 85 mm label can still be chosen; anything else falls back to the 100 × 150 mm one.
    const thermo = fake({ PrintLabels: printed() }, { ...SETTINGS, labelType: 'Thermo' })
    await thermo.client.create(req())
    expect(thermo.calls[0].body.TypeOfPrinter).toBe('Thermo')
    const odd = fake({ PrintLabels: printed() }, { ...SETTINGS, labelType: 'ThermoZPL' })
    await odd.client.create(req())
    expect(odd.calls[0].body.TypeOfPrinter).toBe('ShipItThermoPdf')
  })

  it('builds the parcel: house number split off as digits, sender from the settings, no weight', () => {
    const p: any = glsParcel(req({ note: 'Pozvonite pri sosedu' }), { clientNumber: 380001234, sender: { name: 'Trgovina d.o.o.', street: 'Testna ulica 5b', postalCode: '1000', city: 'Ljubljana', country: 'SI', phone: '01 234 56 78' } }, new Date(1797420000000))
    expect(p).toMatchObject({ ClientNumber: 380001234, ClientReference: 'Narocilo 1024', Count: 1, Content: 'Pozvonite pri sosedu', PickupDate: '/Date(1797420000000)/', ServiceList: [] })
    expect(p.DeliveryAddress).toEqual({ Name: 'Janez Novak', Street: 'Celovška cesta', HouseNumber: '492', HouseNumberInfo: 'a', City: 'Ljubljana - Šentvid', ZipCode: '1210', CountryIsoCode: 'SI', ContactName: 'Janez Novak', ContactPhone: '+38641223441', ContactEmail: 'janez@example.com' })
    expect(p.PickupAddress).toMatchObject({ Name: 'Trgovina d.o.o.', Street: 'Testna ulica', HouseNumber: '5', HouseNumberInfo: 'b', ZipCode: '1000', ContactPhone: '+38612345678' })
    expect(p).not.toHaveProperty('CODAmount')
    expect(JSON.stringify(p)).not.toMatch(/[Ww]eight/)
    expect(glsHouseNumber('12/3')).toEqual({ number: '12', info: '/3' })
    expect(glsHouseNumber('007')).toEqual({ number: '7', info: '' })
    expect(glsHouseNumber('bb')).toEqual({ number: '', info: 'bb' })
    const explicit: any = glsParcel(req({ addressee: { ...req().addressee, street: 'Trg 1. maja', houseNumber: '3' } }), { clientNumber: 1, sender: { name: 'T', street: 'U 1', postalCode: '1000', city: 'L', country: 'SI' } })
    expect(explicit.DeliveryAddress).toMatchObject({ Street: 'Trg 1. maja', HouseNumber: '3' })
  })

  it('cash on delivery, several parcels, insurance, and the extra services', () => {
    const cfg = { clientNumber: 1, sender: { name: 'T', street: 'U 1', postalCode: '1000', city: 'L', country: 'SI' } }
    // COD: amount, reference, currency — and the COD service code, as GLS advises.
    const cod: any = glsParcel(req({ codAmount: 59.899, parcels: 3 }), cfg)
    expect(cod).toMatchObject({ CODAmount: 59.9, CODReference: 'Narocilo 1024', CODCurrency: 'EUR', Count: 3, ServiceList: [{ Code: 'COD' }] })
    // The test environment has no COD service: the amount is sent, the code is not.
    expect((glsParcel(req({ codAmount: 59.9 }), { ...cfg, test: true }) as any)).toMatchObject({ CODAmount: 59.9, ServiceList: [] })
    expect((glsParcel(req(), cfg) as any).ServiceList).toEqual([])
    expect(glsServiceList(req({ options: ['FSS', 'SM2', 'AOS', '24H', 'NOPE'], declaredValue: 250 }))).toEqual([
      { Code: 'FSS', FSSParameter: { Value: '+38641223441' } },
      { Code: 'SM2', SM2Parameter: { Value: '+38641223441' } },
      { Code: 'AOS', AOSParameter: { Value: 'Janez Novak' } },
      { Code: '24H' },
      // FSS only works together with FDS, so it is added.
      { Code: 'FDS', FDSParameter: { Value: 'janez@example.com' } },
      { Code: 'INS', INSParameter: { Value: 250 } },
    ])
    // To a parcel locker: PSD with the point's id; services that only make sense at the door are dropped.
    expect(glsServiceList(req({ service: 'psd', pickupPointId: ' 1000-GLSDEPO01 ', options: ['FDS', 'SM2', 'SAT'] }))).toEqual([
      { Code: 'PSD', PSDParameter: { StringValue: '1000-GLSDEPO01' } },
      { Code: 'SM2', SM2Parameter: { Value: '+38641223441' } },
    ])
  })

  it('validates before anything is sent', async () => {
    const f = fake({ PrintLabels: printed() })
    const v = (over: any, locale: any = 'sl') => f.client.validate(req(over), locale)
    expect(v({})).toEqual([])
    expect(v({ addressee: { ...req().addressee, street: 'Trnje' } })).toEqual(['GLS zahteva hišno številko — dopišite jo k ulici.'])
    expect(v({ addressee: { ...req().addressee, street: 'Trnje 0' } })).toEqual(['GLS zahteva hišno številko — dopišite jo k ulici.'])
    expect(v({ service: 'psd', addressee: { ...req().addressee, phone: '', email: '' } })).toEqual([
      'Vpišite oznako GLS paketomata oziroma paketne trgovine.', 'Za dostavo v paketomat je potreben telefon naslovnika.', 'Za dostavo v paketomat je potrebna e-pošta naslovnika.',
    ])
    expect(v({ parcels: 2, declaredValue: 100 })).toEqual(['Zavarovanje je mogoče samo za en paket.'])
    expect(v({ parcels: 100 })).toEqual(['Število paketov mora biti 1–99.'])
    expect(v({ weightGrams: 41_000 })).toEqual(['GLS sprejme največ 40 kg na paket.'])
    expect(v({ options: ['FSS'], addressee: { ...req().addressee, email: '' } })).toEqual(['Storitev FDS potrebuje e-pošto naslovnika.'])
    expect(v({ service: 'x' }, 'en')).toEqual(['Choose a GLS delivery type.'])
    await expect(f.client.create(req({ parcels: 0 }))).rejects.toBeInstanceOf(ShippingValidationError)
    expect(f.calls).toHaveLength(0)
  })
})

describe('GLS — shipments', () => {
  it('creates the parcel and returns number, handle and label from one call', async () => {
    const f = fake({ PrintLabels: printed() })
    const seen: string[] = []
    const s = await f.client.create(req(), { onSubmitted: (ref) => void seen.push(ref) })
    expect(f.calls.map((c) => c.method)).toEqual(['PrintLabels'])
    expect(f.calls[0].body.ParcelList).toHaveLength(1)
    expect(s).toMatchObject({ state: 'ok', ref: '55667788', trackingNumber: '90012345678', trackingUrl: '' })
    const linked = fake({ PrintLabels: printed() }, { ...SETTINGS, trackingUrlTemplate: 'https://gls-group.com/SI/sl/sledenje-posiljk/?match={number}' })
    expect((await linked.client.create(req())).trackingUrl).toBe('https://gls-group.com/SI/sl/sledenje-posiljk/?match=90012345678')
    expect(s.label!.toString()).toBe('%PDF-1.4 fake label')
    expect(seen).toEqual(['55667788'])
    // Several pieces: every returned number is kept, and all ids form the handle.
    const multi = fake({ PrintLabels: printed({ PrintLabelsInfoList: [{ ParcelId: 1, ParcelNumber: 900 }, { ParcelId: 2, ParcelNumber: 901 }] }) })
    const m = await multi.client.create(req({ parcels: 2 }))
    expect(m.ref).toBe('1,2')
    expect(m.parcels.map((p) => p.trackingNumber)).toEqual(['900', '901'])
    // A base64 label is accepted as well.
    expect(glsBytes(Buffer.from('%PDF').toString('base64'))!.toString()).toBe('%PDF')
    expect(glsBytes([])).toBeNull()
  })

  it('a refusal of the data is a result; a refused login and a missing label are errors', async () => {
    const refused = fake({ PrintLabels: { Labels: null, PrintLabelsInfoList: [], PrintLabelsErrorList: [{ ErrorCode: 13, ErrorDescription: 'Invalid zip code', ClientReferenceList: ['Narocilo 1024'] }] } })
    expect(await refused.client.create(req())).toEqual({ state: 'error', ref: '', parcels: [], error: 'Invalid zip code (13)' })

    const login = fake({ PrintLabels: { PrintLabelsErrorList: [{ ErrorCode: 14, ErrorDescription: 'User not found' }] } })
    await expect(login.client.create(req())).rejects.toThrow('GLS je zavrnil prijavo ali pravice računa: User not found (14)')

    const seen: string[] = []
    const noLabel = fake({ PrintLabels: printed({ Labels: null }) })
    await expect(noLabel.client.create(req(), { onSubmitted: (r) => void seen.push(r) })).rejects.toThrow('GLS je paket sprejel (90012345678), nalepke pa ni vrnil')
    // The handle was reported first, so the caller can undo the half-made parcel.
    expect(seen).toEqual(['55667788'])

    const down = gls().connect(SETTINGS, { fetch: (async () => { throw new Error('ECONNRESET') }) as any })
    await expect(down.create(req())).rejects.toThrow('GLS PrintLabels: povezava ni uspela')
    const html = fake({ PrintLabels: new Response('<html>Bad gateway</html>', { status: 502 }) })
    await expect(html.client.create(req())).rejects.toThrow('nerazumljiv odgovor (HTTP 502)')
    const forbidden = fake({ PrintLabels: new Response('', { status: 401 }) })
    await expect(forbidden.client.create(req())).rejects.toBeInstanceOf(GlsError)
  })

  it('reprints by handle, and says to use the stored label when GLS will not', async () => {
    const f = fake({ GetPrintedLabels: { Labels: PDF } })
    expect((await f.client.label({ ref: '1, 2', trackingNumbers: [] })).toString()).toContain('%PDF')
    expect(f.calls[0].body).toMatchObject({ ParcelIdList: [1, 2], TypeOfPrinter: 'ShipItThermoPdf' })
    const no = fake({ GetPrintedLabels: { Labels: null, GetPrintedLabelsErrorList: [{ ErrorCode: 18, ErrorDescription: 'Parcel label is already generated' }] } })
    await expect(no.client.label({ ref: '1', trackingNumbers: [] })).rejects.toThrow('Parcel label is already generated (18) Uporabite shranjeno nalepko.')
    await expect(f.client.label({ ref: '', trackingNumbers: ['900'] })).rejects.toThrow('nima oznake paketa')
  })

  it('cancels by handle', async () => {
    const ok = fake({ DeleteLabels: { DeleteLabelsErrorList: [], SuccessfullyDeletedList: [{ ParcelId: 55667788 }] } })
    await ok.client.cancel({ ref: '55667788', trackingNumbers: ['90012345678'] })
    expect(ok.calls[0]).toMatchObject({ method: 'DeleteLabels', body: { ParcelIdList: [55667788] } })
    const no = fake({ DeleteLabels: { DeleteLabelsErrorList: [{ ErrorCode: 4, ErrorDescription: 'Parcel not found' }], SuccessfullyDeletedList: [] } })
    await expect(no.client.cancel({ ref: '5', trackingNumbers: [] })).rejects.toThrow('GLS paketa ni preklical: Parcel not found (4)')
  })

  it('status: the latest entry; check: a read-only call that proves the login', async () => {
    const f = fake({
      GetParcelStatuses: { ParcelStatusList: [{ StatusCode: '1', StatusDate: '/Date(1797400000000)/', StatusDescription: 'Podatki prejeti' }, { StatusCode: '4', StatusDate: '/Date(1797480000000+0100)/', StatusDescription: 'V dostavi', DepotCity: 'Ljubljana' }] },
      GetParcelList: { GetParcelListErrors: [], PrintDataInfoList: [] },
    })
    expect(await f.client.status!('90012345678')).toBe('V dostavi — Ljubljana')
    expect(f.calls[0].body).toMatchObject({ ParcelNumber: 90012345678, LanguageIsoCode: 'SL' })
    expect(await f.client.check()).toBe('GLS SI (https://api.mygls.si/) accepted the login for trgovina@example.si.')
    expect(Object.keys(f.calls[1].body)).toEqual(expect.arrayContaining(['PrintDateFrom', 'PrintDateTo']))
    const bad = fake({ GetParcelList: { GetParcelListErrors: [{ ErrorCode: 14, ErrorDescription: 'User not found' }] }, GetParcelStatuses: { GetParcelStatusErrors: [{ ErrorCode: 9, ErrorDescription: 'Parcel number not found' }] } })
    await expect(bad.client.check()).rejects.toThrow('GLS je zavrnil prijavo: User not found (14)')
    await expect(bad.client.status!('1')).rejects.toThrow('Parcel number not found (9)')
    // "No parcels in that minute" is not a login failure.
    const empty = fake({ GetParcelList: { GetParcelListErrors: [{ ErrorCode: 26, ErrorDescription: 'Parcel not found with current settings' }] } })
    await expect(empty.client.check()).resolves.toContain('accepted the login')
  })
})

describe('GLS — pickup points', () => {
  const LIST = {
    items: [
      { id: '1000-GLSDEPO01', goldId: 4763, name: 'GLS DEPO Ljubljana ŠIŠKA', contact: { countryCode: 'SI', postalCode: '1000', city: 'LJUBLJANA', address: 'Drabosnjakova ulica 9e' }, location: [46.0807, 14.488], features: ['acceptsCash', 'acceptsCard', 'pickup', 'delivery'], type: 'parcel-shop' },
      { id: '1210-PAKETOMAT07', name: 'GLS Paketomat Šentvid', contact: { countryCode: 'SI', postalCode: '1210', city: 'Ljubljana - Šentvid', address: 'Prušnikova ulica 2' }, location: [46.0995, 14.4625], features: ['acceptsCard', 'delivery'], type: 'parcel-locker' },
      { id: '4000-DROPOFF', name: 'Samo oddaja', contact: { countryCode: 'SI', postalCode: '4000', city: 'Kranj' }, location: [46.24, 14.35], features: ['pickup'], type: 'parcel-shop' },
      { id: '2000-NOCOD', name: 'Brez plačila', contact: { postalCode: 2000, city: 'Maribor' }, location: [], features: ['delivery'], type: 'parcel-locker' },
      { id: '', name: 'brez id' },
    ],
  }

  it('reads the public list: only points that take deliveries, with type, coordinates and whether they take payment', () => {
    expect(glsPointsFromJson(LIST)).toEqual([
      { id: '1000-GLSDEPO01', name: 'GLS DEPO Ljubljana ŠIŠKA', type: 'parcelshop', street: 'Drabosnjakova ulica 9e', postalCode: '1000', city: 'LJUBLJANA', country: 'SI', lat: 46.0807, lng: 14.488, cod: true },
      { id: '1210-PAKETOMAT07', name: 'GLS Paketomat Šentvid', type: 'locker', street: 'Prušnikova ulica 2', postalCode: '1210', city: 'Ljubljana - Šentvid', country: 'SI', lat: 46.0995, lng: 14.4625, cod: true },
      { id: '2000-NOCOD', name: 'Brez plačila', type: 'locker', street: undefined, postalCode: '2000', city: 'Maribor', country: undefined, lat: undefined, lng: undefined, cod: false },
    ])
    expect(glsPointsFromJson(null)).toEqual([])
  })

  const MASTER = [
    { Id: '1210-PAKETOMAT07', DeliveryPointType: 2, IsActive: true, Latitude: 46.0995, Longitude: 14.4625, CardPaymentAllowed: true, Address: { Name: 'GLS Paketomat Šentvid', Street: 'Prušnikova ulica', HouseNumber: '2', HouseNumberInfo: 'a', City: 'Ljubljana - Šentvid', ZipCode: '1210', CountryIsoCode: 'SI' } },
    { Id: '4000-TRAFIKA', DeliveryPointType: 1, IsActive: true, Latitude: 46.24, Longitude: 14.35, CardPaymentAllowed: false, CodHandler: null, Address: { Name: 'Trafika Kranj', Street: 'Koroška cesta', HouseNumber: '1', City: 'Kranj', ZipCode: '4000', CountryIsoCode: 'SI' } },
    { Id: '2000-ZAPRTO', DeliveryPointType: 2, IsActive: false, Address: { Name: 'Zaprto' } },
  ]
  const packed = (list: any) => ({ ErrorCode: 0, IsChanged: true, Data: [...gzipSync(Buffer.from(JSON.stringify(list)))] })

  it('prefers GLS’s own list (MasterDataService), which is what GLS recommends for production', async () => {
    expect(glsPointsFromMasterData(packed(MASTER))).toEqual([
      { id: '1210-PAKETOMAT07', name: 'GLS Paketomat Šentvid', type: 'locker', street: 'Prušnikova ulica 2a', postalCode: '1210', city: 'Ljubljana - Šentvid', country: 'SI', lat: 46.0995, lng: 14.4625, cod: true },
      { id: '4000-TRAFIKA', name: 'Trafika Kranj', type: 'parcelshop', street: 'Koroška cesta 1', postalCode: '4000', city: 'Kranj', country: 'SI', lat: 46.24, lng: 14.35, cod: false },
    ])
    // The bytes may also arrive as base64; anything unreadable is "no list", not a crash.
    expect(glsPointsFromMasterData({ Data: gzipSync(Buffer.from(JSON.stringify(MASTER))).toString('base64') })).toHaveLength(2)
    expect(glsPointsFromMasterData({ Data: [1, 2, 3] })).toBeNull()
    expect(glsPointsFromMasterData({ Data: null })).toBeNull()
    expect(glsPointsFromMasterData({ Data: [...gzipSync(Buffer.from('{"not":"a list"}'))] })).toBeNull()

    const f = fake({ GetDeliveryPoints: packed(MASTER) })
    expect((await f.client.pickupPoints!()).map((p) => p.id)).toEqual(['1210-PAKETOMAT07', '4000-TRAFIKA'])
    expect(f.calls).toHaveLength(1)
    expect(f.calls[0].url).toBe('https://api.mygls.si/MasterDataService.svc/json/GetDeliveryPoints')
    expect(f.calls[0].body).toMatchObject({ CountryIsoCode: 'SI', Username: 'trgovina@example.si' })
  })

  it('falls back to the public list when GLS’s own list is unavailable or empty', async () => {
    const urls: string[] = []
    const fetchFake: any = async (url: string) => {
      urls.push(String(url))
      return String(url).includes('MasterDataService') ? new Response(JSON.stringify({ ErrorCode: 14, ErrorDescription: 'User not found', Data: null })) : new Response(JSON.stringify(LIST))
    }
    const points = await gls().connect({ ...SETTINGS, country: 'HR' }, { fetch: fetchFake }).pickupPoints!()
    expect(urls).toEqual(['https://api.mygls.hr/MasterDataService.svc/json/GetDeliveryPoints', 'https://map.gls-hungary.com/data/deliveryPoints/hr.json'])
    expect(points).toHaveLength(3)
    const down: any = async () => new Response('x', { status: 503 })
    await expect(gls().connect(SETTINGS, { fetch: down }).pickupPoints!()).rejects.toThrow('GLS seznam prevzemnih mest: HTTP 503')
  })

  it('is offered for pickup delivery at checkout', () => {
    const rates = { pickup: { enabled: true, zones: [{ countries: ['SI'], brackets: [{ upToKg: 40, price: 2.5 }] }] } }
    expect(quoteOptions({ cart: { country: 'SI', weightGrams: 1000, value: 10 }, carriers: [{ carrier: gls(), rates }] })[0]).toMatchObject({ id: 'gls:pickup', label: 'Prevzem v paketomatu ali na prevzemnem mestu — GLS', price: 2.5 })
  })
})

describe('GLS — sender address shared with the shop', () => {
  it('takes every part of the sender address from the shop\u2019s own address when its own field is empty', () => {
    const def = gls()
    expect(def.settings.filter((f) => f.shared).map((f) => `${f.name}←${f.shared}`)).toEqual(['senderName←name', 'senderStreet←street', 'senderPostalCode←postalCode', 'senderCity←city', 'senderContact←contact', 'senderPhone←phone', 'senderEmail←email'])
    const own = { user: 'a@b.si', pass: 'x', clientNumber: 1, senderCity: 'Kranj' }
    expect(def.isConfigured(own)).toBe(false)
    const filled = fillShared(def, own, { name: 'Trgovina d.o.o.', street: 'Testna ulica 5', postalCode: '1000', city: 'Ljubljana', phone: '01 234 56 78' })
    expect(filled).toMatchObject({ senderName: 'Trgovina d.o.o.', senderStreet: 'Testna ulica 5', senderPostalCode: '1000', senderCity: 'Kranj', senderPhone: '01 234 56 78' })
    expect(def.isConfigured(filled)).toBe(true)
    expect(fillShared(def, own, null)).toBe(own)
    // With "use the shop's address" on, the shop's value wins over the carrier's own.
    expect(fillShared(def, own, { city: 'Ljubljana', email: 'info@trgovina.si' }, { prefer: true })).toMatchObject({ senderCity: 'Ljubljana', senderEmail: 'info@trgovina.si' })
    expect(usesShopSender(def, {})).toBe(true)
    expect(usesShopSender(def, { useShopSender: false })).toBe(false)
  })
})

describe('GLS — delivery status and returns', () => {
  const customer = { name: 'Janez Novak', street: 'Celovška cesta 492a', postalCode: '1210', city: 'Ljubljana - Šentvid', country: 'SI', phone: '041 223 441', email: 'janez@example.com' }

  it('maps status codes to delivery states and reads the latest status', async () => {
    expect(glsState(5)).toBe('delivered')
    expect(glsState('05')).toBe('delivered')
    expect(glsState(4)).toBe('out_for_delivery')
    expect(glsState(55)).toBe('ready_for_pickup')
    expect(glsState(23)).toBe('returned')
    expect(glsState(2)).toBe('in_transit')
    expect(glsState('')).toBe('unknown')
    const { client } = fake({ GetParcelStatuses: { ParcelStatusList: [
      { StatusCode: '02', StatusDate: '/Date(1797580800000+0100)/', StatusDescription: 'Paket je zapustil skladišče', DepotCity: 'Ljubljana' },
      { StatusCode: '05', StatusDate: '/Date(1797667200000+0100)/', StatusDescription: 'Paket je dostavljen', DepotCity: 'Kranj' },
    ], GetParcelStatusErrors: [] } })
    expect(await client.track!({ ref: '55667788', trackingNumbers: ['90012345678'] })).toEqual({ state: 'delivered', text: 'Paket je dostavljen — Kranj', code: '5', at: new Date(1797667200000).toISOString() })
    expect(gls().capabilities.returns).toEqual({ label: true, pickup: true })
  })

  it('returns: the customer is the pickup address, the shop the delivery address; SRS for a label, PRS for a collection', async () => {
    const { client, calls } = fake({ PrintLabels: printed() })
    const r = await client.createReturn!({ kind: 'label', from: customer, weightGrams: 1000, reference: 'Vracilo 1024' })
    expect(r).toMatchObject({ kind: 'label', trackingNumber: '90012345678', ref: '55667788' })
    expect(r.label!.toString()).toContain('%PDF')
    const parcel = calls[0].body.ParcelList[0]
    expect(parcel.ServiceList).toEqual([{ Code: 'SRS' }])
    expect(parcel.PickupAddress).toMatchObject({ Name: 'Janez Novak', ZipCode: '1210', City: 'Ljubljana - Šentvid' })
    expect(parcel.DeliveryAddress).toMatchObject({ Name: 'Trgovina d.o.o.', ZipCode: '1000', City: 'Ljubljana' })
    expect(parcel.ClientReference).toBe('Vracilo 1024')

    await client.createReturn!({ kind: 'pickup', from: customer, weightGrams: 1000, reference: 'Vracilo 1024', pickupDate: '2026-12-21' })
    expect(calls[1].body.ParcelList[0].ServiceList).toEqual([{ Code: 'PRS' }])

    await expect(client.createReturn!({ kind: 'label', from: { ...customer, phone: '' }, weightGrams: 1000, reference: 'x' })).rejects.toThrow(ShippingValidationError)
    // ShopReturn is listed for Slovenia (and Hungary) only.
    await expect(fake({ PrintLabels: printed() }, { ...SETTINGS, country: 'HR' }).client.createReturn!({ kind: 'label', from: customer, weightGrams: 1000, reference: 'x' })).rejects.toThrow(/samo v Sloveniji/)
    await expect(fake({ PrintLabels: { PrintLabelsErrorList: [{ ErrorCode: 12, ErrorDescription: 'Service not allowed' }], PrintLabelsInfoList: [] } }).client.createReturn!({ kind: 'label', from: customer, weightGrams: 1000, reference: 'x' })).rejects.toThrow(/Service not allowed/)
  })
})
