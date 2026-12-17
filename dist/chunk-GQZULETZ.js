// src/errors.ts
var ShippingError = class extends Error {
  code;
  carrier;
  constructor(message, code, carrier) {
    super(message);
    this.name = "ShippingError";
    this.code = code;
    this.carrier = carrier;
  }
};
var ShippingValidationError = class extends ShippingError {
  problems;
  constructor(problems, carrier) {
    super(problems.join(" "), void 0, carrier);
    this.name = "ShippingValidationError";
    this.problems = problems;
  }
};

export {
  ShippingError,
  ShippingValidationError
};
