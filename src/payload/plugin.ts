import type { CollectionConfig, Config, Field, PayloadRequest, Plugin } from 'payload'
import { addressSearchEndpoint, checkoutEndpoints, CUSTOM_KEY, deliveryField, pickupPointsCollection } from './checkout'
import { carrierCheckEndpoint, carrierStatusEndpoint } from './carrierTools'
import { collectionAllows, createEndpoints, emailPreviewEndpoint, emailTestEndpoint } from './endpoints'
import { BULK_COMPONENT, completeGroup, groupFieldType, hasField, shippingGroupField, shippingPanelField, trackingEmailSentAtField, trackingNumberField, trackingUrlField } from './fields'
import { resolveOptions } from './resolve'
import { settingsGlobal } from './settings'
import type { ShippingPluginOptions } from './types'

/**
 * Adds shipping to an orders collection: the fields that store a shipment, the
 * endpoints that talk to the carriers, a panel on the order screen (create the
 * shipment, print the label, cancel, e-mail the tracking number, order a
 * pickup) and a settings screen for credentials and branding.
 */
export const shippingPlugin =
  (options: ShippingPluginOptions): Plugin =>
  (incoming: Config): Config => {
    if (options.disabled) return incoming
    if (typeof options?.mapOrder !== 'function') throw new Error('@webnetsi/shipping-carriers: shippingPlugin needs a mapOrder function.')
    if (!Array.isArray(options.carriers) || !options.carriers.length) throw new Error('@webnetsi/shipping-carriers: shippingPlugin needs at least one carrier, e.g. carriers: [posta()].')
    const ids = options.carriers.map((c) => c.id)
    if (new Set(ids).size !== ids.length) throw new Error(`@webnetsi/shipping-carriers: each carrier may be listed once (got ${ids.join(', ')}).`)
    const o = resolveOptions(options)
    const collections = incoming.collections ?? []
    if (!collections.some((c) => c.slug === o.collection)) {
      throw new Error(`@webnetsi/shipping-carriers: collection "${o.collection}" not found. Set the "collection" option to your orders collection.`)
    }
    if (o.settings) {
      // Where the e-mail logo is picked from: the named upload collection, else `media`, else the first upload collection.
      const wanted = typeof options.settings === 'object' ? options.settings?.mediaCollection : undefined
      const uploads = collections.filter((c) => Boolean(c.upload))
      o.settings.mediaCollection = wanted === false ? undefined : typeof wanted === 'string' ? (uploads.some((c) => c.slug === wanted) ? wanted : undefined) : (uploads.find((c) => c.slug === 'media') ?? uploads[0])?.slug
      if (typeof wanted === 'string' && !o.settings.mediaCollection) throw new Error(`@webnetsi/shipping-carriers: settings.mediaCollection "${wanted}" is not an upload collection in this config.`)
    }
    if (o.settings && (incoming.globals ?? []).some((g) => g.slug === o.settings!.slug)) {
      throw new Error(`@webnetsi/shipping-carriers: a global with the slug "${o.settings.slug}" already exists. Set settings.slug to another name.`)
    }

    /** The settings hold credentials: same gate as the endpoints, without a per-order condition. */
    const settingsAccess = async ({ req }: { req: PayloadRequest }) => {
      if (o.settings?.access) return Boolean(await o.settings.access({ req }))
      if (o.access) return Boolean(await o.access({ req }))
      return collectionAllows(o.collection, req)
    }

    if (o.checkout && collections.some((c) => c.slug === o.checkout!.pointsSlug)) {
      throw new Error(`@webnetsi/shipping-carriers: a collection with the slug "${o.checkout.pointsSlug}" already exists. Set checkout.pointsSlug to another name.`)
    }

    return {
      ...incoming,
      custom: { ...(incoming.custom ?? {}), [CUSTOM_KEY]: o },
      endpoints: [...(incoming.endpoints ?? []), ...(o.settings ? [addressSearchEndpoint(settingsAccess), carrierStatusEndpoint(o, settingsAccess), carrierCheckEndpoint(o, settingsAccess), ...(o.sendTracking ? [] : [emailPreviewEndpoint(o, settingsAccess), emailTestEndpoint(o, settingsAccess)])] : []), ...(o.checkout ? checkoutEndpoints(o, settingsAccess) : [])],
      globals: o.settings ? [...(incoming.globals ?? []), settingsGlobal(o, settingsAccess)] : incoming.globals,
      collections: [...collections, ...(o.checkout ? [pickupPointsCollection(o, settingsAccess)] : [])].map((c): CollectionConfig => {
        if (c.slug !== o.collection) return c
        const fields: Field[] = [...c.fields]
        if (o.addFields) {
          const F = o.fields
          if (!hasField(fields, F.trackingNumber)) fields.push(trackingNumberField(F.trackingNumber))
          if (!hasField(fields, F.trackingUrl)) fields.push(trackingUrlField(F.trackingUrl))
          if ((o.sendTracking || o.email) && !hasField(fields, F.trackingEmailSentAt)) fields.push(trackingEmailSentAtField(F.trackingEmailSentAt))
          if (!hasField(fields, F.group)) fields.push(shippingGroupField(F.group))
          else fields.splice(0, fields.length, ...completeGroup(fields, F.group))
          if (o.checkout && !hasField(fields, F.delivery)) fields.push(deliveryField(F.delivery))
        }
        o.numericProcessNumber = groupFieldType(fields, o.fields.group, 'processNumber') === 'number'
        if (o.panel && !hasField(fields, 'shippingPanel')) fields.unshift(shippingPanelField('shippingPanel', o.panelOptions))
        // "Shipments for the selected orders" above the order list.
        const admin = o.bulk
          ? { ...(c.admin ?? {}), components: { ...(c.admin?.components ?? {}), beforeListTable: [...(c.admin?.components?.beforeListTable ?? []), { path: BULK_COMPONENT, clientProps: { collection: o.collection } }] } }
          : c.admin
        return { ...c, ...(admin ? { admin } : {}), fields, endpoints: c.endpoints === false ? false : [...(c.endpoints ?? []), ...createEndpoints(o)] }
      }),
    }
  }
