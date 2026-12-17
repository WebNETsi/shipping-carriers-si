import { fileLabelStore } from '../labelStore'
import type { ResolvedOptions, ShippingPluginOptions } from './types'

export const SETTINGS_SLUG = 'shipping-settings'
export const POINTS_SLUG = 'shipping-pickup-points'

export const resolveOptions = (o: ShippingPluginOptions): ResolvedOptions => ({
  carriers: o.carriers ?? [],
  collection: o.collection || 'orders',
  mapOrder: o.mapOrder,
  access: o.access,
  sendTracking: o.sendTracking,
  email: o.email,
  hooks: o.hooks,
  carrierSettings: o.carrierSettings,
  addFields: o.addFields !== false,
  panel: o.panel !== false,
  panelOptions: typeof o.panel === 'object' && o.panel ? o.panel : {},
  settings:
    o.settings === false
      ? null
      : { slug: (typeof o.settings === 'object' && o.settings?.slug) || SETTINGS_SLUG, group: typeof o.settings === 'object' ? o.settings?.group : undefined, access: typeof o.settings === 'object' ? o.settings?.access : undefined, enabledByDefault: typeof o.settings === 'object' && Array.isArray(o.settings?.enabledByDefault) ? o.settings.enabledByDefault.map(String) : undefined, mediaCollection: typeof o.settings === 'object' && typeof o.settings?.mediaCollection === 'string' ? o.settings.mediaCollection : undefined },
  checkout:
    o.checkout === false
      ? null
      : (() => {
          const c = typeof o.checkout === 'object' && o.checkout ? o.checkout : {}
          return { pointsSlug: c.pointsSlug || POINTS_SLUG, endpoints: c.endpoints !== false, rateLimit: c.rateLimit ?? 60, rates: c.rates, geocode: c.geocode }
        })(),
  labelStore: o.labelStore ?? fileLabelStore(),
  updateContext: o.updateContext ?? { shippingUpdate: true },
  archiveLabels: o.archiveLabels !== false,
  statusSync: {
    secret: String(o.statusSync?.secret ?? process.env.SHIPPING_CRON_SECRET ?? ''),
    batch: Math.min(500, Math.max(1, Math.round(Number(o.statusSync?.batch) || 50))),
    maxAgeDays: Math.min(365, Math.max(1, Math.round(Number(o.statusSync?.maxAgeDays) || 30))),
  },
  returns: o.returns !== false,
  bulk: o.bulk !== false,
  locale: o.locale ?? 'auto',
  fields: {
    group: o.fields?.group || 'shipping',
    trackingNumber: o.fields?.trackingNumber || 'trackingNumber',
    trackingUrl: o.fields?.trackingUrl || 'trackingUrl',
    trackingEmailSentAt: o.fields?.trackingEmailSentAt || 'trackingEmailSentAt',
    delivery: o.fields?.delivery || 'delivery',
  },
})
