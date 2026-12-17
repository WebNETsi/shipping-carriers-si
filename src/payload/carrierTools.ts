import type { Endpoint, PayloadRequest } from 'payload'
import { fillShared, mergeSettings, settingsFromEnv, USE_SHOP_SENDER, usesShopSender, type Carrier, type CarrierSettings, type SettingField } from '../index'
import { createLimiter } from './checkout'
import { localeOf, msg } from './messages'
import { SECRET_MASK } from './secrets'
import { decryptScreen, enabledByDefault, loadSettings } from './settings'
import type { Doc, ResolvedOptions } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Two staff-only endpoints for the settings screen:
 *
 *   GET  /api/shipping/carrier-status   per carrier: on/off, ready or what is missing, test mode,
 *                                       and what each empty field falls back to (environment, default, code)
 *   POST /api/shipping/carrier-check    { carrier, values } — try the credentials as they stand in the form
 *                                       (unsaved values included) against the carrier
 *
 * Neither returns a credential: for a secret the status only says that a value exists.
 */

type Staff = (args: { req: PayloadRequest }) => boolean | Promise<boolean>

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
const empty = (v: unknown) => v === undefined || v === null || v === ''
const real = (f: SettingField) => f.type !== 'addressSearch'

export type FieldHint = { source: 'code' | 'env' | 'general' | 'default'; value?: string }

export type CarrierStatus = {
  id: string
  name: string
  enabled: boolean
  /** Every required setting has a value from some source. */
  configured: boolean
  /** true = the carrier's test server; null when it cannot be told (not configured). */
  test: boolean | null
  missing: { name: string; label: { sl: string; en: string } }[]
  problem?: string
  /** For fields that are empty on the screen: where their value comes from instead. */
  hints: Record<string, FieldHint>
}

/** Required settings without a value, in the carrier's own order. */
const SHOP_FIELD: Record<string, { sl: string; en: string }> = {
  name: { sl: 'naziv', en: 'name' },
  street: { sl: 'ulica in hišna številka', en: 'street and number' },
  postalCode: { sl: 'poštna številka', en: 'postal code' },
  city: { sl: 'kraj', en: 'city' },
  contact: { sl: 'kontaktna oseba', en: 'contact person' },
  phone: { sl: 'telefon', en: 'phone' },
  email: { sl: 'e-pošta', en: 'e-mail' },
}

/** Required settings without a value, in the carrier's own order. With `shop`, a missing sender field points at the general tab, where it is entered. */
const missingOf = (carrier: Carrier, s: CarrierSettings, shop = false) =>
  carrier.settings
    .filter((f) => real(f) && f.required && (empty(s[f.name]) || (f.type === 'number' && !Number(s[f.name]))))
    .map((f) => ({ name: f.name, label: shop && f.shared ? { sl: `Splošno → Naslov pošiljatelja: ${SHOP_FIELD[f.shared].sl}`, en: `General → Sender address: ${SHOP_FIELD[f.shared].en}` } : f.label }))

async function describe(o: ResolvedOptions, req: PayloadRequest, carrier: Carrier, saved: Doc): Promise<CarrierStatus> {
  const { values, problem } = decryptScreen(carrier, (saved?.[carrier.id] ?? {}) as Doc, req)
  const { enabled: flag, [USE_SHOP_SENDER]: _useShop, ...screen } = values
  const fromEnv = settingsFromEnv(carrier)
  const fromCode = ((await o.carrierSettings?.({ req, carrier })) ?? {}) as CarrierSettings
  const shop = (saved?.general?.sender ?? {}) as Doc
  const useShop = usesShopSender(carrier, values)
  const settings = mergeSettings(fillShared(carrier, mergeSettings(fromEnv, screen), shop, { prefer: useShop }), fromCode)
  const enabled = (flag ?? enabledByDefault(o, carrier.id)) !== false
  const missing = missingOf(carrier, settings, useShop)
  let test: boolean | null = null
  if (!missing.length && carrier.isConfigured(settings)) {
    try {
      test = Boolean(carrier.connect(settings).test)
    } catch {
      test = null
    }
  }
  const hints: Record<string, FieldHint> = {}
  for (const f of carrier.settings) {
    if (!real(f) || f.type === 'checkbox') continue
    const secret = f.type === 'secret'
    const show = (v: unknown) => (secret ? undefined : (f.options?.find((x) => x.value === String(v))?.label ?? String(v)).slice(0, 120))
    if (!empty(fromCode[f.name])) hints[f.name] = { source: 'code', value: show(fromCode[f.name]) }
    else if (!empty(screen[f.name])) continue
    else if (f.env && !empty(process.env[f.env])) hints[f.name] = { source: 'env', value: show(process.env[f.env]) }
    else if (f.shared && !empty(shop[f.shared])) hints[f.name] = { source: 'general', value: show(shop[f.shared]) }
    else if (!empty(f.default)) hints[f.name] = { source: 'default', value: show(f.default) }
  }
  return { id: carrier.id, name: carrier.name, enabled, configured: !missing.length && carrier.isConfigured(settings), test, missing, ...(problem ? { problem } : {}), hints }
}

export function carrierStatusEndpoint(o: ResolvedOptions, staff: Staff): Endpoint {
  return {
    path: '/shipping/carrier-status',
    method: 'get',
    handler: async (req) => {
      if (!req.user || !(await staff({ req }))) return json({ error: msg(localeOf(req, o.locale), 'forbidden') }, 403)
      const saved = await loadSettings(o, req)
      const carriers: CarrierStatus[] = []
      for (const c of o.carriers) carriers.push(await describe(o, req, c, saved))
      return json({ carriers })
    },
  }
}

export function carrierCheckEndpoint(o: ResolvedOptions, staff: Staff): Endpoint {
  const allow = createLimiter(20)
  return {
    path: '/shipping/carrier-check',
    method: 'post',
    handler: async (req) => {
      const l = localeOf(req, o.locale)
      const sl = l === 'sl'
      if (!req.user || !(await staff({ req }))) return json({ error: msg(l, 'forbidden') }, 403)
      if (!allow(`check:${(req.user as any).id}`)) return json({ ok: false, message: sl ? 'Preveč poskusov. Počakajte minuto.' : 'Too many attempts. Wait a minute.' }, 429)
      let body: Doc = {}
      try {
        body = (await (req as any).json?.()) ?? {}
      } catch {
        body = {}
      }
      const carrier = o.carriers.find((c) => c.id === String(body.carrier ?? ''))
      if (!carrier) return json({ ok: false, message: sl ? 'Neznan prevoznik.' : 'Unknown carrier.' }, 400)

      const saved = await loadSettings(o, req)
      const { values } = decryptScreen(carrier, (saved?.[carrier.id] ?? {}) as Doc, req)
      const { enabled: _flag, [USE_SHOP_SENDER]: savedUseShop, ...screen } = values
      // The form as it stands wins over what is saved; an untouched secret (the mask) keeps the saved one.
      const form = body.values && typeof body.values === 'object' ? (body.values as Doc) : {}
      for (const f of carrier.settings) {
        if (!real(f) || !(f.name in form)) continue
        const v = form[f.name]
        if (f.type === 'secret' && v === SECRET_MASK) continue
        if (empty(v)) delete screen[f.name]
        else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') screen[f.name] = typeof v === 'string' ? v.slice(0, 500) : v
      }
      // The switch as it stands in the form, else as saved.
      const useShop = usesShopSender(carrier, { [USE_SHOP_SENDER]: USE_SHOP_SENDER in form ? form[USE_SHOP_SENDER] : savedUseShop })
      let settings = fillShared(carrier, mergeSettings(settingsFromEnv(carrier), screen), saved?.general?.sender, { prefer: useShop })
      settings = mergeSettings(settings, await o.carrierSettings?.({ req, carrier }))

      const missing = missingOf(carrier, settings, useShop)
      if (missing.length || !carrier.isConfigured(settings)) {
        const names = missing.map((m) => m.label[sl ? 'sl' : 'en']).join(', ')
        return json({ ok: false, missing, message: (sl ? 'Manjkajo podatki' : 'Missing') + (names ? `: ${names}` : '.') })
      }
      try {
        const client = carrier.connect(settings)
        const message = await client.check()
        return json({ ok: true, test: Boolean(client.test), message: String(message ?? '').slice(0, 600) })
      } catch (err) {
        return json({ ok: false, message: String((err as Error)?.message ?? err).slice(0, 600) })
      }
    },
  }
}
