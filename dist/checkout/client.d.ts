import React from 'react';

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

/**
 * Delivery options and prices for a cart.
 *
 * Every carrier has a price list per delivery type — to the door, or to a
 * parcel shop / locker. A price list is a set of zones (groups of countries);
 * a zone has weight brackets and, optionally, a free-shipping threshold.
 *
 * `quoteOptions` is a pure function: the same cart and price lists always give
 * the same answer. Run it in the browser's name to show the options, and run
 * it again on the server when the order is placed (`verifySelection`) — never
 * trust a price that came back from the browser.
 */
type DeliveryType = 'door' | 'pickup';
type Cart = {
    /** Destination, ISO alpha-2. */
    country: string;
    /** Total weight, packaging included. */
    weightGrams: number;
    /** Value of the goods the free-shipping threshold is compared with. */
    value: number;
    /** The customer pays on delivery: options without COD are left out and the COD fee is added. */
    payOnDelivery?: boolean;
    /** Bulky / freight goods: never to a parcel shop or locker, never free. */
    bulky?: boolean;
    /** A coupon or rule of yours makes delivery free (not for bulky goods). */
    freeShipping?: boolean;
};
type DeliveryOption = {
    /** `<carrier>:<type>`, e.g. `dpd:pickup`. Store it with the order. */
    id: string;
    carrier: string;
    carrierName: string;
    type: DeliveryType;
    label: string;
    /** Delivery price for this cart (0 when free). */
    price: number;
    /** Price by the list, before free delivery was applied. */
    listPrice: number;
    free: boolean;
    /** How much more the customer must spend for free delivery; undefined when it does not apply. */
    amountToFree?: number;
    /** The customer may pay on delivery with this option. */
    codAvailable: boolean;
    codFee: number;
    /** price + COD fee when the cart is paid on delivery. */
    total: number;
    /** A parcel shop / locker has to be chosen. */
    needsPickupPoint: boolean;
    days?: {
        from: number;
        to: number;
    };
};

/** Customer-facing texts of the checkout components. Override any of them with the `texts` prop. */
type CheckoutTexts = {
    loading: string;
    error: string;
    retry: string;
    none: string;
    free: string;
    day: string;
    days: string;
    amountToFree: string;
    codFee: string;
    choosePoint: string;
    searchPlaceholder: string;
    search: string;
    useLocation: string;
    locationFailed: string;
    searching: string;
    noPoints: string;
    nearTo: string;
    selected: string;
    select: string;
    change: string;
    noCod: string;
    locker: string;
    parcelshop: string;
    map: string;
};
declare const CHECKOUT_TEXTS: Record<string, CheckoutTexts>;
declare const checkoutTexts: (locale?: string, overrides?: Partial<CheckoutTexts>) => CheckoutTexts;

/**
 * Checkout components for the storefront. Plain React, no dependency on
 * Payload's admin. They talk to the plugin's public endpoints
 * (`/api/shipping/options`, `/api/shipping/pickup-points`).
 *
 * Markup uses `wsc-*` classes. A small default stylesheet is included; pass
 * `styles={false}` to drop it and style the classes yourself, or override the
 * `--wsc-*` variables on `.wsc`.
 */
type CheckoutCart = Pick<Cart, 'country' | 'weightGrams' | 'value' | 'payOnDelivery' | 'bulky'>;
/** The map is optional and uses Leaflet, which your project installs and hands over: `{ leaflet: () => import('leaflet') }` (also import `leaflet/dist/leaflet.css`). */
type MapConfig = {
    leaflet: () => Promise<any>;
    /** Default: OpenStreetMap's tile server. For a busy shop use a tile provider you have an agreement with. */
    tileUrl?: string;
    attribution?: string;
    /** Colour of the pins. Default: `--wsc-accent`'s fallback #111827. */
    color?: string;
};
type DeliverySelection = {
    optionId: string;
    option: DeliveryOption;
    /** Set for options that need a pickup point, once the customer has chosen one. */
    pickupPoint: PickupPoint | null;
    /** true when the choice is complete (a pickup option has its point). */
    complete: boolean;
};
type UseDeliveryOptions = {
    options: DeliveryOption[];
    loading: boolean;
    error: boolean;
    reload: () => void;
};
/** Fetches the delivery options for a cart and refetches when the cart changes. */
declare function useDeliveryOptions(args: {
    cart: CheckoutCart;
    apiUrl?: string;
    locale?: string;
    skip?: boolean;
}): UseDeliveryOptions;
type PickupPointPickerProps = {
    /** Carrier id — the first part of the option id. */
    carrier: string;
    value?: PickupPoint | null;
    onChange: (point: PickupPoint | null) => void;
    /** The customer's delivery address, to start with the nearest points: "Celovška cesta 492, 1210 Ljubljana". */
    address?: string;
    country?: string;
    payOnDelivery?: boolean;
    apiUrl?: string;
    locale?: string;
    limit?: number;
    map?: MapConfig;
    texts?: Partial<CheckoutTexts>;
    className?: string;
    styles?: boolean;
};
/** Search box, list of the nearest parcel shops / lockers, and (optionally) a map. */
declare function PickupPointPicker(props: PickupPointPickerProps): React.JSX.Element;
type DeliveryOptionsProps = {
    cart: CheckoutCart;
    /** Controlled value: the selected option id and pickup point. */
    value?: {
        optionId?: string | null;
        pickupPoint?: PickupPoint | null;
    } | null;
    onChange: (selection: DeliverySelection | null) => void;
    /** The customer's address, passed to the pickup picker. */
    address?: string;
    apiUrl?: string;
    locale?: string;
    currency?: string;
    /** Select the cheapest option when nothing is selected yet. Default true. */
    autoSelect?: boolean;
    map?: MapConfig;
    texts?: Partial<CheckoutTexts>;
    className?: string;
    styles?: boolean;
    /** Name of the radio group. Default `delivery`. */
    name?: string;
    /** Options you fetched yourself (server component, own route) — skips the request. */
    options?: DeliveryOption[];
};
/** Radio list of the delivery options with prices; a pickup option opens the pickup-point picker. */
declare function DeliveryOptions(props: DeliveryOptionsProps): React.JSX.Element;

export { CHECKOUT_TEXTS, type CheckoutCart, type CheckoutTexts, type DeliveryOption, DeliveryOptions, type DeliveryOptionsProps, type DeliverySelection, type MapConfig, type PickupPoint, PickupPointPicker, type PickupPointPickerProps, type UseDeliveryOptions, checkoutTexts, useDeliveryOptions };
