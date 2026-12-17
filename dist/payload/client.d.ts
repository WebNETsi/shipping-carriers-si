import React from 'react';

/**
 * Above the order list: "Shipments for the selected orders". Opens a review
 * table — one row per selected order with its carrier, service, weight and
 * parcels, each changeable — creates the shipments one after another through
 * the same endpoint the order screen uses, and prints all labels as one PDF.
 */
type BulkShippingProps = {
    collection?: string;
};
declare function BulkShipping(props: BulkShippingProps): React.JSX.Element;

/**
 * Field components for the settings screen.
 *
 * SettingSelect  a dropdown for a field that is stored as plain text. The
 *                settings avoid Payload's `select` type on purpose (it becomes
 *                a Postgres enum, and every new option would need a schema
 *                change), so the dropdown is only how the text is entered.
 * AddressSearch  finds a Slovenian address in the Register of Addresses (GURS)
 *                and fills the street / postal code / city fields beside it.
 * EmailTemplateNotice  a notice on the E-pošta tab when the project's code decides the e-mail.
 * EmailPreview   the tracking e-mail drawn from the E-pošta tab as it stands in
 *                the form, redrawn as the fields change.
 */
type Label = string | Record<string, string> | undefined;
type SettingSelectProps = {
    options?: {
        label: Label;
        value: string;
    }[];
    /** Several values, stored as one comma-separated text ("SI, HR"). */
    multiple?: boolean;
    placeholder?: Label;
};
declare function SettingSelect(props: SettingSelectProps & {
    field?: any;
    path?: string;
    readOnly?: boolean;
}): React.JSX.Element;
type AddressSearchProps = {
    /** Names of the sibling fields to fill. Default `street`, `postalCode`, `city`. */
    targets?: {
        street?: string;
        postalCode?: string;
        city?: string;
    };
    label?: Label;
};
declare function AddressSearch(props: AddressSearchProps & {
    field?: any;
    path?: string;
}): React.JSX.Element;
type EmailPreviewProps = {
    /** Field name of the tab the look fields live in. Default 'email'. */
    group?: string;
};
/**
 * Live preview of the tracking e-mail on the settings screen. Reads the tab's
 * fields from the form (unsaved values too), asks the server to render the
 * e-mail the same way a real send does, and shows it in a frame. On a wide
 * screen it sits beside the fields and stays in view while you scroll.
 */
declare function EmailPreview(props: EmailPreviewProps): React.JSX.Element;
type EmailTemplateNoticeProps = {
    /** 'template' = the project has its own template; 'sending' = the project sends the e-mail itself. */
    kind?: 'template' | 'sending';
};
/** Shown at the top of the E-pošta tab so nobody fills in fields that the project's own code overrides. */
declare function EmailTemplateNotice(props: EmailTemplateNoticeProps): React.JSX.Element;
type CarrierSwitchesProps = {
    /** `on` = the starting value when nothing is saved yet; `tab` = position of the carrier's tab (1-based). */
    carriers?: {
        id: string;
        name: string;
        on: boolean;
        tab?: number;
    }[];
};
/**
 * Carriers with an on/off switch each, above the tabs. A switch is the
 * carrier's own `<id>.enabled` field, so nothing new is stored. The tab of a
 * carrier that is off is hidden from view; its fields stay in the form, so
 * what was entered there is kept.
 */
declare function CarrierSwitches(props: CarrierSwitchesProps): React.JSX.Element;
type CarrierToolsProps = {
    /** Carrier id (= the tab's field name). */
    carrier?: string;
    carrierName?: string;
    /** Names of the carrier's settings, read from the form for the connection check. */
    fields?: string[];
};
/**
 * Top of a carrier's tab: whether the carrier is ready and what is missing, a warning while it
 * points at the test server, and a button that tries the credentials as they stand in the form.
 * It also fills each empty field's grey placeholder with where its value comes from instead.
 */
declare function CarrierTools(props: CarrierToolsProps): React.JSX.Element;
/**
 * A colour field: the text input (so #rrggbb or any CSS colour can be typed or pasted) with a
 * swatch beside it that opens the browser's colour picker. Stored as plain text.
 */
declare function ColorField(props: {
    field?: any;
    path?: string;
    readOnly?: boolean;
}): React.JSX.Element;
type LabelHelpProps = {
    /** Slug of the orders collection (the test label is served from its endpoints). */
    collection?: string;
    /** Field name of the general tab. Default 'general'. */
    group?: string;
};
/** Under the label settings: what each format looks like on paper, and a test print with the values as they stand in the form. */
declare function LabelHelp(props: LabelHelpProps): React.JSX.Element;
type SharedSenderProps = {
    carrier?: string;
    carrierName?: string;
    toggle?: string;
    hide?: string[];
};
/**
 * Sits under a carrier's "use the sender address from the General tab" switch. While the switch is
 * on it shows that address (as it stands in the form) and hides the carrier's own sender fields;
 * they stay in the form, so what was typed there is kept for when the switch is turned off.
 */
declare function SharedSender(props: SharedSenderProps): React.JSX.Element;

type ShippingPanelProps = {
    /** Extra class on the root element. */
    className?: string;
    /** false drops the built-in stylesheet. */
    styles?: boolean;
};
declare function ShippingPanel({ className, styles }?: ShippingPanelProps): React.JSX.Element | null;

export { AddressSearch, type AddressSearchProps, BulkShipping, type BulkShippingProps, CarrierSwitches, type CarrierSwitchesProps, CarrierTools, type CarrierToolsProps, ColorField, EmailPreview, type EmailPreviewProps, EmailTemplateNotice, type EmailTemplateNoticeProps, LabelHelp, type LabelHelpProps, SettingSelect, type SettingSelectProps, SharedSender, type SharedSenderProps, ShippingPanel, type ShippingPanelProps, ShippingPanel as default };
