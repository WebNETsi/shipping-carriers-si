/** Anything a carrier's service (or the connection to it) answered that is not a success. Messages are written for shop staff. */
export class ShippingError extends Error {
  code?: number | string
  carrier?: string

  constructor(message: string, code?: number | string, carrier?: string) {
    super(message)
    this.name = 'ShippingError'
    this.code = code
    this.carrier = carrier
  }
}

/** Local checks failed; nothing was sent to the carrier. */
export class ShippingValidationError extends ShippingError {
  problems: string[]

  constructor(problems: string[], carrier?: string) {
    super(problems.join(' '), undefined, carrier)
    this.name = 'ShippingValidationError'
    this.problems = problems
  }
}
