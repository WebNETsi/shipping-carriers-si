import { phoneNational } from '../../address'
import { ShippingValidationError } from '../../errors'
import { hasRequired, type Carrier, type CarrierClient, type CarrierShipment, type Locale, type ShipmentRequest } from '../../types'
import { deleteParcel, getDocument, getGuid, getPopis } from './client'
import { createConfig, type PostaConfig } from './config'
import { OPTIONAL_SERVICES, PARCEL_TYPES, suggestParcelType, trackingUrl, validateShipment, type ShipmentInput } from './shipment'
import { createShipment, refreshShipment, type ShipmentResult } from './workflow'

/**
 * Pošta Slovenije — eSpremnica.Provider WebApi (REST).
 *
 *   import { posta } from '@webnetsi/shipping-carriers/posta'
 *   const client = posta().connect(settingsFromEnv(posta()))
 *
 * Service ids are Pošta's parcel type ids as strings: '138' Mini, '133' Midi,
 * '135' Maxi, and the international type from the settings (default '107').
 */

export * from './client'
export * from './config'
export * from './errors'
export * from './labels'
export * from './shipment'
export * from './workflow'

const toInput = (r: ShipmentRequest): ShipmentInput => ({
  parcelType: Number(r.service),
  weightGrams: r.weightGrams,
  codAmount: r.codAmount,
  declaredValue: r.declaredValue,
  services: r.options ?? [],
  addressee: {
    name: r.addressee.name,
    name2: r.addressee.name2,
    street: [r.addressee.street, r.addressee.houseNumber].filter(Boolean).join(' '),
    postalCode: r.addressee.postalCode,
    post: r.addressee.city,
    country: r.addressee.country,
    phone: phoneNational(r.addressee.phone, r.addressee.country),
    email: r.addressee.email,
  },
  reference: r.reference,
  invoice: r.invoice,
})

const toShipment = (r: ShipmentResult): CarrierShipment => ({
  state: r.state,
  ref: r.guid,
  parcels: r.parcels.map((p) => ({ trackingNumber: p.trackingNumber, trackingUrl: p.trackingUrl })),
  trackingNumber: r.trackingNumber,
  trackingUrl: r.trackingUrl,
  error: r.error,
  processNumber: r.processNumber,
})

function client(cfg: PostaConfig): CarrierClient {
  return {
    test: cfg.test,
    services: (locale: Locale = 'sl') => [
      ...Object.entries(PARCEL_TYPES).map(([id, t]) => ({ id, label: t.label, maxGrams: t.maxGrams, domestic: true })),
      { id: String(cfg.intlParcelType), label: locale === 'en' ? 'Parcel – international' : 'Paket – mednarodni', maxGrams: 30_000, domestic: false, cod: false },
    ],
    options: (locale: Locale = 'sl') => OPTIONAL_SERVICES.map((s) => ({ code: s.code, label: s[locale], services: s.types.map(String) })),
    suggestService: ({ grams, country }) => String(suggestParcelType(grams, country, cfg.intlParcelType)),
    validate: (req, locale = 'sl') => {
      const problems = validateShipment(toInput(req), locale)
      if ((req.parcels ?? 1) > 1) problems.push(locale === 'en' ? 'One parcel per shipment — create a separate shipment for each parcel.' : 'Ena pošiljka = en paket — za vsak paket ustvarite svojo pošiljko.')
      return problems
    },
    create: async (req, opts = {}) => {
      const problems = client(cfg).validate(req, opts.locale)
      if (problems.length) throw new ShippingValidationError(problems, 'posta')
      return toShipment(await createShipment(cfg, toInput(req), { locale: opts.locale, onSubmitted: opts.onSubmitted, waitMs: opts.waitMs, skipValidation: true }))
    },
    refresh: async (ref, opts = {}) => toShipment(await refreshShipment(cfg, ref, opts)),
    label: ({ ref, trackingNumbers }) => getDocument(cfg, ref, trackingNumbers.join(';'), { paperSize: null }),
    labelA4: ({ ref, trackingNumbers }) => getDocument(cfg, ref, trackingNumbers.join(';'), { paperSize: 'A4' }),
    cancel: async ({ ref, trackingNumbers }) => {
      for (const n of trackingNumbers) await deleteParcel(cfg, ref, n)
    },
    manifest: ({ date, ref }) => getPopis(cfg, ref ?? '', date),
    check: async () => {
      await getGuid(cfg)
      return `Pošta Slovenije ${cfg.test ? 'TEST' : 'PRODUCTION'} (${cfg.baseUrl}) accepted the credentials — KomitentId ${cfg.auth.KomitentId}, PogodbaId ${cfg.auth.PogodbaId}`
    },
    trackingUrl: (n) => trackingUrl(n),
  }
}

export const posta = (): Carrier => {
  const def: Carrier = {
    id: 'posta',
    name: 'Pošta Slovenije',
    homeCountry: 'SI',
    capabilities: { cod: true, declaredValue: true, multiParcel: false, manifest: true, manifestNeedsRef: true, pickup: false, refresh: true, storeLabel: false, pickupPoints: false, status: false },
    settings: [
      { name: 'env', type: 'select', env: 'POSTA_ENV', default: 'test', label: { sl: 'Okolje', en: 'Environment' }, options: [{ label: 'Test (tstePortal)', value: 'test' }, { label: 'Produkcija (ePortal)', value: 'production' }] },
      { name: 'user', type: 'text', env: 'POSTA_USER', required: true, label: { sl: 'Uporabniško ime (Basic auth)', en: 'User (Basic auth)' } },
      { name: 'pass', type: 'secret', env: 'POSTA_PASS', required: true, label: { sl: 'Geslo', en: 'Password' } },
      { name: 'komitentId', type: 'number', env: 'POSTA_KOMITENT_ID', required: true, label: { sl: 'KomitentId', en: 'KomitentId' }, help: { sl: 'Testni in produkcijski ID se razlikujeta.', en: 'Test and production ids differ.' } },
      { name: 'pogodbaId', type: 'number', env: 'POSTA_POGODBA_ID', required: true, label: { sl: 'PogodbaId', en: 'PogodbaId' } },
      { name: 'podruznicaId', type: 'number', env: 'POSTA_PODRUZNICA_ID', default: 0, label: { sl: 'PodruznicaId', en: 'PodruznicaId' } },
      { name: 'postaId', type: 'text', env: 'POSTA_POSTA_ID', default: '7773', label: { sl: 'PostaId', en: 'PostaId' }, help: { sl: 'Vrednost iz navodil Pošte za vašo pogodbo.', en: "The value from Pošta's instructions for your contract." } },
      { name: 'codCode', type: 'select', env: 'POSTA_COD_CODE', default: 'ODKBN', label: { sl: 'Odkupnina', en: 'Cash on delivery' }, options: [{ label: 'ODKBN (nakazilo na TRR)', value: 'ODKBN' }, { label: 'ODK', value: 'ODK' }] },
      { name: 'codIban', type: 'text', env: 'POSTA_COD_IBAN', label: { sl: 'TRR (IBAN) za odkupnino', en: 'IBAN for cash on delivery' } },
      { name: 'intlParcelType', type: 'number', env: 'POSTA_INTL_PARCEL_TYPE', default: 107, label: { sl: 'Vrsta pošiljke za tujino', en: 'Parcel type for abroad' }, help: { sl: 'Ni na seznamu MojPaket — potrdite pri Pošti.', en: 'Not on the MojPaket list — confirm with Pošta.' } },
      { name: 'apiUrl', type: 'text', env: 'POSTA_API_URL', label: { sl: 'URL servisa (neobvezno)', en: 'Service URL (optional)' } },
    ],
    isConfigured: (s) => hasRequired(def, s),
    connect: (s, extra) =>
      client(
        createConfig({
          user: String(s.user ?? ''),
          pass: String(s.pass ?? ''),
          komitentId: Number(s.komitentId),
          pogodbaId: Number(s.pogodbaId),
          podruznicaId: Number(s.podruznicaId) || 0,
          postaId: s.postaId ? String(s.postaId) : undefined,
          env: s.env === 'production' ? 'production' : 'test',
          apiUrl: s.apiUrl || undefined,
          codCode: s.codCode || undefined,
          codIban: s.codIban || undefined,
          intlParcelType: Number(s.intlParcelType) || undefined,
          timeoutMs: Number(s.timeoutMs) || undefined,
          fetch: extra?.fetch,
        }),
      ),
  }
  return def
}
