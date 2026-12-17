import type { Endpoint, PayloadRequest } from 'payload'
import {
  buildTrackingEmail,
  convertLabel,
  labelFormat,
  ShippingError,
  ShippingValidationError,
  type CarrierShipment,
  type Locale,
  type ShipmentHandle,
  type ShipmentRequest,
} from '../index'
import { localeOf, msg } from './messages'
import { moreEndpoints } from './more'
import { brandFromSettings, generalSettings, loadSettings, mailHeaders, resolveCarriers, type ResolvedCarrier } from './settings'
import type { Doc, ResolvedOptions, TrackingEmailContext } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Endpoints the plugin adds to the orders collection (under /api/<collection>):
 *
 *   GET  /:id/shipping                 state of the shipment + carriers and form defaults
 *   POST /:id/shipping                 create the shipment with the chosen carrier
 *   POST /:id/shipping/refresh         ask again when the carrier was still processing
 *   GET  /:id/shipping/label           the label PDF (?format=a5 | a6 | a4)
 *   POST /:id/shipping/cancel          cancel / storno
 *   POST /:id/shipping/send-tracking   e-mail the tracking number (with `email` or `sendTracking`)
 *   GET  /:id/shipping/email-preview   the tracking e-mail as an HTML page (with `email`; ?locale=xx)
 *   GET  /shipping/manifest            daily handover list (?carrier=…&date=YYYY-MM-DD)
 *   POST /shipping/pickup              order a courier pickup ({ carrier, date, from, to, parcels, note })
 *   GET  /shipping/pickup-points       parcel shops / lockers (?carrier=…)
 */

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

export const fail = (message: string, status = 400) => json({ error: message }, status)

export const pdf = (buf: Buffer, name: string) =>
  new Response(new Uint8Array(buf), {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name}"`, 'Cache-Control': 'no-store' },
  })

export async function readBody(req: PayloadRequest): Promise<Doc> {
  try {
    return (await (req as any).json?.()) ?? {}
  } catch {
    return {}
  }
}

const idOf = (req: PayloadRequest) => (req.routeParams as any)?.id as string | number | undefined
export const param = (req: PayloadRequest, name: string) => new URL(req.url || 'http://x').searchParams.get(name)

/** The orders collection's own `update` access, as a yes/no for this user (and order). */
export async function collectionAllows(collection: string, req: PayloadRequest, id?: string | number): Promise<boolean> {
  if (!req.user) return false
  const update = (req.payload.collections as any)?.[collection]?.config?.access?.update
  if (typeof update !== 'function') return true
  const result = await update({ req, id })
  if (result === true) return true
  if (!result || typeof result !== 'object' || id == null) return false
  // A query constraint: allowed only if this order matches it.
  const found = await req.payload.find({
    collection: collection as any,
    where: { and: [{ id: { equals: id } }, result] } as any,
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return found.docs.length > 0
}

/** Reads a stored shipment group, including the field names the older Pošta-only package used. */
export const stored = (g: Doc | null | undefined) => {
  const s = g ?? {}
  const numbers = String(s.trackingNumbers ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  return {
    raw: s,
    carrier: (s.carrier as string) || (s.guid ? 'posta' : ''),
    ref: String(s.ref ?? s.guid ?? ''),
    status: String(s.status ?? ''),
    numbers,
  }
}

/** What the tracking e-mail is built from, for an order (or, in a preview, with sample values where the order has none). */
export async function trackingEmailContext(o: ResolvedOptions, req: PayloadRequest, order: Doc, saved: Doc, preview: boolean, localeOverride?: string | null): Promise<TrackingEmailContext> {
  const F = o.fields
  const e = o.email ?? {}
  const s = stored(order[F.group])
  const carrier = o.carriers.find((c) => c.id === s.carrier) ?? (preview ? o.carriers[0] : undefined)
  const number = String(order[F.trackingNumber] || '') || (preview ? 'CE123456789SI' : '')
  const locale = String(localeOverride || e.locale?.({ order, req }) || order.locale || 'sl')
  const base = typeof e.brand === 'function' ? await e.brand({ order, req, locale }) : e.brand
  return {
    order,
    req,
    carrier,
    carrierName: carrier?.name ?? '',
    trackingNumber: number,
    trackingUrl: String(order[F.trackingUrl] || ''),
    locale,
    brand: brandFromSettings(await withLogoFromLibrary(o, req, saved, base), base),
    codAmount: Number(order[F.group]?.codAmount) || 0,
    orderNumber: e.orderNumber ? e.orderNumber({ order }) : order.id,
    preview,
  }
}

/**
 * A logo picked from the media library (E-pošta tab) becomes the logo URL, made absolute so
 * mail apps can load it. It wins over the URL typed below it; a missing file changes nothing.
 */
async function withLogoFromLibrary(o: ResolvedOptions, req: PayloadRequest, saved: Doc, base?: { url?: string }): Promise<Doc> {
  const picked = saved?.email?.logo
  const collection = o.settings?.mediaCollection
  if (!picked || !collection) return saved
  try {
    const doc: Doc = typeof picked === 'object' ? picked : await req.payload.findByID({ collection: collection as any, id: picked, depth: 0, overrideAccess: true })
    let url = String(doc?.url ?? '')
    if (!url) return saved
    if (!/^https?:\/\//i.test(url)) {
      const host = (req.headers as any)?.get?.('host')
      const origin = String((req.payload as any)?.config?.serverURL || saved.email?.siteUrl || base?.url || (host ? `${(req.headers as any).get('x-forwarded-proto') || 'https'}://${host}` : '')).replace(/\/+$/, '')
      if (!origin) return saved
      url = `${origin}${url.startsWith('/') ? '' : '/'}${url}`
    }
    return { ...saved, email: { ...saved.email, logoUrl: url } }
  } catch {
    return saved
  }
}

/** The shop's own template when it has one (`email.render`), else the built-in one. */
export async function renderTrackingEmail(o: ResolvedOptions, ctx: TrackingEmailContext): Promise<{ subject: string; html: string; text?: string }> {
  return o.email?.render
    ? await o.email.render(ctx)
    : buildTrackingEmail({
        brand: ctx.brand,
        carrier: ctx.carrierName || '—',
        trackingNumber: ctx.trackingNumber,
        trackingUrl: ctx.trackingUrl,
        orderNumber: ctx.orderNumber,
        locale: ctx.locale,
        codAmount: ctx.codAmount,
        texts: o.email?.texts,
      })
}

/** The sender Payload's e-mail adapter uses when a message names none. */
function defaultSender(req: PayloadRequest): string | null {
  const e = (req.payload as any)?.email
  const address = e?.defaultFromAddress
  if (!address) return null
  return e.defaultFromName ? `${e.defaultFromName} <${address}>` : String(address)
}

/** Fields of the E-pošta tab the preview may take from the unsaved form. */
const EMAIL_FORM_FIELDS = ['brandName', 'siteUrl', 'logo', 'logoUrl', 'logoWidth', 'supportEmail', 'fontFamily', 'primaryColor', 'onPrimaryColor', 'headerColor', 'onHeaderColor', 'textColor', 'mutedColor', 'backgroundColor', 'cardColor', 'borderColor', 'radius', 'footer', 'from', 'replyTo', 'bcc']

/**
 * POST /api/shipping/email-preview — the tracking e-mail as it would be sent,
 * for the preview on the settings screen. Body: `{ email?: {…}, locale? }`,
 * where `email` holds the E-pošta tab as it stands in the form (unsaved values
 * included). Rendered through the same code as a real send, with the newest
 * order as sample data (made-up values when there is none). Staff only.
 */
/** The tracking e-mail as it would go out now, from the E-pošta tab as it stands in the form, with the newest order as sample data. */
async function previewMail(o: ResolvedOptions, req: PayloadRequest, body: Doc) {
  const form = body.email && typeof body.email === 'object' ? (body.email as Doc) : {}
  const saved = await loadSettings(o, req)
  const email: Doc = { ...(saved.email ?? {}) }
  for (const k of EMAIL_FORM_FIELDS) if (k in form) email[k] = typeof form[k] === 'string' ? form[k].slice(0, 2000) : typeof form[k] === 'number' ? form[k] : null
  const merged = { ...saved, email }

  const F = o.fields
  let order: Doc | null = null
  try {
    const newest = (where?: Doc) => req.payload.find({ collection: o.collection as any, limit: 1, depth: 0, sort: '-createdAt', overrideAccess: false, req, ...(where ? { where: where as any } : {}) })
    order = (await newest({ and: [{ [F.trackingNumber]: { exists: true } }, { [F.trackingNumber]: { not_equals: '' } }] })).docs[0] ?? (await newest()).docs[0] ?? null
  } catch {
    order = null
  }
  const sample = !order
  if (!order) order = { id: 1024, email: 'kupec@example.com', locale: o.locale }

  const wanted = typeof body.locale === 'string' && /^[a-z]{2}$/i.test(body.locale) ? body.locale.toLowerCase() : null
  const ctx = await trackingEmailContext(o, req, order, merged, true, wanted)
  if (!ctx.trackingUrl) {
    // A link for the button, so the preview shows it: the carrier's own when it can be built, else a placeholder.
    try {
      const rc = (await resolveCarriers(o, req, saved)).find((c) => c.client && c.carrier.id === ctx.carrier?.id)
      ctx.trackingUrl = rc?.client?.trackingUrl(ctx.trackingNumber) || ''
    } catch {
      /* fall through to the placeholder */
    }
    if (!ctx.trackingUrl) ctx.trackingUrl = 'https://example.com/sledenje'
  }
  const mail = await renderTrackingEmail(o, ctx)
  return { saved, merged, order, sample, wanted, ctx, mail }
}

export function emailPreviewEndpoint(o: ResolvedOptions, staff: (args: { req: PayloadRequest }) => boolean | Promise<boolean>): Endpoint {
  return {
    path: '/shipping/email-preview',
    method: 'post',
    handler: async (req) => {
      const l = localeOf(req, o.locale)
      if (!req.user || !(await staff({ req }))) return fail(msg(l, 'forbidden'), 403)
      try {
        const { saved, merged, order, sample, wanted, ctx, mail } = await previewMail(o, req, await readBody(req))
        const headers = mailHeaders(merged, o.email)
        // What an empty field falls back to, so the screen can show it: the brand from code, the template's own defaults, the site-wide sender.
        const own = Boolean(o.email?.render)
        const code = (await trackingEmailContext(o, req, order, { ...saved, email: {} }, true, wanted)).brand
        const cc = code.colors ?? {}
        const defaults: Record<string, { value: string; source: 'code' | 'default' | 'site' | 'template' }> = {}
        const put = (field: string, fromCode: unknown, fallback?: unknown) => {
          const v = fromCode === undefined || fromCode === null || fromCode === '' ? undefined : Array.isArray(fromCode) ? fromCode.join(' · ') : String(fromCode)
          if (v !== undefined) defaults[field] = { value: v.slice(0, 200), source: 'code' }
          else if (own) defaults[field] = { value: '', source: 'template' }
          else if (fallback !== undefined && fallback !== '') defaults[field] = { value: String(fallback), source: 'default' }
        }
        put('brandName', code.name)
        put('siteUrl', code.url)
        put('logoUrl', code.logoUrl)
        put('logoWidth', code.logoWidth, 160)
        put('supportEmail', code.supportEmail)
        put('fontFamily', code.fontFamily, 'sistemska / system')
        put('primaryColor', cc.primary, '#111827')
        put('onPrimaryColor', cc.onPrimary, '#ffffff')
        put('textColor', cc.text, '#1f2937')
        put('mutedColor', cc.muted, '#6b7280')
        put('backgroundColor', cc.background, '#f3f4f6')
        put('cardColor', cc.card, '#ffffff')
        put('borderColor', cc.border, '#e5e7eb')
        put('headerColor', cc.header, cc.card ?? '#ffffff')
        put('onHeaderColor', cc.onHeader, cc.text ?? '#1f2937')
        put('radius', code.radius, 8)
        put('footer', code.footer)
        const sender = (field: string, fromCode: unknown, site?: string | null) => {
          const v = Array.isArray(fromCode) ? fromCode.join(', ') : fromCode ? String(fromCode) : ''
          if (v) defaults[field] = { value: v, source: 'code' }
          else if (site) defaults[field] = { value: site, source: 'site' }
          else delete defaults[field]
        }
        sender('from', o.email?.from, defaultSender(req))
        sender('replyTo', o.email?.replyTo)
        sender('bcc', o.email?.bcc)
        return json({
          subject: mail.subject,
          html: mail.html,
          locale: ctx.locale,
          // What the customer will see as the sender: the field, the code, else the site-wide default of Payload's e-mail adapter.
          from: (headers as Doc).from ?? defaultSender(req),
          replyTo: (headers as Doc).replyTo ?? null,
          // With the shop's own template the look fields only matter if that template reads them.
          customTemplate: Boolean(o.email?.render),
          defaults,
          sample,
          orderNumber: sample ? null : ctx.orderNumber,
        })
      } catch (err) {
        return fail((err as Error)?.message ?? String(err), 500)
      }
    },
  }
}

/**
 * POST /api/shipping/email-test — sends the previewed e-mail to one address, so the mail server
 * and the sender can be checked from the settings screen. Body: `{ email?, locale?, to? }`
 * (`to` defaults to the signed-in user's own address). Marked [TEST] in the subject; no Bcc. Staff only.
 */
export function emailTestEndpoint(o: ResolvedOptions, staff: (args: { req: PayloadRequest }) => boolean | Promise<boolean>): Endpoint {
  const sentAt = new Map<string, number[]>()
  return {
    path: '/shipping/email-test',
    method: 'post',
    handler: async (req) => {
      const l = localeOf(req, o.locale)
      const sl = l === 'sl'
      if (!req.user || !(await staff({ req }))) return fail(msg(l, 'forbidden'), 403)
      const body = await readBody(req)
      const to = String(body.to || (req.user as Doc).email || '').trim()
      if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to) || to.length > 200) return fail(sl ? 'Vpišite veljaven e-naslov.' : 'Enter a valid e-mail address.')
      // At most 5 a minute per user: this sends real mail.
      const key = String((req.user as Doc).id)
      const recent = (sentAt.get(key) ?? []).filter((t) => Date.now() - t < 60_000)
      if (recent.length >= 5) return fail(sl ? 'Preveč testnih sporočil. Počakajte minuto.' : 'Too many test messages. Wait a minute.', 429)
      sentAt.set(key, [...recent, Date.now()])
      try {
        const { merged, mail } = await previewMail(o, req, body)
        const { bcc: _bcc, ...headers } = mailHeaders(merged, o.email) as Doc
        await req.payload.sendEmail({ to, subject: `[TEST] ${mail.subject}`, html: mail.html, ...(mail.text ? { text: mail.text } : {}), ...headers })
        return json({ ok: true, sentTo: to, from: headers.from ?? defaultSender(req) })
      } catch (err) {
        return fail(msg(l, 'mailFailed', (err as Error)?.message ?? String(err)), 502)
      }
    },
  }
}

export function createEndpoints(o: ResolvedOptions): Endpoint[] {
  const F = o.fields

  const loadOrder = async (req: PayloadRequest): Promise<Doc | null> => {
    const id = idOf(req)
    if (!id) return null
    try {
      return (await req.payload.findByID({ collection: o.collection as any, id, depth: 0, overrideAccess: true, req })) as Doc
    } catch {
      return null
    }
  }

  const save = async (req: PayloadRequest, id: number | string, data: Doc): Promise<Doc> =>
    (await req.payload.update({ collection: o.collection as any, id, data: data as any, depth: 0, overrideAccess: true, context: o.updateContext, req })) as Doc

  const carrierMessage = (l: Locale, err: unknown) =>
    err instanceof ShippingError ? err.message : msg(l, 'connection', (err as Error)?.message ?? String(err))

  /** Guard, locale, saved settings and connected carriers in one go. `stop` means "answer with this". */
  const begin = async (req: PayloadRequest) => {
    const l = localeOf(req, o.locale)
    const ok = o.access ? Boolean(await o.access({ req, id: idOf(req) })) : await collectionAllows(o.collection, req, idOf(req))
    if (!ok) return { stop: fail(msg(l, 'forbidden'), 403) }
    const saved = await loadSettings(o, req)
    const carriers = await resolveCarriers(o, req, saved)
    const usable = carriers.filter((c) => c.client)
    const pick = (id: unknown): (ResolvedCarrier & { client: NonNullable<ResolvedCarrier['client']> }) | null =>
      (usable.find((c) => c.carrier.id === String(id ?? '')) as any) ?? null
    return { l, saved, carriers, usable, pick, general: generalSettings(saved) }
  }

  const handleOf = (order: Doc): ShipmentHandle => {
    const s = stored(order[F.group])
    const numbers = s.numbers.length ? s.numbers : order[F.trackingNumber] ? [String(order[F.trackingNumber])] : []
    return { ref: s.ref, trackingNumbers: numbers }
  }
  const labelKey = (carrierId: string, h: ShipmentHandle) => `${carrierId}-${h.trackingNumbers.join('_') || h.ref}`

  /** Order fields to save for a created / pending / refused shipment. */
  const patchFor = (order: Doc, r: CarrierShipment): Doc => {
    const g = { ...(order[F.group] ?? {}) }
    if (r.processNumber != null) g.processNumber = o.numericProcessNumber ? Number(r.processNumber) || null : String(r.processNumber)
    if (r.ref) g.ref = r.ref
    if (r.state === 'ok') {
      return {
        [F.trackingNumber]: r.trackingNumber,
        [F.trackingUrl]: r.trackingUrl ?? '',
        [F.group]: { ...g, status: 'ok', error: '', trackingNumbers: r.parcels.map((p) => p.trackingNumber).join(',') },
      }
    }
    if (r.state === 'processing') return { [F.group]: { ...g, status: 'processing' } }
    return { [F.group]: { ...g, status: 'error', error: r.error ?? '' } }
  }

  /** Save the outcome (and the label, when the carrier needs that) and turn it into the HTTP answer the panel expects. */
  const settle = async (req: PayloadRequest, l: Locale, rc: ResolvedCarrier, order: Doc, r: CarrierShipment, request?: ShipmentRequest) => {
    const client = rc.client!
    let data = patchFor(order, r)
    let warning = ''
    if (r.state === 'ok') {
      if (r.label || rc.carrier.capabilities.storeLabel) {
        const h = { ref: r.ref, trackingNumbers: r.parcels.map((p) => p.trackingNumber) }
        try {
          await o.labelStore.save(labelKey(rc.carrier.id, h), r.label ?? (await client.label(h)))
        } catch (err) {
          warning = msg(l, 'labelNotStored', (err as Error)?.message ?? String(err))
        }
      }
      const extra = await o.hooks?.afterCreate?.({ order, req, carrier: rc.carrier, client, request, shipment: r })
      if (extra && typeof extra === 'object') data = { ...data, ...extra }
    }
    const updated = await save(req, order.id, data)
    if (r.state === 'ok') return json({ ok: true, trackingNumber: updated[F.trackingNumber], ...(warning ? { warning } : {}) })
    if (r.state === 'processing') return json({ pending: true }, 202)
    return fail(updated[F.group]?.error || msg(l, 'refused'), 422)
  }

  const endpoints: Endpoint[] = [
    {
      path: '/:id/shipping',
      method: 'get',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, usable, general } = b
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        const problems = b.carriers.map((c) => c.problem).filter(Boolean)

        const s = stored(order[F.group])
        const state = {
          id: order.id,
          trackingNumber: order[F.trackingNumber] ?? '',
          trackingUrl: order[F.trackingUrl] ?? '',
          trackingEmailSentAt: order[F.trackingEmailSentAt] ?? null,
          shipping: order[F.group] ? { ...order[F.group], carrier: s.carrier, ref: s.ref } : null,
        }
        const canSendTracking = Boolean(o.sendTracking || o.email)
        const canPreviewEmail = Boolean(o.email && !o.sendTracking)
        const names = Object.fromEntries(o.carriers.map((c) => [c.id, c.name]))
        if (!usable.length) return json({ configured: false, state, carriers: [], carrierNames: names, canSendTracking, canPreviewEmail, hasSettings: Boolean(o.settings), problems })

        const m = await o.mapOrder({ order, req })
        // What the customer chose at checkout preselects the carrier, the pickup point and a matching service.
        const chosen: Doc | null = o.checkout && order[F.delivery]?.carrier ? order[F.delivery] : null
        if (chosen) {
          m.carrier ??= chosen.carrier
          if (chosen.type === 'pickup' && chosen.pickupPointId) m.pickupPointId ??= chosen.pickupPointId
        }
        const pickupService = (carrierId: string, services: { id: string; pickupPoint?: boolean }[]) => {
          if (!chosen || chosen.type !== 'pickup' || chosen.carrier !== carrierId) return null
          const fit = services.filter((x) => x.pickupPoint)
          return (fit.find((x) => x.id === chosen.pickupPointType) ?? fit[0])?.id ?? null
        }
        const a = m.addressee ?? {}
        const country = String(a.country || 'SI').toUpperCase()
        const weightGrams = Math.max(0, Math.round(Number(m.weightGrams) || 0))
        const preferred = [m.carrier, general.defaultCarrier].find((id) => id && usable.some((c) => c.carrier.id === id)) ?? usable[0].carrier.id

        return json({
          configured: true,
          state,
          problems,
          carrier: preferred,
          carrierNames: names,
          carriers: usable.map((c) => {
            const services = c.client!.services(l)
            const suggested = c.client!.suggestService({ grams: weightGrams, country })
            return {
              id: c.carrier.id,
              name: c.carrier.name,
              test: c.client!.test,
              homeCountry: c.carrier.homeCountry,
              capabilities: c.carrier.capabilities,
              services,
              options: c.client!.options(l),
              service: m.service && services.some((x) => x.id === m.service) ? m.service : (pickupService(c.carrier.id, services) ?? suggested),
            }
          }),
          canSendTracking,
          canPreviewEmail,
          canOrderPickupWithoutSender: Boolean(general.sender),
          canReturn: o.returns,
          hasShopAddress: Boolean(general.sender),
          canMailReturn: Boolean(o.email) || !o.sendTracking,
          labelFormat: general.labelFormat,
          weightNote: m.weightNote ?? '',
          payOnDelivery: Boolean(m.payOnDelivery),
          chosenDelivery: chosen ? { label: chosen.label ?? '', pickupPointName: chosen.pickupPointName ?? '', pickupPointAddress: chosen.pickupPointAddress ?? '' } : null,
          trackingNote: m.trackingNote ?? '',
          trackingSentMessage: m.trackingSentMessage ?? '',
          defaults: {
            weightGrams,
            parcels: Math.max(1, Math.round(Number(m.parcels) || 1)),
            codAmount: Number(m.codAmount) || 0,
            declaredValue: Number(m.declaredValue) || 0,
            options: m.options ?? [],
            pickupPointId: m.pickupPointId ?? '',
            note: m.note ?? '',
            notifyEmail: m.notifyEmail !== false,
            addressee: {
              name: a.name ?? '',
              name2: a.name2 ?? '',
              street: [a.street, a.houseNumber].filter(Boolean).join(' '),
              postalCode: a.postalCode ?? '',
              city: a.city ?? '',
              country,
              phone: a.phone ?? '',
              email: a.email ?? '',
            },
          },
        })
      },
    },

    {
      path: '/:id/shipping',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, usable, pick } = b
        if (!usable.length) return fail(msg(l, 'notConfigured'), 500)
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        const current = stored(order[F.group])
        if (order[F.trackingNumber] && current.status === 'ok') return fail(msg(l, 'exists', order[F.trackingNumber]), 409)
        if (current.status === 'processing') return fail(msg(l, 'stillProcessing'), 409)

        const body = await readBody(req)
        const rc = pick(body.carrier ?? (usable.length === 1 ? usable[0].carrier.id : ''))
        if (!rc) return fail(msg(l, 'carrierUnknown', body.carrier ?? ''), 400)
        const client = rc.client
        const a = body.addressee ?? {}
        const m = await o.mapOrder({ order, req })
        const dims = Array.isArray(body.dimensionsCm) && body.dimensionsCm.length === 3 && body.dimensionsCm.every((n: unknown) => Number(n) > 0)
        const optionCodes = client.options(l).map((x) => x.code)
        const request: ShipmentRequest = {
          service: String(body.service ?? ''),
          weightGrams: Number(body.weightGrams),
          parcels: Math.max(1, Math.round(Number(body.parcels) || 1)),
          codAmount: Number(body.codAmount) || 0,
          declaredValue: Number(body.declaredValue) || 0,
          options: (Array.isArray(body.options) ? body.options : []).map(String).filter((c: string) => optionCodes.includes(c)),
          addressee: {
            name: String(a.name ?? ''),
            name2: String(a.name2 ?? ''),
            street: String(a.street ?? ''),
            postalCode: String(a.postalCode ?? ''),
            city: String(a.city ?? ''),
            country: String(a.country ?? 'SI').toUpperCase(),
            phone: String(a.phone ?? ''),
            email: body.notifyEmail === false ? '' : String(a.email ?? ''),
          },
          reference: m.reference || `Narocilo ${order.id}`,
          invoice: m.invoice || String(order.id),
          pickupPointId: body.pickupPointId ? String(body.pickupPointId) : undefined,
          dimensionsCm: dims ? (body.dimensionsCm.map(Number) as [number, number, number]) : undefined,
          note: body.note ? String(body.note) : undefined,
        }
        const problems = client.validate(request, l)
        if (problems.length) return json({ error: problems.join(' '), problems }, 400)
        try {
          await o.hooks?.beforeCreate?.({ order, req, carrier: rc.carrier, client, request })
        } catch (err) {
          return fail((err as Error)?.message ?? String(err), 400)
        }

        const base: Doc = {
          carrier: rc.carrier.id,
          ref: '',
          service: request.service,
          weightGrams: request.weightGrams,
          parcels: request.parcels,
          codAmount: request.codAmount || 0,
          declaredValue: request.declaredValue || 0,
          options: request.options.join(','),
          pickupPointId: request.pickupPointId ?? '',
          trackingNumbers: '',
          submittedAt: new Date().toISOString(),
          test: client.test,
          status: 'processing',
          error: '',
          processNumber: o.numericProcessNumber ? null : '',
          labelPrintedAt: null,
          cancelledAt: null,
          cancelledNumber: '',
        }
        let submitted: Doc = order
        let result: CarrierShipment
        try {
          result = await client.create(request, {
            locale: l,
            // Saved before any waiting: if the rest is cut short, the carrier's reference is not lost.
            onSubmitted: async (ref) => {
              submitted = await save(req, order.id, { [F.group]: { ...base, ref } })
            },
          })
        } catch (err) {
          if (err instanceof ShippingValidationError) return json({ error: err.message, problems: err.problems }, 400)
          if (submitted !== order && client.refresh) return json({ pending: true, warning: carrierMessage(l, err) }, 202)
          if (submitted !== order) {
            // Submitted, but the carrier cannot be asked again later (no status call): undo it rather than leave it half-made.
            const g = stored(submitted[F.group])
            const undone = await client.cancel({ ref: g.ref, trackingNumbers: g.ref.split(',').filter(Boolean) }).then(() => true, () => false)
            const text = `${carrierMessage(l, err)}${undone ? '' : l === 'en' ? ' The parcel may still exist at the carrier — check its portal.' : ' Paket pri prevozniku morda še obstaja — preverite v njegovem portalu.'}`
            await save(req, order.id, { [F.group]: { ...submitted[F.group], status: 'error', error: text } })
            return fail(text, 502)
          }
          await save(req, order.id, { [F.group]: { ...(order[F.group] ?? {}), carrier: rc.carrier.id, status: 'error', error: carrierMessage(l, err) } })
          return fail(carrierMessage(l, err), 502)
        }
        if (submitted === order) submitted = { ...order, [F.group]: { ...base, ref: result.ref } }
        return settle(req, l, rc, submitted, result, request)
      },
    },

    {
      path: '/:id/shipping/refresh',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, pick } = b
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        const s = stored(order[F.group])
        if (!s.ref) return fail(msg(l, 'noSubmission'))
        const rc = pick(s.carrier)
        if (!rc) return fail(msg(l, 'carrierUnknown', s.carrier), 400)
        if (!rc.client.refresh) return fail(msg(l, 'noSubmission'))
        try {
          return await settle(req, l, rc, order, await rc.client.refresh(s.ref, { locale: l }))
        } catch (err) {
          return fail(carrierMessage(l, err), 502)
        }
      },
    },

    {
      path: '/:id/shipping/label',
      method: 'get',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, pick, general } = b
        const order = await loadOrder(req)
        const s = stored(order?.[F.group])
        if (!order || !order[F.trackingNumber] || !s.ref) return fail(msg(l, 'noParcel'), 404)
        const rc = pick(s.carrier)
        if (!rc) return fail(msg(l, 'carrierUnknown', s.carrier), 400)
        const h = handleOf(order)
        const format = labelFormat(param(req, 'format'), general.labelFormat)
        try {
          const key = labelKey(rc.carrier.id, h)
          let a6 = await o.labelStore.load(key)
          const fromStore = Boolean(a6)
          if (!a6) {
            try {
              a6 = await rc.client.label(h)
            } catch (err) {
              if (rc.carrier.capabilities.storeLabel) return fail(`${msg(l, 'labelGone')} ${carrierMessage(l, err)}`, 502)
              throw err
            }
            // Keep a copy for every carrier (unless switched off), so the next print does not depend on the carrier.
            if (o.archiveLabels || rc.carrier.capabilities.storeLabel) await o.labelStore.save(key, a6).catch(() => undefined)
          }
          const nativeA4 = format === 'a4' && !fromStore && rc.client.labelA4 ? await rc.client.labelA4(h) : undefined
          const file = await convertLabel(a6, format, { marginMm: general.labelMarginMm, nativeA4 })
          if (!s.raw.labelPrintedAt) await save(req, order.id, { [F.group]: { ...s.raw, labelPrintedAt: new Date().toISOString() } })
          return pdf(file, `nalepka-${h.trackingNumbers[0] ?? order.id}-${format}.pdf`)
        } catch (err) {
          return fail(carrierMessage(l, err), 502)
        }
      },
    },

    {
      path: '/:id/shipping/cancel',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, pick } = b
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        const s = stored(order[F.group])
        const number = order[F.trackingNumber]
        const rc = pick(s.carrier)
        if (s.ref && number && s.status === 'ok') {
          if (!rc) return fail(msg(l, 'carrierUnknown', s.carrier), 400)
          try {
            await rc.client.cancel(handleOf(order))
          } catch (err) {
            return fail(carrierMessage(l, err), 502)
          }
        }
        let data: Doc = {
          [F.trackingNumber]: '',
          [F.trackingUrl]: '',
          [F.group]: { ...s.raw, status: 'cancelled', error: '', cancelledAt: new Date().toISOString(), cancelledNumber: number || '' },
        }
        if (rc) {
          const extra = await o.hooks?.afterCancel?.({ order, req, carrier: rc.carrier, client: rc.client, trackingNumber: number || '' })
          if (extra && typeof extra === 'object') data = { ...data, ...extra }
        }
        await save(req, order.id, data)
        return json({ ok: true })
      },
    },

    {
      path: '/shipping/manifest',
      method: 'get',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, pick, usable } = b
        const rc = pick(param(req, 'carrier') ?? (usable.length === 1 ? usable[0].carrier.id : ''))
        if (!rc) return fail(msg(l, 'carrierUnknown', param(req, 'carrier') ?? ''), 400)
        if (!rc.client.manifest) return fail(msg(l, 'noManifest'), 400)
        const date = param(req, 'date') || new Date().toISOString().slice(0, 10)
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(msg(l, 'badDate'))
        let ref: string | undefined
        if (rc.carrier.capabilities.manifestNeedsRef) {
          // The carrier ties the list to a submission: use that day's latest one.
          const start = new Date(`${date}T00:00:00`)
          const end = new Date(start.getTime() + 86_400_000)
          const day = await req.payload.find({
            collection: o.collection as any,
            where: {
              and: [
                { [`${F.group}.submittedAt`]: { greater_than_equal: start.toISOString() } },
                { [`${F.group}.submittedAt`]: { less_than: end.toISOString() } },
              ],
            } as any,
            sort: `-${F.group}.submittedAt`,
            limit: 50,
            depth: 0,
            overrideAccess: true,
            req,
          })
          ref = (day.docs as Doc[]).map((d) => stored(d[F.group])).find((x) => x.carrier === rc.carrier.id && x.ref)?.ref
          if (!ref) return fail(msg(l, 'noneThatDay', date), 404)
        }
        try {
          return pdf(await rc.client.manifest({ date, ref }), `popis-${rc.carrier.id}-${date}.pdf`)
        } catch (err) {
          return fail(carrierMessage(l, err), 502)
        }
      },
    },

    {
      path: '/shipping/pickup',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, pick, usable, general } = b
        const body = await readBody(req)
        const rc = pick(body.carrier ?? (usable.length === 1 ? usable[0].carrier.id : ''))
        if (!rc) return fail(msg(l, 'carrierUnknown', body.carrier ?? ''), 400)
        if (!rc.client.requestPickup) return fail(msg(l, 'noPickup'), 400)
        const date = String(body.date || new Date().toISOString().slice(0, 10))
        const from = new Date(`${date}T${String(body.from || '12:00')}:00`)
        const to = new Date(`${date}T${String(body.to || '16:00')}:00`)
        if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) return fail(msg(l, 'badPickupTime'))
        try {
          const r = await rc.client.requestPickup({
            from,
            to,
            parcels: Number(body.parcels) || undefined,
            note: body.note ? String(body.note) : undefined,
            address: general.sender
              ? { name: general.sender.name, street: general.sender.street, postalCode: general.sender.postalCode, city: general.sender.city, contact: general.sender.contact, phone: general.sender.phone }
              : undefined,
          })
          return json({ ok: true, ref: r.ref, ...(r.document ? { documentBase64: r.document.toString('base64') } : {}) })
        } catch (err) {
          const m = carrierMessage(l, err)
          return fail(!general.sender && /naslov|address/i.test(m) ? msg(l, 'noSender') : m, 502)
        }
      },
    },

    {
      path: '/shipping/pickup-points',
      method: 'get',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, pick, usable } = b
        const rc = pick(param(req, 'carrier') ?? (usable.length === 1 ? usable[0].carrier.id : ''))
        if (!rc) return fail(msg(l, 'carrierUnknown', param(req, 'carrier') ?? ''), 400)
        if (!rc.client.pickupPoints) return fail(msg(l, 'noPickupPoints'), 400)
        try {
          return json({ points: await rc.client.pickupPoints() })
        } catch (err) {
          return fail(carrierMessage(l, err), 502)
        }
      },
    },
  ]

  /** Everything a template needs for this order. */
  const emailContext = (req: PayloadRequest, order: Doc, saved: Doc, preview: boolean, localeOverride?: string | null) => trackingEmailContext(o, req, order, saved, preview, localeOverride)
  const renderEmail = (ctx: TrackingEmailContext) => renderTrackingEmail(o, ctx)

  if (o.email && !o.sendTracking) {
    endpoints.push({
      path: '/:id/shipping/send-tracking',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, saved } = b
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        if (!order[F.trackingNumber]) return fail(msg(l, 'noTracking'))
        const e = o.email!
        const to = String((e.to ? e.to({ order, req }) : order.email) || '').trim()
        if (!to) return fail(msg(l, 'noRecipient'))
        let ctx: TrackingEmailContext
        try {
          ctx = await emailContext(req, order, saved, false)
          const mail = await renderEmail(ctx)
          await req.payload.sendEmail({ to, subject: mail.subject, html: mail.html, ...(mail.text ? { text: mail.text } : {}), ...mailHeaders(saved, e) })
        } catch (err) {
          return fail(msg(l, 'mailFailed', (err as Error)?.message ?? String(err)), 502)
        }
        const extra = await e.afterSend?.(ctx)
        await save(req, order.id, { [F.trackingEmailSentAt]: new Date().toISOString(), ...(extra && typeof extra === 'object' ? extra : {}) })
        return json({ ok: true, sentTo: to })
      },
    })

    endpoints.push({
      path: '/:id/shipping/email-preview',
      method: 'get',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, saved } = b
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        try {
          const ctx = await emailContext(req, order, saved, true, param(req, 'locale'))
          if (!ctx.trackingUrl && ctx.carrier) {
            // No shipment yet: show the link the carrier would get, when it can be built without credentials.
            const rc = b.pick(ctx.carrier.id)
            if (rc) ctx.trackingUrl = rc.client.trackingUrl(ctx.trackingNumber)
          }
          const mail = await renderEmail(ctx)
          return new Response(mail.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Email-Subject': encodeURIComponent(mail.subject) } })
        } catch (err) {
          return fail((err as Error)?.message ?? String(err), 500)
        }
      },
    })
  }

  if (o.sendTracking) {
    endpoints.push({
      path: '/:id/shipping/send-tracking',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l } = b
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        const number = order[F.trackingNumber]
        if (!number) return fail(msg(l, 'noTracking'))
        const carrier = o.carriers.find((c) => c.id === stored(order[F.group]).carrier)
        let extra: Doc | void
        try {
          extra = await o.sendTracking!({ order, req, carrier, trackingNumber: number, trackingUrl: order[F.trackingUrl] ?? '' })
        } catch (err) {
          return fail(msg(l, 'mailFailed', (err as Error)?.message ?? String(err)), 502)
        }
        await save(req, order.id, { [F.trackingEmailSentAt]: new Date().toISOString(), ...(extra && typeof extra === 'object' ? extra : {}) })
        return json({ ok: true })
      },
    })
  }

  endpoints.push(...moreEndpoints(o, { begin, loadOrder, save, stored, handleOf, labelKey, carrierMessage, json, fail, pdf, param, readBody }))

  return endpoints
}
