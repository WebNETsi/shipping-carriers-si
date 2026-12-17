import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { phoneInternational, phoneNational, settingsFromEnv, mergeSettings, splitStreet, type ShipmentRequest } from '../src'
import { dpd, DpdError, dpdImportParams, dpdState } from '../src/carriers/dpd/index'
import { createExpressOneConfig, expressOne, expressOneCreateBody, expressOneDryRun, ExpressOneError, expressOneState } from '../src/carriers/expressone/index'

/* eslint-disable @typescript-eslint/no-explicit-any */

async function labelPdf(pages = 1): Promise<Buffer> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([292, 413])
    for (let y = 0; y < 12; y++) p.drawText(`DPD label ${i + 1} line ${y} — 0123456789 0123456789`, { x: 10, y: 380 - y * 20, size: 9 })
  }
  return Buffer.from(await doc.save())
}

const req = (over: Partial<ShipmentRequest> = {}): ShipmentRequest => ({
  service: 'D-B2C',
  weightGrams: 4000,
  options: [],
  reference: 'Narocilo 1024',
  addressee: { name: 'Janez Novak', street: 'Celovška cesta 492', postalCode: '1000', city: 'Ljubljana', country: 'SI', phone: '041 223 441', email: 'janez@example.com' },
  ...over,
})

describe('address helpers', () => {
  it('splits the house number off the street', () => {
    expect(splitStreet('Celovška cesta 492')).toEqual({ street: 'Celovška cesta', number: '492' })
    expect(splitStreet('Ulica 1. maja 12 a')).toEqual({ street: 'Ulica 1. maja', number: '12a' })
    expect(splitStreet('Trg svobode 3/2')).toEqual({ street: 'Trg svobode', number: '3/2' })
    expect(splitStreet('Slatinska, 4A')).toEqual({ street: 'Slatinska', number: '4A' })
    expect(splitStreet('12 Main Street')).toEqual({ street: 'Main Street', number: '12' })
    expect(splitStreet('Gozd Martuljek')).toEqual({ street: 'Gozd Martuljek', number: '' })
  })

  it('formats phones for carriers that want them international or national', () => {
    expect(phoneInternational('041 223 441', 'SI')).toBe('38641223441')
    expect(phoneInternational('+385 91 223 441', 'HR')).toBe('38591223441')
    expect(phoneInternational('00386 41 223441', 'SI')).toBe('38641223441')
    expect(phoneNational('+386 41 223 441', 'SI')).toBe('041223441')
    expect(phoneNational('+385 91 223 441', 'HR')).toBe('+38591223441')
  })

  it('settings: environment first, non-empty screen values on top', () => {
    const def = dpd()
    const env = settingsFromEnv(def, { DPD_USER: 'u', DPD_PASS: 'p' })
    expect(env).toMatchObject({ user: 'u', pass: 'p', country: 'SI', codSplit: 'firstonly' })
    expect(mergeSettings(env, { user: 'screen', pass: '', country: null })).toMatchObject({ user: 'screen', pass: 'p', country: 'SI' })
    expect(def.isConfigured(settingsFromEnv(def, { DPD_USER: 'u' }))).toBe(false)
  })
})

/** A fake EasyShip: records calls, answers from `handler`. */
function fakeDpd(handler: (route: string, params: URLSearchParams, method: string) => any) {
  const calls: { route: string; params: URLSearchParams; method: string; auth: string }[] = []
  const fetchImpl = (async (url: any, init: any) => {
    const u = new URL(String(url))
    const route = u.pathname.replace('/api/', '')
    calls.push({ route, params: u.searchParams, method: init.method, auth: init.headers.Authorization })
    const out = await handler(route, u.searchParams, init.method)
    if (out instanceof Response) return out
    if (Buffer.isBuffer(out)) return new Response(new Uint8Array(out), { status: 200, headers: { 'Content-Type': 'application/octet-stream' } })
    return new Response(JSON.stringify(out), { status: 200 })
  }) as unknown as typeof fetch
  const client = dpd().connect({ user: 'shop', pass: 'secret', country: 'SI' }, { fetch: fetchImpl })
  return { client, calls }
}

describe('dpd', () => {
  it('builds the import parameters the manual describes', () => {
    const p = dpdImportParams(req({ codAmount: 500.5, parcels: 2, note: 'Pokličite prej' }), { codSplit: 'firstonly' })
    expect(p).toMatchObject({
      name1: 'Janez Novak', street: 'Celovška cesta', rPropNum: '492', city: 'Ljubljana', country: 'SI', pcode: '1000',
      email: 'janez@example.com', phone: '38641223441', sender_remark: 'Pokličite prej', num_of_parcel: 2, order_number: 'Narocilo 1024',
      parcel_type: 'D-COD-B2C', parcel_cod_type: 'firstonly', cod_amount: '500.50', cod_purpose: 'Narocilo1024', predict: 1,
    })
    expect(p.weight).toEqual(['4.0', '4.0'])
    expect(dpdImportParams(req({ service: 'D' }), { codSplit: 'avg' })).not.toHaveProperty('predict')
    const shop = dpdImportParams(req({ service: 'D-B2C-PSD', pickupPointId: 'SI00006', dimensionsCm: [10, 20, 30] }), { codSplit: 'avg' })
    expect(shop).toMatchObject({ parcel_type: 'D-B2C-PSD', pudo_id: 'SI00006', dimension: '010020030' })
  })

  it('validates what DPD would refuse', () => {
    const { client } = fakeDpd(() => ({}))
    expect(client.validate(req())).toEqual([])
    expect(client.validate(req({ addressee: { ...req().addressee, street: 'Gozd Martuljek' } }))).toEqual(['DPD zahteva hišno številko — dopišite jo k ulici.'])
    expect(client.validate(req({ addressee: { ...req().addressee, street: 'Gozd Martuljek', houseNumber: '5' } }))).toEqual([])
    expect(client.validate(req({ service: 'D-TYRE', codAmount: 10 }))).toEqual(['Odkupnina za to vrsto paketa ni na voljo.'])
    expect(client.validate(req({ service: 'D-B2C-PSD' }))).toEqual(['Vpišite oznako prevzemnega mesta (pudo_id).', 'Vpišite dimenzije paketa (cm).'])
    expect(client.validate(req({ weightGrams: 40_000 }), 'en')).toEqual(['DPD Home (private address) takes at most 31.5 kg per parcel.'])
    expect(client.validate(req({ addressee: { ...req().addressee, phone: '' } }))).toEqual(['Za obvestilo Predict je potreben mobilni telefon naslovnika.'])
  })

  it('create: imports the parcel, prints the label at once and returns it', async () => {
    const pdf = await labelPdf(2)
    const { client, calls } = fakeDpd((route) => (route === 'parcel/import' ? { status: 'ok', errlog: null, pl_number: ['16972000336597', '16972000336598'] } : pdf))
    const submitted: string[] = []
    const r = await client.create(req({ parcels: 2 }), { onSubmitted: (ref) => void submitted.push(ref) })
    expect(r).toMatchObject({ state: 'ok', ref: '16972000336597,16972000336598', trackingNumber: '16972000336597' })
    expect(r.parcels).toHaveLength(2)
    expect(r.parcels[0].trackingUrl).toBe('https://www.dpdgroup.com/si/mydpd/my-parcels/track?parcelNumber=16972000336597')
    expect(r.label!.equals(pdf)).toBe(true)
    expect(submitted).toEqual(['16972000336597,16972000336598'])
    expect(calls.map((c) => `${c.method} ${c.route}`)).toEqual(['POST parcel/import', 'POST parcel/print'])
    expect(calls[0].auth).toBe(`Basic ${Buffer.from('shop:secret').toString('base64')}`)
    expect(calls[0].params.getAll('weight')).toEqual(['4.0', '4.0'])
    expect(calls[1].params.get('parcels')).toBe('16972000336597,16972000336598')
    expect(calls[1].params.get('format')).toBe('PDF_A6')
  })

  it('create: a refusal from DPD comes back as state `error` with its message', async () => {
    const { client, calls } = fakeDpd(() => ({ status: 'err', errlog: 'Receiver postal code is not valid (ES-317)', pl_number: [] }))
    expect(await client.create(req())).toMatchObject({ state: 'error', error: 'Receiver postal code is not valid (ES-317)' })
    expect(calls).toHaveLength(1)
  })

  it('label: recognises the empty PDF DPD returns once the data was transmitted, and error answers', async () => {
    const blank = await PDFDocument.create()
    blank.addPage([292, 413])
    const empty = fakeDpd(async () => Buffer.from(await blank.save()))
    await expect(empty.client.label({ ref: 'x', trackingNumbers: ['1'] })).rejects.toMatchObject({ code: 'empty-label' })
    const err = fakeDpd(() => ({ status: 'err', errlog: 'parcel not found' }))
    await expect(err.client.label({ ref: 'x', trackingNumbers: ['1'] })).rejects.toThrow(/parcel not found/)
  })

  it('cancel: deletes an unprinted parcel, cancels a printed one, and reports a refusal', async () => {
    const del = fakeDpd(() => ({ status: '1 deleted', errlog: null }))
    await del.client.cancel({ ref: '1', trackingNumbers: ['1'] })
    expect(del.calls.map((c) => c.route)).toEqual(['parcel/delete'])

    const can = fakeDpd((route) => (route === 'parcel/delete' ? { status: 'No matched parcels', errlog: '1 not deleted' } : { status: '1 cancelled', errlog: null }))
    await can.client.cancel({ ref: '1', trackingNumbers: ['1'] })
    expect(can.calls.map((c) => c.route)).toEqual(['parcel/delete', 'parcel/cancel'])

    const no = fakeDpd(() => ({ status: 'No matched parcels', errlog: '1 not cancelled' }))
    await expect(no.client.cancel({ ref: '1', trackingNumbers: ['1'] })).rejects.toBeInstanceOf(DpdError)
  })

  it('pickup order, status, manifest and the credentials check', async () => {
    const pdf = await labelPdf()
    const { client, calls } = fakeDpd((route) => {
      if (route === 'pickupdiff/import') return { code: 0, message: 'OK', dispref: 'ESae24' }
      if (route === 'pickupdiff/cancel') return { code: 0, message: 'OK' }
      if (route === 'parcel/status') return { parcel_status: 'DELIVERED' }
      if (route === 'parcel/manifest') return pdf
      return { content: [{ name: 'LJUBLJANA', postalCode: '1000' }], status: 200, message: 'Success' }
    })
    const r = await client.requestPickup!({
      from: new Date(2026, 11, 17, 12, 0), to: new Date(2026, 11, 17, 14, 0), parcels: 2, note: 'Prevzem do 16.00',
      address: { name: 'Podjetje d.o.o.', street: 'Celovška cesta 492', postalCode: '1000', city: 'Ljubljana', contact: 'Janez', phone: '015130000' },
    })
    expect(r.ref).toBe('ESae24')
    expect(Object.fromEntries(calls[0].params)).toMatchObject({ name: 'Podjetje d.o.o.', postal: '1000', parcels: '2', date_from: '202612171200', date_to: '202612171400' })
    await client.cancelPickup!('ESae24')
    expect(await client.status!('16972000336597')).toBe('DELIVERED')
    expect(calls[2].method).toBe('GET')
    expect((await client.manifest!({ date: '2026-12-17' })).equals(pdf)).toBe(true)
    expect(calls[3].params.get('type')).toBe('manifest')
    expect(await client.check()).toContain('accepted the credentials')
    await expect(client.requestPickup!({ from: new Date(), to: new Date() })).rejects.toThrow(/naslov prevzema/)
  })

  it('reports a refused login and a failed connection', async () => {
    const denied = fakeDpd(() => new Response('', { status: 401 }))
    await expect(denied.client.check()).rejects.toThrow(/prijava zavrnjena/)
    const down = dpd().connect({ user: 'u', pass: 'p' }, { fetch: (async () => { throw new Error('ECONNRESET') }) as any })
    await expect(down.status!('1')).rejects.toThrow(/povezava ni uspela \(ECONNRESET\)/)
  })

  it('uses the Croatian host and tracking page for HR accounts', async () => {
    const urls: string[] = []
    const client = dpd().connect({ user: 'u', pass: 'p', country: 'HR' }, { fetch: (async (u: any) => (urls.push(String(u)), new Response(JSON.stringify({ parcel_status: 'SENT' })))) as any })
    await client.status!('17515010000073')
    expect(urls[0]).toMatch(/^https:\/\/easyship\.hr\/api\/parcel\/status\?/)
    expect(client.trackingUrl('1')).toContain('/hr/')
  })
})

/** A fake Express One Client API. */
function fakeExpressOne(handler: (route: string, body: any, query: URLSearchParams) => any, settings: any = {}) {
  const calls: { route: string; body: any; query: URLSearchParams; method: string }[] = []
  const fetchImpl = (async (url: any, init: any) => {
    const u = new URL(String(url))
    const route = u.pathname.replace(/^\//, '')
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ route, body, query: u.searchParams, method: init.method })
    return new Response(JSON.stringify({ Status: 0, Validations: [], ...(await handler(route, body, u.searchParams)) }), { status: 200 })
  }) as unknown as typeof fetch
  const client = expressOne().connect({ apiKey: 'KEY', codIban: 'SI56000000000000000', trackingUrlTemplate: 'https://track.example/{number}', ...settings }, { fetch: fetchImpl })
  return { client, calls }
}

describe('express one', () => {
  it('builds the create body from the documented fields', () => {
    const cfg = { codCurrency: 0, codIban: 'SI56X', codBic: '', notify: 3 }
    const b: any = expressOneCreateBody(req({ service: 'standard', codAmount: 150.75, declaredValue: 500, parcels: 2, options: ['until12', 'saturday'], invoice: '1024', note: 'Zvonite' }), cfg)
    expect(b.Cosignee).toEqual({
      Name: 'Janez Novak', CountryCode: 'SI', Zipcode: '1000', City: 'Ljubljana', StreetAndNumber: 'Celovška cesta 492',
      Telephone: '38641223441', NotifyGSM: '38641223441', NotifyEmail: 'janez@example.com',
    })
    expect(b).toMatchObject({
      Ref1: 'Narocilo 1024', Ref2: '1024', IsSenderNonCustomer: false, NumberOfCollies: 2, UnitType: 0, UnitAmount: 8, CosigneeNotifyType: 3,
      CODValue: 150.75, CODCurrency: 0, CODIban: 'SI56X', InsuranceValue: 500, DeliveryUntil12: true, SaturdayDelivery: true, DeliveryRemark: 'Zvonite',
    })
    expect(b).not.toHaveProperty('PersonalDelivery')
    const locker: any = expressOneCreateBody(req({ service: 'locker', pickupPointId: 'LJ01', addressee: { ...req().addressee, email: '' } }), cfg)
    expect(locker).toMatchObject({ DeliveryParcelLocker: 'LJ01', CosigneeNotifyType: 2 })
    expect(locker).not.toHaveProperty('CODValue')
  })

  it('create: createshipment → commitshipments (label) → shipmentbyid (tracking number)', async () => {
    const pdf = await labelPdf()
    const { client, calls } = fakeExpressOne((route) => {
      if (route === 'createshipment') return { shipmentid: 1234567 }
      if (route === 'commitshipments') return { data: [{ ShipmentID: 1234567 }], labelsbase64: pdf.toString('base64') }
      return { data: { shipmentID: 1234567, barcode: 'INTERNAL-1', multifunctionalBarcode: 'EO0001234567' } }
    })
    const r = await client.create(req({ service: 'standard' }))
    expect(r).toMatchObject({ state: 'ok', ref: '1234567', trackingNumber: 'EO0001234567', trackingUrl: 'https://track.example/EO0001234567' })
    expect(r.label!.equals(pdf)).toBe(true)
    expect(calls.map((c) => `${c.method} ${c.route}`)).toEqual(['POST createshipment', 'POST commitshipments', 'GET shipmentbyid'])
    expect(calls.every((c) => c.query.get('apikey') === 'KEY')).toBe(true)
    expect(calls[1].body).toEqual([1234567])
    expect(calls[2].query.get('shipmentId')).toBe('1234567')
  })

  it('several packages: one tracking number per package; insurance in the national currency; one parcel per locker', async () => {
    const pdf = await labelPdf(2)
    const { client } = fakeExpressOne((route) => {
      if (route === 'createshipment') return { shipmentid: 5 }
      if (route === 'commitshipments') return { labelsbase64: pdf.toString('base64') }
      return { data: { shipmentID: 5, isMaster: true, multifunctionalBarcode: 'MASTER', collies: [{ colliNr: 1, multifunctionalBarcode: 'EO-A' }, { colliNr: 2, barcode: 'EO-B' }] } }
    })
    const r = await client.create(req({ service: 'standard', parcels: 2 }))
    expect(r.parcels.map((p) => p.trackingNumber)).toEqual(['EO-A', 'EO-B'])
    expect(r.trackingNumber).toBe('EO-A')
    // The lookup failing does not lose the shipment: its id stands in.
    const blind = fakeExpressOne((route) => (route === 'createshipment' ? { shipmentid: 9 } : route === 'commitshipments' ? { labelsbase64: pdf.toString('base64') } : { Status: 1, Error: { Code: 1024, Message: 'ShipmentNotFound' } }))
    expect((await blind.client.create(req({ service: 'standard' }))).trackingNumber).toBe('9')

    const cfg = { codCurrency: 1, codIban: '', codBic: '', notify: 3 } as any
    expect(expressOneCreateBody(req({ service: 'standard', declaredValue: 250 }), cfg)).toMatchObject({ InsuranceValue: 250, InsuranceCurrency: 0 })
    expect(client.validate(req({ service: 'locker', pickupPointId: 'LJ01', parcels: 2 }))).toContain('V paketomat gre le en paket na pošiljko.')
    expect(client.validate(req({ service: 'parcelshop', pickupPointId: 'LJ01', parcels: 2 }))).toEqual([])
  })

  it('dry run: create, label without committing (skipimport), cancel — nothing is dispatched', async () => {
    const pdf = await labelPdf()
    const calls: any[] = []
    const mk = (handler: (route: string) => any) =>
      createExpressOneConfig({
        apiKey: 'KEY',
        fetch: (async (url: any, init: any) => {
          const u = new URL(String(url))
          const route = u.pathname.replace(/^\//, '')
          calls.push({ route, query: Object.fromEntries(u.searchParams), body: init.body ? JSON.parse(init.body) : undefined })
          return new Response(JSON.stringify({ Status: 0, ...(handler(route) ?? {}) }))
        }) as any,
      })
    const ok = await expressOneDryRun(mk((r) => (r === 'createshipment' ? { shipmentid: 77 } : r === 'commitshipments' ? { labelsbase64: pdf.toString('base64') } : { shipmentids: [77] })), req({ service: 'standard' }))
    expect(ok).toMatchObject({ shipmentId: 77, cancelled: true })
    expect(ok.label!.equals(pdf)).toBe(true)
    expect(calls.map((c) => c.route)).toEqual(['createshipment', 'commitshipments', 'cancelshipments'])
    expect(calls[1]).toMatchObject({ query: { apikey: 'KEY', skipimport: 'true' }, body: [77] })
    expect(calls[2].body).toEqual([77])

    // No label: still cancelled. Cancel refused: reported with the id, so it can be removed by hand.
    calls.length = 0
    const noLabel = await expressOneDryRun(mk((r) => (r === 'createshipment' ? { shipmentid: 78 } : r === 'commitshipments' ? { Status: 1, Error: { Code: 7250, Message: 'ShipmentLabelNotFound' } } : {})), req({ service: 'standard' }))
    expect(noLabel).toMatchObject({ shipmentId: 78, label: null, cancelled: true })
    expect(noLabel.labelError).toContain('ShipmentLabelNotFound')
    const stuck = await expressOneDryRun(mk((r) => (r === 'createshipment' ? { shipmentid: 79 } : r === 'commitshipments' ? { labelsbase64: pdf.toString('base64') } : { Status: 1, Error: { Code: 7255, Message: 'ShipmentCancelFailed' } })), req({ service: 'standard' }))
    expect(stuck).toMatchObject({ shipmentId: 79, cancelled: false })
    expect(stuck.cancelError).toContain('ShipmentCancelFailed')
  })

  it('create: validation failures from the API come back as state `error`', async () => {
    const { client } = fakeExpressOne(() => ({ Status: 2, Validations: [{ Code: 2419, Message: 'CosigneeZipcode is mandatory!' }] }))
    expect(await client.create(req({ service: 'standard' }))).toMatchObject({ state: 'error', error: 'Express One createshipment: CosigneeZipcode is mandatory! (2419)' })
  })

  it('label reprints; cancel explains that committed shipments cannot be cancelled through the API', async () => {
    const pdf = await labelPdf()
    const ok = fakeExpressOne(() => ({ labelsbase64: pdf.toString('base64') }))
    expect((await ok.client.label({ ref: '1234567', trackingNumbers: ['EO1'] })).equals(pdf)).toBe(true)
    expect(ok.calls[0]).toMatchObject({ route: 'reprintlabels', body: [1234567] })

    const committed = fakeExpressOne(() => ({ Status: 1, Error: { Code: 7083, Message: 'ShipmentAlreadyCommitted' } }))
    await expect(committed.client.cancel({ ref: '1234567', trackingNumbers: [] })).rejects.toThrow(/prek servisa ne prekliče/)
    const fine = fakeExpressOne(() => ({ shipmentids: [1234567] }))
    await fine.client.cancel({ ref: '1234567', trackingNumbers: [] })
    expect(fine.calls[0]).toMatchObject({ route: 'cancelshipments', body: [1234567] })
  })

  it('pickup, parcel shops and the key check', async () => {
    const pdf = await labelPdf()
    const { client, calls } = fakeExpressOne((route) => {
      if (route === 'requestpickup') return { pickupIds: [77], pickupdocuments: [pdf.toString('base64')] }
      if (route === 'parcelshops') return { data: [{ shortName: 'LJ01', oohType: 1, delivery: true, psZipcode: '1000', psPlace: 'Ljubljana', geoLat: 46.05, geoLong: 14.5, isCodAllowed: true, address: { name: 'Paketomat BTC', street: 'Šmartinska', houseNumber: 152 } }, { shortName: 'DROP1', oohType: 0, delivery: false, dropoff: true, address: { name: 'Samo oddaja' } }] }
      return {}
    })
    const from = new Date(2026, 11, 17, 12, 0)
    const r = await client.requestPickup!({ from, to: new Date(2026, 11, 17, 14, 0) })
    expect(r.ref).toBe('77')
    expect(r.document!.equals(pdf)).toBe(true)
    expect(calls[0].query.get('prefferedpickuptime')).toBe(String(from.getTime()))
    expect(calls[0].body).toEqual([])
    expect(await client.pickupPoints!()).toEqual([{ id: 'LJ01', name: 'Paketomat BTC', type: 'locker', street: 'Šmartinska 152', postalCode: '1000', city: 'Ljubljana', lat: 46.05, lng: 14.5, cod: true }])
    expect(await client.check()).toContain('accepted the API key')
  })

  it('a wrong key is an ExpressOneError; no tracking link without a template', async () => {
    const bad = fakeExpressOne(() => ({ Status: 1, Error: { Code: 7000, Message: 'ApiKeyAuthFailed' } }))
    const err = await bad.client.check().catch((e) => e)
    expect(err).toBeInstanceOf(ExpressOneError)
    expect(err.code).toBe(7000)
    expect(expressOne().connect({ apiKey: 'K' }).trackingUrl('X')).toBe('')
  })
})

describe('dpd — delivery status and returns', () => {
  const customer = { name: 'Janez Novak', street: 'Celovška cesta 492', postalCode: '1000', city: 'Ljubljana', country: 'SI', phone: '041 223 441', email: 'janez@example.com' }

  it('maps DPD\u2019s statuses to delivery states', async () => {
    expect(dpdState('DELIVERED')).toBe('delivered')
    expect(dpdState('OUT_FOR_DELIVERY')).toBe('out_for_delivery')
    expect(dpdState('DELIVERED_BY_DRIVER_TO_DPD_PARCELSHOP')).toBe('ready_for_pickup')
    expect(dpdState('Return to sender')).toBe('returned')
    expect(dpdState('Inbound exception')).toBe('problem')
    expect(dpdState('HUB_SCAN')).toBe('in_transit')
    expect(dpdState('CANCELLED_SENT')).toBe('cancelled')
    expect(dpdState('SOMETHING_NEW')).toBe('unknown')
    const { client, calls } = fakeDpd(() => ({ parcel_status: 'DELIVERED' }))
    expect(await client.track!({ ref: '16965010000073', trackingNumbers: ['16965010000073'] })).toEqual({ state: 'delivered', text: 'DELIVERED', code: 'DELIVERED' })
    expect(calls[0]).toMatchObject({ route: 'parcel/status', method: 'GET' })
    expect(dpd().capabilities.returns).toEqual({ label: true, pickup: true })
  })

  it('return label: the customer becomes the sender (parcel/import/return), then the label is printed', async () => {
    const label = await labelPdf()
    const { client, calls } = fakeDpd((route) => (route === 'parcel/import/return' ? { status: 'ok', errlog: null, pl_number: ['16965004432306'] } : label))
    const r = await client.createReturn!({ kind: 'label', from: customer, weightGrams: 1500, reference: 'Vracilo 1024' })
    expect(r).toMatchObject({ kind: 'label', trackingNumber: '16965004432306', ref: '16965004432306' })
    expect(r.label!.equals(label)).toBe(true)
    expect(Object.fromEntries(calls[0].params)).toEqual({ name1: 'Janez Novak', street: 'Celovška cesta', rPropNum: '492', city: 'Ljubljana', country: 'SI', pcode: '1000', email: 'janez@example.com', phone: '38641223441', weight: '1.5', num_of_parcel: '1', order_number: 'Vracilo 1024' })
    expect(calls[1]).toMatchObject({ route: 'parcel/print' })
    expect(calls[1].params.get('parcels')).toBe('16965004432306')
    await expect(fakeDpd(() => ({ status: 'err', errlog: 'Invalid postal code', pl_number: null })).client.createReturn!({ kind: 'label', from: customer, weightGrams: 1000, reference: 'x' })).rejects.toThrow(/Invalid postal code/)
    await expect(client.createReturn!({ kind: 'label', from: { ...customer, street: 'Gozd Martuljek' }, weightGrams: 1000, reference: 'x' })).rejects.toThrow(/hišno številko/)
  })

  it('collection at the customer: a collection request from the customer to the shop; the number comes later', async () => {
    const { client, calls } = fakeDpd(() => ({ status: 'OK', errlog: null, reference: '[ESa4e5f77c06364fa181fae458ee7bcfe0]', code: 0 }))
    const shop = { name: 'Podjetje d.o.o.', street: 'Celovška cesta 492', postalCode: '1000', city: 'Ljubljana', phone: '030 111 222', email: 'info@podjetje.si' }
    const r = await client.createReturn!({ kind: 'pickup', from: customer, to: shop, weightGrams: 5000, reference: 'Ref:12345', pickupDate: '2026-12-21' })
    expect(r).toMatchObject({ kind: 'pickup', trackingNumber: '', ref: 'ESa4e5f77c06364fa181fae458ee7bcfe0' })
    expect(r.note).toContain('na dan prevzema')
    expect(calls[0].route).toBe('collection_request/import')
    expect(Object.fromEntries(calls[0].params)).toMatchObject({ cname: 'Janez Novak', cstreet: 'Celovška cesta', cPropertyNumber: '492', ccity: 'Ljubljana', cpostal: '1000', ccountry: 'SI', cphone: '38641223441', info1: 'Ref:12345', rname: 'Podjetje d.o.o.', rstreet: 'Celovška cesta', rPropertyNumber: '492', rpostal: '1000', rcountry: 'SI', rphone: '38630111222', num_of_parcel: '1', weight: '5.0', pickup_date: '20261221' })
    // Without the shop's address there is nowhere to deliver to.
    await expect(client.createReturn!({ kind: 'pickup', from: customer, weightGrams: 5000, reference: 'x' })).rejects.toThrow(/naslov trgovine/)
  })
})

describe('express one — delivery status', () => {
  it('reads the latest scan event; the state comes from the wording', async () => {
    expect(expressOneState('Pošiljka je dostavljena')).toBe('delivered')
    expect(expressOneState('Pošiljka ni bila dostavljena')).toBe('problem')
    expect(expressOneState('Shipment is out for delivery')).toBe('out_for_delivery')
    expect(expressOneState('Vrnjeno pošiljatelju')).toBe('returned')
    expect(expressOneState('Sprejeto v skladišče')).toBe('in_transit')
    expect(expressOneState('')).toBe('unknown')
    const calls: string[] = []
    const fetchImpl = (async (url: any) => {
      calls.push(String(url))
      return new Response(JSON.stringify({ status: 0, data: { events: [
        { timeOfScan: '2026-12-17T08:00:00Z', statusID: 10, statusName: 'IN', statusDescription: 'Sprejeto v skladišče' },
        { timeOfScan: '2026-12-18T10:30:00Z', statusID: 40, statusName: 'DELIVERED', statusDescription: 'Pošiljka je dostavljena', statusDescriptionEN: 'Delivered' },
      ] } }), { status: 200 })
    }) as unknown as typeof fetch
    const client = expressOne().connect({ apiKey: 'k' }, { fetch: fetchImpl })
    expect(await client.track!({ ref: '123456', trackingNumbers: ['X'] })).toEqual({ state: 'delivered', text: 'Pošiljka je dostavljena', code: '40', at: '2026-12-18T10:30:00.000Z' })
    expect(calls[0]).toContain('shipmentbyid')
    expect(calls[0]).toContain('shipmentId=123456')
    expect(expressOne().capabilities.returns).toBeUndefined()
  })
})
