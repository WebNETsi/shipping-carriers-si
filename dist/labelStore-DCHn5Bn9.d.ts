/**
 * "Your parcel is on its way" — the tracking e-mail, framework-free.
 *
 * `buildTrackingEmail()` returns subject + HTML + plain text. The look comes
 * from an `EmailBrand` (logo, colours, font, footer); the words come from
 * built-in texts in six languages, each of which can be overridden.
 * Send the result with whatever mailer the project uses.
 */
type EmailBrand = {
    /** Shop name — shown when there is no logo, in the footer and as the logo's alt text. */
    name: string;
    /** Absolute URL of the logo (PNG/JPG; many mail clients do not show SVG). */
    logoUrl?: string;
    /** Logo width in px. Default 160. */
    logoWidth?: number;
    /** Shop address the logo and the footer name link to. */
    url?: string;
    /** Shown in "Questions? …". Without it that line is left out. */
    supportEmail?: string;
    colors?: {
        /** Button, badge and tracking-number accent. Default #111827. */
        primary?: string;
        /** Text on the button and badge. Default #ffffff. */
        onPrimary?: string;
        /** Body text. Default #1f2937. */
        text?: string;
        /** Labels and the footer. Default #6b7280. */
        muted?: string;
        /** Page background. Default #f3f4f6. */
        background?: string;
        /** The card. Default #ffffff. */
        card?: string;
        /** Lines. Default #e5e7eb. */
        border?: string;
        /** Background of the header strip that holds the logo. Default: same as the card. */
        header?: string;
        /** Colour of the shop name in the header when there is no logo. Default: same as text. */
        onHeader?: string;
    };
    /** CSS font stack. Default: system sans-serif. */
    fontFamily?: string;
    /** Corner radius of the card and button in px. Default 8. */
    radius?: number;
    /** Extra footer lines (company name, address, …). Plain text; one entry per line. */
    footer?: string | string[];
};
declare const TRACKING_EMAIL_LOCALES: readonly ["sl", "en", "de", "hr", "sr", "mk"];
type TrackingEmailLocale = (typeof TRACKING_EMAIL_LOCALES)[number];
/**
 * Every piece of text in the e-mail. Placeholders: {order} order number,
 * {tracking} tracking number, {amount} cash-on-delivery amount, {email} support
 * address, {brand} shop name, {carrier} carrier name.
 */
type TrackingEmailTexts = {
    subject: string;
    /** Inbox preview line. */
    preheader: string;
    badge: string;
    heading: string;
    hello: string;
    intro: string;
    orderLabel: string;
    trackingLabel: string;
    carrierLabel: string;
    button: string;
    /** Lead-in for the link in the plain-text version. */
    plainLink: string;
    /** Shown only when there is a cash-on-delivery amount. */
    cod: string;
    /** Shown only when the brand has a supportEmail. */
    questions: string;
};
declare const TRACKING_EMAIL_TEXTS: Record<TrackingEmailLocale, TrackingEmailTexts>;
/** Per-language overrides: `{ sl: { heading: '…' }, de: { … } }`. A new language key needs every text. */
type TrackingEmailTextOverrides = {
    [locale: string]: Partial<TrackingEmailTexts>;
};
type TrackingEmailInput = {
    brand: EmailBrand;
    /** Carrier name as it should appear in the e-mail, e.g. 'Pošta Slovenije', 'DPD'. */
    carrier: string;
    trackingNumber: string;
    /** The carrier's public tracking link for the number. Without it the button is left out. */
    trackingUrl?: string;
    /** Shown as "Order #…". Left out when not given. */
    orderNumber?: string | number;
    /** Language code; anything unknown falls back to `fallbackLocale`. Default 'sl'. */
    locale?: string;
    /** Default 'en'. */
    fallbackLocale?: TrackingEmailLocale;
    /** Cash on delivery the customer still has to pay; adds one line. */
    codAmount?: number;
    /** Default 'EUR'. */
    currency?: string;
    texts?: TrackingEmailTextOverrides;
};
type TrackingEmail = {
    subject: string;
    html: string;
    text: string;
    locale: string;
};
/** Which built-in (or overridden) language a locale string resolves to. */
declare function trackingEmailLocale(locale: string | undefined, texts?: TrackingEmailTextOverrides, fallback?: TrackingEmailLocale): string;
declare function buildTrackingEmail(input: TrackingEmailInput): TrackingEmail;

/**
 * Where label PDFs are kept. Some carriers hand a label out only once (DPD:
 * after the data is transmitted, a second print request returns an empty PDF),
 * so the A6 label is stored at creation and every later print comes from here.
 */
type LabelStore = {
    save(key: string, pdf: Buffer): Promise<void>;
    load(key: string): Promise<Buffer | null>;
};
/** Labels as PDF files in a folder (default `./shipping-labels`). Keep the folder out of git and in your backups. */
declare function fileLabelStore(dir?: string): LabelStore;
/** For tests. */
declare function memoryLabelStore(): LabelStore & {
    items: Map<string, Buffer>;
};

export { type EmailBrand as E, type LabelStore as L, TRACKING_EMAIL_LOCALES as T, TRACKING_EMAIL_TEXTS as a, type TrackingEmail as b, type TrackingEmailInput as c, type TrackingEmailLocale as d, type TrackingEmailTextOverrides as e, type TrackingEmailTexts as f, buildTrackingEmail as g, fileLabelStore as h, memoryLabelStore as m, trackingEmailLocale as t };
