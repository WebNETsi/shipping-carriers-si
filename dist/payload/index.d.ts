import * as payload from 'payload';
import { PayloadRequest, Plugin, Endpoint, Payload, Field, CollectionConfig, GlobalConfig } from 'payload';
import { CarrierRates, GeocodedAddress, Cart, PickupPointWithDistance, LatLng, DeliveryOption } from '../checkout/index.js';
import { C as Carrier, c as CarrierClient, A as Address, d as CarrierSettings, a as ShipmentRequest, e as CarrierShipment, T as TrackingStatus, D as DeliveryState, h as ReturnResult, P as PickupPoint } from '../types-BX1N5-0j.js';
import { E as EmailBrand, e as TrackingEmailTextOverrides, L as LabelStore } from '../labelStore-DCHn5Bn9.js';
import { a as LabelFormat } from '../labels-C2Nlp_IH.js';

type Doc = Record<string, any>;
/** What `mapOrder` tells the plugin about an order. Everything is a default the staff can still change in the form. */
type OrderShipment = {
    /** Who the parcel goes to. `country` is ISO alpha-2 (default SI). */
    addressee: Partial<Address>;
    /** Suggested weight of one parcel in grams, packaging included. */
    weightGrams?: number;
    /** Number of parcels (for carriers that take several per shipment). Default 1. */
    parcels?: number;
    /** Cash on delivery to collect (0 / undefined = none). */
    codAmount?: number;
    /** Suggested declared value. The box starts unticked; this is the amount offered when it is ticked. */
    declaredValue?: number;
    /** Carrier to preselect (id). Default: the settings screen's default carrier, else the first configured one. */
    carrier?: string;
    /** Service to preselect — applied when it belongs to the chosen carrier. Default: the carrier's suggestion. */
    service?: string;
    /** Extra services ticked by default. */
    options?: string[];
    /** Parcel shop / locker the customer chose at checkout. */
    pickupPointId?: string;
    /** Delivery instructions for the courier. */
    note?: string;
    /** Shown on tracking and on the COD payment. Default `Narocilo <id>`. */
    reference?: string;
    /** Invoice number for parcels abroad. Default: the order id. */
    invoice?: string;
    /** Pass the customer's e-mail to the carrier for its own notifications. Default true. */
    notifyEmail?: boolean;
    /** A short note under the weight field, e.g. "some items have no weight — weigh the parcel". */
    weightNote?: string;
    /** True when the customer chose to pay on delivery — the form then reminds staff if COD is unticked. */
    payOnDelivery?: boolean;
    /** A note under the "send tracking number" button, e.g. what happens to the order status. */
    trackingNote?: string;
    /** Shown after the tracking e-mail was sent, instead of the plain "E-mail sent." */
    trackingSentMessage?: string;
};
type HookArgs = {
    order: Doc;
    req: PayloadRequest;
    carrier: Carrier;
    client: CarrierClient;
};
/** A hook may return extra order fields; they are saved in the same update. */
type HookResult = void | Doc | Promise<void | Doc>;
/** What a custom e-mail template receives. */
type TrackingEmailContext = {
    order: Doc;
    req: PayloadRequest;
    /** Carrier that shipped the order (undefined for a number typed by hand). */
    carrier?: Carrier;
    /** Carrier name for the text, e.g. 'Pošta Slovenije'. */
    carrierName: string;
    trackingNumber: string;
    trackingUrl: string;
    /** Language the e-mail should be in (from `email.locale`, else the order's `locale` field, else 'sl'). */
    locale: string;
    brand: EmailBrand;
    /** Cash on delivery stored with the shipment (0 when none). */
    codAmount: number;
    orderNumber: string | number;
    /** True when rendering the preview, not sending. */
    preview: boolean;
};
type ShippingEmailOptions = {
    /**
     * Look of the built-in template: logo, colours, font, footer. May depend on
     * the order (one brand per language / domain). Values entered on the settings
     * screen (E-pošta tab) are laid over this. Required unless the settings
     * screen supplies a brand name or you `render` the e-mail yourself.
     */
    brand?: EmailBrand | ((args: {
        order: Doc;
        req: PayloadRequest;
        locale: string;
    }) => EmailBrand | Promise<EmailBrand>);
    /** Recipient. Default: the order's `email` field. */
    to?: (args: {
        order: Doc;
        req: PayloadRequest;
    }) => string | undefined | null;
    /** Language of the e-mail. Default: the order's `locale` field, else 'sl'. */
    locale?: (args: {
        order: Doc;
        req: PayloadRequest;
    }) => string | undefined | null;
    /** Number shown as "Order #…". Default: the order id. */
    orderNumber?: (args: {
        order: Doc;
    }) => string | number;
    /** Change or add texts per language: `{ sl: { heading: '…' } }`. */
    texts?: TrackingEmailTextOverrides;
    from?: string;
    replyTo?: string;
    bcc?: string | string[];
    /** Replace the built-in template with your own HTML. Recipient, sending, preview and `trackingEmailSentAt` stay with the plugin. */
    render?: (ctx: TrackingEmailContext) => {
        subject: string;
        html: string;
        text?: string;
    } | Promise<{
        subject: string;
        html: string;
        text?: string;
    }>;
    /** After the e-mail went out. Return extra order fields (e.g. `{ status: 'shipped' }`) to save them. */
    afterSend?: (ctx: TrackingEmailContext) => HookResult;
};
type ShippingPanelOptions = {
    /** Extra class on the panel's root element, for your admin CSS. */
    className?: string;
    /** Set false to drop the built-in stylesheet entirely and style the `wps-*` classes yourself. Default true. */
    styles?: boolean;
};
type ShippingSettingsOptions = {
    /** Slug of the global. Default `shipping-settings`. */
    slug?: string;
    /** Admin group the global is listed under. */
    group?: string;
    /**
     * Who may read and change the settings (they hold carrier credentials).
     * Default: the plugin's `access`, else whoever passes the orders collection's
     * `update` access without a per-document condition.
     */
    access?: (args: {
        req: PayloadRequest;
    }) => boolean | Promise<boolean>;
    /**
     * Carriers that start switched on (ids, e.g. `['posta']`); the rest start off
     * until someone switches them on at the top of the settings screen. Default: all on.
     * Only a starting value — once saved, the screen decides.
     */
    enabledByDefault?: string[];
    /**
     * Upload collection the e-mail logo is picked from. Default: the collection
     * with the slug `media`, else the first upload collection; `false` leaves the
     * picker out (the logo is then given by URL only).
     */
    mediaCollection?: string | false;
};
type ShippingFieldNames = {
    /** Group field that stores the shipment (carrier, ref, status, …). Default `shipping`. */
    group: string;
    /** Default `trackingNumber`. */
    trackingNumber: string;
    /** Default `trackingUrl`. */
    trackingUrl: string;
    /** Only used with `email` / `sendTracking`. Default `trackingEmailSentAt`. */
    trackingEmailSentAt: string;
    /** Group that stores what the customer chose at checkout (option, price, pickup point). Default `delivery`. */
    delivery: string;
};
type ShippingCheckoutOptions = {
    /** Slug of the collection that holds parcel shops and lockers. Default `shipping-pickup-points`. */
    pointsSlug?: string;
    /**
     * Public endpoints for the storefront (`/api/shipping/options`,
     * `/api/shipping/pickup-points`, `/api/shipping/geocode`). Default true.
     * Set false when you call the server functions from your own routes.
     */
    endpoints?: boolean;
    /** Price lists from code — laid over the settings screen (multi-tenant, or prices kept in git). */
    rates?: (args: {
        req: PayloadRequest;
        carrier: Carrier;
    }) => CarrierRates | null | undefined | Promise<CarrierRates | null | undefined>;
    /**
     * Address → coordinates, used to find the nearest pickup points. Default:
     * Slovenia's Register of Addresses (GURS) for `country` SI, nothing
     * elsewhere. Pass your own for other countries, or false to switch it off.
     */
    geocode?: false | ((args: {
        query: string;
        country: string;
    }) => Promise<GeocodedAddress[]>);
    /** Requests per minute and IP on the public endpoints. Default 60. 0 = no limit. */
    rateLimit?: number;
};
type ShippingPluginOptions = {
    /** The carriers this project can ship with, e.g. `[posta(), dpd(), expressOne()]`. */
    carriers: Carrier[];
    /** Slug of the collection that holds orders. Default `orders`. */
    collection?: string;
    /** Turns one of your orders into shipment defaults. */
    mapOrder: (args: {
        order: Doc;
        req: PayloadRequest;
    }) => OrderShipment | Promise<OrderShipment>;
    /**
     * Adds a settings screen (a Payload global) where carrier credentials, the
     * default carrier, label format, sender address and e-mail branding are
     * entered — read on every request, so changes apply without a rebuild.
     * Empty fields fall back to environment variables. Default true.
     */
    settings?: boolean | ShippingSettingsOptions;
    /**
     * Carrier settings from code — for multi-tenant setups. Laid over the
     * settings screen and the environment. Return null/undefined to add nothing.
     */
    carrierSettings?: (args: {
        req: PayloadRequest;
        carrier: Carrier;
    }) => CarrierSettings | null | undefined | Promise<CarrierSettings | null | undefined>;
    /** Who may use the endpoints. Default: whoever passes the collection's own `update` access for that order. */
    access?: (args: {
        req: PayloadRequest;
        id?: string | number;
    }) => boolean | Promise<boolean>;
    /** Rename the fields the plugin reads and writes. They must be top-level (tabs, rows and collapsibles are fine). */
    fields?: Partial<ShippingFieldNames>;
    /** Add the fields that are missing from the collection. Default true. */
    addFields?: boolean;
    /** Add the admin panel above the order's fields. Default true; set false and place `shippingPanelField()` yourself. An object themes it. */
    panel?: boolean | ShippingPanelOptions;
    /** Let the plugin send the tracking e-mail: a built-in, brandable template in sl / en / de / hr / sr / mk, or your own HTML through `render`. */
    email?: ShippingEmailOptions;
    /** Send the tracking number yourself, bypassing `email` altogether (another mailer, SMS, …). */
    sendTracking?: (args: {
        order: Doc;
        req: PayloadRequest;
        carrier?: Carrier;
        trackingNumber: string;
        trackingUrl: string;
    }) => HookResult;
    hooks?: {
        /** Before anything is sent — throw to stop, with a message for the staff. */
        beforeCreate?: (args: HookArgs & {
            request: ShipmentRequest;
        }) => void | Promise<void>;
        /** The carrier returned the tracking number. */
        afterCreate?: (args: HookArgs & {
            request?: ShipmentRequest;
            shipment: CarrierShipment;
        }) => HookResult;
        /** The shipment was cancelled. */
        afterCancel?: (args: HookArgs & {
            trackingNumber: string;
        }) => HookResult;
        /** The carrier reports a different delivery status than last time. Return order fields to save with it (e.g. `{ status: 'delivered' }`). */
        onDeliveryStatus?: (args: HookArgs & {
            status: TrackingStatus;
            previous: {
                state: DeliveryState;
                text: string;
            };
        }) => HookResult;
        /** A return was created. */
        afterReturn?: (args: HookArgs & {
            result: ReturnResult;
        }) => HookResult;
    };
    /**
     * Checkout: delivery options with prices, pickup points and address search
     * for the storefront, price lists on the settings screen, and a `delivery`
     * group on the order. Default true.
     */
    checkout?: boolean | ShippingCheckoutOptions;
    /**
     * Keep a copy of every label, for every carrier, in `labelStore` — so a reprint never depends on the
     * carrier and there is one archive of what was sent. Default true. With `false` only the carriers that
     * hand a label out once (DPD, GLS) are stored.
     */
    archiveLabels?: boolean;
    /**
     * Delivery-status updates for a cron job: `POST /api/<collection>/shipping/status-sync` with
     * `Authorization: Bearer <secret>`. `secret` defaults to the SHIPPING_CRON_SECRET environment variable
     * (without one only signed-in staff can run it). Each run checks up to `batch` (default 50) shipments
     * that are not delivered yet and not older than `maxAgeDays` (default 30), least recently checked first.
     */
    statusSync?: {
        secret?: string;
        batch?: number;
        maxAgeDays?: number;
    };
    /** Returns (a label for the customer, a courier collection) on the order panel, where the carrier offers them. Default true. */
    returns?: boolean;
    /** "Shipments for the selected orders" above the order list: review, create and print for several orders. Default true. */
    bulk?: boolean;
    /** Where label PDFs are stored for carriers that hand them out only once (DPD). Default: files in `./shipping-labels`. */
    labelStore?: LabelStore;
    /** Passed as `context` on every order update the plugin makes. Default `{ shippingUpdate: true }`. */
    updateContext?: Record<string, unknown>;
    /** Language of messages: follow the admin language (default), or force one. */
    locale?: 'auto' | 'sl' | 'en';
    /** Leave the config untouched. */
    disabled?: boolean;
};
type ResolvedOptions = Required<Pick<ShippingPluginOptions, 'carriers' | 'collection' | 'mapOrder' | 'addFields' | 'updateContext' | 'locale' | 'labelStore'>> & Pick<ShippingPluginOptions, 'access' | 'sendTracking' | 'hooks' | 'email' | 'carrierSettings'> & {
    fields: ShippingFieldNames;
    panel: boolean;
    archiveLabels: boolean;
    statusSync: {
        secret: string;
        batch: number;
        maxAgeDays: number;
    };
    returns: boolean;
    bulk: boolean;
    panelOptions: ShippingPanelOptions;
    /** null when the settings screen is switched off. */
    settings: Required<Pick<ShippingSettingsOptions, 'slug'>> & Pick<ShippingSettingsOptions, 'group' | 'access' | 'enabledByDefault'> & {
        mediaCollection?: string;
    } | null;
    /** The collection already has `processNumber` as a number field (from the Pošta-only package): write numbers, not text. */
    numericProcessNumber?: boolean;
    /** null when checkout is switched off. */
    checkout: (Required<Pick<ShippingCheckoutOptions, 'pointsSlug' | 'endpoints' | 'rateLimit'>> & Pick<ShippingCheckoutOptions, 'rates' | 'geocode'>) | null;
};

/**
 * Adds shipping to an orders collection: the fields that store a shipment, the
 * endpoints that talk to the carriers, a panel on the order screen (create the
 * shipment, print the label, cancel, e-mail the tracking number, order a
 * pickup) and a settings screen for credentials and branding.
 */
declare const shippingPlugin: (options: ShippingPluginOptions) => Plugin;

declare const SETTINGS_SLUG = "shipping-settings";
declare const POINTS_SLUG = "shipping-pickup-points";

/** The price-list fields of one carrier's settings tab. */
declare const ratesFields: (carrier: Carrier) => Field[];
/** What the customer chose at checkout — written by your order code from `verify()`, read by the shipping panel. */
declare const deliveryField: (name?: string) => Field;
/** Parcel shops and lockers, per carrier. Filled by "sync" (carriers with an API list) or "import" (a list you got from the carrier). */
declare function pickupPointsCollection(o: ResolvedOptions, access: (args: {
    req: PayloadRequest;
}) => boolean | Promise<boolean>): CollectionConfig;
type DeliverySelection = {
    cart: Cart;
    optionId: string;
    pickupPointId?: string | null;
    locale?: string;
};
type VerifiedDelivery = {
    option: DeliveryOption;
    point: PickupPoint | null;
    /** Ready to store in the order's delivery group. */
    delivery: Doc;
};
type PointsQuery = {
    carrier: string;
    lat?: number;
    lng?: number;
    q?: string;
    country?: string;
    limit?: number;
    payOnDelivery?: boolean;
};
type PointsResult = {
    points: PickupPointWithDistance[];
    origin?: (LatLng & {
        label?: string;
    }) | null;
    attribution?: string;
};
type ShippingCheckout = {
    /** The delivery options for a cart, cheapest first. */
    options(cart: Cart, opts?: {
        locale?: string;
        req?: PayloadRequest;
    }): Promise<DeliveryOption[]>;
    /** The check to run on the server when the order is placed. Throws `ShippingValidationError` with a message for the customer. */
    verify(sel: DeliverySelection, opts?: {
        req?: PayloadRequest;
    }): Promise<VerifiedDelivery>;
    /** Pickup points of a carrier: nearest to coordinates or to an address, or matching a text. */
    points(q: PointsQuery): Promise<PointsResult>;
    geocode(query: string, country?: string): Promise<{
        results: GeocodedAddress[];
        attribution?: string;
    }>;
    /** Pull the list from the carrier's API into the collection. */
    sync(carrierId: string, opts?: {
        req?: PayloadRequest;
    }): Promise<{
        created: number;
        updated: number;
        deactivated: number;
        total: number;
    }>;
    /** Store a list you got from the carrier some other way. `replace` deactivates stored points that are not in the list. */
    importPoints(carrierId: string, points: PickupPoint[], opts?: {
        replace?: boolean;
    }): Promise<{
        created: number;
        updated: number;
        deactivated: number;
        total: number;
    }>;
};
declare function createCheckout(o: ResolvedOptions, payload: Payload): ShippingCheckout;
/**
 * The checkout functions for your own server code (order creation, a cart
 * route, a script):
 *
 *   const checkout = shippingCheckout(payload)
 *   const { option, delivery } = await checkout.verify({ cart, optionId, pickupPointId })
 */
declare function shippingCheckout(payload: Payload): ShippingCheckout;
/**
 * Root endpoints (`/api/shipping/…`). The first three are public — they are
 * what the storefront calls; the last two need the same access as the settings.
 */
declare function checkoutEndpoints(o: ResolvedOptions, staff: (args: {
    req: PayloadRequest;
}) => boolean | Promise<boolean>): Endpoint[];

declare const SECRET_MASK = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
declare const isEncrypted: (v: unknown) => boolean;
declare function encryptSecret(plain: string, secret: string): string;
/**
 * The plain value. A value without the prefix is returned as it is (entered
 * before encryption existed, or supplied from code). Throws when the value
 * cannot be decrypted — the key changed or the data was altered.
 */
declare function decryptSecret(stored: string, secret: string): string;

declare function settingsGlobal(o: ResolvedOptions, access: (args: {
    req: PayloadRequest;
}) => boolean | Promise<boolean>): GlobalConfig;
/** The settings global's data, or {} when it is switched off / not saved yet. */
declare function loadSettings(o: Pick<ResolvedOptions, 'settings'>, req: PayloadRequest): Promise<Doc>;
type ResolvedCarrier = {
    carrier: Carrier;
    settings: CarrierSettings;
    enabled: boolean;
    configured: boolean;
    client: CarrierClient | null;
    /** Set when a stored credential could not be decrypted (the encryption key changed) — it has to be entered again. */
    problem?: string;
};
/** Environment → settings screen → `carrierSettings` from code, for every carrier. */
declare function resolveCarriers(o: Pick<ResolvedOptions, 'carriers' | 'carrierSettings'> & {
    settings?: ResolvedOptions['settings'];
}, req: PayloadRequest, saved: Doc): Promise<ResolvedCarrier[]>;
declare const generalSettings: (saved: Doc) => {
    defaultCarrier?: string;
    labelFormat: LabelFormat;
    labelMarginMm: number;
    sender: Doc | null;
};
/** The e-mail tab laid over a brand from code. */
declare function brandFromSettings(saved: Doc, base?: EmailBrand): EmailBrand;

declare const PANEL_COMPONENT = "@webnetsi/shipping-carriers/payload/client#ShippingPanel";
type L = string | {
    sl: string;
    en: string;
};
type ChoiceOption = {
    label: L;
    value: string;
};
/**
 * A text field entered through a dropdown. Stored as plain text (no Postgres
 * enum, so a new option never needs a schema change), validated against the
 * options on save.
 */
declare function choiceField(args: {
    name: string;
    label: L;
    options: ChoiceOption[];
    description?: L;
    placeholder?: L;
    multiple?: boolean;
    width?: string;
    required?: boolean;
    index?: boolean;
    allowOther?: boolean;
}): Field;
/** A search box that finds a Slovenian address (GURS) and fills the street / postal code / city fields next to it. */
declare const addressSearchField: (name?: string, targets?: {
    street?: string;
    postalCode?: string;
    city?: string;
}) => Field;
/**
 * The group that stores a shipment. Written by the endpoints, read-only in the
 * admin. `status` is processing | ok | error | cancelled and `carrier` is the
 * carrier id — both text on purpose: a select would be a Postgres enum and a
 * migration every time a value is added.
 */
declare const shippingGroupField: (name?: string) => Field;
declare const trackingNumberField: (name?: string) => Field;
declare const trackingUrlField: (name?: string) => Field;
declare const trackingEmailSentAtField: (name?: string) => Field;
/** Every data field the plugin uses — for placing them yourself (e.g. inside a tab) with `addFields: false`. */
declare const shippingFields: (names?: Partial<ShippingFieldNames>, opts?: {
    sendTracking?: boolean;
}) => Field[];
/** The admin panel as a UI field — for placing it yourself with `panel: false`. */
declare const shippingPanelField: (name?: string, options?: ShippingPanelOptions) => Field;
/**
 * Is a field called `name` already at the document's top level? Looks through
 * the containers that do not nest data: rows, collapsibles and unnamed tabs.
 */
declare function hasField(fields: Field[], name: string): boolean;
/**
 * When the collection already declares the shipment group (for example to keep
 * sub-fields of an earlier integration), add the sub-fields the plugin needs
 * and the group lacks. Returns a new field list; untouched when nothing is missing.
 */
declare function completeGroup(fields: Field[], name: string): Field[];

/** The plugin's endpoints on their own — for wiring them into a collection by hand. Takes the same options as `shippingPlugin`. */
declare const shippingEndpoints: (options: ShippingPluginOptions) => payload.Endpoint[];

export { type DeliverySelection, type HookArgs, type HookResult, type OrderShipment, PANEL_COMPONENT, POINTS_SLUG, type PointsQuery, type PointsResult, SECRET_MASK, SETTINGS_SLUG, type ShippingCheckout, type ShippingCheckoutOptions, type ShippingEmailOptions, type ShippingFieldNames, type ShippingPanelOptions, type ShippingPluginOptions, type ShippingSettingsOptions, type TrackingEmailContext, type VerifiedDelivery, addressSearchField, brandFromSettings, checkoutEndpoints, choiceField, completeGroup, createCheckout, decryptSecret, deliveryField, encryptSecret, generalSettings, hasField, isEncrypted, loadSettings, pickupPointsCollection, ratesFields, resolveCarriers, settingsGlobal, shippingCheckout, shippingEndpoints, shippingFields, shippingGroupField, shippingPanelField, shippingPlugin, trackingEmailSentAtField, trackingNumberField, trackingUrlField };
