import { PDFDocument } from 'pdf-lib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { memoryLabelStore, ShippingError, ShippingValidationError, type Carrier, type CarrierClient, type CarrierShipment } from '../src'
import { posta } from '../src/carriers/posta/index'
import { dpd } from '../src/carriers/dpd/index'
import { expressOne } from '../src/carriers/expressone/index'
import { hasField, PANEL_COMPONENT, shippingFields, shippingPlugin, type ShippingPluginOptions } from '../src/payload'
import { decryptSecret, encryptSecret, isEncrypted, RAW_CONTEXT, SECRET_MASK, secretHooks } from '../src/payload/secrets'
import { compressed, okStatus } from './posta-helpers'

/* eslint-disable @typescript-eslint/no-explicit-any */

async function a6(pages = 1): Promise<Buffer> {
  const doc = await PDFDocument.create()
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([292, 413])
    for (let y = 0; y < 12; y++) p.drawText(`label ${i + 1} line ${y} — 0123456789 0123456789`, { x: 10, y: 380 - y * 20, size: 9 })
  }
  return Buffer.from(await doc.save())
}

/** A carrier that needs no network: records calls, answers from `impl`. */
function fakeCarrier(id: string, over: Partial<Carrier['capabilities']> = {}, impl: Partial<CarrierClient> = {}) {
  const calls: { method: string; args: any[] }[] = []
  const rec = (method: string, ...args: any[]) => void calls.push({ method, args })
  const client: CarrierClient = {
    test: true,
    services: () => [{ id: 'std', label: 'Standard', maxGrams: 30_000 }, { id: 'shop', label: 'Shop', pickupPoint: true, cod: false }],
    options: () => [{ code: 'fast', label: 'Fast', services: ['std'] }],
    suggestService: () => 'std',
    validate: (r) => (r.weightGrams > 0 ? [] : ['Vpišite maso paketa (v gramih).']),
    create: async (r, opts) => {
      rec('create', r)
      await opts?.onSubmitted?.('REF-1')
      return { state: 'ok', ref: 'REF-1', parcels: [{ trackingNumber: 'TN1', trackingUrl: 'https://t/TN1' }], trackingNumber: 'TN1', trackingUrl: 'https://t/TN1' } as CarrierShipment
    },
    label: async (h) => (rec('label', h), a6()),
    cancel: async (h) => rec('cancel', h),
    check: async () => 'ok',
    trackingUrl: (n) => `https://t/${n}`,
    ...impl,
  }
  const carrier: Carrier = {
    id,
    name: id.toUpperCase(),
    homeCountry: 'SI',
    capabilities: { cod: true, declaredValue: true, multiParcel: true, manifest: false, pickup: false, refresh: false, storeLabel: false, pickupPoints: false, status: false, ...over },
    settings: [
      { name: 'key', type: 'secret', env: `${id.toUpperCase()}_KEY`, required: true, label: { sl: 'Ključ', en: 'Key' } },
      { name: 'mode', type: 'select', default: 'a', label: { sl: 'Način', en: 'Mode' }, options: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }] },
    ],
    isConfigured: (s) => Boolean(s.key),
    connect: (s) => (rec('connect', s), client),
  }
  return { carrier, calls, client }
}

const mapOrder: ShippingPluginOptions['mapOrder'] = ({ order }) => ({
  addressee: { name: order.name, street: 'Prešernova ulica 12', postalCode: '4000', city: 'Kranj', country: 'SI', phone: '041111222', email: order.email },
  weightGrams: 2400,
  codAmount: order.cod ? 59.9 : 0,
  payOnDelivery: Boolean(order.cod),
})

const baseConfig = (fields: any[] = [{ name: 'name', type: 'text' }], access?: any) =>
  ({ collections: [{ slug: 'orders', fields, ...(access ? { access } : {}) }, { slug: 'pages', fields: [] }], globals: [{ slug: 'site', fields: [] }] }) as any

/** A tiny in-memory Payload: enough for the endpoints. */
function harness(opts: Partial<ShippingPluginOptions> & { collectionAccess?: any; user?: any; matches?: boolean; global?: any; lang?: string }) {
  const { collectionAccess, user, matches, global, lang, ...pluginOpts } = opts
  const store = memoryLabelStore()
  const config = shippingPlugin({ mapOrder, carriers: [], labelStore: store, ...pluginOpts } as ShippingPluginOptions)(baseConfig(undefined, collectionAccess)) as any
  const orders = config.collections[0]
  const db = new Map<number, any>([[7, { id: 7, name: 'Janez Novak', email: 'janez@example.com', cod: true }]])
  const updates: any[] = []
  const sent: any[] = []
  const globalReads: any[] = []
  const payload = {
    secret: 'payload-secret-for-tests',
    collections: { orders: { config: orders } },
    sendEmail: async (m: any) => void sent.push(m),
    findGlobal: async (args: any) => {
      globalReads.push(args)
      if (global === 'missing') throw new Error('not found')
      return structuredClone(global ?? {})
    },
    findByID: async ({ id }: any) => {
      const doc = db.get(Number(id))
      if (!doc) throw new Error('not found')
      return structuredClone(doc)
    },
    update: async ({ id, data, context }: any) => {
      updates.push({ data, context })
      const next = { ...db.get(Number(id)), ...data }
      db.set(Number(id), next)
      return structuredClone(next)
    },
    find: async ({ where }: any) => ({ docs: where?.and?.[0]?.id ? (matches ? [db.get(7)] : []) : [...db.values()] }),
  }
  const call = async (method: string, path: string, body?: unknown, query = '') => {
    const ep = orders.endpoints.find((e: any) => e.method === method && e.path === path)
    if (!ep) throw new Error(`no endpoint ${method} ${path}`)
    const res: Response = await ep.handler({
      user: user === undefined ? { id: 1 } : user,
      payload,
      routeParams: path.startsWith('/:id') ? { id: '7' } : {},
      url: `http://localhost/api/orders/x${query}`,
      i18n: { language: lang ?? 'sl' },
      json: async () => body ?? {},
    })
    const type = res.headers.get('Content-Type') ?? ''
    const out: any = type === 'application/pdf' ? Buffer.from(await res.arrayBuffer()) : type.startsWith('text/html') ? await res.text() : await res.json()
    return { status: res.status, body: out, res }
  }
  return { config, orders, db, updates, sent, store, call, payload, globalReads }
}

const formBody = {
  carrier: 'fake', service: 'std', weightGrams: 2400, parcels: 1, codAmount: 59.9, declaredValue: 0, options: ['fast', 'NOPE'], notifyEmail: true,
  addressee: { name: 'Janez Novak', name2: '', street: 'Prešernova ulica 12', postalCode: '4000', city: 'Kranj', country: 'si', phone: '041111222', email: 'janez@example.com' },
}
const KEY = { fake: { key: 'k' } }

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('shippingPlugin config', () => {
  const f = fakeCarrier('fake')

  it('adds the panel, fields, endpoints and the settings global', () => {
    const out = shippingPlugin({ mapOrder, carriers: [f.carrier] })(baseConfig()) as any
    const [orders, pages] = out.collections
    expect(orders.fields.map((x: any) => x.name)).toEqual(['shippingPanel', 'name', 'trackingNumber', 'trackingUrl', 'shipping', 'delivery'])
    expect(orders.fields[0].admin.components.Field).toBe(PANEL_COMPONENT)
    expect(orders.endpoints.map((e: any) => `${e.method} ${e.path}`)).toEqual([
      'get /:id/shipping', 'post /:id/shipping', 'post /:id/shipping/refresh', 'get /:id/shipping/label', 'post /:id/shipping/cancel',
      'get /shipping/manifest', 'post /shipping/pickup', 'get /shipping/pickup-points',
      'get /shipping/labels', 'get /shipping/test-label', 'post /:id/shipping/status', 'post /shipping/status-sync', 'post /:id/shipping/return', 'get /:id/shipping/return/label', 'post /:id/shipping/return/send',
    ])
    expect(pages.endpoints).toBeUndefined()
    expect(out.globals.map((g: any) => g.slug)).toEqual(['site', 'shipping-settings'])
  })

  it('builds the settings screen from the carriers: a tab each, text fields instead of selects, env hints', () => {
    const out = shippingPlugin({ mapOrder, carriers: [posta(), dpd(), expressOne()], settings: { slug: 'dostava', group: 'Trgovina' } })(baseConfig()) as any
    const g = out.globals.find((x: any) => x.slug === 'dostava')
    expect(g.admin.group).toBe('Trgovina')
    const tabs = g.fields[1].tabs
    expect(tabs.map((t: any) => t.name)).toEqual(['general', 'posta', 'dpd', 'expressone', 'email'])
    const postaTab = tabs[1].fields
    expect(postaTab.filter((x: any) => x.name).map((x: any) => x.name)).toEqual(['carrierTools', 'enabled', 'env', 'user', 'pass', 'komitentId', 'pogodbaId', 'podruznicaId', 'postaId', 'codCode', 'codIban', 'intlParcelType', 'apiUrl'])
    const env = postaTab.find((x: any) => x.name === 'env')
    expect(env.type).toBe('text')
    // Entered through a dropdown, stored as text: the options travel to the admin component.
    expect(env.admin.components.Field).toEqual({ path: '@webnetsi/shipping-carriers/payload/client#SettingSelect', clientProps: { options: [{ label: 'Test (tstePortal)', value: 'test' }, { label: 'Produkcija (ePortal)', value: 'production' }], multiple: false, placeholder: { sl: 'Privzeto: Test (tstePortal)', en: 'Default: Test (tstePortal)' } } })
    expect(env.admin.description.sl).toContain('POSTA_ENV')
    expect(env.validate('production')).toBe(true)
    expect(env.validate('')).toBe(true)
    expect(env.validate('live')).toMatch(/test, production/)
    expect(postaTab.find((x: any) => x.name === 'komitentId').type).toBe('number')
    const all = JSON.stringify(g.fields)
    expect(all).not.toContain('"type":"select"')
    const general = tabs[0].fields
    // Carriers are switched on and off in one place, above the tabs.
    expect(g.fields[0]).toMatchObject({ name: 'carrierSwitches', type: 'ui', admin: { components: { Field: { path: '@webnetsi/shipping-carriers/payload/client#CarrierSwitches', clientProps: { carriers: [{ id: 'posta', name: 'Pošta Slovenije', on: true, tab: 2 }, { id: 'dpd', name: 'DPD', on: true, tab: 3 }, { id: 'expressone', name: 'Express One', on: true, tab: 4 }] } } } } })
    // No Payload condition on the tabs: it would drop the hidden carrier's fields from the form.
    expect(tabs.every((t: any) => !t.admin?.condition)).toBe(true)
    const some = shippingPlugin({ mapOrder, carriers: [posta(), dpd()], settings: { enabledByDefault: ['posta'] } })(baseConfig()) as any
    expect(some.globals.at(-1).fields[0].admin.components.Field.clientProps.carriers.map((c: any) => c.on)).toEqual([true, false])
    expect(some.globals.at(-1).fields[1].tabs[2].fields[1]).toMatchObject({ name: 'enabled', defaultValue: false })
    expect(general[0].validate('dpd')).toBe(true)
    expect(general[0].validate('gls')).toMatch(/posta, dpd, expressone/)
    expect(general[0].admin.components.Field.clientProps.options).toEqual([{ label: 'Pošta Slovenije', value: 'posta' }, { label: 'DPD', value: 'dpd' }, { label: 'Express One', value: 'expressone' }])
    expect(general[1].fields[0].admin.components.Field.clientProps.options.map((x: any) => x.value)).toEqual(['a5', 'a5x2', 'a6', 'a4'])
    // The sender address has a search box (GURS) that fills the three fields beside it.
    const sender = general.find((x: any) => x.name === 'sender')
    expect(sender.fields[1]).toMatchObject({ name: 'addressSearch', type: 'ui', admin: { components: { Field: { path: '@webnetsi/shipping-carriers/payload/client#AddressSearch' } } } })
    expect(tabs[4].fields.flatMap((x: any) => x.fields ?? [x]).map((x: any) => x.name)).toEqual(expect.arrayContaining(['brandName', 'logoUrl', 'primaryColor', 'footer', 'from', 'replyTo']))
  })

  it('the settings global is closed to anyone who may not update orders', async () => {
    const staffOnly = { update: ({ req }: any) => req.user?.role === 'staff' }
    const out = shippingPlugin({ mapOrder, carriers: [f.carrier] })(baseConfig(undefined, staffOnly)) as any
    const g = out.globals[1]
    const req = (u: any) => ({ req: { user: u, payload: { collections: { orders: { config: out.collections[0] } } } } })
    expect(await g.access.read(req({ id: 1, role: 'staff' }))).toBe(true)
    expect(await g.access.update(req({ id: 2, role: 'customer' }))).toBe(false)
    expect(await g.access.read(req(null))).toBe(false)
    // A per-order condition is not good enough for credentials.
    const own = shippingPlugin({ mapOrder, carriers: [f.carrier] })(baseConfig(undefined, { update: () => ({ customer: { equals: 1 } }) })) as any
    expect(await own.globals[1].access.read({ req: { user: { id: 1 }, payload: { collections: { orders: { config: own.collections[0] } } } } })).toBe(false)
    const custom = shippingPlugin({ mapOrder, carriers: [f.carrier], settings: { access: ({ req }) => (req.user as any)?.id === 9 } })(baseConfig(undefined, staffOnly)) as any
    expect(await custom.globals[1].access.read({ req: { user: { id: 9 } } })).toBe(true)
  })

  it('respects existing fields, switches, custom names — and fails loudly on mistakes', () => {
    const fields = [{ type: 'tabs', tabs: [{ label: 'Pošiljka', fields: [{ type: 'row', fields: [{ name: 'trackingNumber', type: 'text' }] }, ...shippingFields().slice(1)] }] }]
    const cfg = baseConfig(fields)
    cfg.collections[0].endpoints = [{ path: '/mine', method: 'get', handler: () => new Response('') }]
    const orders = (shippingPlugin({ mapOrder, carriers: [f.carrier], sendTracking: async () => {} })(cfg) as any).collections[0]
    expect(orders.fields.map((x: any) => x.name ?? x.type)).toEqual(['shippingPanel', 'tabs', 'trackingEmailSentAt', 'delivery'])
    expect(orders.endpoints[0].path).toBe('/mine')

    const bare = shippingPlugin({ mapOrder, carriers: [f.carrier], addFields: false, panel: false, settings: false })(baseConfig()) as any
    expect(bare.collections[0].fields).toHaveLength(1)
    expect(bare.globals).toHaveLength(1)
    const themed = shippingPlugin({ mapOrder, carriers: [f.carrier], panel: { className: 'my', styles: false }, fields: { group: 'posta' } })(baseConfig()) as any
    expect(themed.collections[0].fields[0].admin.components.Field).toEqual({ path: PANEL_COMPONENT, clientProps: { className: 'my', styles: false } })
    expect(themed.collections[0].fields.map((x: any) => x.name)).toContain('posta')

    // A group the project declares itself (to keep an older integration's sub-fields) is completed, not replaced.
    const legacy = baseConfig([{ type: 'tabs', tabs: [{ label: 'Pošiljka', fields: [{ name: 'posta', type: 'group', fields: [{ name: 'guid', type: 'text' }, { name: 'status', type: 'text' }] }] }] }])
    const kept = (shippingPlugin({ mapOrder, carriers: [f.carrier], fields: { group: 'posta' } })(legacy) as any).collections[0]
    const names = kept.fields[1].tabs[0].fields[0].fields.map((x: any) => x.name)
    expect(names.slice(0, 4)).toEqual(['guid', 'status', 'carrier', 'service'])
    expect(names.filter((n: string) => n === 'status')).toHaveLength(1)
    expect(names).toEqual(expect.arrayContaining(['ref', 'service', 'trackingNumbers', 'error']))

    const same = baseConfig()
    expect(shippingPlugin({ mapOrder, carriers: [f.carrier], disabled: true })(same)).toBe(same)
    expect(() => shippingPlugin({ mapOrder, carriers: [f.carrier], collection: 'narocila' })(baseConfig())).toThrow(/narocila/)
    expect(() => shippingPlugin({ mapOrder, carriers: [] })(baseConfig())).toThrow(/at least one carrier/)
    expect(() => shippingPlugin({ mapOrder, carriers: [f.carrier, f.carrier] })(baseConfig())).toThrow(/once/)
    expect(() => shippingPlugin({ carriers: [f.carrier] } as any)(baseConfig())).toThrow(/mapOrder/)
    expect(() => shippingPlugin({ mapOrder, carriers: [f.carrier], settings: { slug: 'site' } })(baseConfig())).toThrow(/already exists/)
    expect(hasField([{ name: 'g', type: 'group', fields: [{ name: 'x', type: 'text' }] }] as any, 'x')).toBe(false)
  })
})

describe('settings resolution', () => {
  it('a carrier is usable when configured on the screen or in the environment, and not switched off', async () => {
    const a = fakeCarrier('fake')
    const b = fakeCarrier('other')
    vi.stubEnv('OTHER_KEY', 'from-env')
    const h = harness({ carriers: [a.carrier, b.carrier], global: { fake: { key: 'from-screen', mode: 'b' }, general: { defaultCarrier: 'other', labelFormat: 'a6' } } })
    const r = await h.call('get', '/:id/shipping')
    expect(r.body).toMatchObject({ configured: true, carrier: 'other', labelFormat: 'a6', carrierNames: { fake: 'FAKE', other: 'OTHER' } })
    expect(r.body.carriers.map((c: any) => c.id)).toEqual(['fake', 'other'])
    expect(a.calls.find((c) => c.method === 'connect')!.args[0]).toEqual({ mode: 'b', key: 'from-screen' })
    expect(b.calls.find((c) => c.method === 'connect')!.args[0]).toEqual({ mode: 'a', key: 'from-env' })

    const off = harness({ carriers: [a.carrier, b.carrier], global: { fake: { key: 'k' }, other: { enabled: false } } })
    expect((await off.call('get', '/:id/shipping')).body.carriers.map((c: any) => c.id)).toEqual(['fake'])

    // enabledByDefault: the others stay off until switched on on the screen — even with credentials in the environment.
    const start = harness({ carriers: [a.carrier, b.carrier], settings: { enabledByDefault: ['fake'] }, global: { fake: { key: 'k' } } })
    expect((await start.call('get', '/:id/shipping')).body.carriers.map((c: any) => c.id)).toEqual(['fake'])
    const on = harness({ carriers: [a.carrier, b.carrier], settings: { enabledByDefault: ['fake'] }, global: { fake: { key: 'k' }, other: { enabled: true } } })
    expect((await on.call('get', '/:id/shipping')).body.carriers.map((c: any) => c.id)).toEqual(['fake', 'other'])
    vi.unstubAllEnvs()
  })

  it('reports "not configured" without calling mapOrder; carrierSettings from code win', async () => {
    const a = fakeCarrier('fake')
    const spy = vi.fn(mapOrder)
    const none = harness({ carriers: [a.carrier], mapOrder: spy, global: 'missing' })
    expect((await none.call('get', '/:id/shipping')).body).toMatchObject({ configured: false, carriers: [], hasSettings: true })
    expect(spy).not.toHaveBeenCalled()
    expect((await none.call('post', '/:id/shipping', formBody)).status).toBe(500)

    const code = harness({ carriers: [a.carrier], global: { fake: { key: 'screen' } }, carrierSettings: () => ({ key: 'tenant' }) })
    await code.call('get', '/:id/shipping')
    expect(a.calls.filter((c) => c.method === 'connect').at(-1)!.args[0].key).toBe('tenant')
  })
})

describe('endpoints', () => {
  it('GET /:id/shipping returns state, carriers and form defaults from mapOrder', async () => {
    const f = fakeCarrier('fake')
    const h = harness({ carriers: [f.carrier], global: KEY })
    const r = await h.call('get', '/:id/shipping')
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ configured: true, carrier: 'fake', canSendTracking: false, payOnDelivery: true, labelFormat: 'a5' })
    expect(r.body.carriers[0]).toMatchObject({ id: 'fake', name: 'FAKE', test: true, service: 'std', homeCountry: 'SI' })
    expect(r.body.carriers[0].services).toHaveLength(2)
    expect(r.body.defaults).toMatchObject({ weightGrams: 2400, parcels: 1, codAmount: 59.9, notifyEmail: true })
    expect(r.body.defaults.addressee).toMatchObject({ name: 'Janez Novak', city: 'Kranj', country: 'SI' })
  })

  it('POST /:id/shipping creates the shipment with the chosen carrier and stores it on the order', async () => {
    const f = fakeCarrier('fake')
    const afterCreate = vi.fn(() => ({ shippedBy: 'fake' }))
    const h = harness({ carriers: [f.carrier], global: KEY, hooks: { afterCreate } })
    const r = await h.call('post', '/:id/shipping', formBody)
    expect(r).toMatchObject({ status: 200, body: { ok: true, trackingNumber: 'TN1' } })
    const order = h.db.get(7)
    expect(order).toMatchObject({ trackingNumber: 'TN1', trackingUrl: 'https://t/TN1', shippedBy: 'fake' })
    expect(order.shipping).toMatchObject({ carrier: 'fake', ref: 'REF-1', status: 'ok', service: 'std', weightGrams: 2400, codAmount: 59.9, options: 'fast', trackingNumbers: 'TN1', test: true })
    expect(h.updates.every((u) => u.context.shippingUpdate === true)).toBe(true)
    const sent = f.calls.find((c) => c.method === 'create')!.args[0]
    expect(sent).toMatchObject({ service: 'std', reference: 'Narocilo 7', invoice: '7', options: ['fast'] })
    expect(sent.addressee.country).toBe('SI')
    expect(afterCreate).toHaveBeenCalledOnce()
    expect((await h.call('post', '/:id/shipping', formBody)).status).toBe(409)
  })

  it('refuses invalid data, an unknown carrier, and lets beforeCreate stop the submission', async () => {
    const f = fakeCarrier('fake')
    const h = harness({ carriers: [f.carrier], global: KEY, hooks: { beforeCreate: () => { throw new Error('Naročilo ni plačano.') } } })
    const bad = await h.call('post', '/:id/shipping', { ...formBody, weightGrams: 0 })
    expect(bad.body.problems).toEqual(['Vpišite maso paketa (v gramih).'])
    expect((await h.call('post', '/:id/shipping', { ...formBody, carrier: 'gls' })).body.error).toBe('Prevoznik »gls« ni na voljo ali ni nastavljen.')
    expect(await h.call('post', '/:id/shipping', formBody)).toMatchObject({ status: 400, body: { error: 'Naročilo ni plačano.' } })
    expect(f.calls.some((c) => c.method === 'create')).toBe(false)
  })

  it('a carrier refusal is stored and answered 422; a connection failure 502', async () => {
    const refuse = fakeCarrier('fake', {}, { create: async () => ({ state: 'error', ref: '', parcels: [], error: 'Napačna pošta naslovnika' }) })
    const h = harness({ carriers: [refuse.carrier], global: KEY })
    expect(await h.call('post', '/:id/shipping', formBody)).toMatchObject({ status: 422, body: { error: 'Napačna pošta naslovnika' } })
    expect(h.db.get(7).shipping.status).toBe('error')

    const down = fakeCarrier('fake', {}, { create: async () => { throw new ShippingError('FAKE: povezava ni uspela') } })
    const h2 = harness({ carriers: [down.carrier], global: KEY })
    expect(await h2.call('post', '/:id/shipping', formBody)).toMatchObject({ status: 502, body: { error: 'FAKE: povezava ni uspela' } })
    expect(h2.db.get(7).shipping).toMatchObject({ carrier: 'fake', status: 'error' })
  })

  it('processing → 202, then /refresh completes it; without refresh a half-made shipment is undone', async () => {
    let done = false
    const slow = fakeCarrier('fake', { refresh: true }, {
      create: async (_r, opts) => {
        await opts?.onSubmitted?.('G1')
        return { state: 'processing', ref: 'G1', parcels: [] }
      },
      refresh: async () => (done ? { state: 'ok', ref: 'G1', parcels: [{ trackingNumber: 'TN9', trackingUrl: '' }], trackingNumber: 'TN9', processNumber: 44 } : { state: 'processing', ref: 'G1', parcels: [] }),
    })
    const h = harness({ carriers: [slow.carrier], global: KEY })
    expect((await h.call('post', '/:id/shipping', formBody)).status).toBe(202)
    expect(h.db.get(7).shipping).toMatchObject({ ref: 'G1', status: 'processing' })
    expect((await h.call('post', '/:id/shipping', formBody)).status).toBe(409)
    done = true
    expect((await h.call('post', '/:id/shipping/refresh')).body).toEqual({ ok: true, trackingNumber: 'TN9' })
    expect(h.db.get(7).shipping).toMatchObject({ status: 'ok', processNumber: '44' })

    const half = fakeCarrier('fake', {}, {
      create: async (_r, opts) => {
        await opts?.onSubmitted?.('P1,P2')
        throw new ShippingError('tisk nalepke ni uspel')
      },
    })
    const h2 = harness({ carriers: [half.carrier], global: KEY })
    const r = await h2.call('post', '/:id/shipping', formBody)
    expect(r).toMatchObject({ status: 502, body: { error: 'tisk nalepke ni uspel' } })
    expect(half.calls.find((c) => c.method === 'cancel')!.args[0]).toEqual({ ref: 'P1,P2', trackingNumbers: ['P1', 'P2'] })
    expect(h2.db.get(7).shipping.status).toBe('error')
  })

  it('labels: converted to A5/A6/A4; a store-once carrier is saved at creation and served from the store', async () => {
    const f = fakeCarrier('fake')
    const h = harness({ carriers: [f.carrier], global: KEY })
    await h.call('post', '/:id/shipping', formBody)
    expect(h.store.items.size).toBe(0)
    const a5 = await h.call('get', '/:id/shipping/label')
    expect(a5.res.headers.get('Content-Disposition')).toContain('nalepka-TN1-a5.pdf')
    expect(Math.round((await PDFDocument.load(a5.body)).getPage(0).getSize().width)).toBe(420)
    expect(Math.round((await PDFDocument.load((await h.call('get', '/:id/shipping/label', undefined, '?format=a4')).body)).getPage(0).getSize().width)).toBe(595)
    expect(h.db.get(7).shipping.labelPrintedAt).toBeTruthy()

    const label = await a6(2)
    const once = fakeCarrier('fake', { storeLabel: true }, {
      create: async () => ({ state: 'ok', ref: 'P1,P2', parcels: [{ trackingNumber: 'P1', trackingUrl: '' }, { trackingNumber: 'P2', trackingUrl: '' }], trackingNumber: 'P1', label }),
      label: async () => { throw new ShippingError('prazna nalepka') },
    })
    const h2 = harness({ carriers: [once.carrier], global: KEY })
    await h2.call('post', '/:id/shipping', formBody)
    expect([...h2.store.items.keys()]).toEqual(['fake-P1_P2'])
    expect(h2.db.get(7).shipping.trackingNumbers).toBe('P1,P2')
    const out = await h2.call('get', '/:id/shipping/label', undefined, '?format=a6')
    expect(out.body.equals(label)).toBe(true)
    h2.store.items.clear()
    const gone = await h2.call('get', '/:id/shipping/label')
    expect(gone.status).toBe(502)
    expect(gone.body.error).toContain('shranjene kopije ni')
  })

  it('warns when the label of a store-once carrier could not be stored', async () => {
    const once = fakeCarrier('fake', { storeLabel: true })
    const h = harness({ carriers: [once.carrier], global: KEY, labelStore: { save: async () => { throw new Error('EACCES') }, load: async () => null } })
    const r = await h.call('post', '/:id/shipping', formBody)
    expect(r.status).toBe(200)
    expect(r.body.warning).toContain('nalepke pa ni bilo mogoče shraniti (EACCES)')
  })

  it('cancel calls the carrier, clears the tracking fields; a refusal keeps the shipment', async () => {
    const f = fakeCarrier('fake')
    const afterCancel = vi.fn()
    const h = harness({ carriers: [f.carrier], global: KEY, hooks: { afterCancel } })
    await h.call('post', '/:id/shipping', formBody)
    expect((await h.call('post', '/:id/shipping/cancel')).body).toEqual({ ok: true })
    expect(f.calls.find((c) => c.method === 'cancel')!.args[0]).toEqual({ ref: 'REF-1', trackingNumbers: ['TN1'] })
    expect(h.db.get(7)).toMatchObject({ trackingNumber: '', trackingUrl: '' })
    expect(h.db.get(7).shipping).toMatchObject({ status: 'cancelled', cancelledNumber: 'TN1' })
    expect(afterCancel).toHaveBeenCalledOnce()

    const no = fakeCarrier('fake', {}, { cancel: async () => { throw new ShippingError('preklic ni mogoč') } })
    const h2 = harness({ carriers: [no.carrier], global: KEY })
    await h2.call('post', '/:id/shipping', formBody)
    expect(await h2.call('post', '/:id/shipping/cancel')).toMatchObject({ status: 502, body: { error: 'preklic ni mogoč' } })
    expect(h2.db.get(7).shipping.status).toBe('ok')
  })

  it('manifest, pickup order and pickup points go to the right carrier', async () => {
    const pdf = await a6()
    const seen: any[] = []
    const a = fakeCarrier('fake', { manifest: true, manifestNeedsRef: true, pickup: true, pickupPoints: true }, {
      manifest: async (args) => (seen.push(['manifest', args]), pdf),
      requestPickup: async (args) => (seen.push(['pickup', args]), { ref: 'PU-1', document: pdf }),
      pickupPoints: async () => [{ id: 'LJ01', name: 'Paketomat' }],
    })
    const b = fakeCarrier('other')
    const h = harness({
      carriers: [a.carrier, b.carrier],
      global: { fake: { key: 'k' }, other: { key: 'k' }, general: { sender: { name: 'Trgovina d.o.o.', street: 'Testna 1', postalCode: '1000', city: 'Ljubljana', phone: '01' } } },
    })
    expect((await h.call('get', '/shipping/manifest', undefined, '?carrier=fake&date=2026-11-10')).status).toBe(404)
    h.db.set(7, { ...h.db.get(7), shipping: { carrier: 'fake', ref: 'G-DAY', submittedAt: '2026-11-10T09:00:00.000Z' } })
    const m = await h.call('get', '/shipping/manifest', undefined, '?carrier=fake&date=2026-11-10')
    expect(m.res.headers.get('Content-Disposition')).toContain('popis-fake-2026-11-10.pdf')
    expect(seen[0]).toEqual(['manifest', { date: '2026-11-10', ref: 'G-DAY' }])
    expect((await h.call('get', '/shipping/manifest', undefined, '?carrier=other')).body.error).toBe('Ta prevoznik nima dnevnega popisa.')
    expect((await h.call('get', '/shipping/manifest', undefined, '?carrier=fake&date=10.11.2026')).status).toBe(400)
    expect((await h.call('get', '/shipping/manifest')).status).toBe(400)

    const p = await h.call('post', '/shipping/pickup', { carrier: 'fake', date: '2026-12-17', from: '12:00', to: '14:00', parcels: 3, note: 'Rampa' })
    expect(p.body).toMatchObject({ ok: true, ref: 'PU-1' })
    expect(Buffer.from(p.body.documentBase64, 'base64').equals(pdf)).toBe(true)
    expect(seen[1][1]).toMatchObject({ parcels: 3, note: 'Rampa', address: { name: 'Trgovina d.o.o.', street: 'Testna 1', postalCode: '1000', city: 'Ljubljana' } })
    expect(seen[1][1].from.getHours()).toBe(12)
    expect((await h.call('post', '/shipping/pickup', { carrier: 'fake', date: '2026-12-17', from: '14:00', to: '12:00' })).status).toBe(400)
    expect((await h.call('post', '/shipping/pickup', { carrier: 'other' })).body.error).toContain('prevzema ni mogoče naročiti')

    expect((await h.call('get', '/shipping/pickup-points', undefined, '?carrier=fake')).body).toEqual({ points: [{ id: 'LJ01', name: 'Paketomat' }] })
    expect((await h.call('get', '/shipping/pickup-points', undefined, '?carrier=other')).status).toBe(400)
  })

  it('access: anonymous is refused; the default follows the collection\'s update access; `access` overrides it', async () => {
    const f = fakeCarrier('fake')
    const base = { carriers: [f.carrier], global: KEY }
    expect((await harness({ ...base, user: null }).call('get', '/:id/shipping')).status).toBe(403)
    const staffOnly = { update: ({ req }: any) => req.user?.role === 'staff' }
    expect((await harness({ ...base, collectionAccess: staffOnly, user: { id: 2, role: 'customer' } }).call('get', '/:id/shipping')).status).toBe(403)
    expect((await harness({ ...base, collectionAccess: staffOnly, user: { id: 2, role: 'customer' } }).call('post', '/shipping/pickup', {})).status).toBe(403)
    expect((await harness({ ...base, collectionAccess: staffOnly, user: { id: 3, role: 'staff' } }).call('get', '/:id/shipping')).status).toBe(200)
    const own = { update: () => ({ customer: { equals: 1 } }) }
    expect((await harness({ ...base, collectionAccess: own, matches: true }).call('get', '/:id/shipping')).status).toBe(200)
    expect((await harness({ ...base, collectionAccess: own, matches: false }).call('get', '/:id/shipping')).status).toBe(403)
    expect((await harness({ ...base, collectionAccess: own, matches: true }).call('get', '/shipping/manifest')).status).toBe(403)
    const custom = harness({ ...base, collectionAccess: staffOnly, user: { id: 2 }, access: ({ req }) => (req.user as any)?.id === 2 })
    expect((await custom.call('get', '/:id/shipping')).status).toBe(200)
  })

  it('an existing numeric processNumber field (from the Pošta-only package) gets numbers, not text', async () => {
    const f = fakeCarrier('fake', {}, { create: async () => ({ state: 'ok', ref: 'G1', parcels: [{ trackingNumber: 'TN1', trackingUrl: '' }], trackingNumber: 'TN1', processNumber: '9001' }) })
    const legacy = { collections: [{ slug: 'orders', fields: [{ name: 'posta', type: 'group', fields: [{ type: 'row', fields: [{ name: 'guid', type: 'text' }, { name: 'processNumber', type: 'number' }] }] }] }] } as any
    const config = shippingPlugin({ mapOrder, carriers: [f.carrier], fields: { group: 'posta' }, labelStore: memoryLabelStore() })(legacy) as any
    const orders = config.collections[0]
    const db: any = { id: 7, name: 'Janez', email: 'j@example.com' }
    const payload: any = { secret: 's', collections: { orders: { config: orders } }, findGlobal: async () => ({ fake: { key: 'k' } }), findByID: async () => structuredClone(db), update: async ({ data }: any) => Object.assign(db, data) }
    const call = (method: string, path: string, body?: any) => orders.endpoints.find((e: any) => e.method === method && e.path === path).handler({ user: { id: 1 }, payload, routeParams: { id: '7' }, url: 'http://x/api/orders/7', i18n: { language: 'sl' }, json: async () => body ?? {} })
    await call('post', '/:id/shipping', formBody)
    expect(db.posta.processNumber).toBe(9001)
  })

  it('reads shipments stored by the older Pošta-only package (guid, no carrier)', async () => {
    const p = fakeCarrier('posta')
    const h = harness({ carriers: [p.carrier], global: { posta: { key: 'k' } }, fields: { group: 'posta' } })
    h.db.set(7, { ...h.db.get(7), trackingNumber: 'CE9SI', posta: { guid: 'GUID-OLD', status: 'ok', parcelType: 133 } })
    const state = (await h.call('get', '/:id/shipping')).body.state
    expect(state.shipping).toMatchObject({ carrier: 'posta', ref: 'GUID-OLD', status: 'ok' })
    await h.call('get', '/:id/shipping/label', undefined, '?format=a6')
    expect(p.calls.find((c) => c.method === 'label')!.args[0]).toEqual({ ref: 'GUID-OLD', trackingNumbers: ['CE9SI'] })
  })
})

describe('tracking e-mail', () => {
  const brand = { name: 'Trgovina Test', supportEmail: 'info@shop.example', colors: { primary: '#e30613' } }
  const shipped = (h: ReturnType<typeof harness>, over: any = {}) =>
    h.db.set(7, { ...h.db.get(7), trackingNumber: 'TN1', trackingUrl: 'https://t/TN1', shipping: { carrier: 'fake', ref: 'R', status: 'ok', codAmount: 59.9 }, ...over })

  it('sends the built-in template with the carrier\'s name, in the order\'s language, branded from code and the settings screen', async () => {
    const f = fakeCarrier('fake')
    const afterSend = vi.fn(() => ({ status: 'shipped' }))
    const h = harness({
      carriers: [f.carrier],
      email: { brand, afterSend, replyTo: 'code@shop.example' },
      global: { ...KEY, email: { brandName: 'Ime iz nastavitev', primaryColor: '#0044cc', logoUrl: 'https://shop.example/logo.png', footer: 'Test d.o.o.\nTestna 1', from: 'Trgovina <info@shop.example>' } },
    })
    expect(h.orders.fields.map((x: any) => x.name)).toContain('trackingEmailSentAt')
    shipped(h, { locale: 'de' })
    expect((await h.call('get', '/:id/shipping')).body).toMatchObject({ canSendTracking: true, canPreviewEmail: true })
    expect((await h.call('post', '/:id/shipping/send-tracking')).body).toEqual({ ok: true, sentTo: 'janez@example.com' })
    const mail = h.sent[0]
    expect(mail).toMatchObject({ to: 'janez@example.com', from: 'Trgovina <info@shop.example>', replyTo: 'code@shop.example', subject: 'Bestellung #7 wurde versandt — Sendungsnummer' })
    expect(mail.html).toContain('Ihr Paket wurde an FAKE übergeben.')
    expect(mail.html).toContain('background:#0044cc')
    expect(mail.html).not.toContain('#e30613')
    expect(mail.html).toContain('src="https://shop.example/logo.png"')
    expect(mail.html).toContain('Ime iz nastavitev<br>Test d.o.o.<br>Testna 1')
    expect(mail.html).toContain('info@shop.example')
    expect(mail.html).toContain('href="https://t/TN1"')
    expect(mail.html).toContain('Bei Zustellung zahlen Sie 59,90')
    expect(h.db.get(7)).toMatchObject({ status: 'shipped' })
    expect(afterSend).toHaveBeenCalledWith(expect.objectContaining({ locale: 'de', carrierName: 'FAKE', preview: false }))
  })

  it('custom template, recipient and language; preview before a shipment exists; failures', async () => {
    const f = fakeCarrier('fake')
    const render = vi.fn((c: any) => ({ subject: `Paket ${c.orderNumber}`, html: `<p>${c.carrierName} ${c.trackingNumber} ${c.locale} ${c.brand.name}</p>` }))
    const h = harness({ carriers: [f.carrier], global: KEY, email: { render, to: () => 'drugi@example.com', locale: () => 'hr', orderNumber: ({ order }) => `AV-${order.id}`, brand: async ({ locale }) => ({ name: `Shop ${locale}` }) } })
    shipped(h)
    await h.call('post', '/:id/shipping/send-tracking')
    expect(h.sent[0]).toEqual({ to: 'drugi@example.com', subject: 'Paket AV-7', html: '<p>FAKE TN1 hr Shop hr</p>' })

    const h2 = harness({ carriers: [f.carrier], global: KEY, email: { brand } })
    const before = await h2.call('get', '/:id/shipping/email-preview')
    expect(before.res.headers.get('Content-Type')).toContain('text/html')
    expect(before.body).toContain('CE123456789SI')
    expect(before.body).toContain('href="https://t/CE123456789SI"')
    expect((await h2.call('get', '/:id/shipping/email-preview', undefined, '?locale=mk')).body).toContain('Вашата пратка е на пат')
    expect(h2.sent).toHaveLength(0)
    expect((await h2.call('post', '/:id/shipping/send-tracking')).status).toBe(400)
    shipped(h2, { email: '' })
    expect((await h2.call('post', '/:id/shipping/send-tracking')).body.error).toBe('Naročilo nima e-pošte kupca.')

    const failing = harness({ carriers: [f.carrier], global: KEY, email: { render: () => { throw new Error('SMTP down') } } })
    shipped(failing)
    expect(await failing.call('post', '/:id/shipping/send-tracking')).toMatchObject({ status: 502, body: { error: 'E-pošte ni bilo mogoče poslati: SMTP down' } })
  })

  it('settings screen preview: the form as it stands, through the same template as a real send', async () => {
    const f = fakeCarrier('fake')
    const h = harness({ carriers: [f.carrier], email: { brand, replyTo: 'code@shop.example' }, global: { ...KEY, email: { brandName: 'Shranjeno ime', primaryColor: '#0044cc', from: 'Trgovina <info@shop.example>' } } })
    const ep = h.config.endpoints.find((e: any) => e.path === '/shipping/email-preview')
    const tab = h.config.globals.at(-1).fields[1].tabs.at(-1)
    expect(tab.fields.at(-1)).toMatchObject({ name: 'emailPreview', type: 'ui', admin: { components: { Field: { path: '@webnetsi/shipping-carriers/payload/client#EmailPreview' } } } })
    const ask = async (body: any, user: any = { id: 1 }, p: any = h.payload) => {
      const res: Response = await ep.handler({ user, payload: p, url: 'http://localhost/api/shipping/email-preview', i18n: { language: 'sl' }, json: async () => body })
      return { status: res.status, body: await res.json() }
    }
    expect((await ask({}, null)).status).toBe(403)

    // Saved values when the form sends nothing; the order has no shipment yet, so sample number + the carrier's link.
    const saved = await ask({})
    expect(saved.body).toMatchObject({ locale: 'sl', from: 'Trgovina <info@shop.example>', replyTo: 'code@shop.example', customTemplate: false, sample: false, orderNumber: 7 })
    expect(saved.body.html).toContain('background:#0044cc')
    expect(saved.body.html).toContain('Shranjeno ime')
    expect(saved.body.html).toContain('href="https://t/CE123456789SI"')
    // What empty fields fall back to: the brand from code, the template's defaults, the sender from code.
    expect(saved.body.defaults).toMatchObject({ brandName: { value: brand.name, source: 'code' }, radius: { value: '8', source: 'default' }, borderColor: { value: '#e5e7eb', source: 'default' }, replyTo: { value: 'code@shop.example', source: 'code' } })
    expect(saved.body.defaults.bcc).toBeUndefined()

    // Unsaved form values win; an emptied field falls back to the brand from code; unknown keys are ignored.
    const live = await ask({ email: { brandName: 'Novo ime', primaryColor: '', from: 'Nov <nov@shop.example>', evil: '<script>' }, locale: 'de' })
    expect(live.body).toMatchObject({ locale: 'de', from: 'Nov <nov@shop.example>' })
    expect(live.body.html).toContain('Novo ime')
    expect(live.body.html).not.toContain('#0044cc')
    expect(live.body.html).toContain('Ihr Paket wurde an FAKE übergeben.')
    expect(JSON.stringify(live.body)).not.toContain('<script>')
    expect(h.sent).toHaveLength(0)
    expect(h.updates).toHaveLength(0)

    // No sender on the screen or in code: the site-wide one from Payload's e-mail adapter is shown.
    const plain = harness({ carriers: [f.carrier], global: KEY, email: { brand } })
    const plainEp = plain.config.endpoints.find((e: any) => e.path === '/shipping/email-preview')
    const pres: Response = await plainEp.handler({ user: { id: 1 }, payload: { ...plain.payload, email: { defaultFromName: 'Shop', defaultFromAddress: 'no-reply@shop.example' } }, url: 'http://x', i18n: { language: 'sl' }, json: async () => ({}) })
    const pbody = await pres.json()
    expect(pbody.from).toBe('Shop <no-reply@shop.example>')
    expect(pbody.defaults.from).toEqual({ value: 'Shop <no-reply@shop.example>', source: 'site' })
    // No orders at all: made-up sample data.
    const empty = await ask({}, { id: 1 }, { ...h.payload, find: async () => ({ docs: [] }) })
    expect(empty.body).toMatchObject({ sample: true, orderNumber: null })
    expect(empty.body.html).toContain('CE123456789SI')

    // A shop with its own template is told so, and sees that template.
    const own = harness({ carriers: [f.carrier], global: KEY, email: { render: (c: any) => ({ subject: 'Lastna', html: `<p>lastna ${c.trackingNumber} ${c.preview}</p>` }) } })
    const ownEp = own.config.endpoints.find((e: any) => e.path === '/shipping/email-preview')
    const res: Response = await ownEp.handler({ user: { id: 1 }, payload: own.payload, url: 'http://x', i18n: { language: 'sl' }, json: async () => ({ email: { primaryColor: '#123456' } }) })
    expect(await res.json()).toMatchObject({ subject: 'Lastna', html: '<p>lastna CE123456789SI true</p>', customTemplate: true, defaults: { primaryColor: { value: '', source: 'template' }, logoUrl: { source: 'template' } } })
    const noticeOf = (x: any) => x.config.globals.at(-1).fields[1].tabs.at(-1).fields[0]
    expect(noticeOf(own)).toMatchObject({ name: 'emailNotice', type: 'ui', admin: { components: { Field: { path: '@webnetsi/shipping-carriers/payload/client#EmailTemplateNotice', clientProps: { kind: 'template' } } } } })
    expect(noticeOf(h).type).toBe('row')

    // sendTracking: the shop sends the e-mail itself — no preview, no endpoint.
    const self = harness({ carriers: [f.carrier], global: KEY, sendTracking: async () => {} })
    expect(self.config.endpoints.some((e: any) => e.path === '/shipping/email-preview')).toBe(false)
    expect(self.config.globals.at(-1).fields[1].tabs.at(-1).fields.some((x: any) => x.name === 'emailPreview')).toBe(false)
    expect(noticeOf(self).admin.components.Field.clientProps).toEqual({ kind: 'sending' })
  })

  it('a custom sendTracking function takes over completely', async () => {
    const f = fakeCarrier('fake')
    const sendTracking = vi.fn(async () => {})
    const h = harness({ carriers: [f.carrier], global: KEY, email: { brand }, sendTracking })
    shipped(h)
    expect(h.orders.endpoints.some((e: any) => e.path === '/:id/shipping/email-preview')).toBe(false)
    await h.call('post', '/:id/shipping/send-tracking')
    expect(sendTracking).toHaveBeenCalledWith(expect.objectContaining({ trackingNumber: 'TN1', carrier: f.carrier }))
    expect(h.sent).toHaveLength(0)
  })
})

describe('with the real Pošta adapter', () => {
  it('creates a shipment end to end from settings entered on the screen', async () => {
    vi.useFakeTimers()
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: any, init: any) => {
      urls.push(String(url))
      const route = String(url).split('/api/')[1]
      const value = route === 'eOddaja/R_GetGuid' ? 'GUID-7' : route === 'eOddaja/R_GetStatus' ? okStatus(['CE000000007SI']) : true
      // The compressed answer format, to cover the decoder through the whole stack.
      return new Response(JSON.stringify(compressed({ Code: 200, Value: value })), { status: 200 })
    })
    const h = harness({ carriers: [posta()], global: { posta: { env: 'production', user: 'u', pass: 'p', komitentId: 111, pogodbaId: 222, codIban: 'SI56000000000000000' } } })
    const pending = h.call('post', '/:id/shipping', { ...formBody, carrier: 'posta', service: '133', options: ['D+1'] })
    await vi.advanceTimersByTimeAsync(3100)
    expect((await pending).body).toEqual({ ok: true, trackingNumber: 'CE000000007SI' })
    expect(urls[0]).toContain('https://ePortal.posta.si/')
    expect(h.db.get(7).shipping).toMatchObject({ carrier: 'posta', ref: 'GUID-7', status: 'ok', test: false, processNumber: '9001', options: 'D+1' })
    expect(h.db.get(7).trackingUrl).toBe('https://moja.posta.si/tracking?trackingNumber=CE000000007SI')
  })
})

describe('credentials on the settings screen', () => {
  it('encrypts with a random IV, decrypts with the same key only, passes plain values through', () => {
    const a = encryptSecret('geslo-123', 'key-1')
    const b = encryptSecret('geslo-123', 'key-1')
    expect(isEncrypted(a)).toBe(true)
    expect(a).not.toBe(b)
    expect(a).not.toContain('geslo')
    expect(decryptSecret(a, 'key-1')).toBe('geslo-123')
    expect(decryptSecret(b, 'key-1')).toBe('geslo-123')
    expect(() => decryptSecret(a, 'key-2')).toThrow()
    expect(() => decryptSecret(a.slice(0, -4) + 'AAAA', 'key-1')).toThrow()
    expect(decryptSecret('plain-old-value', 'key-1')).toBe('plain-old-value')
  })

  it('marks every secret setting of the real carriers, and only those', () => {
    const out = shippingPlugin({ mapOrder, carriers: [posta(), dpd(), expressOne()] })(baseConfig()) as any
    const tabs = out.globals[1].fields[1].tabs
    const hooked = tabs.flatMap((t: any) => t.fields.filter((x: any) => x.hooks?.beforeChange).map((x: any) => `${t.name}.${x.name}`))
    expect(hooked).toEqual(['posta.pass', 'dpd.pass', 'expressone.apiKey'])
    expect(tabs[1].fields.find((x: any) => x.name === 'pass').admin.description.sl).toContain('Shranjeno šifrirano')
  })

  it('the field hooks: encrypt on save, mask on read, keep on an untouched mask, clear on empty', async () => {
    const h = secretHooks('shipping-settings', 'dpd', 'pass')
    let stored: any = {}
    const calls: any[] = []
    const req: any = { payload: { secret: 's3cret', findGlobal: async (a: any) => (calls.push(a), stored) } }
    const save = (value: any) => (h.beforeChange[0] as any)({ value, req })
    const read = (value: any, context: any = {}) => (h.afterRead[0] as any)({ value, req, context })

    const enc = await save('  moje-geslo ')
    expect(isEncrypted(enc)).toBe(true)
    expect(decryptSecret(enc, 's3cret')).toBe('moje-geslo')

    // What the admin, REST and GraphQL get — and what the plugin's own read gets.
    expect(read(enc)).toBe(SECRET_MASK)
    expect(read(enc, { [RAW_CONTEXT]: true })).toBe(enc)
    expect(read('')).toBe('')
    expect(read(null)).toBe(null)

    // The form comes back with the mask untouched: the stored value stays.
    stored = { dpd: { pass: enc } }
    expect(await save(SECRET_MASK)).toBe(enc)
    expect(calls[0]).toMatchObject({ slug: 'shipping-settings', context: { [RAW_CONTEXT]: true } })
    expect(calls[0].req).toBeUndefined()
    // A value stored before encryption existed is encrypted on the next save.
    stored = { dpd: { pass: 'old-plain' } }
    expect(decryptSecret(await save(SECRET_MASK), 's3cret')).toBe('old-plain')
    // Nothing stored, or the read failed: never store the mask itself.
    stored = {}
    expect(await save(SECRET_MASK)).toBe(null)
    req.payload.findGlobal = async () => { throw new Error('db down') }
    expect(await save(SECRET_MASK)).toBe(null)

    expect(await save('')).toBe(null)
    expect(await save(enc)).toBe(enc)

    vi.stubEnv('SHIPPING_ENCRYPTION_KEY', 'own-key')
    const own = await save('x')
    expect(decryptSecret(own, 'own-key')).toBe('x')
    expect(() => decryptSecret(own, 's3cret')).toThrow()
    vi.unstubAllEnvs()
    await expect((h.beforeChange[0] as any)({ value: 'x', req: { payload: {} } })).rejects.toThrow(/PAYLOAD_SECRET/)
  })

  it('the endpoints decrypt stored credentials in memory; an undecryptable one is reported, not used', async () => {
    const f = fakeCarrier('fake')
    f.carrier.settings[0].type = 'secret'
    const good = harness({ carriers: [f.carrier], global: { fake: { key: encryptSecret('real-key', 'payload-secret-for-tests') } } })
    const r = await good.call('get', '/:id/shipping')
    expect(r.body).toMatchObject({ configured: true, problems: [] })
    // The plugin's own read asks for the stored values, on a request of its own so the flag cannot leak.
    expect(good.globalReads[0]).toMatchObject({ slug: 'shipping-settings', context: { [RAW_CONTEXT]: true } })
    expect(good.globalReads[0].req).toBeUndefined()
    expect(f.calls.find((c) => c.method === 'connect')!.args[0].key).toBe('real-key')
    expect(JSON.stringify(r.body)).not.toContain('real-key')

    const g = fakeCarrier('fake')
    g.carrier.settings[0].type = 'secret'
    const bad = harness({ carriers: [g.carrier], global: { fake: { key: encryptSecret('real-key', 'another-secret') } } })
    const b = await bad.call('get', '/:id/shipping')
    expect(b.body.configured).toBe(false)
    expect(b.body.problems).toEqual([expect.stringContaining('ni mogoče odšifrirati')])
    expect(g.calls.some((c) => c.method === 'connect')).toBe(false)

    // A mask that somehow got stored is never sent to a carrier as a password.
    const m = fakeCarrier('fake')
    m.carrier.settings[0].type = 'secret'
    const masked = harness({ carriers: [m.carrier], global: { fake: { key: SECRET_MASK } } })
    expect((await masked.call('get', '/:id/shipping')).body.configured).toBe(false)
  })
})

describe('settings screen tools', () => {
  const root = (h: any, path: string) => h.config.endpoints.find((e: any) => e.path === path)
  const ask = async (h: any, path: string, body?: any, user: any = { id: 1, email: 'admin@shop.example' }, payload: any = h.payload) => {
    const res: Response = await root(h, path).handler({ user, payload, url: `http://localhost/api${path}`, headers: new Headers({ host: 'shop.example' }), i18n: { language: 'sl' }, json: async () => body ?? {} })
    return { status: res.status, body: await res.json() }
  }

  it('carrier status: ready or what is missing, test mode, and where an empty field gets its value — never a secret', async () => {
    const a = fakeCarrier('fake')
    const b = fakeCarrier('other')
    vi.stubEnv('OTHER_KEY', 'secret-from-env')
    const h = harness({ carriers: [a.carrier, b.carrier], settings: { enabledByDefault: ['fake'] }, global: { fake: {}, other: { enabled: true, mode: 'b' } } })
    expect((await ask(h, '/shipping/carrier-status', undefined, null)).status).toBe(403)
    const { body } = await ask(h, '/shipping/carrier-status')
    expect(body.carriers[0]).toMatchObject({ id: 'fake', enabled: true, configured: false, test: null, missing: [{ name: 'key', label: { sl: 'Ključ' } }], hints: { mode: { source: 'default', value: 'A' } } })
    expect(body.carriers[1]).toMatchObject({ id: 'other', enabled: true, configured: true, test: true, missing: [], hints: { key: { source: 'env' } } })
    expect(body.carriers[1].hints.key.value).toBeUndefined()
    expect(body.carriers[1].hints.mode).toBeUndefined()
    expect(JSON.stringify(body)).not.toContain('secret-from-env')
    vi.unstubAllEnvs()

    // A required field shows a star but is not a Payload `required` (the value may come from the environment).
    const tab = h.config.globals.at(-1).fields[1].tabs[1].fields
    expect(tab[0]).toMatchObject({ name: 'carrierTools', type: 'ui', admin: { components: { Field: { path: '@webnetsi/shipping-carriers/payload/client#CarrierTools', clientProps: { carrier: 'fake', carrierName: 'FAKE', fields: ['key', 'mode'] } } } } })
    expect(tab.find((f: any) => f.name === 'key')).toMatchObject({ label: { sl: 'Ključ *', en: 'Key *' } })
    expect(tab.find((f: any) => f.name === 'key').required).toBeUndefined()
    expect(tab.find((f: any) => f.name === 'mode').label).toEqual({ sl: 'Način', en: 'Mode' })
  })

  it('connection check: the form as it stands, an untouched secret keeps the saved one, failures come back as text', async () => {
    const check = vi.fn(async () => 'FAKE test server accepted the credentials')
    const f = fakeCarrier('fake', {}, { check })
    const secret = 'payload-secret-for-tests'
    const h = harness({ carriers: [f.carrier], global: { fake: { key: encryptSecret('saved-key', secret) } } })
    expect((await ask(h, '/shipping/carrier-check', { carrier: 'fake' }, null)).status).toBe(403)
    expect((await ask(h, '/shipping/carrier-check', { carrier: 'nope' })).body).toMatchObject({ ok: false })

    // Untouched mask → the saved (decrypted) key; a changed dropdown is taken from the form.
    expect((await ask(h, '/shipping/carrier-check', { carrier: 'fake', values: { key: SECRET_MASK, mode: 'b' } })).body).toEqual({ ok: true, test: true, message: 'FAKE test server accepted the credentials' })
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).toEqual({ mode: 'b', key: 'saved-key' })
    // A newly typed key is tried before it is saved.
    await ask(h, '/shipping/carrier-check', { carrier: 'fake', values: { key: 'typed-key' } })
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).toMatchObject({ key: 'typed-key' })
    // Emptied → nothing left to try.
    expect((await ask(h, '/shipping/carrier-check', { carrier: 'fake', values: { key: '' } })).body).toMatchObject({ ok: false, message: 'Manjkajo podatki: Ključ', missing: [{ name: 'key' }] })
    check.mockRejectedValueOnce(new Error('401 Unauthorized'))
    expect((await ask(h, '/shipping/carrier-check', { carrier: 'fake', values: {} })).body).toEqual({ ok: false, message: '401 Unauthorized' })
    expect(h.updates).toHaveLength(0)
  })

  it('test e-mail: sends the preview to one address, marked [TEST], without the Bcc', async () => {
    const f = fakeCarrier('fake')
    const h = harness({ carriers: [f.carrier], email: { brand: { name: 'Shop' }, bcc: 'archive@shop.example' }, global: { ...KEY, email: { from: 'Trgovina <info@shop.example>', primaryColor: '#0044cc' } } })
    expect((await ask(h, '/shipping/email-test', { to: 'x@y.si' }, null)).status).toBe(403)
    expect((await ask(h, '/shipping/email-test', { to: 'not an address' })).status).toBe(400)
    const r = await ask(h, '/shipping/email-test', { to: 'me@shop.example', email: { primaryColor: '#aa0000' }, locale: 'en' })
    expect(r.body).toEqual({ ok: true, sentTo: 'me@shop.example', from: 'Trgovina <info@shop.example>' })
    expect(h.sent).toHaveLength(1)
    expect(h.sent[0]).toMatchObject({ to: 'me@shop.example', from: 'Trgovina <info@shop.example>' })
    expect(h.sent[0].subject).toMatch(/^\[TEST\] /)
    expect(h.sent[0].html).toContain('#aa0000')
    expect(h.sent[0].bcc).toBeUndefined()
    // No address given → the signed-in user's own.
    expect((await ask(h, '/shipping/email-test', {})).body.sentTo).toBe('admin@shop.example')
    // The order is not touched, and a failing mail server is reported.
    expect(h.updates).toHaveLength(0)
    const down = await ask(h, '/shipping/email-test', { to: 'me@shop.example' }, undefined, { ...h.payload, sendEmail: async () => { throw new Error('SMTP down') } })
    expect(down).toMatchObject({ status: 502, body: { error: 'E-pošte ni bilo mogoče poslati: SMTP down' } })
    for (let i = 0; i < 4; i++) await ask(h, '/shipping/email-test', { to: 'me@shop.example' })
    expect((await ask(h, '/shipping/email-test', { to: 'me@shop.example' })).status).toBe(429)
  })

  it('logo from the media library and colour fields', async () => {
    const f = fakeCarrier('fake')
    const withMedia = () => ({ collections: [{ slug: 'orders', fields: [{ name: 'name', type: 'text' }] }, { slug: 'files', upload: true, fields: [] }, { slug: 'media', upload: true, fields: [] }] }) as any
    const cfg = shippingPlugin({ mapOrder, carriers: [f.carrier], email: { brand: { name: 'Shop' } } })(withMedia()) as any
    const emailTab = cfg.globals.at(-1).fields[1].tabs.at(-1).fields
    expect(emailTab.find((x: any) => x.name === 'logo')).toMatchObject({ type: 'upload', relationTo: 'media' })
    const colours = JSON.stringify(emailTab).match(/payload\/client#ColorField/g) ?? []
    expect(colours).toHaveLength(9)
    // Without an upload collection, or when switched off, there is no picker; a wrong name fails loudly.
    const none = shippingPlugin({ mapOrder, carriers: [f.carrier] })(baseConfig()) as any
    expect(JSON.stringify(none.globals.at(-1).fields)).not.toContain('"type":"upload"')
    const off = shippingPlugin({ mapOrder, carriers: [f.carrier], settings: { mediaCollection: false } })(withMedia()) as any
    expect(JSON.stringify(off.globals.at(-1).fields)).not.toContain('"type":"upload"')
    expect((shippingPlugin({ mapOrder, carriers: [f.carrier], settings: { mediaCollection: 'files' } })(withMedia()) as any).globals.at(-1).fields[1].tabs.at(-1).fields.find((x: any) => x.name === 'logo').relationTo).toBe('files')
    expect(() => shippingPlugin({ mapOrder, carriers: [f.carrier], settings: { mediaCollection: 'orders' } })(withMedia())).toThrow(/not an upload collection/)

    // The picked file becomes an absolute logo URL and wins over the typed one.
    const ep = cfg.endpoints.find((e: any) => e.path === '/shipping/email-preview')
    const payload = {
      secret: 's',
      config: { serverURL: 'https://shop.example' },
      collections: { orders: { config: cfg.collections[0] } },
      findGlobal: async () => ({ fake: { key: 'k' }, email: { logo: 5, logoUrl: 'https://old.example/typed.png' } }),
      find: async () => ({ docs: [] }),
      findByID: async ({ collection, id }: any) => (collection === 'media' && id === 5 ? { id: 5, url: '/api/media/file/logo.png' } : Promise.reject(new Error('not found'))),
    }
    const call = async (body: any) => (await (await ep.handler({ user: { id: 1 }, payload, url: 'http://x', headers: new Headers(), i18n: { language: 'sl' }, json: async () => body })).json()).html as string
    expect(await call({})).toContain('src="https://shop.example/api/media/file/logo.png"')
    // Removed in the form → back to the typed URL; a file that no longer exists changes nothing.
    expect(await call({ email: { logo: null } })).toContain('src="https://old.example/typed.png"')
    expect(await call({ email: { logo: 99 } })).toContain('src="https://old.example/typed.png"')
  })
})

describe('settings shared with the shop', () => {
  it('a carrier\u2019s own sender address may stay empty: the address on the general tab is used, and the screen says so', async () => {
    const f = fakeCarrier('fake')
    f.carrier.settings.push({ name: 'senderName', type: 'text', shared: 'name', env: 'FAKE_SENDER_NAME', required: true, label: { sl: 'Pošiljatelj — naziv', en: 'Sender — name' } }, { name: 'senderCity', type: 'text', shared: 'city', required: true, label: { sl: 'Pošiljatelj — kraj', en: 'Sender — city' } })
    f.carrier.isConfigured = (s: any) => Boolean(s.key && s.senderName && s.senderCity)
    const shop = { name: 'Trgovina d.o.o.', street: 'Testna ulica 5', postalCode: '1000', city: 'Ljubljana' }
    const status = async (h: any) => (await (await h.config.endpoints.find((e: any) => e.path === '/shipping/carrier-status').handler({ user: { id: 1 }, payload: h.payload, url: 'http://x', i18n: { language: 'sl' } })).json()).carriers[0]

    // Nothing on the carrier's tab, nothing on the general tab → the carrier is not ready.
    const bare = harness({ carriers: [f.carrier], global: KEY })
    expect(await status(bare)).toMatchObject({ configured: false, missing: [{ name: 'senderName' }, { name: 'senderCity' }] })
    expect((await bare.call('get', '/:id/shipping')).body.configured).toBe(false)

    // The shop's address fills both; the carrier works and the empty fields say where the value comes from.
    const h = harness({ carriers: [f.carrier], global: { ...KEY, general: { sender: shop } } })
    expect(await status(h)).toMatchObject({ configured: true, missing: [], hints: { senderName: { source: 'general', value: 'Trgovina d.o.o.' }, senderCity: { source: 'general', value: 'Ljubljana' } } })
    await h.call('get', '/:id/shipping')
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).toMatchObject({ senderName: 'Trgovina d.o.o.', senderCity: 'Ljubljana' })

    // "Use the address from the general tab" is on unless switched off: the shop's address then wins over the carrier's own.
    const both = harness({ carriers: [f.carrier], global: { fake: { key: 'k', senderCity: 'Kranj' }, general: { sender: shop } } })
    await both.call('get', '/:id/shipping')
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).toMatchObject({ senderName: 'Trgovina d.o.o.', senderCity: 'Ljubljana' })
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).not.toHaveProperty('useShopSender')
    // ... and with no address on the general tab, the carrier's own still works, and what is missing points at the general tab.
    const gap = harness({ carriers: [f.carrier], global: { fake: { key: 'k', senderCity: 'Kranj' } } })
    expect((await status(gap)).missing).toEqual([{ name: 'senderName', label: { sl: 'Splošno → Naslov pošiljatelja: naziv', en: 'General → Sender address: name' } }])
    // The connection check goes by the switch as it stands in the form.
    const check = async (values: any) => (await (await both.config.endpoints.find((e: any) => e.path === '/shipping/carrier-check').handler({ user: { id: 1 }, payload: both.payload, url: 'http://x', i18n: { language: 'sl' }, json: async () => ({ carrier: 'fake', values }) })).json())
    await check({ useShopSender: false })
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).toMatchObject({ senderCity: 'Kranj' })
    await check({})
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).toMatchObject({ senderCity: 'Ljubljana' })

    // Switched off: a value entered for the carrier itself wins; so does its environment variable.
    const own = harness({ carriers: [f.carrier], global: { fake: { key: 'k', senderCity: 'Kranj', useShopSender: false }, general: { sender: shop } } })
    vi.stubEnv('FAKE_SENDER_NAME', 'Iz okolja d.o.o.')
    await own.call('get', '/:id/shipping')
    expect(f.calls.filter((c) => c.method === 'connect').at(-1)!.args[0]).toMatchObject({ senderName: 'Iz okolja d.o.o.', senderCity: 'Kranj' })
    expect((await status(own)).hints.senderName).toEqual({ source: 'env', value: 'Iz okolja d.o.o.' })
    vi.unstubAllEnvs()

    // On the screen: a switch (on by default) in front of the carrier's sender fields, and the part that hides them while it is on.
    // No Payload condition on the fields: a condition would drop what was entered there.
    const tab = h.config.globals.at(-1).fields[1].tabs[1].fields
    const at = tab.findIndex((x: any) => x.name === 'useShopSender')
    expect(tab[at]).toMatchObject({ type: 'checkbox', defaultValue: true })
    expect(tab[at + 1]).toMatchObject({ type: 'ui', admin: { components: { Field: { path: '@webnetsi/shipping-carriers/payload/client#SharedSender', clientProps: { carrier: 'fake', toggle: 'useShopSender', hide: ['senderName', 'senderCity'] } } } } })
    expect(tab[at + 2].name).toBe('senderName')
    expect(tab.find((x: any) => x.name === 'senderCity').admin.condition).toBeUndefined()
    expect(tab.find((x: any) => x.name === 'senderCity').admin.description.sl).toContain('Prazno = vrednost z zavihka Splošno')
    expect(tab[0].admin.components.Field.clientProps.fields).toContain('useShopSender')
    // A carrier without a sender address of its own gets no switch.
    expect(harness({ carriers: [fakeCarrier('plain').carrier], global: KEY }).config.globals.at(-1).fields[1].tabs[1].fields.some((x: any) => x.name === 'useShopSender')).toBe(false)
    // The general tab explains every field of the shop's address and has the e-mail carriers ask for.
    const sender = h.config.globals.at(-1).fields[1].tabs[0].fields.find((x: any) => x.name === 'sender')
    const parts = sender.fields.flatMap((x: any) => x.fields ?? [x]).filter((x: any) => x.type === 'text')
    expect(parts.map((x: any) => x.name)).toEqual(['name', 'contact', 'street', 'postalCode', 'city', 'phone', 'email'])
    expect(parts.every((x: any) => x.admin?.description?.sl && x.admin?.description?.en)).toBe(true)
    expect(sender.admin.description.sl).toContain('Vpišete ga enkrat')
  })
})

describe('labels for several orders, kept labels, test label', () => {
  it('joins the labels of the selected orders into one PDF and keeps a copy of every label', async () => {
    const label = vi.fn(async () => a6())
    const f = fakeCarrier('fake', {}, { label })
    const h = harness({ carriers: [f.carrier], global: KEY })
    h.db.set(8, { id: 8, name: 'Maja Kovač', email: 'maja@example.com' })
    h.db.set(9, { id: 9, name: 'Brez pošiljke' })
    const byId = async ({ id }: any) => structuredClone(h.db.get(Number(id)) ?? (() => { throw new Error('not found') })())
    h.payload.findByID = byId as any
    await h.call('post', '/:id/shipping', formBody)
    h.db.set(8, { ...h.db.get(8), trackingNumber: 'TN8', shipping: { carrier: 'fake', status: 'ok', ref: 'REF-8', trackingNumbers: 'TN8' } })

    expect((await h.call('get', '/shipping/labels')).status).toBe(400)
    const out = await h.call('get', '/shipping/labels', undefined, '?ids=7,8,9,7&format=a6')
    expect(out.res.headers.get('X-Labels-Printed')).toBe('2')
    expect(out.res.headers.get('X-Labels-Skipped')).toBe('9')
    expect((await PDFDocument.load(out.body)).getPageCount()).toBe(2)
    // Four A6 labels per A4 sheet, across orders.
    expect((await PDFDocument.load((await h.call('get', '/shipping/labels', undefined, '?ids=7,8&format=a4')).body)).getPageCount()).toBe(1)
    // Each label was fetched from the carrier once; the second print came from the kept copies.
    expect(label).toHaveBeenCalledTimes(2)
    expect([...h.store.items.keys()].sort()).toEqual(['fake-TN1', 'fake-TN8'])
    expect(h.db.get(8).shipping.labelPrintedAt).toBeTruthy()
    // The single-order print uses the kept copy too.
    await h.call('get', '/:id/shipping/label')
    expect(label).toHaveBeenCalledTimes(2)

    // archiveLabels: false → only once-only carriers are stored.
    const off = harness({ carriers: [fakeCarrier('fake').carrier], global: KEY, archiveLabels: false })
    await off.call('post', '/:id/shipping', formBody)
    await off.call('get', '/:id/shipping/label')
    expect(off.store.items.size).toBe(0)
    expect((await harness({ carriers: [f.carrier], global: KEY, user: null }).call('get', '/shipping/labels', undefined, '?ids=7')).status).toBe(403)
  })

  it('test label: a sample in the asked format and margin, without a shipment', async () => {
    const h = harness({ carriers: [fakeCarrier('fake').carrier], global: { ...KEY, general: { labelFormat: 'a6' } } })
    const a6pdf = await h.call('get', '/shipping/test-label')
    const size = (await PDFDocument.load(a6pdf.body)).getPage(0).getSize()
    expect([Math.round(size.width), Math.round(size.height)]).toEqual([298, 420])
    expect(Math.round((await PDFDocument.load((await h.call('get', '/shipping/test-label', undefined, '?format=a4&margin=5')).body)).getPage(0).getSize().width)).toBe(595)
    expect(h.updates).toHaveLength(0)
    const tab = h.config.globals.at(-1).fields[1].tabs[0].fields
    expect(tab.find((x: any) => x.name === 'labelHelp')).toMatchObject({ type: 'ui', admin: { components: { Field: { path: '@webnetsi/shipping-carriers/payload/client#LabelHelp', clientProps: { collection: 'orders' } } } } })
    // The bulk tool sits above the order list (and can be switched off).
    expect(h.orders.admin.components.beforeListTable).toEqual([{ path: '@webnetsi/shipping-carriers/payload/client#BulkShipping', clientProps: { collection: 'orders' } }])
    expect(harness({ carriers: [fakeCarrier('fake').carrier], bulk: false }).orders.admin).toBeUndefined()
  })
})

describe('delivery status', () => {
  const shippedOrder = { trackingNumber: 'TN1', shipping: { carrier: 'fake', status: 'ok', ref: 'REF-1', trackingNumbers: 'TN1', submittedAt: new Date().toISOString() } }

  it('refreshes one order, stores state and text, and tells the project when it changes', async () => {
    const track = vi.fn(async () => ({ state: 'out_for_delivery' as const, text: 'V dostavi — Ljubljana', code: '4' }))
    const onDeliveryStatus = vi.fn(({ status }: any) => (status.state === 'delivered' ? { status: 'delivered' } : undefined))
    const f = fakeCarrier('fake', { status: true }, { track })
    const h = harness({ carriers: [f.carrier], global: KEY, hooks: { onDeliveryStatus } })
    expect((await h.call('post', '/:id/shipping/status')).status).toBe(404)
    h.db.set(7, { ...h.db.get(7), ...structuredClone(shippedOrder) })
    expect((await h.call('post', '/:id/shipping/status')).body).toEqual({ ok: true, state: 'out_for_delivery', text: 'V dostavi — Ljubljana', at: null, changed: true })
    expect(track).toHaveBeenCalledWith({ ref: 'REF-1', trackingNumbers: ['TN1'] })
    expect(h.db.get(7).shipping).toMatchObject({ deliveryState: 'out_for_delivery', deliveryStatus: 'V dostavi — Ljubljana' })
    expect(h.db.get(7).shipping.deliveredAt).toBeUndefined()
    expect(onDeliveryStatus).toHaveBeenCalledWith(expect.objectContaining({ previous: { state: 'unknown', text: '' } }))
    // Same answer again → not a change, the hook stays quiet.
    expect((await h.call('post', '/:id/shipping/status')).body.changed).toBe(false)
    expect(onDeliveryStatus).toHaveBeenCalledTimes(1)
    // Delivered: the time is kept and what the hook returns is saved with it.
    track.mockResolvedValueOnce({ state: 'delivered', text: 'Dostavljeno', at: '2026-12-18T09:30:00.000Z' } as any)
    await h.call('post', '/:id/shipping/status')
    expect(h.db.get(7)).toMatchObject({ status: 'delivered', shipping: { deliveryState: 'delivered', deliveredAt: '2026-12-18T09:30:00.000Z' } })

    // A carrier with only the older text lookup still works; one with none says so.
    const old = fakeCarrier('fake', { status: true }, { status: async () => 'HUB_SCAN' })
    const h2 = harness({ carriers: [old.carrier], global: KEY })
    h2.db.set(7, { ...h2.db.get(7), ...structuredClone(shippedOrder) })
    expect((await h2.call('post', '/:id/shipping/status')).body).toMatchObject({ state: 'unknown', text: 'HUB_SCAN' })
    const none = harness({ carriers: [fakeCarrier('fake').carrier], global: KEY })
    none.db.set(7, { ...none.db.get(7), ...structuredClone(shippedOrder) })
    expect(await none.call('post', '/:id/shipping/status')).toMatchObject({ status: 400, body: { error: 'Ta prevoznik ne omogoča preverjanja stanja dostave.' } })
  })

  it('sync for a cron job: needs the secret or a signed-in member of staff, checks open shipments, survives a failing one', async () => {
    const track = vi.fn(async ({ trackingNumbers }: any) => {
      if (trackingNumbers[0] === 'BAD') throw new ShippingError('carrier down')
      return { state: 'delivered' as const, text: 'Dostavljeno' }
    })
    const f = fakeCarrier('fake', { status: true }, { track })
    const h = harness({ carriers: [f.carrier], global: KEY, statusSync: { secret: 'cron-secret-123', batch: 10 } })
    h.db.set(7, { ...h.db.get(7), ...structuredClone(shippedOrder) })
    h.db.set(8, { id: 8, trackingNumber: 'BAD', shipping: { carrier: 'fake', status: 'ok', ref: 'R8', trackingNumbers: 'BAD' } })
    h.db.set(9, { id: 9, trackingNumber: 'X', shipping: { carrier: 'gone', status: 'ok', ref: 'R9', trackingNumbers: 'X' } })
    const wheres: any[] = []
    h.payload.find = (async (args: any) => (wheres.push(args), { docs: [...h.db.values()].map((d) => structuredClone(d)) })) as any
    const ep = h.orders.endpoints.find((e: any) => e.path === '/shipping/status-sync')
    const run = async (auth?: string, user: any = null) => {
      const res: Response = await ep.handler({ user, payload: h.payload, routeParams: {}, url: 'http://localhost/api/orders/shipping/status-sync', headers: new Headers(auth ? { authorization: auth } : {}), i18n: { language: 'sl' }, json: async () => ({}) })
      return { status: res.status, body: await res.json() }
    }
    expect((await run()).status).toBe(403)
    expect((await run('Bearer wrong-secret-123')).status).toBe(403)
    const done = await run('Bearer cron-secret-123')
    expect(done.body).toMatchObject({ ok: true, checked: 1, changed: 1, delivered: 1, skipped: 1, failed: 1 })
    expect(done.body.errors[0]).toContain('#8: carrier down')
    expect(h.db.get(7).shipping.deliveryState).toBe('delivered')
    // The failing one is moved to the back of the queue, not left to block it.
    expect(h.db.get(8).shipping.deliveryCheckedAt).toBeTruthy()
    // Only open, recent shipments are asked for, least recently checked first.
    expect(wheres[0]).toMatchObject({ limit: 10, sort: 'shipping.deliveryCheckedAt' })
    expect(JSON.stringify(wheres[0].where)).toContain('"not_in":["delivered","returned","cancelled"]')
    // Signed-in staff may run it by hand; without a secret configured the Bearer route is closed.
    expect((await run(undefined, { id: 1 })).status).toBe(200)
    const open = harness({ carriers: [f.carrier], global: KEY })
    const openEp = open.orders.endpoints.find((e: any) => e.path === '/shipping/status-sync')
    const r: Response = await openEp.handler({ user: null, payload: open.payload, routeParams: {}, url: 'http://x', headers: new Headers({ authorization: 'Bearer ' }), i18n: { language: 'sl' }, json: async () => ({}) })
    expect(r.status).toBe(403)
  })
})

describe('returns', () => {
  it('creates a return with the shipping carrier, keeps the label, e-mails it to the customer', async () => {
    const label = await a6()
    const createReturn = vi.fn(async (r: any) => (r.kind === 'label' ? { kind: 'label' as const, trackingNumber: 'RET1', trackingUrl: 'https://t/RET1', ref: 'R-1', label } : { kind: 'pickup' as const, trackingNumber: '', ref: 'COL-1', note: 'Številko dodeli prevoznik.' }))
    const afterReturn = vi.fn()
    const f = fakeCarrier('fake', { returns: { label: true, pickup: true } }, { createReturn })
    const sender = { name: 'Trgovina d.o.o.', street: 'Testna ulica 5', postalCode: '1000', city: 'Ljubljana', phone: '01 234 56 78' }
    const h = harness({ carriers: [f.carrier], email: { brand: { name: 'Shop' }, locale: () => 'hr' }, hooks: { afterReturn }, global: { ...KEY, general: { sender }, email: { from: 'Trgovina <info@shop.example>', bcc: 'arhiv@shop.example' } } })
    h.db.set(7, { ...h.db.get(7), trackingNumber: 'TN1', shipping: { carrier: 'fake', status: 'ok', ref: 'REF-1', trackingNumbers: 'TN1', weightGrams: 2400 } })
    expect((await h.call('get', '/:id/shipping')).body).toMatchObject({ canReturn: true, hasShopAddress: true, canMailReturn: true })
    expect((await h.call('get', '/:id/shipping/return/label')).status).toBe(404)

    const made = await h.call('post', '/:id/shipping/return', { kind: 'label' })
    expect(made.body).toMatchObject({ ok: true, kind: 'label', trackingNumber: 'RET1', hasLabel: true })
    expect(createReturn.mock.calls[0][0]).toMatchObject({ kind: 'label', weightGrams: 2400, originalTrackingNumber: 'TN1', from: { name: 'Janez Novak', street: 'Prešernova ulica 12', postalCode: '4000', city: 'Kranj', country: 'SI', phone: '041111222' }, to: { name: 'Trgovina d.o.o.', street: 'Testna ulica 5' } })
    expect(h.db.get(7).shipping).toMatchObject({ returnCarrier: 'fake', returnKind: 'label', returnNumber: 'RET1', returnRef: 'R-1', trackingNumbers: 'TN1' })
    expect(afterReturn).toHaveBeenCalledTimes(1)
    const pdfOut = await h.call('get', '/:id/shipping/return/label', undefined, '?format=a6')
    expect(pdfOut.body.equals(label)).toBe(true)
    expect(pdfOut.res.headers.get('Content-Disposition')).toContain('vracilo-RET1-a6.pdf')
    // One return per order.
    expect((await h.call('post', '/:id/shipping/return', { kind: 'pickup' })).status).toBe(409)

    const mail = await h.call('post', '/:id/shipping/return/send')
    expect(mail.body).toEqual({ ok: true, sentTo: 'janez@example.com' })
    expect(h.sent[0]).toMatchObject({ to: 'janez@example.com', from: 'Trgovina <info@shop.example>', subject: 'Naljepnica za povrat – narudžba #7' })
    expect(h.sent[0].text).toContain('RET1')
    expect(h.sent[0].attachments[0]).toMatchObject({ filename: 'naljepnica-za-povrat-RET1.pdf', contentType: 'application/pdf' })
    expect(h.sent[0].bcc).toBeUndefined()
    expect(h.db.get(7).shipping.returnEmailSentAt).toBeTruthy()
  })

  it('a collection has no label; unsupported kinds, carriers without returns and validation problems are refused in words', async () => {
    const createReturn = vi.fn(async () => ({ kind: 'pickup' as const, trackingNumber: '', ref: 'COL-1' }))
    const f = fakeCarrier('fake', { returns: { pickup: true } }, { createReturn })
    const h = harness({ carriers: [f.carrier], global: KEY })
    h.db.set(7, { ...h.db.get(7), trackingNumber: 'TN1', shipping: { carrier: 'fake', status: 'ok', ref: 'REF-1', trackingNumbers: 'TN1' } })
    expect(await h.call('post', '/:id/shipping/return', { kind: 'label' })).toMatchObject({ status: 400, body: { error: 'Ta prevoznik ne omogoča te vrste vračila.' } })
    expect((await h.call('post', '/:id/shipping/return', { kind: 'pickup', pickupDate: '2026-12-21' })).body).toMatchObject({ ok: true, kind: 'pickup', trackingNumber: '', ref: 'COL-1', hasLabel: false })
    expect((createReturn.mock.calls[0] as any)[0]).toMatchObject({ kind: 'pickup', pickupDate: '2026-12-21', weightGrams: 2400 })
    expect((await h.call('get', '/:id/shipping/return/label')).status).toBe(404)
    expect((await h.call('post', '/:id/shipping/return/send')).status).toBe(404)

    const none = harness({ carriers: [fakeCarrier('fake').carrier], global: KEY })
    expect(await none.call('post', '/:id/shipping/return', { kind: 'label', carrier: 'fake' })).toMatchObject({ status: 400, body: { error: 'Ta prevoznik ne omogoča vračil prek svojega servisa.' } })
    const picky = fakeCarrier('fake', { returns: { label: true } }, { createReturn: async () => { throw new ShippingValidationError(['Manjka telefon kupca.'], 'fake') } })
    expect(await harness({ carriers: [picky.carrier], global: KEY }).call('post', '/:id/shipping/return', { kind: 'label', carrier: 'fake' })).toMatchObject({ status: 400, body: { error: 'Manjka telefon kupca.' } })
    // Switched off → the endpoints are not there.
    expect(harness({ carriers: [f.carrier], returns: false }).orders.endpoints.some((e: any) => e.path.includes('/return'))).toBe(false)
  })
})
