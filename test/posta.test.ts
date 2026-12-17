import { PDFDocument } from 'pdf-lib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toA5, toA5Pair, toA4Sheet, convertLabel, labelFormat, settingsFromEnv } from '../src'
import {
  buildRecord,
  cancelShipment,
  configFromEnv,
  createConfig,
  createShipment,
  decodeBody,
  getDocument,
  getPopis,
  getStatus,
  interpretStatus,
  normalisePhone,
  posta,
  PostaError,
  PostaValidationError,
  PRODUCTION_API_URL,
  refreshShipment,
  suggestParcelType,
  TEST_API_URL,
  trackingUrl,
  validateShipment,
  type ShipmentInput,
} from '../src/carriers/posta/index'
import { cases } from './fixtures/cases'
import golden from './fixtures/golden.json'
import { compressed, fakePosta, okStatus } from './posta-helpers'

const input = cases[1].input as ShipmentInput

async function pdfOf(width: number, height: number, pages = 1): Promise<Buffer> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) doc.addPage([width, height]).drawText(`label ${i + 1}`, { x: 20, y: height - 40 })
  return Buffer.from(await doc.save())
}

describe('parity with the original in-house implementation', () => {
  it('builds byte-identical records and the same validation messages', () => {
    for (const [i, c] of cases.entries()) {
      const g = (golden as any).out[i]
      expect(g.label).toBe(c.label)
      expect(buildRecord(c.input as ShipmentInput, { codIban: 'SI56000000000000000' })).toEqual(g.record)
      expect(validateShipment(c.input as ShipmentInput)).toEqual(g.problems)
    }
  })

  it('suggests parcel types, normalises phones and builds the tracking link the same way', () => {
    const m = (golden as any).misc
    const suggest = [[100, 'SI'], [500, 'SI'], [501, 'SI'], [31500, 'SI'], [31501, 'SI'], [900, 'HR'], [900, null]] as const
    expect(suggest.map(([g, c]) => suggestParcelType(g, c))).toEqual(m.suggest)
    const phones = [['+386 41 123 456', 'SI'], ['00386 41 123456', 'SI'], ['041/123-456', 'SI'], ['+385 91 1234 567', 'HR']] as const
    expect(phones.map(([p, c]) => normalisePhone(p, c))).toEqual(m.phones)
    expect(trackingUrl('CE123456789SI')).toBe(m.tracking)
  })
})

describe('config', () => {
  it('returns null until the four required variables are set', () => {
    expect(configFromEnv({})).toBeNull()
    expect(configFromEnv({ POSTA_USER: 'u', POSTA_PASS: 'p', POSTA_KOMITENT_ID: '1' })).toBeNull()
  })

  it('defaults to the test server and reads every option', () => {
    const base = { POSTA_USER: 'u', POSTA_PASS: 'p', POSTA_KOMITENT_ID: '11', POSTA_POGODBA_ID: '22' }
    const t = configFromEnv(base)!
    expect(t).toMatchObject({ test: true, baseUrl: TEST_API_URL, codCode: 'ODKBN', codIban: '', intlParcelType: 107, labelFormat: 'a5', a5MarginMm: 3 })
    expect(t.auth).toEqual({ KomitentId: 11, PogodbaId: 22, PodruznicaId: 0, PostaId: '7773' })
    const p = configFromEnv({
      ...base, POSTA_ENV: 'production', POSTA_PODRUZNICA_ID: '3', POSTA_POSTA_ID: '1002', POSTA_COD_CODE: 'odk',
      POSTA_COD_IBAN: 'SI56X', POSTA_INTL_PARCEL_TYPE: '110', POSTA_LABEL_FORMAT: 'a6', POSTA_A5_MARGIN_MM: '0',
    })!
    expect(p).toMatchObject({ test: false, baseUrl: PRODUCTION_API_URL, codCode: 'ODK', codIban: 'SI56X', intlParcelType: 110, labelFormat: 'a6', a5MarginMm: 0 })
    expect(p.auth).toEqual({ KomitentId: 11, PogodbaId: 22, PodruznicaId: 3, PostaId: '1002' })
  })

  it('adds the trailing slash to a custom URL and rejects missing credentials', () => {
    expect(createConfig({ user: 'u', pass: 'p', komitentId: 1, pogodbaId: 2, apiUrl: 'https://x.test/api' }).baseUrl).toBe('https://x.test/api/')
    expect(() => createConfig({ user: '', pass: 'p', komitentId: 1, pogodbaId: 2 })).toThrow()
    expect(() => createConfig({ user: 'u', pass: 'p', komitentId: 0, pogodbaId: 2 })).toThrow()
  })
})

describe('decodeBody', () => {
  it('reads plain JSON, the compressed UTF-16 form and its quoted variant', () => {
    const v = { Code: 200, Value: 'čšž' }
    expect(decodeBody(JSON.stringify(v))).toEqual(v)
    expect(decodeBody(compressed(v))).toEqual(v)
    expect(decodeBody(JSON.stringify(compressed(v)))).toEqual(v)
  })
})

describe('validateShipment', () => {
  it('accepts a good shipment and answers in English on request', () => {
    expect(validateShipment(input)).toEqual([])
    const bad = { ...input, weightGrams: 0, addressee: { ...input.addressee, phone: '' } }
    expect(validateShipment(bad, 'en')).toEqual([
      'Enter the parcel weight (in grams).',
      'The addressee phone is missing (Pošta needs it for notifications and delivery).',
    ])
  })
})

describe('buildRecord', () => {
  it('uses ODK without a UPN block when configured so', () => {
    const r = buildRecord(input, { codCode: 'odk', codIban: 'SI56X', recordNumber: 4 })
    expect(r.recordNumber).toBe(4)
    expect(r.upn).toBeNull()
    expect(r.parcels[0].additionalServices).toContainEqual({ code: 'ODK', amount: 24.9 })
  })
})

describe('client', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('createShipment: guid → post → status, with auth on every call', async () => {
    const { cfg, calls } = fakePosta((route) => {
      if (route === 'eOddaja/R_GetGuid') return 'GUID-1'
      if (route === 'eOddaja/C_PostData') return true
      if (route === 'eOddaja/R_GetStatus') return okStatus(['CE000000001SI'])
    })
    const submitted = vi.fn()
    const p = createShipment(cfg, input, { onSubmitted: submitted })
    await vi.advanceTimersByTimeAsync(3100)
    const r = await p
    expect(r).toMatchObject({
      guid: 'GUID-1', state: 'ok', trackingNumber: 'CE000000001SI', processNumber: 9001,
      trackingUrl: 'https://moja.posta.si/tracking?trackingNumber=CE000000001SI',
    })
    expect(submitted).toHaveBeenCalledWith('GUID-1')
    expect(calls.map((c) => c.route)).toEqual(['eOddaja/R_GetGuid', 'eOddaja/C_PostData', 'eOddaja/R_GetStatus'])
    expect(calls[0].headers.Authorization).toBe(`Basic ${Buffer.from('u:p').toString('base64')}`)
    expect(calls[1].body.Authentication).toEqual({ KomitentId: 111, PogodbaId: 222, PodruznicaId: 0, PostaId: '7773' })
    expect(calls[1].body.Guid).toBe('GUID-1')
    const records = JSON.parse(calls[1].body.Data)
    expect(records).toHaveLength(1)
    expect(records[0].upn.UPNiban).toBe('SI56000000000000000')
  })

  it('createShipment: several parcels go in one submission with rising record numbers', async () => {
    const { cfg, calls } = fakePosta((route) =>
      route === 'eOddaja/R_GetGuid' ? 'G' : route === 'eOddaja/R_GetStatus' ? okStatus(['A1', 'A2', 'A3']) : true,
    )
    const midi = { ...(cases[3].input as ShipmentInput), services: ['D+1'] }
    const p = createShipment(cfg, [midi, midi, { ...midi, codAmount: 245.7 }])
    await vi.advanceTimersByTimeAsync(3100)
    const r = await p
    expect(r.parcels.map((x) => x.trackingNumber)).toEqual(['A1', 'A2', 'A3'])
    expect(JSON.parse(calls[1].body.Data).map((x: any) => x.recordNumber)).toEqual([1, 2, 3])
  })

  it('createShipment: local problems never reach Pošta', async () => {
    const { cfg, calls } = fakePosta(() => 'x')
    const err = await createShipment(cfg, cases[6].input as ShipmentInput).catch((e) => e)
    expect(err).toBeInstanceOf(PostaValidationError)
    expect(err.problems.length).toBeGreaterThan(2)
    expect(calls).toHaveLength(0)
  })

  it('keeps polling while Pošta is processing or says TryAgain, then reports `processing`', async () => {
    let n = 0
    const { cfg } = fakePosta((route) => {
      if (route === 'eOddaja/R_GetGuid') return 'G'
      if (route === 'eOddaja/C_PostData') return true
      n++
      if (n === 1) throw { code: 600 }
      return { ResultCode: 2, Errors: [], ParcelsNumbers: [] }
    })
    const p = createShipment(cfg, input, { waitMs: 12_000 })
    await vi.advanceTimersByTimeAsync(20_000)
    const r = await p
    expect(r.state).toBe('processing')
    expect(n).toBeGreaterThanOrEqual(3)
  })

  it('refreshShipment turns refused data into state `error` with Pošta\'s own lines', async () => {
    const { cfg } = fakePosta(() => ({
      ResultCode: 5, Errors: [{ RowNumber: 1, Description: 'Napačna pošta', DescriptionEN: 'Wrong post' }], ParcelsNumbers: [],
    }))
    const p = refreshShipment(cfg, 'G')
    await vi.advanceTimersByTimeAsync(3100)
    expect(await p).toMatchObject({ state: 'error', error: 'Pošta je zavrnila podatke. Napačna pošta' })
    expect(interpretStatus('G', { resultCode: 4, errors: [{ en: 'Bad' }], parcels: [] }, 'en').error).toBe('Bad')
  })

  it('surfaces service errors as PostaError with the code', async () => {
    vi.useRealTimers()
    const { cfg } = fakePosta(() => {
      throw { code: 401 }
    })
    const err = await getStatus(cfg, 'G').catch((e) => e)
    expect(err).toBeInstanceOf(PostaError)
    expect(err.code).toBe(401)
    expect(err.message).toContain('401 Unauthorized')
  })

  it('wraps a failed connection', async () => {
    vi.useRealTimers()
    const cfg = createConfig({ user: 'u', pass: 'p', komitentId: 1, pogodbaId: 2, fetch: (async () => { throw new Error('ECONNRESET') }) as any })
    await expect(getStatus(cfg, 'G')).rejects.toThrow(/povezava ni uspela \(ECONNRESET\)/)
  })

  it('cancelShipment calls D_PostDeleteParcel with the number', async () => {
    vi.useRealTimers()
    const { cfg, calls } = fakePosta(() => true)
    await cancelShipment(cfg, 'G', 'CE1SI')
    expect(calls[0]).toMatchObject({ route: 'eOddaja/D_PostDeleteParcel', body: { Guid: 'G', Data: 'CE1SI' } })
  })
})

describe('documents', () => {
  it('getDocument rejects an empty answer and anything that is not a PDF', async () => {
    const empty = fakePosta(() => '')
    await expect(getDocument(empty.cfg, 'G', 'X')).rejects.toMatchObject({ code: 560 })
    const junk = fakePosta(() => Buffer.from('hello').toString('base64'))
    await expect(getDocument(junk.cfg, 'G', 'X')).rejects.toThrow(/ni PDF/)
  })

  it('adapter: label() asks for A6, labelA4() for Pošta\'s own sheet; A5 and the 4-up sheet are laid out locally', async () => {
    const a6 = await pdfOf(292, 413, 5)
    const { cfg, calls } = fakePosta(() => a6.toString('base64'))
    const client = posta().connect({ user: 'u', pass: 'p', komitentId: 1, pogodbaId: 2 }, { fetch: cfg.fetch })
    const h = { ref: 'G', trackingNumbers: ['N1', 'N2'] }
    expect((await client.label(h)).equals(a6)).toBe(true)
    await client.labelA4!(h)
    expect(calls.map((c) => c.body.PaperSize)).toEqual([null, 'A4'])
    expect(calls[0].body.Data).toBe('N1;N2')

    const a5 = await PDFDocument.load(await convertLabel(a6, 'a5'))
    expect(a5.getPageCount()).toBe(5)
    const { width, height } = a5.getPage(0).getSize()
    expect([Math.round(width), Math.round(height)]).toEqual([420, 595])
    const sheet = await PDFDocument.load(await toA4Sheet(a6))
    expect(sheet.getPageCount()).toBe(2)
    expect(Math.round(sheet.getPage(0).getSize().width)).toBe(595)
    expect((await convertLabel(a6, 'a6')).equals(a6)).toBe(true)
    // Two A5 labels side by side on A4 landscape: five labels take three sheets.
    const pair = await PDFDocument.load(await convertLabel(a6, 'a5x2'))
    expect(pair.getPageCount()).toBe(3)
    const size = pair.getPage(0).getSize()
    expect([Math.round(size.width), Math.round(size.height)]).toEqual([842, 595])
    expect((await PDFDocument.load(await toA5Pair(await pdfOf(292, 413)))).getPageCount()).toBe(1)
  })

  it('toA5 takes the top-left slot of an A4 sheet', async () => {
    const out = await PDFDocument.load(await toA5(await pdfOf(595.28, 841.89), 0))
    expect(out.getPageCount()).toBe(1)
    expect(Math.round(out.getPage(0).getSize().width)).toBe(420)
  })

  it('a landscape label (Express One) still gives a portrait A5 page, two per A4 and four per A4', async () => {
    // That it is turned to fill the page was checked by eye on a real Express One label; here: the sheets keep their size.
    const land = await pdfOf(420, 298)
    const size = async (b: Buffer) => { const p = (await PDFDocument.load(b)).getPage(0).getSize(); return [Math.round(p.width), Math.round(p.height)] }
    expect(await size(await toA5(land, 0))).toEqual([420, 595])
    expect(await size(await toA5Pair(land))).toEqual([842, 595])
    expect(await size(await toA4Sheet(land))).toEqual([595, 842])
  })

  it('labelFormat falls back for unknown values', () => {
    expect(labelFormat('a6')).toBe('a6')
    expect(labelFormat('zpl')).toBe('a5')
    expect(labelFormat('a5x2')).toBe('a5x2')
    expect(labelFormat(null, 'a4')).toBe('a4')
  })

  it('getPopis tries the documented variants until one returns a PDF', async () => {
    const pdf = await pdfOf(595, 842)
    let n = 0
    const { cfg, calls } = fakePosta(() => {
      if (++n < 2) throw { code: 412 }
      return pdf.toString('base64')
    })
    expect((await getPopis(cfg, 'G', '2026-11-10')).equals(pdf)).toBe(true)
    expect(calls.map((c) => [c.body.Data, c.body.PaperSize])).toEqual([['', 'A4'], ['2026-11-10', null]])
  })
})

describe('posta adapter', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const env = { POSTA_USER: 'u', POSTA_PASS: 'p', POSTA_KOMITENT_ID: '111', POSTA_POGODBA_ID: '222', POSTA_COD_IBAN: 'SI56000000000000000' }

  it('reads its settings from the environment and knows when it is configured', () => {
    const def = posta()
    expect(def.isConfigured(settingsFromEnv(def, {}))).toBe(false)
    const s = settingsFromEnv(def, env)
    expect(s).toMatchObject({ user: 'u', komitentId: 111, env: 'test', postaId: '7773', codCode: 'ODKBN', intlParcelType: 107 })
    expect(def.isConfigured(s)).toBe(true)
    expect(def.connect(s).test).toBe(true)
    expect(def.connect({ ...s, env: 'production' }).test).toBe(false)
  })

  it('offers services and options, and creates a shipment through the common interface', async () => {
    const def = posta()
    const { cfg, calls } = fakePosta((route) => (route === 'eOddaja/R_GetGuid' ? 'GUID-1' : route === 'eOddaja/R_GetStatus' ? okStatus(['CE000000001SI']) : true))
    const client = def.connect(settingsFromEnv(def, env), { fetch: cfg.fetch })
    expect(client.services().map((s) => s.id)).toEqual(['133', '135', '138', '107'])
    expect(client.options().find((o) => o.code === 'D+1')).toEqual({ code: 'D+1', label: 'Garancija dostave naslednji dan', services: ['138', '133'] })
    expect(client.suggestService({ grams: 400, country: 'SI' })).toBe('138')
    expect(client.suggestService({ grams: 400, country: 'HR' })).toBe('107')

    const submitted = vi.fn()
    const p = client.create(
      {
        service: '133', weightGrams: 2400, codAmount: 59.9, options: ['D+1'], reference: 'Narocilo 7',
        addressee: { name: 'Janez Novak', street: 'Prešernova ulica', houseNumber: '12', postalCode: '4000', city: 'Kranj', country: 'SI', phone: '+386 41 111 222', email: 'j@example.com' },
      },
      { onSubmitted: submitted },
    )
    await vi.advanceTimersByTimeAsync(3100)
    const r = await p
    expect(r).toMatchObject({ state: 'ok', ref: 'GUID-1', trackingNumber: 'CE000000001SI', processNumber: 9001 })
    expect(r.parcels[0].trackingUrl).toBe('https://moja.posta.si/tracking?trackingNumber=CE000000001SI')
    expect(submitted).toHaveBeenCalledWith('GUID-1')
    const sent = JSON.parse(calls[1].body.Data)[0]
    expect(sent.addressee).toMatchObject({ addresseeAddress: 'Prešernova ulica 12', addresseePost: 'Kranj', addresseePhone: '041111222' })
    expect(sent.upn.UPNiban).toBe('SI56000000000000000')
    expect(sent.parcels[0].additionalServices).toEqual([{ code: 'D+1', amount: 0 }, { code: 'ODKBN', amount: 59.9 }])
  })

  it('validates before sending and refuses several parcels in one shipment', async () => {
    const def = posta()
    const { cfg, calls } = fakePosta(() => 'x')
    const client = def.connect(settingsFromEnv(def, env), { fetch: cfg.fetch })
    const req = { service: '133', weightGrams: 2400, parcels: 2, options: [], reference: 'R', addressee: { name: 'A', street: 'B 1', postalCode: '1000', city: 'Ljubljana', country: 'SI', phone: '041' } }
    expect(client.validate(req)).toEqual(['Ena pošiljka = en paket — za vsak paket ustvarite svojo pošiljko.'])
    await expect(client.create(req)).rejects.toMatchObject({ name: 'ShippingValidationError' })
    expect(calls).toHaveLength(0)
  })
})
