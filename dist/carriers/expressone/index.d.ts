import { S as ShippingError } from '../../errors-B6i0AJKw.js';
import { O as OptionDef, S as ServiceDef, C as Carrier, a as ShipmentRequest, D as DeliveryState } from '../../types-BX1N5-0j.js';

/**
 * Express One Slovenia — Client API v1 (https://api.expressone.si/doc/clientapi,
 * OpenAPI read on 16 December 2026).
 *
 *   import { expressOne } from '@webnetsi/shipping-carriers/expressone'
 *
 * How the API works (and how this adapter uses it):
 *  - Every call carries `?apikey=…`. All answers are HTTP 200; the body's
 *    Status says 0 OK, 1 Error, 2 ValidationFailed.
 *  - A shipment is created (createshipment → shipment id), then committed
 *    (commitshipments → label PDF). `create()` does both and returns the label.
 *  - Labels of committed shipments can be reprinted (reprintlabels).
 *  - cancelshipments works only BEFORE commit. Because `create()` commits to
 *    get the label, `cancel()` will be refused by Express One for shipments
 *    made here — it is still attempted, and the refusal is reported.
 *  - requestpickup orders the courier for committed shipments and returns the
 *    pickup document (PDF).
 *
 * Not verified against a live account: the base URL (the spec lists no
 * server, so the documentation host is assumed), which field holds the public
 * tracking number, and the public tracking link. All three are settings.
 */
declare class ExpressOneError extends ShippingError {
    constructor(message: string, code?: number | string);
}
type ExpressOneConfig = {
    apiKey: string;
    baseUrl: string;
    /** {number} is replaced with the tracking number. Empty = no tracking link. */
    trackingUrlTemplate: string;
    /** CODCurrency value: 0 national (default), 1 euro, 2 currency of the destination country. */
    codCurrency: number;
    codIban: string;
    codBic: string;
    /** CosigneeNotifyType: 0 none, 1 e-mail, 2 SMS, 3 both (default). */
    notify: number;
    timeoutMs: number;
    fetch?: typeof fetch;
};
declare const EXPRESSONE_API_URL = "https://api.expressone.si/";
declare function createExpressOneConfig(o: Partial<ExpressOneConfig> & {
    apiKey: string;
}): ExpressOneConfig;
/** Field names come back in mixed case (Status, shipmentid, labelsbase64, TraceID): read them case-insensitively. */
declare const pickCI: (o: any, name: string) => any;
/** One call. Returns the parsed body when Status is 0; throws ExpressOneError otherwise. */
/** A delivery state from Express One's status wording (Slovenian or English). Order matters: "not delivered" before "delivered". */
declare function expressOneState(text: string): DeliveryState;
declare function expressOneCall(cfg: ExpressOneConfig, method: 'GET' | 'POST', route: string, opts?: {
    query?: Record<string, string | number | boolean | undefined>;
    body?: unknown;
}): Promise<any>;
declare const EXPRESSONE_SERVICES: (ServiceDef & {
    sl: string;
    en: string;
})[];
/** Option code → the boolean field it switches on in the create request. Which ones a customer may use depends on the contract. */
declare const EXPRESSONE_OPTIONS: (OptionDef & {
    sl: string;
    en: string;
    field: string;
})[];
/** The body of /createshipment for a request. Exported for tests and for inspecting what would be sent. */
declare function expressOneCreateBody(req: ShipmentRequest, cfg: Pick<ExpressOneConfig, 'codCurrency' | 'codIban' | 'codBic' | 'notify'>): Record<string, unknown>;
/**
 * A live check that sends nothing on its way. Express One has no test
 * environment, so this uses what the API offers instead: the shipment is
 * created, its label is generated with `skipimport` (which returns the label
 * WITHOUT committing the shipment), and the still-uncommitted shipment is
 * cancelled. An uncommitted shipment is never collected.
 *
 * Returns the label and what happened. If the cancel fails, `cancelled` is
 * false and `shipmentId` tells you what to remove in Express One's portal.
 */
declare function expressOneDryRun(cfg: ExpressOneConfig, req: ShipmentRequest): Promise<{
    shipmentId: number;
    label: Buffer | null;
    labelError?: string;
    cancelled: boolean;
    cancelError?: string;
}>;
declare const expressOne: () => Carrier;

export { EXPRESSONE_API_URL, EXPRESSONE_OPTIONS, EXPRESSONE_SERVICES, type ExpressOneConfig, ExpressOneError, createExpressOneConfig, expressOne, expressOneCall, expressOneCreateBody, expressOneDryRun, expressOneState, pickCI };
