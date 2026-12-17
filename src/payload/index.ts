import { createEndpoints } from './endpoints'
import { resolveOptions } from './resolve'
import type { ShippingPluginOptions } from './types'

export { shippingPlugin } from './plugin'

/** The plugin's endpoints on their own — for wiring them into a collection by hand. Takes the same options as `shippingPlugin`. */
export const shippingEndpoints = (options: ShippingPluginOptions) => createEndpoints(resolveOptions(options))

export { POINTS_SLUG, SETTINGS_SLUG } from './resolve'
export {
  checkoutEndpoints,
  createCheckout,
  deliveryField,
  pickupPointsCollection,
  ratesFields,
  shippingCheckout,
  type DeliverySelection,
  type PointsQuery,
  type PointsResult,
  type ShippingCheckout,
  type VerifiedDelivery,
} from './checkout'
export { decryptSecret, encryptSecret, isEncrypted, SECRET_MASK } from './secrets'
export { brandFromSettings, generalSettings, loadSettings, resolveCarriers, settingsGlobal } from './settings'
export {
  completeGroup,
  addressSearchField,
  choiceField,
  hasField,
  PANEL_COMPONENT,
  shippingFields,
  shippingGroupField,
  shippingPanelField,
  trackingEmailSentAtField,
  trackingNumberField,
  trackingUrlField,
} from './fields'
export type {
  HookArgs,
  HookResult,
  OrderShipment,
  ShippingCheckoutOptions,
  ShippingEmailOptions,
  ShippingFieldNames,
  ShippingPanelOptions,
  ShippingPluginOptions,
  ShippingSettingsOptions,
  TrackingEmailContext,
} from './types'
