import { timingSafeEqual } from 'node:crypto'
import type { Endpoint, PayloadRequest } from 'payload'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { convertLabel, FINAL_DELIVERY_STATES, labelFormat, ShippingValidationError, type DeliveryState, type Locale, type ShipmentHandle, type TrackingStatus } from '../index'
import { collectionAllows } from './endpoints'
import { msg } from './messages'
import { generalSettings, loadSettings, mailHeaders, resolveCarriers, type ResolvedCarrier } from './settings'
import type { Doc, ResolvedOptions } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Endpoints added to the orders collection on top of the basic ones:
 *
 *   GET  /shipping/labels?ids=1,2,3     the labels of several orders as one PDF (&format=a5|a5x2|a6|a4)
 *   GET  /shipping/test-label           a sample label, to check printer and paper (&format=…&margin=…)
 *   POST /:id/shipping/status           ask the carrier where the parcel is, store the answer
 *   POST /shipping/status-sync          the same for every open shipment — for a cron job (Bearer secret) or staff
 *   POST /:id/shipping/return           create a return: { kind: 'label' | 'pickup', weightGrams, parcels?, pickupDate?, note? }
 *   GET  /:id/shipping/return/label     the return label PDF
 *   POST /:id/shipping/return/send      e-mail the return label to the customer
 */

type Begin = (req: PayloadRequest) => Promise<any>

export type MoreHelpers = {
  begin: Begin
  loadOrder: (req: PayloadRequest) => Promise<Doc | null>
  save: (req: PayloadRequest, id: number | string, data: Doc) => Promise<Doc>
  stored: (g: Doc | null | undefined) => any
  handleOf: (order: Doc) => ShipmentHandle
  labelKey: (carrierId: string, h: ShipmentHandle) => string
  carrierMessage: (l: Locale, err: unknown) => string
  json: (body: unknown, status?: number) => Response
  fail: (message: string, status?: number) => Response
  pdf: (buf: Buffer, name: string) => Response
  param: (req: PayloadRequest, name: string) => string | null
  readBody: (req: PayloadRequest) => Promise<Doc>
}

const T = {
  sl: {
    noneSelected: 'Izberite vsaj eno naročilo.',
    tooMany: 'Naenkrat lahko natisnete nalepke za največ 100 naročil.',
    noLabels: 'Nobeno od izbranih naročil še nima pošiljke.',
    noStatus: 'Ta prevoznik ne omogoča preverjanja stanja dostave.',
    syncForbidden: 'Dostop zavrnjen.',
    noReturns: 'Ta prevoznik ne omogoča vračil prek svojega servisa.',
    noReturnKind: 'Ta prevoznik ne omogoča te vrste vračila.',
    returnExists: 'Vračilo je za to naročilo že ustvarjeno ({n}).',
    noReturn: 'Naročilo nima vračila.',
    noReturnLabel: 'Za to vračilo ni nalepke.',
    shopAddress: 'Vpišite naslov trgovine (Nastavitve dostave → Splošno → Naslov pošiljatelja).',
    noMail: 'Pošiljanje e-pošte v tej trgovini ni vklopljeno.',
  },
  en: {
    noneSelected: 'Select at least one order.',
    tooMany: 'Labels can be printed for at most 100 orders at a time.',
    noLabels: 'None of the selected orders has a shipment yet.',
    noStatus: 'This carrier has no delivery-status lookup.',
    syncForbidden: 'Access denied.',
    noReturns: 'This carrier offers no returns through its service.',
    noReturnKind: 'This carrier does not offer this kind of return.',
    returnExists: 'A return already exists for this order ({n}).',
    noReturn: 'The order has no return.',
    noReturnLabel: 'There is no label for this return.',
    shopAddress: 'Enter the shop address (Shipping settings → General → Sender address).',
    noMail: 'Sending e-mail is not switched on in this shop.',
  },
}
const t = (l: Locale, k: keyof (typeof T)['sl'], n: string | number = '') => T[l === 'en' ? 'en' : 'sl'][k].replace('{n}', String(n))

/** A sample A6 label (105 × 148 mm): a frame, a made-up address and marks 5 mm from each edge, to check the printer and paper. */
export async function sampleLabel(): Promise<Buffer> {
  const mm = (n: number) => (n * 72) / 25.4
  const doc = await PDFDocument.create()
  const page = doc.addPage([mm(105), mm(148)])
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const { width, height } = page.getSize()
  const black = rgb(0, 0, 0)
  page.drawRectangle({ x: mm(5), y: mm(5), width: width - mm(10), height: height - mm(10), borderColor: black, borderWidth: 1.2 })
  page.drawRectangle({ x: mm(5), y: height - mm(25), width: width - mm(10), height: mm(20), color: black })
  page.drawText('TEST', { x: mm(10), y: height - mm(19), size: 26, font: bold, color: rgb(1, 1, 1) })
  page.drawText('105 x 148 mm (A6)', { x: mm(48), y: height - mm(17), size: 10, font, color: rgb(1, 1, 1) })
  const lines: [string, number, boolean][] = [
    ['Janez Novak', 15, true],
    ['Celovska cesta 492', 13, false],
    ['1210 Ljubljana - Sentvid', 13, false],
    ['SI', 13, false],
  ]
  let y = height - mm(40)
  for (const [text, size, strong] of lines) {
    page.drawText(text, { x: mm(10), y, size, font: strong ? bold : font, color: black })
    y -= size + 6
  }
  // A stand-in for the barcode: bars of varying width.
  let x = mm(12)
  const widths = [2, 1, 3, 1, 1, 2, 1, 3, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 2, 1, 3, 1, 1, 2, 1, 3]
  widths.forEach((w, i) => {
    if (i % 2 === 0) page.drawRectangle({ x, y: mm(30), width: w * 1.6, height: mm(28), color: black })
    x += w * 1.6
  })
  page.drawText('CE 000 000 000 SI', { x: mm(12), y: mm(23), size: 11, font: bold, color: black })
  page.drawText('Rob okvirja je 5 mm od roba nalepke. / The frame is 5 mm from the label edge.', { x: mm(8), y: mm(10), size: 5.5, font, color: black })
  return Buffer.from(await doc.save())
}

/** Several A6 PDFs joined into one, page after page. */
async function joinPdfs(files: Buffer[]): Promise<Buffer> {
  const out = await PDFDocument.create()
  for (const f of files) {
    const src = await PDFDocument.load(f)
    for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p)
  }
  return Buffer.from(await out.save())
}

const RETURN_MAIL: Record<string, { subject: string; body: string; label: string }> = {
  sl: { subject: 'Nalepka za vračilo – naročilo #{order}', body: 'Pozdravljeni,\n\nv priponki je nalepka za vračilo paketa ({carrier}). Natisnite jo, nalepite na paket in ga oddajte na prevzemnem mestu prevoznika.\n\nŠtevilka za sledenje: {number}', label: 'nalepka-za-vracilo' },
  en: { subject: 'Return label – order #{order}', body: 'Hello,\n\nthe return label for your parcel ({carrier}) is attached. Print it, stick it on the parcel and hand it in at one of the carrier\u2019s drop-off points.\n\nTracking number: {number}', label: 'return-label' },
  de: { subject: 'Retourenetikett – Bestellung #{order}', body: 'Guten Tag,\n\nim Anhang finden Sie das Retourenetikett für Ihr Paket ({carrier}). Bitte drucken Sie es aus, kleben Sie es auf das Paket und geben Sie es bei einer Annahmestelle des Paketdienstes ab.\n\nSendungsnummer: {number}', label: 'retourenetikett' },
  hr: { subject: 'Naljepnica za povrat – narudžba #{order}', body: 'Poštovani,\n\nu privitku je naljepnica za povrat paketa ({carrier}). Ispišite je, zalijepite na paket i predajte ga na prijemnom mjestu dostavne službe.\n\nBroj za praćenje: {number}', label: 'naljepnica-za-povrat' },
  sr: { subject: 'Nalepnica za povrat – porudžbina #{order}', body: 'Poštovani,\n\nu prilogu je nalepnica za povrat paketa ({carrier}). Odštampajte je, zalepite na paket i predajte ga na prijemnom mestu kurirske službe.\n\nBroj za praćenje: {number}', label: 'nalepnica-za-povrat' },
  mk: { subject: 'Налепница за враќање – нарачка #{order}', body: 'Почитувани,\n\nво прилог е налепницата за враќање на пакетот ({carrier}). Испечатете ја, залепете ја на пакетот и предадете го на приемно место на курирската служба.\n\nБрој за следење: {number}', label: 'nalepnica-za-vrakanje' },
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function moreEndpoints(o: ResolvedOptions, h: MoreHelpers): Endpoint[] {
  const F = o.fields
  const { begin, loadOrder, save, stored, handleOf, labelKey, carrierMessage, json, fail, pdf, param, readBody } = h
  const out: Endpoint[] = []

  /** The A6 label of a shipped order: the stored copy, else from the carrier (and then stored, so the next print needs no carrier). */
  const a6Of = async (rc: ResolvedCarrier & { client: NonNullable<ResolvedCarrier['client']> }, order: Doc): Promise<Buffer> => {
    const handle = handleOf(order)
    const key = labelKey(rc.carrier.id, handle)
    const kept = await o.labelStore.load(key)
    if (kept) return kept
    const fresh = await rc.client.label(handle)
    if (o.archiveLabels || rc.carrier.capabilities.storeLabel) await o.labelStore.save(key, fresh).catch(() => undefined)
    return fresh
  }

  const mayUse = async (req: PayloadRequest, id: string | number) => (o.access ? Boolean(await o.access({ req, id })) : collectionAllows(o.collection, req, id))

  /* ---------- labels for several orders ---------- */

  out.push({
    path: '/shipping/labels',
    method: 'get',
    handler: async (req) => {
      const b = await begin(req)
      if (b.stop) return b.stop
      const { l, pick, general } = b
      const ids = [...new Set(String(param(req, 'ids') ?? '').split(',').map((x) => x.trim()).filter(Boolean))]
      if (!ids.length) return fail(t(l, 'noneSelected'))
      if (ids.length > 100) return fail(t(l, 'tooMany'))
      const format = labelFormat(param(req, 'format'), general.labelFormat)
      const files: Buffer[] = []
      const printed: Doc[] = []
      const skipped: string[] = []
      for (const id of ids) {
        try {
          if (!(await mayUse(req, id))) throw new Error('forbidden')
          const order = (await req.payload.findByID({ collection: o.collection as any, id, depth: 0, overrideAccess: true, req })) as Doc
          const s = stored(order?.[F.group])
          const rc = pick(s.carrier)
          if (!order?.[F.trackingNumber] || !s.ref || !rc) throw new Error('no shipment')
          files.push(await a6Of(rc, order))
          printed.push(order)
        } catch {
          skipped.push(id)
        }
      }
      if (!files.length) return fail(t(l, 'noLabels'), 404)
      try {
        const file = await convertLabel(await joinPdfs(files), format, { marginMm: general.labelMarginMm })
        const now = new Date().toISOString()
        for (const order of printed) {
          const raw = stored(order[F.group]).raw
          if (!raw.labelPrintedAt) await save(req, order.id, { [F.group]: { ...raw, labelPrintedAt: now } }).catch(() => undefined)
        }
        const res = pdf(file, `nalepke-${printed.length}-${format}.pdf`)
        res.headers.set('X-Labels-Printed', String(printed.length))
        res.headers.set('X-Labels-Skipped', skipped.join(','))
        return res
      } catch (err) {
        return fail(carrierMessage(l, err), 502)
      }
    },
  })

  out.push({
    path: '/shipping/test-label',
    method: 'get',
    handler: async (req) => {
      const b = await begin(req)
      if (b.stop) return b.stop
      const { general } = b
      const format = labelFormat(param(req, 'format'), general.labelFormat)
      const m = Number(param(req, 'margin'))
      const marginMm = param(req, 'margin') !== null && Number.isFinite(m) && m >= 0 && m <= 30 ? m : general.labelMarginMm
      return pdf(await convertLabel(await sampleLabel(), format, { marginMm }), `testna-nalepka-${format}.pdf`)
    },
  })

  /* ---------- delivery status ---------- */

  /** Ask the carrier and store the answer on the order. Returns the stored status, or null when the carrier has no lookup. */
  const refreshStatus = async (req: PayloadRequest, rc: ResolvedCarrier & { client: NonNullable<ResolvedCarrier['client']> }, order: Doc): Promise<(TrackingStatus & { changed: boolean }) | null> => {
    const handle = handleOf(order)
    if (!handle.trackingNumbers.length) return null
    let status: TrackingStatus
    if (rc.client.track) status = await rc.client.track(handle)
    else if (rc.client.status) status = { state: 'unknown', text: await rc.client.status(handle.trackingNumbers[0]) }
    else return null
    const g = order[F.group] ?? {}
    const previous = { state: (g.deliveryState || 'unknown') as DeliveryState, text: String(g.deliveryStatus ?? '') }
    const changed = previous.state !== status.state || previous.text !== status.text
    const now = new Date().toISOString()
    let data: Doc = {
      [F.group]: {
        ...g,
        deliveryState: status.state,
        deliveryStatus: status.text.slice(0, 500),
        deliveryCheckedAt: now,
        ...(status.state === 'delivered' && !g.deliveredAt ? { deliveredAt: status.at ?? now } : {}),
      },
    }
    if (changed) {
      const extra = await o.hooks?.onDeliveryStatus?.({ order, req, carrier: rc.carrier, client: rc.client, status, previous })
      if (extra && typeof extra === 'object') data = { ...data, ...extra }
    }
    await save(req, order.id, data)
    return { ...status, changed }
  }

  out.push({
    path: '/:id/shipping/status',
    method: 'post',
    handler: async (req) => {
      const b = await begin(req)
      if (b.stop) return b.stop
      const { l, pick } = b
      const order = await loadOrder(req)
      const s = stored(order?.[F.group])
      if (!order || !order[F.trackingNumber] || s.status !== 'ok') return fail(msg(l, 'noParcel'), 404)
      const rc = pick(s.carrier)
      if (!rc) return fail(msg(l, 'carrierUnknown', s.carrier), 400)
      try {
        const status = await refreshStatus(req, rc, order)
        if (!status) return fail(t(l, 'noStatus'), 400)
        return json({ ok: true, state: status.state, text: status.text, at: status.at ?? null, changed: status.changed })
      } catch (err) {
        return fail(carrierMessage(l, err), 502)
      }
    },
  })

  out.push({
    path: '/shipping/status-sync',
    method: 'post',
    handler: async (req) => {
      // A cron job has no session: it proves itself with the shared secret. Staff may also run it by hand.
      const secret = o.statusSync.secret
      const sent = String((req.headers as any)?.get?.('authorization') ?? '').replace(/^Bearer\s+/i, '')
      const byCron = Boolean(secret) && sent.length === secret.length && timingSafeEqual(Buffer.from(sent), Buffer.from(secret))
      let b: any
      if (byCron) {
        const saved = await loadSettings(o, req)
        const usable = (await resolveCarriers(o, req, saved)).filter((c) => c.client)
        b = { l: 'sl' as Locale, pick: (id: unknown) => usable.find((c) => c.carrier.id === String(id ?? '')) ?? null }
      } else {
        b = await begin(req)
        if (b.stop) return json({ error: t(b.l ?? 'sl', 'syncForbidden') }, 403)
      }
      const since = new Date(Date.now() - o.statusSync.maxAgeDays * 86_400_000).toISOString()
      const g = F.group
      let docs: Doc[] = []
      try {
        const found = await req.payload.find({
          collection: o.collection as any,
          depth: 0,
          limit: o.statusSync.batch,
          sort: `${g}.deliveryCheckedAt`,
          overrideAccess: true,
          req,
          where: {
            and: [
              { [`${g}.status`]: { equals: 'ok' } },
              { [F.trackingNumber]: { exists: true } },
              { [`${g}.submittedAt`]: { greater_than: since } },
              { or: [{ [`${g}.deliveryState`]: { exists: false } }, { [`${g}.deliveryState`]: { not_in: FINAL_DELIVERY_STATES } }] },
            ],
          } as any,
        })
        docs = found.docs as Doc[]
      } catch (err) {
        return fail((err as Error)?.message ?? String(err), 500)
      }
      const result = { checked: 0, changed: 0, delivered: 0, skipped: 0, failed: 0, errors: [] as string[] }
      for (const order of docs) {
        const rc = b.pick(stored(order[g]).carrier)
        if (!rc || !order[F.trackingNumber]) {
          result.skipped++
          continue
        }
        try {
          const status = await refreshStatus(req, rc, order)
          if (!status) {
            // No lookup for this carrier: mark it checked so it does not block the queue.
            await save(req, order.id, { [g]: { ...(order[g] ?? {}), deliveryCheckedAt: new Date().toISOString() } }).catch(() => undefined)
            result.skipped++
            continue
          }
          result.checked++
          if (status.changed) result.changed++
          if (status.changed && status.state === 'delivered') result.delivered++
        } catch (err) {
          result.failed++
          if (result.errors.length < 5) result.errors.push(`#${order.id}: ${String((err as Error)?.message ?? err).slice(0, 160)}`)
          // Move it to the back of the queue; one broken parcel must not stop the rest.
          await save(req, order.id, { [g]: { ...(order[g] ?? {}), deliveryCheckedAt: new Date().toISOString() } }).catch(() => undefined)
        }
      }
      return json({ ok: true, ...result })
    },
  })

  /* ---------- returns ---------- */

  if (o.returns) {
    const returnKey = (order: Doc) => `return-${order[F.group]?.returnCarrier}-${order[F.group]?.returnNumber || order[F.group]?.returnRef}`

    out.push({
      path: '/:id/shipping/return',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, pick, usable, saved } = b
        const order = await loadOrder(req)
        if (!order) return fail(msg(l, 'noOrder'), 404)
        const g = order[F.group] ?? {}
        if (g.returnRef || g.returnNumber) return fail(t(l, 'returnExists', g.returnNumber || g.returnRef), 409)
        const body = await readBody(req)
        const kind = body.kind === 'pickup' ? 'pickup' : 'label'
        const s = stored(g)
        const rc = pick(body.carrier ?? s.carrier ?? (usable.length === 1 ? usable[0].carrier.id : ''))
        if (!rc) return fail(msg(l, 'carrierUnknown', String(body.carrier ?? s.carrier ?? '')), 400)
        const can = rc.carrier.capabilities.returns
        if (!can || !rc.client.createReturn) return fail(t(l, 'noReturns'), 400)
        if (!can[kind]) return fail(t(l, 'noReturnKind'), 400)

        const m = await o.mapOrder({ order, req })
        const a = { ...(m.addressee ?? {}), ...(body.from && typeof body.from === 'object' ? body.from : {}) }
        const shop = generalSettings(saved).sender
        try {
          const r = await rc.client.createReturn(
            {
              kind,
              from: { name: String(a.name ?? ''), name2: a.name2 || undefined, street: [a.street, a.houseNumber].filter(Boolean).join(' '), postalCode: String(a.postalCode ?? ''), city: String(a.city ?? ''), country: String(a.country || 'SI').toUpperCase(), phone: String(a.phone ?? ''), email: a.email || undefined },
              to: shop ? { name: shop.name, street: shop.street, postalCode: shop.postalCode, city: shop.city, contact: shop.contact || undefined, phone: shop.phone || undefined, email: shop.email || undefined } : undefined,
              weightGrams: Math.max(0, Math.round(Number(body.weightGrams) || Number(g.weightGrams) || Number(m.weightGrams) || 0)),
              parcels: Math.max(1, Math.round(Number(body.parcels) || 1)),
              reference: String(m.reference || `Vracilo ${order.id}`).slice(0, 30),
              originalTrackingNumber: order[F.trackingNumber] ? String(order[F.trackingNumber]) : undefined,
              pickupDate: /^\d{4}-\d{2}-\d{2}$/.test(String(body.pickupDate ?? '')) ? String(body.pickupDate) : undefined,
              note: body.note ? String(body.note).slice(0, 80) : undefined,
            },
            { locale: l },
          )
          let data: Doc = { [F.group]: { ...g, returnCarrier: rc.carrier.id, returnKind: r.kind, returnNumber: r.trackingNumber, returnRef: r.ref, returnCreatedAt: new Date().toISOString() } }
          let warning = ''
          if (r.label) {
            try {
              await o.labelStore.save(returnKey({ ...order, ...data }), r.label)
            } catch (err) {
              warning = msg(l, 'labelNotStored', (err as Error)?.message ?? String(err))
            }
          }
          const extra = await o.hooks?.afterReturn?.({ order, req, carrier: rc.carrier, client: rc.client, result: r })
          if (extra && typeof extra === 'object') data = { ...data, ...extra }
          await save(req, order.id, data)
          return json({ ok: true, kind: r.kind, trackingNumber: r.trackingNumber, trackingUrl: r.trackingUrl ?? '', ref: r.ref, hasLabel: Boolean(r.label), note: r.note ?? '', ...(warning ? { warning } : {}) })
        } catch (err) {
          if (err instanceof ShippingValidationError) return fail(err.problems.join(' '), 400)
          return fail(carrierMessage(l, err), 502)
        }
      },
    })

    out.push({
      path: '/:id/shipping/return/label',
      method: 'get',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, general } = b
        const order = await loadOrder(req)
        const g = order?.[F.group] ?? {}
        if (!order || !(g.returnRef || g.returnNumber)) return fail(t(l, 'noReturn'), 404)
        const a6 = await o.labelStore.load(returnKey(order))
        if (!a6) return fail(t(l, 'noReturnLabel'), 404)
        const format = labelFormat(param(req, 'format'), general.labelFormat)
        return pdf(await convertLabel(a6, format, { marginMm: general.labelMarginMm }), `vracilo-${g.returnNumber || order.id}-${format}.pdf`)
      },
    })

    out.push({
      path: '/:id/shipping/return/send',
      method: 'post',
      handler: async (req) => {
        const b = await begin(req)
        if (b.stop) return b.stop
        const { l, saved } = b
        const order = await loadOrder(req)
        const g = order?.[F.group] ?? {}
        if (!order || !(g.returnRef || g.returnNumber)) return fail(t(l, 'noReturn'), 404)
        if (o.sendTracking && !o.email) return fail(t(l, 'noMail'), 400)
        const a6 = await o.labelStore.load(returnKey(order))
        if (!a6) return fail(t(l, 'noReturnLabel'), 404)
        const e = o.email ?? {}
        const to = e.to ? e.to({ order, req }) : order.email
        if (!to) return fail(msg(l, 'noRecipient'))
        const locale = String(e.locale?.({ order, req }) || order.locale || 'sl').slice(0, 2).toLowerCase()
        const text = RETURN_MAIL[locale] ?? RETURN_MAIL.en
        const carrierName = o.carriers.find((c) => c.id === g.returnCarrier)?.name ?? ''
        const fill = (s: string) => s.replace('{order}', String(e.orderNumber ? e.orderNumber({ order }) : order.id)).replace('{carrier}', carrierName).replace('{number}', String(g.returnNumber || g.returnRef))
        try {
          const { bcc: _bcc, ...headers } = mailHeaders(saved, e) as Doc
          await req.payload.sendEmail({
            to,
            subject: fill(text.subject),
            text: fill(text.body),
            html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2937">${esc(fill(text.body)).replace(/\n/g, '<br>')}</div>`,
            attachments: [{ filename: `${text.label}-${g.returnNumber || order.id}.pdf`, content: a6, contentType: 'application/pdf' }],
            ...headers,
          } as any)
          await save(req, order.id, { [F.group]: { ...g, returnEmailSentAt: new Date().toISOString() } })
          return json({ ok: true, sentTo: to })
        } catch (err) {
          return fail(msg(l, 'mailFailed', (err as Error)?.message ?? String(err)), 502)
        }
      },
    })
  }

  return out
}
