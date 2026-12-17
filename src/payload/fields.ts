import type { Field } from 'payload'
import type { ShippingFieldNames, ShippingPanelOptions } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

export const PANEL_COMPONENT = '@webnetsi/shipping-carriers/payload/client#ShippingPanel'
export const SELECT_COMPONENT = '@webnetsi/shipping-carriers/payload/client#SettingSelect'
export const ADDRESS_COMPONENT = '@webnetsi/shipping-carriers/payload/client#AddressSearch'
export const EMAIL_PREVIEW_COMPONENT = '@webnetsi/shipping-carriers/payload/client#EmailPreview'

type L = string | { sl: string; en: string }
export type ChoiceOption = { label: L; value: string }

/**
 * A text field entered through a dropdown. Stored as plain text (no Postgres
 * enum, so a new option never needs a schema change), validated against the
 * options on save.
 */
export function choiceField(args: { name: string; label: L; options: ChoiceOption[]; description?: L; placeholder?: L; multiple?: boolean; width?: string; required?: boolean; index?: boolean; allowOther?: boolean }): Field {
  const values = args.options.map((o) => o.value)
  const list = (v: unknown) => (args.multiple ? String(v ?? '').split(/[\s,;]+/).filter(Boolean) : [String(v)])
  return {
    name: args.name,
    type: 'text',
    label: args.label,
    ...(args.required ? { required: true } : {}),
    ...(args.index ? { index: true } : {}),
    admin: {
      ...(args.description ? { description: args.description } : {}),
      ...(args.width ? { width: args.width } : {}),
      components: { Field: { path: SELECT_COMPONENT, clientProps: { options: args.options, multiple: Boolean(args.multiple), placeholder: args.placeholder } } },
    },
    validate: (v: unknown) => {
      if (v == null || v === '') return args.required ? 'To polje je obvezno. / This field is required.' : true
      if (args.allowOther) return true
      const bad = list(v).filter((x) => !values.includes(x))
      return bad.length ? `Dovoljene vrednosti / allowed values: ${values.join(', ')}` : true
    },
  } as Field
}

/** A search box that finds a Slovenian address (GURS) and fills the street / postal code / city fields next to it. */
export const addressSearchField = (name = 'addressSearch', targets?: { street?: string; postalCode?: string; city?: string }): Field =>
  ({ name, type: 'ui', admin: { components: { Field: { path: ADDRESS_COMPONENT, clientProps: { targets: targets ?? {} } } } } }) as Field

export const CARRIER_SWITCHES_COMPONENT = '@webnetsi/shipping-carriers/payload/client#CarrierSwitches'

/** The list of carriers with an on/off switch each, above the tabs. Each switch is the carrier's own `<id>.enabled` field; `tab` is the position of its tab (1-based). */
export const carrierSwitchesField = (carriers: { id: string; name: string; on: boolean; tab: number }[], name = 'carrierSwitches'): Field =>
  ({ name, type: 'ui', admin: { components: { Field: { path: CARRIER_SWITCHES_COMPONENT, clientProps: { carriers } } } } }) as Field

export const CARRIER_TOOLS_COMPONENT = '@webnetsi/shipping-carriers/payload/client#CarrierTools'
export const COLOR_COMPONENT = '@webnetsi/shipping-carriers/payload/client#ColorField'

/** Status, test-mode warning and "check the connection" at the top of a carrier's tab. */
export const carrierToolsField = (carrier: string, carrierName: string, fields: string[], name = 'carrierTools'): Field =>
  ({ name, type: 'ui', admin: { components: { Field: { path: CARRIER_TOOLS_COMPONENT, clientProps: { carrier, carrierName, fields } } } } }) as Field

/** A colour stored as text (#rrggbb or any CSS colour), entered by typing or through a swatch. */
export const colorField = (args: { name: string; label: L; description?: L }): Field =>
  ({ name: args.name, type: 'text', label: args.label, admin: { ...(args.description ? { description: args.description } : {}), components: { Field: { path: COLOR_COMPONENT } } } }) as Field

export const SHARED_SENDER_COMPONENT = '@webnetsi/shipping-carriers/payload/client#SharedSender'

/**
 * Under a carrier's "use the shop's sender address" switch: while it is on, shows that address and
 * hides the carrier's own sender fields (`hide`, field names on the carrier's tab) from view.
 */
export const sharedSenderField = (carrier: string, carrierName: string, toggle: string, hide: string[], name = 'sharedSender'): Field =>
  ({ name, type: 'ui', admin: { components: { Field: { path: SHARED_SENDER_COMPONENT, clientProps: { carrier, carrierName, toggle, hide } } } } }) as Field

export const LABEL_HELP_COMPONENT = '@webnetsi/shipping-carriers/payload/client#LabelHelp'
export const BULK_COMPONENT = '@webnetsi/shipping-carriers/payload/client#BulkShipping'

/** Pictures of the label formats and a test print, under the label settings. */
export const labelHelpField = (collection: string, name = 'labelHelp'): Field =>
  ({ name, type: 'ui', admin: { components: { Field: { path: LABEL_HELP_COMPONENT, clientProps: { collection } } } } }) as Field

export const EMAIL_NOTICE_COMPONENT = '@webnetsi/shipping-carriers/payload/client#EmailTemplateNotice'

/**
 * A notice at the top of the E-pošta tab when the project's code decides the
 * e-mail: 'template' = own template (`email.render`), 'sending' = the project
 * sends the e-mail itself (`sendTracking`).
 */
export const emailNoticeField = (kind: 'template' | 'sending', name = 'emailNotice'): Field =>
  ({ name, type: 'ui', admin: { components: { Field: { path: EMAIL_NOTICE_COMPONENT, clientProps: { kind } } } } }) as Field

/** The live preview on the E-pošta tab. `group` is the tab's field name. */
export const emailPreviewField = (name = 'emailPreview', group = 'email'): Field =>
  ({ name, type: 'ui', admin: { components: { Field: { path: EMAIL_PREVIEW_COMPONENT, clientProps: { group } } } } }) as Field

/** Countries offered in the zone picker — the shop's usual destinations first. `*` = every other country. */
export const COUNTRY_OPTIONS: ChoiceOption[] = [
  ['SI', 'Slovenija', 'Slovenia'], ['HR', 'Hrvaška', 'Croatia'], ['AT', 'Avstrija', 'Austria'], ['IT', 'Italija', 'Italy'], ['HU', 'Madžarska', 'Hungary'], ['DE', 'Nemčija', 'Germany'],
  ['RS', 'Srbija', 'Serbia'], ['BA', 'Bosna in Hercegovina', 'Bosnia and Herzegovina'], ['MK', 'Severna Makedonija', 'North Macedonia'], ['ME', 'Črna gora', 'Montenegro'],
  ['BE', 'Belgija', 'Belgium'], ['BG', 'Bolgarija', 'Bulgaria'], ['CZ', 'Češka', 'Czechia'], ['DK', 'Danska', 'Denmark'], ['EE', 'Estonija', 'Estonia'], ['FI', 'Finska', 'Finland'],
  ['FR', 'Francija', 'France'], ['GR', 'Grčija', 'Greece'], ['IE', 'Irska', 'Ireland'], ['LV', 'Latvija', 'Latvia'], ['LT', 'Litva', 'Lithuania'], ['LU', 'Luksemburg', 'Luxembourg'],
  ['NL', 'Nizozemska', 'Netherlands'], ['PL', 'Poljska', 'Poland'], ['PT', 'Portugalska', 'Portugal'], ['RO', 'Romunija', 'Romania'], ['SK', 'Slovaška', 'Slovakia'], ['ES', 'Španija', 'Spain'],
  ['SE', 'Švedska', 'Sweden'], ['CH', 'Švica', 'Switzerland'], ['GB', 'Združeno kraljestvo', 'United Kingdom'],
].map(([value, sl, en]) => ({ value, label: { sl: `${sl} (${value})`, en: `${en} (${value})` } }))
COUNTRY_OPTIONS.push({ value: '*', label: { sl: 'Vse ostale države (*)', en: 'Every other country (*)' } })

const dt = { date: { pickerAppearance: 'dayAndTime' as const } }

/**
 * The group that stores a shipment. Written by the endpoints, read-only in the
 * admin. `status` is processing | ok | error | cancelled and `carrier` is the
 * carrier id — both text on purpose: a select would be a Postgres enum and a
 * migration every time a value is added.
 */
export const shippingGroupField = (name = 'shipping'): Field => ({
  name,
  type: 'group',
  label: { sl: 'Pošiljka', en: 'Shipment' },
  admin: { readOnly: true },
  fields: [
    {
      type: 'row',
      fields: [
        { name: 'carrier', type: 'text', label: { sl: 'Prevoznik', en: 'Carrier' }, admin: { width: '25%' } },
        { name: 'status', type: 'text', label: { sl: 'Stanje', en: 'State' }, admin: { width: '25%' } },
        { name: 'service', type: 'text', label: { sl: 'Storitev', en: 'Service' }, admin: { width: '25%' } },
        { name: 'test', type: 'checkbox', label: { sl: 'Testno okolje', en: 'Test environment' }, admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'weightGrams', type: 'number', label: { sl: 'Masa paketa (g)', en: 'Parcel weight (g)' }, admin: { width: '25%' } },
        { name: 'parcels', type: 'number', label: { sl: 'Št. paketov', en: 'Parcels' }, admin: { width: '25%' } },
        { name: 'codAmount', type: 'number', label: { sl: 'Odkupnina (€)', en: 'COD (€)' }, admin: { width: '25%' } },
        { name: 'declaredValue', type: 'number', label: { sl: 'Označena vrednost (€)', en: 'Declared value (€)' }, admin: { width: '25%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'options', type: 'text', label: { sl: 'Dodatne storitve', en: 'Options' }, admin: { width: '50%' } },
        { name: 'pickupPointId', type: 'text', label: { sl: 'Prevzemno mesto', en: 'Pickup point' }, admin: { width: '50%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'ref', type: 'text', label: { sl: 'Oznaka pri prevozniku', en: 'Carrier reference' }, admin: { width: '50%' } },
        { name: 'trackingNumbers', type: 'text', label: { sl: 'Številke paketov', en: 'Parcel numbers' }, admin: { width: '50%' } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'submittedAt', type: 'date', label: { sl: 'Oddano', en: 'Submitted' }, admin: { width: '33%', ...dt } },
        { name: 'labelPrintedAt', type: 'date', label: { sl: 'Nalepka natisnjena', en: 'Label printed' }, admin: { width: '33%', ...dt } },
        { name: 'cancelledAt', type: 'date', label: { sl: 'Preklicano', en: 'Cancelled' }, admin: { width: '34%', ...dt } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'processNumber', type: 'text', label: { sl: 'Št. popisa', en: 'Handover list no.' }, admin: { width: '50%' } },
        { name: 'cancelledNumber', type: 'text', label: { sl: 'Preklicana številka', en: 'Cancelled number' }, admin: { width: '50%' } },
      ],
    },
    { name: 'error', type: 'textarea', label: { sl: 'Napaka prevoznika', en: 'Carrier error' } },
    {
      type: 'row',
      fields: [
        { name: 'deliveryState', type: 'text', label: { sl: 'Stanje dostave (oznaka)', en: 'Delivery state (code)' }, admin: { width: '25%' } },
        { name: 'deliveryStatus', type: 'text', label: { sl: 'Stanje dostave', en: 'Delivery status' }, admin: { width: '25%' } },
        { name: 'deliveryCheckedAt', type: 'date', index: true, label: { sl: 'Stanje preverjeno', en: 'Status checked' }, admin: { width: '25%', ...dt } },
        { name: 'deliveredAt', type: 'date', label: { sl: 'Dostavljeno', en: 'Delivered' }, admin: { width: '25%', ...dt } },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'returnCarrier', type: 'text', label: { sl: 'Vračilo: prevoznik', en: 'Return: carrier' }, admin: { width: '20%' } },
        { name: 'returnKind', type: 'text', label: { sl: 'Vračilo: vrsta', en: 'Return: kind' }, admin: { width: '20%' } },
        { name: 'returnNumber', type: 'text', label: { sl: 'Vračilo: številka', en: 'Return: number' }, admin: { width: '20%' } },
        { name: 'returnRef', type: 'text', label: { sl: 'Vračilo: oznaka', en: 'Return: reference' }, admin: { width: '20%' } },
        { name: 'returnCreatedAt', type: 'date', label: { sl: 'Vračilo ustvarjeno', en: 'Return created' }, admin: { width: '20%', ...dt } },
      ],
    },
    { name: 'returnEmailSentAt', type: 'date', label: { sl: 'Nalepka za vračilo poslana kupcu', en: 'Return label e-mailed' }, admin: dt },
  ],
})

export const trackingNumberField = (name = 'trackingNumber'): Field => ({ name, type: 'text', label: { sl: 'Številka za sledenje', en: 'Tracking number' } })
export const trackingUrlField = (name = 'trackingUrl'): Field => ({ name, type: 'text', label: { sl: 'Povezava za sledenje', en: 'Tracking link' } })
export const trackingEmailSentAtField = (name = 'trackingEmailSentAt'): Field => ({
  name,
  type: 'date',
  label: { sl: 'Sledenje poslano kupcu', en: 'Tracking emailed' },
  admin: { readOnly: true, ...dt },
})

/** Every data field the plugin uses — for placing them yourself (e.g. inside a tab) with `addFields: false`. */
export const shippingFields = (names: Partial<ShippingFieldNames> = {}, opts: { sendTracking?: boolean } = {}): Field[] => [
  trackingNumberField(names.trackingNumber),
  trackingUrlField(names.trackingUrl),
  ...(opts.sendTracking ? [trackingEmailSentAtField(names.trackingEmailSentAt)] : []),
  shippingGroupField(names.group),
]

/** The admin panel as a UI field — for placing it yourself with `panel: false`. */
export const shippingPanelField = (name = 'shippingPanel', options: ShippingPanelOptions = {}): Field => ({
  name,
  type: 'ui',
  admin: {
    // The panel is for the order screen; as a list column it would only say "<No Shipping Panel>".
    disableListColumn: true,
    components: {
      Field:
        options.className || options.styles === false
          ? { path: PANEL_COMPONENT, clientProps: { className: options.className, styles: options.styles !== false } }
          : PANEL_COMPONENT,
    },
  },
})

/**
 * Is a field called `name` already at the document's top level? Looks through
 * the containers that do not nest data: rows, collapsibles and unnamed tabs.
 */
export function hasField(fields: Field[], name: string): boolean {
  for (const f of fields as any[]) {
    if (f.name === name && f.type !== 'tabs') return true
    if ((f.type === 'row' || f.type === 'collapsible') && hasField(f.fields ?? [], name)) return true
    if (f.type === 'tabs') {
      for (const tab of f.tabs ?? []) {
        if (tab.name) {
          if (tab.name === name) return true
        } else if (hasField(tab.fields ?? [], name)) return true
      }
    }
  }
  return false
}

/** The type of a sub-field of the (top-level) group `group`, or undefined. Looks through rows, collapsibles and unnamed tabs. */
export function groupFieldType(fields: Field[], group: string, name: string): string | undefined {
  const flat = (list: any[]): any[] => list.flatMap((x) => (x.type === 'row' || x.type === 'collapsible' ? flat(x.fields ?? []) : x.type === 'tabs' ? (x.tabs ?? []).flatMap((t: any) => (t.name ? [] : flat(t.fields ?? []))) : [x]))
  const g = flat(fields as any[]).find((f) => f.name === group && f.type === 'group')
  return g ? flat(g.fields ?? []).find((f) => f.name === name)?.type : undefined
}

/**
 * When the collection already declares the shipment group (for example to keep
 * sub-fields of an earlier integration), add the sub-fields the plugin needs
 * and the group lacks. Returns a new field list; untouched when nothing is missing.
 */
export function completeGroup(fields: Field[], name: string): Field[] {
  const flat = (list: any[]): any[] => list.flatMap((x) => (x.type === 'row' || x.type === 'collapsible' ? flat(x.fields ?? []) : [x]))
  const wanted = flat((shippingGroupField(name) as any).fields)
  const walk = (list: any[]): any[] =>
    list.map((f) => {
      if (f.name === name && f.type === 'group') {
        const have = new Set(flat(f.fields ?? []).map((x: any) => x.name))
        const missing = wanted.filter((w: any) => !have.has(w.name))
        return missing.length ? { ...f, fields: [...(f.fields ?? []), ...missing] } : f
      }
      if (f.type === 'row' || f.type === 'collapsible') return { ...f, fields: walk(f.fields ?? []) }
      if (f.type === 'tabs') return { ...f, tabs: (f.tabs ?? []).map((t: any) => (t.name ? t : { ...t, fields: walk(t.fields ?? []) })) }
      return f
    })
  return walk(fields as any[]) as Field[]
}
