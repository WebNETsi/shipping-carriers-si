/** Anything a carrier's service (or the connection to it) answered that is not a success. Messages are written for shop staff. */
declare class ShippingError extends Error {
    code?: number | string;
    carrier?: string;
    constructor(message: string, code?: number | string, carrier?: string);
}
/** Local checks failed; nothing was sent to the carrier. */
declare class ShippingValidationError extends ShippingError {
    problems: string[];
    constructor(problems: string[], carrier?: string);
}

export { ShippingError as S, ShippingValidationError as a };
