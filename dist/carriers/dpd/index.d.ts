import { S as ShippingError } from '../../errors-B6i0AJKw.js';
import { O as OptionDef, S as ServiceDef, C as Carrier, a as ShipmentRequest, D as DeliveryState } from '../../types-BX1N5-0j.js';

/**
 * DPD Slovenia / DPD Croatia — EasyShip web service
 * ("DPD EasyShip Webservice User Manual", version 2.2, 3 June 2026).
 *
 *   import { dpd } from '@webnetsi/shipping-carriers/dpd'
 *
 * How it behaves (and how this adapter deals with it):
 *  - Every call is a POST/GET with the parameters in the query string and HTTP
 *    Basic auth — the same user and password as the EasyShip web portal.
 *  - The manual names no test environment: calls create real parcels.
 *  - A label can be printed only while the parcel is "created". Printing
 *    triggers the data transfer to DPD (every 2 minutes), and after that a
 *    print request returns an EMPTY PDF. So `create()` prints the label right
 *    away and returns it; the caller must store it (`storeLabel` capability).
 *  - `delete` works only for unprinted labels, `cancel` after printing — since
 *    labels are always printed here, `cancel()` uses cancel.
 *  - COD is part of the parcel type (D-COD, D-COD-B2C, D-B2C-COD-PSD). The
 *    service ids exposed here are the plain types; the COD variant is chosen
 *    automatically when `codAmount` is set.
 *  - The house number is a separate mandatory field; it is split off the street.
 */
declare class DpdError extends ShippingError {
    constructor(message: string, code?: number | string);
}
type DpdConfig = {
    user: string;
    pass: string;
    /** SI → easyship.si, HR → easyship.hr. */
    country: 'SI' | 'HR';
    baseUrl: string;
    /** {number} is replaced with the parcel number. */
    trackingUrlTemplate: string;
    /** How COD is spread over several parcels: firstonly (default), avg or all. */
    codSplit: 'firstonly' | 'avg' | 'all';
    timeoutMs: number;
    fetch?: typeof fetch;
};
/** DPD's public tracking page. Confirm the exact form with DPD; override with the `trackingUrlTemplate` setting. */
declare const DPD_TRACKING_URL = "https://www.dpdgroup.com/si/mydpd/my-parcels/track?parcelNumber={number}";
declare function createDpdConfig(o: Partial<DpdConfig> & {
    user: string;
    pass: string;
}): DpdConfig;
type Params = Record<string, string | number | undefined | null | (string | number)[]>;
/** One raw call. Returns the Response; throws DpdError when the service cannot be reached or refuses the login. */
declare function dpdCall(cfg: DpdConfig, method: 'GET' | 'POST', route: string, params?: Params): Promise<Response>;
/** Plain parcel types offered in forms; the COD variant is picked from `COD_TYPE` when there is an amount. */
declare const DPD_SERVICES: (ServiceDef & {
    sl: string;
    en: string;
    b2c: boolean;
})[];
declare const DPD_OPTIONS: (OptionDef & {
    sl: string;
    en: string;
})[];
/** The query parameters of /parcel/import for a request. Exported for tests and for inspecting what would be sent. */
declare function dpdImportParams(req: ShipmentRequest, cfg: Pick<DpdConfig, 'codSplit'>): Params;
declare const dpdState: (status: string) => DeliveryState;
declare const dpd: () => Carrier;

export { DPD_OPTIONS, DPD_SERVICES, DPD_TRACKING_URL, type DpdConfig, DpdError, createDpdConfig, dpd, dpdCall, dpdImportParams, dpdState };
