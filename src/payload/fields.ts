import type { Field } from 'payload'
import type { ShippingFieldNames, ShippingPanelOptions } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

export const PANEL_COMPONENT = '@webnet/shipping-carriers/payload/client#ShippingPanel'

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
