import { S as ShippingError } from '../../errors-B6i0AJKw.js';
import { O as OptionDef, S as ServiceDef, C as Carrier, a as ShipmentRequest, P as PickupPoint, D as DeliveryState } from '../../types-BCJxwgan.js';

/**
 * GLS Slovenia / Croatia — MyGLS API (JSON over HTTPS).
 * Built from GLS's "MyGLS API" documentation (ver. 25.12.11, change log to
 * 30 March 2026) and the public delivery-point list of the GLS map widget.
 *
 * How the service works, as far as it shapes this adapter:
 *  - Every call is a POST to …/ParcelService.svc/json/<Method> with the login
 *    in the body: Username (the MyGLS e-mail) and Password as the SHA-512
 *    hash of the password, written as an array of bytes.
 *  - `PrintLabels` registers the parcels and returns the label PDF in one
 *    call. Each parcel gets a ParcelId (GLS's internal handle — used to
 *    reprint and delete) and a ParcelNumber (what the customer tracks).
 *  - The sender's address goes with every parcel (PickupAddress), so it is
 *    part of the carrier's settings.
 *  - The house number is its own field and must be digits; "12a" is sent as
 *    12 with "a" in HouseNumberInfo.
 *  - Weight is not sent at all.
 *  - Delivery to a parcel locker / parcel shop is the service PSD with the
 *    delivery point's id, and needs the addressee's name, phone and e-mail.
 *  - A label can be fetched again with GetPrintedLabels, but GLS gives no
 *    guarantee for how long and recommends keeping the PDF — so the label is
 *    stored at creation (`storeLabel`).
 *  - Cash on delivery: CODAmount + CODReference, plus the service code COD
 *    (GLS's advice). The test environment has no COD service, so the code is
 *    left out there.
 *  - Labels: the 100 × 150 mm "ShipIt" label, which replaced the older
 *    85 × 85 mm "Thermo" one.
 *  - Deleting a parcel marks its record as deleted. It does not recall a
 *    parcel GLS has already collected.
 *  - GLS confirmed these points by e-mail on 17 December 2026.
 *  - Errors come back inside a normal answer, as a list of { ErrorCode,
 *    ErrorDescription }.
 */
declare class GlsError extends ShippingError {
    constructor(message: string, code?: number | string);
}
type GlsSender = {
    name: string;
    street: string;
    postalCode: string;
    city: string;
    country: string;
    contactName?: string;
    phone?: string;
    email?: string;
};
type GlsConfig = {
    /** The MyGLS login e-mail. */
    user: string;
    pass: string;
    clientNumber: number;
    /** SI → api.mygls.si, HR → api.mygls.hr. */
    country: 'SI' | 'HR';
    test: boolean;
    baseUrl: string;
    sender: GlsSender;
    /** {number} is replaced with the parcel number. */
    trackingUrlTemplate: string;
    /** Public JSON list of delivery points (the fallback); {country} is replaced with the lower-case country code. */
    pointsUrl: string;
    /** `TypeOfPrinter` for labels. Default ShipItThermoPdf (100 × 150 mm). */
    labelType: string;
    timeoutMs: number;
    fetch?: typeof fetch;
};
/**
 * The form GLS's public tracking pages appear to take. GLS has NOT confirmed a
 * direct link (nor whether it wants the number with or without the check
 * digit), so this is not used by default: test it with a real parcel number
 * and enter it as the `trackingUrlTemplate` setting.
 */
declare const GLS_TRACKING_URLS: {
    SI: string;
    HR: string;
};
declare const GLS_POINTS_URL = "https://map.gls-hungary.com/data/deliveryPoints/{country}.json";
/** PDF label formats of the API. ShipItThermoPdf is 100 × 150 mm; Thermo is the older 85 × 85 mm. */
declare const GLS_LABEL_TYPES: string[];
declare function createGlsConfig(o: Partial<Omit<GlsConfig, 'sender'>> & {
    user: string;
    pass: string;
    clientNumber: number | string;
    sender: Partial<GlsSender>;
}): GlsConfig;
/** The password as GLS wants it: SHA-512, as an array of byte values. */
declare const glsPasswordHash: (password: string) => number[];
/** A date in the notation the service uses for DateTime in JSON. */
declare const glsDate: (d: Date) => string;
/** One raw call: POST <service>.svc/json/<method> with the login added to the body. Returns the parsed answer. */
declare function glsCall(cfg: GlsConfig, method: string, body?: Record<string, unknown>, service?: 'ParcelService' | 'MasterDataService'): Promise<any>;
/** A PDF from an answer: the service writes bytes as an array of numbers; base64 is accepted too. */
declare function glsBytes(v: unknown): Buffer | null;
declare const glsState: (code: string | number) => DeliveryState;
declare const GLS_SERVICES: (ServiceDef & {
    sl: string;
    en: string;
})[];
/** Extra services offered in forms. `needs` says what the service takes its value from. */
declare const GLS_OPTIONS: (OptionDef & {
    sl: string;
    en: string;
    needs?: 'email' | 'phone' | 'name';
})[];
/** "12a" → { number: 12, info: "a" }; "12/3" → { number: 12, info: "/3" }. */
declare function glsHouseNumber(raw: string): {
    number: string;
    info: string;
};
/** The `ServiceList` for a request. `codService: false` leaves the COD service code out (the test environment does not have it). */
declare function glsServiceList(req: ShipmentRequest, opts?: {
    codService?: boolean;
}): Record<string, unknown>[];
/** One `Parcel` of a PrintLabels request. */
declare function glsParcel(req: ShipmentRequest, cfg: Pick<GlsConfig, 'clientNumber' | 'sender'> & {
    test?: boolean;
}, now?: Date): Record<string, unknown>;
/** The public delivery-point list (as the GLS map widget uses it) → pickup points. Only points that accept deliveries. */
declare function glsPointsFromJson(data: any): PickupPoint[];
/**
 * The answer of MasterDataService / GetDeliveryPoints → pickup points. `Data`
 * is GZIP-compressed JSON (a list of delivery points) written as bytes.
 * Returns null when the answer does not hold a usable list.
 */
declare function glsPointsFromMasterData(answer: any): PickupPoint[] | null;
declare const gls: () => Carrier;

export { GLS_LABEL_TYPES, GLS_OPTIONS, GLS_POINTS_URL, GLS_SERVICES, GLS_TRACKING_URLS, type GlsConfig, GlsError, type GlsSender, createGlsConfig, gls, glsBytes, glsCall, glsDate, glsHouseNumber, glsParcel, glsPasswordHash, glsPointsFromJson, glsPointsFromMasterData, glsServiceList, glsState };
