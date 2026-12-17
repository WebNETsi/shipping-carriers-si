import type { PayloadRequest } from 'payload'
import type { CarrierRates, GeocodedAddress } from '../checkout'
import type { Address, Carrier, CarrierClient, CarrierSettings, CarrierShipment, DeliveryState, EmailBrand, LabelStore, ReturnResult, ShipmentRequest, TrackingEmailTextOverrides, TrackingStatus } from '../index'

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Doc = Record<string, any>

/** What `mapOrder` tells the plugin about an order. Everything is a default the staff can still change in the form. */
export type OrderShipment = {
  /** Who the parcel goes to. `country` is ISO alpha-2 (default SI). */
  addressee: Partial<Address>
  /** Suggested weight of one parcel in grams, packaging included. */
  weightGrams?: number
  /** Number of parcels (for carriers that take several per shipment). Default 1. */
  parcels?: number
  /** Cash on delivery to collect (0 / undefined = none). */
  codAmount?: number
  /** Suggested declared value. The box starts unticked; this is the amount offered when it is ticked. */
  declaredValue?: number
  /** Carrier to preselect (id). Default: the settings screen's default carrier, else the first configured one. */
  carrier?: string
  /** Service to preselect — applied when it belongs to the chosen carrier. Default: the carrier's suggestion. */
  service?: string
  /** Extra services ticked by default. */
  options?: string[]
  /** Parcel shop / locker the customer chose at checkout. */
  pickupPointId?: string
  /** Delivery instructions for the courier. */
  note?: string
  /** Shown on tracking and on the COD payment. Default `Narocilo <id>`. */
  reference?: string
  /** Invoice number for parcels abroad. Default: the order id. */
  invoice?: string
  /** Pass the customer's e-mail to the carrier for its own notifications. Default true. */
  notifyEmail?: boolean
  /** A short note under the weight field, e.g. "some items have no weight — weigh the parcel". */
  weightNote?: string
  /** True when the customer chose to pay on delivery — the form then reminds staff if COD is unticked. */
  payOnDelivery?: boolean
  /** A note under the "send tracking number" button, e.g. what happens to the order status. */
  trackingNote?: string
  /** Shown after the tracking e-mail was sent, instead of the plain "E-mail sent." */
  trackingSentMessage?: string
}

export type HookArgs = { order: Doc; req: PayloadRequest; carrier: Carrier; client: CarrierClient }
/** A hook may return extra order fields; they are saved in the same update. */
export type HookResult = void | Doc | Promise<void | Doc>

/** What a custom e-mail template receives. */
export type TrackingEmailContext = {
  order: Doc
  req: PayloadRequest
  /** Carrier that shipped the order (undefined for a number typed by hand). */
  carrier?: Carrier
  /** Carrier name for the text, e.g. 'Pošta Slovenije'. */
  carrierName: string
  trackingNumber: string
  trackingUrl: string
  /** Language the e-mail should be in (from `email.locale`, else the order's `locale` field, else 'sl'). */
  locale: string
  brand: EmailBrand
  /** Cash on delivery stored with the shipment (0 when none). */
  codAmount: number
  orderNumber: string | number
  /** True when rendering the preview, not sending. */
  preview: boolean
}

export type ShippingEmailOptions = {
  /**
   * Look of the built-in template: logo, colours, font, footer. May depend on
   * the order (one brand per language / domain). Values entered on the settings
   * screen (E-pošta tab) are laid over this. Required unless the settings
   * screen supplies a brand name or you `render` the e-mail yourself.
   */
  brand?: EmailBrand | ((args: { order: Doc; req: PayloadRequest; locale: string }) => EmailBrand | Promise<EmailBrand>)
  /** Recipient. Default: the order's `email` field. */
  to?: (args: { order: Doc; req: PayloadRequest }) => string | undefined | null
  /** Language of the e-mail. Default: the order's `locale` field, else 'sl'. */
  locale?: (args: { order: Doc; req: PayloadRequest }) => string | undefined | null
  /** Number shown as "Order #…". Default: the order id. */
  orderNumber?: (args: { order: Doc }) => string | number
  /** Change or add texts per language: `{ sl: { heading: '…' } }`. */
  texts?: TrackingEmailTextOverrides
  from?: string
  replyTo?: string
  bcc?: string | string[]
  /** Replace the built-in template with your own HTML. Recipient, sending, preview and `trackingEmailSentAt` stay with the plugin. */
  render?: (ctx: TrackingEmailContext) => { subject: string; html: string; text?: string } | Promise<{ subject: string; html: string; text?: string }>
  /** After the e-mail went out. Return extra order fields (e.g. `{ status: 'shipped' }`) to save them. */
  afterSend?: (ctx: TrackingEmailContext) => HookResult
}

export type ShippingPanelOptions = {
  /** Extra class on the panel's root element, for your admin CSS. */
  className?: string
  /** Set false to drop the built-in stylesheet entirely and style the `wps-*` classes yourself. Default true. */
  styles?: boolean
}

export type ShippingSettingsOptions = {
  /** Slug of the global. Default `shipping-settings`. */
  slug?: string
  /** Admin group the global is listed under. */
  group?: string
  /**
   * Who may read and change the settings (they hold carrier credentials).
   * Default: the plugin's `access`, else whoever passes the orders collection's
   * `update` access without a per-document condition.
   */
  access?: (args: { req: PayloadRequest }) => boolean | Promise<boolean>
  /**
   * Carriers that start switched on (ids, e.g. `['posta']`); the rest start off
   * until someone switches them on at the top of the settings screen. Default: all on.
   * Only a starting value — once saved, the screen decides.
   */
  enabledByDefault?: string[]
  /**
   * Upload collection the e-mail logo is picked from. Default: the collection
   * with the slug `media`, else the first upload collection; `false` leaves the
   * picker out (the logo is then given by URL only).
   */
  mediaCollection?: string | false
}

export type ShippingFieldNames = {
  /** Group field that stores the shipment (carrier, ref, status, …). Default `shipping`. */
  group: string
  /** Default `trackingNumber`. */
  trackingNumber: string
  /** Default `trackingUrl`. */
  trackingUrl: string
  /** Only used with `email` / `sendTracking`. Default `trackingEmailSentAt`. */
  trackingEmailSentAt: string
  /** Group that stores what the customer chose at checkout (option, price, pickup point). Default `delivery`. */
  delivery: string
}

export type ShippingCheckoutOptions = {
  /** Slug of the collection that holds parcel shops and lockers. Default `shipping-pickup-points`. */
  pointsSlug?: string
  /**
   * Public endpoints for the storefront (`/api/shipping/options`,
   * `/api/shipping/pickup-points`, `/api/shipping/geocode`). Default true.
   * Set false when you call the server functions from your own routes.
   */
  endpoints?: boolean
  /** Price lists from code — laid over the settings screen (multi-tenant, or prices kept in git). */
  rates?: (args: { req: PayloadRequest; carrier: Carrier }) => CarrierRates | null | undefined | Promise<CarrierRates | null | undefined>
  /**
   * Address → coordinates, used to find the nearest pickup points. Default:
   * Slovenia's Register of Addresses (GURS) for `country` SI, nothing
   * elsewhere. Pass your own for other countries, or false to switch it off.
   */
  geocode?: false | ((args: { query: string; country: string }) => Promise<GeocodedAddress[]>)
  /** Requests per minute and IP on the public endpoints. Default 60. 0 = no limit. */
  rateLimit?: number
}

export type ShippingPluginOptions = {
  /** The carriers this project can ship with, e.g. `[posta(), dpd(), expressOne()]`. */
  carriers: Carrier[]
  /** Slug of the collection that holds orders. Default `orders`. */
  collection?: string
  /** Turns one of your orders into shipment defaults. */
  mapOrder: (args: { order: Doc; req: PayloadRequest }) => OrderShipment | Promise<OrderShipment>
  /**
   * Adds a settings screen (a Payload global) where carrier credentials, the
   * default carrier, label format, sender address and e-mail branding are
   * entered — read on every request, so changes apply without a rebuild.
   * Empty fields fall back to environment variables. Default true.
   */
  settings?: boolean | ShippingSettingsOptions
  /**
   * Carrier settings from code — for multi-tenant setups. Laid over the
   * settings screen and the environment. Return null/undefined to add nothing.
   */
  carrierSettings?: (args: { req: PayloadRequest; carrier: Carrier }) => CarrierSettings | null | undefined | Promise<CarrierSettings | null | undefined>
  /** Who may use the endpoints. Default: whoever passes the collection's own `update` access for that order. */
  access?: (args: { req: PayloadRequest; id?: string | number }) => boolean | Promise<boolean>
  /** Rename the fields the plugin reads and writes. They must be top-level (tabs, rows and collapsibles are fine). */
  fields?: Partial<ShippingFieldNames>
  /** Add the fields that are missing from the collection. Default true. */
  addFields?: boolean
  /** Add the admin panel above the order's fields. Default true; set false and place `shippingPanelField()` yourself. An object themes it. */
  panel?: boolean | ShippingPanelOptions
  /** Let the plugin send the tracking e-mail: a built-in, brandable template in sl / en / de / hr / sr / mk, or your own HTML through `render`. */
  email?: ShippingEmailOptions
  /** Send the tracking number yourself, bypassing `email` altogether (another mailer, SMS, …). */
  sendTracking?: (args: { order: Doc; req: PayloadRequest; carrier?: Carrier; trackingNumber: string; trackingUrl: string }) => HookResult
  hooks?: {
    /** Before anything is sent — throw to stop, with a message for the staff. */
    beforeCreate?: (args: HookArgs & { request: ShipmentRequest }) => void | Promise<void>
    /** The carrier returned the tracking number. */
    afterCreate?: (args: HookArgs & { request?: ShipmentRequest; shipment: CarrierShipment }) => HookResult
    /** The shipment was cancelled. */
    afterCancel?: (args: HookArgs & { trackingNumber: string }) => HookResult
    /** The carrier reports a different delivery status than last time. Return order fields to save with it (e.g. `{ status: 'delivered' }`). */
    onDeliveryStatus?: (args: HookArgs & { status: TrackingStatus; previous: { state: DeliveryState; text: string } }) => HookResult
    /** A return was created. */
    afterReturn?: (args: HookArgs & { result: ReturnResult }) => HookResult
  }
  /**
   * Checkout: delivery options with prices, pickup points and address search
   * for the storefront, price lists on the settings screen, and a `delivery`
   * group on the order. Default true.
   */
  checkout?: boolean | ShippingCheckoutOptions
  /**
   * Keep a copy of every label, for every carrier, in `labelStore` — so a reprint never depends on the
   * carrier and there is one archive of what was sent. Default true. With `false` only the carriers that
   * hand a label out once (DPD, GLS) are stored.
   */
  archiveLabels?: boolean
  /**
   * Delivery-status updates for a cron job: `POST /api/<collection>/shipping/status-sync` with
   * `Authorization: Bearer <secret>`. `secret` defaults to the SHIPPING_CRON_SECRET environment variable
   * (without one only signed-in staff can run it). Each run checks up to `batch` (default 50) shipments
   * that are not delivered yet and not older than `maxAgeDays` (default 30), least recently checked first.
   */
  statusSync?: { secret?: string; batch?: number; maxAgeDays?: number }
  /** Returns (a label for the customer, a courier collection) on the order panel, where the carrier offers them. Default true. */
  returns?: boolean
  /** "Shipments for the selected orders" above the order list: review, create and print for several orders. Default true. */
  bulk?: boolean
  /** Where label PDFs are stored for carriers that hand them out only once (DPD). Default: files in `./shipping-labels`. */
  labelStore?: LabelStore
  /** Passed as `context` on every order update the plugin makes. Default `{ shippingUpdate: true }`. */
  updateContext?: Record<string, unknown>
  /** Language of messages: follow the admin language (default), or force one. */
  locale?: 'auto' | 'sl' | 'en'
  /** Leave the config untouched. */
  disabled?: boolean
}

export type ResolvedOptions = Required<Pick<ShippingPluginOptions, 'carriers' | 'collection' | 'mapOrder' | 'addFields' | 'updateContext' | 'locale' | 'labelStore'>> &
  Pick<ShippingPluginOptions, 'access' | 'sendTracking' | 'hooks' | 'email' | 'carrierSettings'> & {
    fields: ShippingFieldNames
    panel: boolean
    archiveLabels: boolean
    statusSync: { secret: string; batch: number; maxAgeDays: number }
    returns: boolean
    bulk: boolean
    panelOptions: ShippingPanelOptions
    /** null when the settings screen is switched off. */
    settings: Required<Pick<ShippingSettingsOptions, 'slug'>> & Pick<ShippingSettingsOptions, 'group' | 'access' | 'enabledByDefault'> & { mediaCollection?: string } | null
    /** The collection already has `processNumber` as a number field (from the Pošta-only package): write numbers, not text. */
    numericProcessNumber?: boolean
    /** null when checkout is switched off. */
    checkout: (Required<Pick<ShippingCheckoutOptions, 'pointsSlug' | 'endpoints' | 'rateLimit'>> & Pick<ShippingCheckoutOptions, 'rates' | 'geocode'>) | null
  }
