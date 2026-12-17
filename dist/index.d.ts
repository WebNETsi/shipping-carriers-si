export { S as ShippingError, a as ShippingValidationError } from './errors-B6i0AJKw.js';
export { A as Address, C as Carrier, b as CarrierCapabilities, c as CarrierClient, d as CarrierSettings, e as CarrierShipment, f as DELIVERY_STATES, D as DeliveryState, F as FINAL_DELIVERY_STATES, L as Locale, O as OptionDef, P as PickupPoint, g as PickupRequest, R as ReturnRequest, h as ReturnResult, S as ServiceDef, i as SettingField, j as ShipmentHandle, k as ShipmentParcel, a as ShipmentRequest, T as TrackingStatus, U as USE_SHOP_SENDER, l as fillShared, m as hasRequired, n as mergeSettings, s as settingsFromEnv, u as usesShopSender } from './types-BCJxwgan.js';
export { L as LABEL_FORMATS, a as LabelFormat, c as convertLabel, i as isPdf, l as labelFormat, p as pdfPageCount, t as toA4Sheet, b as toA5, d as toA5Pair } from './labels-C0qFysjs.js';
export { E as EmailBrand, L as LabelStore, T as TRACKING_EMAIL_LOCALES, a as TRACKING_EMAIL_TEXTS, b as TrackingEmail, c as TrackingEmailInput, d as TrackingEmailLocale, e as TrackingEmailTextOverrides, f as TrackingEmailTexts, g as buildTrackingEmail, h as fileLabelStore, m as memoryLabelStore, t as trackingEmailLocale } from './labelStore-DCHn5Bn9.js';

/**
 * Small address helpers shared by the carriers.
 */
/**
 * "Celovška cesta 492" → { street: "Celovška cesta", number: "492" }.
 * Understands 12a, 12 A, 12/3, 12-14, and a leading number ("12 Main Street").
 * When no number is found, `number` is '' and `street` is returned whole.
 */
declare function splitStreet(input: string): {
    street: string;
    number: string;
};
/** Digits only, in international form without "+": 041 123 456 (SI) → 38641123456. */
declare function phoneInternational(raw: string, country: string): string;
/** Phone in national form for domestic numbers, "+…" kept for the rest: +386 41 123 456 → 041123456. */
declare function phoneNational(raw: string, country: string, home?: string): string;

export { phoneInternational, phoneNational, splitStreet };
