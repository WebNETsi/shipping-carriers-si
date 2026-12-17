import { C as Carrier, P as PickupPoint } from '../types-BX1N5-0j.js';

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
type RateBracket = {
    /** Upper weight limit of the bracket in kg, inclusive. */
    upToKg: number;
    /** Price the customer pays, as you want it shown (with or without VAT — be consistent with your product prices). */
    price: number;
};
type RateZone = {
    /** ISO alpha-2 codes. `*` matches every country not named in another zone. */
    countries: string[];
    brackets: RateBracket[];
    /** Order value from which delivery is free; 0 / undefined = never. */
    freeOver?: number;
    /** Free delivery applies only up to this weight in kg; 0 / undefined = no limit. */
    freeMaxKg?: number;
};
type DeliveryRates = {
    enabled: boolean;
    /** Replaces the default name of the option ("Dostava na dom — DPD"). */
    label?: string;
    zones: RateZone[];
    /** Cash on delivery is offered with this option. Default: what the carrier supports. */
    cod?: boolean;
    /** Surcharge when the customer pays on delivery. */
    codFee?: number;
    /** Hide the option above this weight (kg), whatever the brackets say. */
    maxKg?: number;
    /** Delivery time in working days, for display. */
    daysFrom?: number;
    daysTo?: number;
};
type CarrierRates = {
    door?: DeliveryRates;
    pickup?: DeliveryRates;
};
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
type RatedCarrier = {
    carrier: Pick<Carrier, 'id' | 'name' | 'capabilities'>;
    rates: CarrierRates | null | undefined;
};
type OptionLabels = {
    door: string;
    pickup: string;
};
declare const OPTION_LABELS: Record<string, OptionLabels>;
/** The zone a country belongs to: the one that names it, else the `*` zone. */
declare function zoneFor(zones: RateZone[] | undefined, country: string): RateZone | null;
/** Price for a weight from a zone's brackets; null when the weight is above the last bracket. */
declare function bracketPrice(brackets: RateBracket[] | undefined, kg: number): number | null;
/** Every delivery option that works for the cart, cheapest first (door before pickup at the same price). */
declare function quoteOptions(args: {
    cart: Cart;
    carriers: RatedCarrier[];
    locale?: string;
}): DeliveryOption[];
/**
 * The server-side check at order time: recompute the options for the cart and
 * return the chosen one, with the price that is actually valid. Throws a
 * `ShippingValidationError` (message for the customer) when the option is not
 * available for this cart or the pickup point is missing.
 */
declare function verifySelection(args: {
    cart: Cart;
    carriers: RatedCarrier[];
    optionId: string;
    pickupPointId?: string | null;
    locale?: string;
}): DeliveryOption;
/** `'SI, hr; AT'` → `['SI','HR','AT']`; `*` kept. */
declare const parseCountries: (v: unknown) => string[];
/** Price lists as they are saved (settings screen, JSON, your own storage) → clean `CarrierRates`. Tolerant of empty rows. */
declare function normaliseRates(raw: any): CarrierRates;

/** Helpers for parcel shops and lockers: distance, nearest, text search, and Slovenia's national grid. */
type LatLng = {
    lat: number;
    lng: number;
};
type PickupPointWithDistance = PickupPoint & {
    distanceKm?: number;
};
/** Great-circle distance in km. */
declare function distanceKm(a: LatLng, b: LatLng): number;
/** The points closest to a place, nearest first, each with `distanceKm`. Points without coordinates are left out. */
declare function nearestPoints(points: PickupPoint[], from: LatLng, limit?: number): PickupPointWithDistance[];
/** Lower-case, without diacritics — "Šentvid" matches "sentvid". */
declare const fold: (s: unknown) => string;
/**
 * Text search for when there are no coordinates to measure from: every word of
 * the query must appear in the postal code, town, name or street. Matches on
 * the start of the postal code or town come first.
 */
declare function searchPoints(points: PickupPoint[], query: string, limit?: number): PickupPoint[];
/**
 * Slovenia's national grid D96/TM (EPSG:3794) → WGS84 latitude / longitude.
 * Transverse Mercator on GRS80: central meridian 15° E, scale 0.9999, false
 * easting 500 000 m, false northing −5 000 000 m. ETRS89 and WGS84 differ by
 * well under a metre, which does not matter for "which locker is nearest".
 */
declare function d96ToWgs84(e: number, n: number): LatLng;

/**
 * Address search for Slovenia in the national Register of Addresses
 * (Register naslovov) of the Surveying and Mapping Authority (GURS).
 *
 * Public OGC API Features service, no key. Data licence: CC BY 4.0 — show the
 * attribution (`GURS_ATTRIBUTION`) wherever results are displayed.
 *
 * Coordinates come as E / N in the national grid (D96/TM) and are converted
 * to latitude / longitude here.
 */
declare const GURS_ITEMS_URL = "https://ipi.eprostor.gov.si/wfs-si-gurs-rn/ogc/features/collections/SI.GURS.RN:REGISTER_NASLOVOV/items";
declare const GURS_ATTRIBUTION = "Vir naslovov: Geodetska uprava Republike Slovenije, Register naslovov";
type GeocodedAddress = LatLng & {
    /** "Celovška cesta 492, 1210 Ljubljana - Šentvid" */
    label: string;
    street: string;
    houseNumber: string;
    postalCode: string;
    /** Name of the postal area. */
    city: string;
    settlement: string;
    /** true when the house was found; false when only the street / settlement / postal area matched. */
    exact: boolean;
};
type ParsedAddress = {
    name: string;
    number?: number;
    suffix?: string;
    postalCode?: string;
    place?: string;
};
/**
 * "Celovška cesta 492a, 1210 Ljubljana" → { name: 'Celovška cesta', number: 492, suffix: 'a', postalCode: '1210', place: 'Ljubljana' }.
 * A lone "4220" is a postal code; a lone "Škofja Loka" is a name.
 */
declare function parseAddressQuery(q: string): ParsedAddress;
/**
 * The CQL filter for a parsed query; null when there is nothing to search for.
 * `wholeName` matches the name as a whole — a town or a postal area ("Kranj",
 * not "Kranjska Gora"); otherwise the name is a prefix of a street or settlement.
 */
declare function gursFilter(p: ParsedAddress, opts?: {
    wholeName?: boolean;
}): string | null;
type GeocodeOptions = {
    fetch?: typeof fetch;
    limit?: number;
    timeoutMs?: number;
    url?: string;
    /**
     * For a search box that suggests as you type: without a house number, return
     * several streets / settlements that start with the text (instead of one
     * place inside the area).
     */
    suggest?: boolean;
};
/**
 * Finds a Slovenian address and returns its coordinates. With a house number
 * the result is that house; without one (a street, a town, a postal code) it
 * is one address inside the area, which is close enough to list the nearest
 * pickup points. Returns [] when nothing matches; throws `ShippingError` when
 * the register cannot be reached.
 */
declare function geocodeGurs(query: string, opts?: GeocodeOptions): Promise<GeocodedAddress[]>;

export { type CarrierRates, type Cart, type DeliveryOption, type DeliveryRates, type DeliveryType, GURS_ATTRIBUTION, GURS_ITEMS_URL, type GeocodeOptions, type GeocodedAddress, type LatLng, OPTION_LABELS, type OptionLabels, type ParsedAddress, type PickupPointWithDistance, type RateBracket, type RateZone, type RatedCarrier, bracketPrice, d96ToWgs84, distanceKm, fold, geocodeGurs, gursFilter, nearestPoints, normaliseRates, parseAddressQuery, parseCountries, quoteOptions, searchPoints, verifySelection, zoneFor };
