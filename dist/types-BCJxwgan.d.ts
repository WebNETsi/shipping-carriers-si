/**
 * The contract every carrier implements. A carrier is a *definition* (what it
 * can do, which settings it needs) plus `connect(settings)`, which returns a
 * client bound to one set of credentials. Nothing reads `process.env` except
 * `settingsFromEnv()`.
 */
type Locale = 'sl' | 'en';
type Address = {
    name: string;
    /** Second name line — usually the company or contact person. */
    name2?: string;
    /** Street with the house number ("Celovška cesta 492"). Carriers that need the number apart split it themselves. */
    street: string;
    /** Only when it is known separately; otherwise it is taken from `street`. */
    houseNumber?: string;
    postalCode: string;
    city: string;
    /** ISO 3166 alpha-2. */
    country: string;
    phone: string;
    email?: string;
};
type ShipmentRequest = {
    /** Carrier-specific service / parcel type id — one of `client.services()`. */
    service: string;
    /** Weight of ONE parcel in grams. */
    weightGrams: number;
    /** Number of parcels in the shipment. Default 1. */
    parcels?: number;
    /** Cash on delivery for the whole shipment; 0 / omitted = none. */
    codAmount?: number | null;
    /** Declared / insured value. */
    declaredValue?: number | null;
    /** Extra service codes — from `client.options()`. */
    options: string[];
    addressee: Address;
    /** Your order number — shown on tracking and on the COD payment. */
    reference: string;
    /** Invoice number for parcels abroad. */
    invoice?: string;
    /** Parcel shop / locker id, for services with `pickupPoint: true`. */
    pickupPointId?: string;
    /** Length, width, height in cm, for services with `dimensions: true`. */
    dimensionsCm?: [number, number, number];
    /** Delivery instructions for the courier. */
    note?: string;
};
type ShipmentParcel = {
    trackingNumber: string;
    trackingUrl: string;
};
type CarrierShipment = {
    /**
     * ok          created, `parcels` hold the tracking numbers
     * processing  the carrier has not finished yet — call `refresh(ref)` later
     * error       the carrier refused the data, see `error`
     */
    state: 'ok' | 'processing' | 'error';
    /** The carrier's handle for this shipment (Pošta: submission GUID; DPD: parcel numbers; Express One: shipment id). Keep it. */
    ref: string;
    parcels: ShipmentParcel[];
    trackingNumber?: string;
    trackingUrl?: string;
    error?: string;
    /** Number of the handover list, when the carrier assigns one at creation. */
    processNumber?: number | string;
    /** The A6 label PDF, when the carrier hands it over at creation. */
    label?: Buffer;
};
type ServiceDef = {
    id: string;
    label: string;
    maxGrams?: number;
    /** true: home country only · false: abroad only · undefined: both. */
    domestic?: boolean;
    /** Cash on delivery is possible. Default true. */
    cod?: boolean;
    /** Needs `pickupPointId`. */
    pickupPoint?: boolean;
    /** Needs `dimensionsCm`. */
    dimensions?: boolean;
};
type OptionDef = {
    code: string;
    label: string;
    services?: string[];
};
type PickupPoint = {
    id: string;
    name: string;
    /** ISO alpha-2. */
    country?: string;
    type?: string;
    street?: string;
    postalCode?: string;
    city?: string;
    lat?: number;
    lng?: number;
    cod?: boolean;
};
type ShipmentHandle = {
    ref: string;
    trackingNumbers: string[];
};
type PickupRequest = {
    from: Date;
    to: Date;
    parcels?: number;
    note?: string;
    /** Where the courier collects. Carriers that know the sender from the account ignore it. */
    address?: {
        name: string;
        street: string;
        postalCode: string;
        city: string;
        contact?: string;
        phone?: string;
    };
    /** Limit the pickup to these shipments, where the carrier supports it. */
    refs?: string[];
};
/** Where a parcel is, in terms every carrier can be mapped to. `unknown` = the carrier's wording could not be placed. */
type DeliveryState = 'created' | 'in_transit' | 'out_for_delivery' | 'ready_for_pickup' | 'delivered' | 'returned' | 'problem' | 'cancelled' | 'unknown';
declare const DELIVERY_STATES: DeliveryState[];
/** States after which a parcel is no longer asked about. */
declare const FINAL_DELIVERY_STATES: DeliveryState[];
type TrackingStatus = {
    state: DeliveryState;
    /** The status as the carrier words it. */
    text: string;
    /** The carrier's own code, when it has one. */
    code?: string;
    /** When the carrier recorded it (ISO), when it says. */
    at?: string;
};
/**
 * A return: the customer sends goods back to the shop.
 *  - `label`  — a label the customer puts on the parcel and hands in at the carrier's point
 *  - `pickup` — the courier collects the parcel at the customer's address
 */
type ReturnRequest = {
    kind: 'label' | 'pickup';
    /** The customer: who sends the parcel back. */
    from: Address;
    /** The shop: where it goes. Carriers that know it from the account ignore it. */
    to?: {
        name: string;
        street: string;
        postalCode: string;
        city: string;
        country?: string;
        contact?: string;
        phone?: string;
        email?: string;
    };
    weightGrams: number;
    parcels?: number;
    /** Your reference, e.g. the order number. */
    reference: string;
    /** Tracking number of the parcel being returned, when known. */
    originalTrackingNumber?: string;
    /** Preferred collection day (YYYY-MM-DD) for `pickup`. */
    pickupDate?: string;
    note?: string;
};
type ReturnResult = {
    kind: 'label' | 'pickup';
    /** Empty when the carrier assigns the number later (DPD collection requests: on the day of collection). */
    trackingNumber: string;
    trackingUrl?: string;
    /** The carrier's handle for the return (parcel ids, a collection reference). */
    ref: string;
    /** The label as an A6 PDF, for `label` returns (and pickups where the carrier hands one out). */
    label?: Buffer;
    /** Something the staff should know, in the requested language. */
    note?: string;
};
type CarrierCapabilities = {
    cod: boolean;
    declaredValue: boolean;
    /** Several parcels in one shipment. */
    multiParcel: boolean;
    /** A daily handover list / manifest PDF. */
    manifest: boolean;
    /** The manifest call needs the `ref` of one of that day's shipments. */
    manifestNeedsRef?: boolean;
    /** Courier pickup can be ordered through the API. */
    pickup: boolean;
    /** Creation can come back `processing`. */
    refresh: boolean;
    /** The label can be fetched only once — it must be stored at creation. */
    storeLabel: boolean;
    pickupPoints: boolean;
    /** Delivery to a parcel shop / locker is possible (the carrier has a service with `pickupPoint: true`). */
    pickupDelivery?: boolean;
    status: boolean;
    /** Returns the carrier can create through its service. Absent = none. */
    returns?: {
        label?: boolean;
        pickup?: boolean;
    };
};
/** One setting a carrier needs. Drives the Payload settings screen and `settingsFromEnv()`. */
type SettingField = {
    name: string;
    label: {
        sl: string;
        en: string;
    };
    /** `addressSearch` is not a setting: it is a search box on the settings screen that fills the fields named in `targets`. */
    type: 'text' | 'secret' | 'number' | 'checkbox' | 'select' | 'addressSearch';
    targets?: {
        street?: string;
        postalCode?: string;
        city?: string;
    };
    options?: {
        label: string;
        value: string;
    }[];
    /** Environment variable that supplies it when the settings screen is empty. */
    env?: string;
    default?: string | number | boolean;
    required?: boolean;
    /**
     * The same thing is already entered once for the whole shop (the sender address on the general
     * tab of the settings screen): when this field is empty, that value is used. Names the part of
     * the shop's address it takes.
     */
    shared?: 'name' | 'street' | 'postalCode' | 'city' | 'contact' | 'phone' | 'email';
    help?: {
        sl: string;
        en: string;
    };
};
type CarrierSettings = Record<string, any>;
type CarrierClient = {
    /** true when talking to the carrier's test environment. */
    test: boolean;
    services(locale?: Locale): ServiceDef[];
    options(locale?: Locale): OptionDef[];
    /** A sensible default service for the weight and destination. */
    suggestService(args: {
        grams: number;
        country: string;
    }): string;
    /** Problems the carrier would reject anyway — in plain Slovenian (or English). Empty = send it. */
    validate(req: ShipmentRequest, locale?: Locale): string[];
    create(req: ShipmentRequest, opts?: {
        locale?: Locale;
        onSubmitted?: (ref: string) => void | Promise<void>;
        waitMs?: number;
    }): Promise<CarrierShipment>;
    refresh?(ref: string, opts?: {
        locale?: Locale;
        waitMs?: number;
    }): Promise<CarrierShipment>;
    /** The label as an A6 PDF, one page per parcel. */
    label(shipment: ShipmentHandle): Promise<Buffer>;
    /** The carrier's own A4 sheet, when it has one (otherwise the package lays A6 labels out itself). */
    labelA4?(shipment: ShipmentHandle): Promise<Buffer>;
    cancel(shipment: ShipmentHandle): Promise<void>;
    manifest?(args: {
        date: string;
        ref?: string;
    }): Promise<Buffer>;
    requestPickup?(req: PickupRequest): Promise<{
        ref: string;
        document?: Buffer;
    }>;
    cancelPickup?(ref: string): Promise<void>;
    /** Latest tracking status as the carrier words it. */
    status?(trackingNumber: string): Promise<string>;
    /** Latest tracking status with a state the package understands. Preferred over `status` when present. */
    track?(shipment: ShipmentHandle): Promise<TrackingStatus>;
    /** Create a return (see `capabilities.returns`). */
    createReturn?(req: ReturnRequest, opts?: {
        locale?: Locale;
    }): Promise<ReturnResult>;
    pickupPoints?(): Promise<PickupPoint[]>;
    /** Verifies the credentials without creating anything. Returns a short description of what answered. */
    check(): Promise<string>;
    trackingUrl(trackingNumber: string): string;
};
type Carrier = {
    id: string;
    /** Display name, also used in the tracking e-mail. */
    name: string;
    /** ISO alpha-2 of the country whose domestic services it offers. */
    homeCountry: string;
    capabilities: CarrierCapabilities;
    settings: SettingField[];
    /** Are the required settings present? */
    isConfigured(settings: CarrierSettings): boolean;
    connect(settings: CarrierSettings, extra?: {
        fetch?: typeof fetch;
    }): CarrierClient;
};
/** Settings for a carrier from environment variables, using each field's `env` name and default. */
declare function settingsFromEnv(carrier: Pick<Carrier, 'settings'>, env?: Record<string, string | undefined>): CarrierSettings;
/** Name of the switch on a carrier's settings: "use the shop's sender address" (on unless saved as false). */
declare const USE_SHOP_SENDER = "useShopSender";
/** Does the carrier take its sender address from the shop's? True unless switched off; false for a carrier with no `shared` settings. */
declare const usesShopSender: (carrier: Pick<Carrier, "settings">, saved: Record<string, unknown> | null | undefined) => boolean;
/**
 * Fills the settings a carrier shares with the shop (`shared` fields) from the shop's own address.
 * By default only where the carrier's setting is still empty; with `prefer` the shop's value wins
 * wherever the shop has one (the carrier's own value is then only a fallback).
 */
declare function fillShared(carrier: Pick<Carrier, 'settings'>, settings: CarrierSettings, shop: Record<string, unknown> | null | undefined, opts?: {
    prefer?: boolean;
}): CarrierSettings;
/** `overrides` on top of `base`, ignoring empty values — so an empty field on the settings screen falls back to the environment. */
declare function mergeSettings(base: CarrierSettings, overrides: CarrierSettings | null | undefined): CarrierSettings;
/** True when every `required` setting has a value. */
declare const hasRequired: (carrier: Pick<Carrier, "settings">, s: CarrierSettings) => boolean;

export { type Address as A, type Carrier as C, type DeliveryState as D, FINAL_DELIVERY_STATES as F, type Locale as L, type OptionDef as O, type PickupPoint as P, type ReturnRequest as R, type ServiceDef as S, type TrackingStatus as T, USE_SHOP_SENDER as U, type ShipmentRequest as a, type CarrierCapabilities as b, type CarrierClient as c, type CarrierSettings as d, type CarrierShipment as e, DELIVERY_STATES as f, type PickupRequest as g, type ReturnResult as h, type SettingField as i, type ShipmentHandle as j, type ShipmentParcel as k, fillShared as l, hasRequired as m, mergeSettings as n, settingsFromEnv as s, usesShopSender as u };
