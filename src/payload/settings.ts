import type { Field, GlobalConfig, PayloadRequest } from 'payload'
import { fillShared, mergeSettings, settingsFromEnv, USE_SHOP_SENDER, usesShopSender, type Carrier, type CarrierClient, type CarrierSettings, type EmailBrand, type LabelFormat, type SettingField } from '../index'
import { labelFormat } from '../labels'
import { decryptSecret, encryptionSecret, isEncrypted, RAW_CONTEXT, secretHooks, SECRET_MASK } from './secrets'
import { ratesFields } from './checkout'
import { addressSearchField, carrierSwitchesField, carrierToolsField, choiceField, colorField, emailNoticeField, emailPreviewField, labelHelpField, sharedSenderField } from './fields'
import type { Doc, ResolvedOptions } from './types'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * The settings screen: one Payload global with a tab per carrier, a general
 * tab (default carrier, label format, sender address) and an e-mail tab
 * (branding). It is read on every request, so a change applies at once — no
 * rebuild, no restart. Empty fields fall back to the environment variables.
 *
 * Choice fields are plain text with a list of allowed values, not selects: a
 * select is a Postgres enum, and every new option would need a migration.
 */

function settingToField(f: SettingField, slug: string, group: string): Field {
  const description = (l: 'sl' | 'en') =>
    [
      f.help?.[l],
      f.type === 'secret' ? (l === 'sl' ? 'Shranjeno šifrirano in se ne prikaže več. Za zamenjavo vpišite novo vrednost; za odstranitev polje izpraznite.' : 'Stored encrypted and never shown again. Type a new value to replace it; empty the field to remove it.') : '',
      f.shared ? (l === 'sl' ? 'Prazno = vrednost z zavihka Splošno' : 'Empty = the value from the General tab') : '',
      f.env ? `${l === 'sl' ? 'Prazno = spremenljivka okolja' : 'Empty = environment variable'} ${f.env}${f.default !== undefined && f.default !== '' ? ` (${l === 'sl' ? 'privzeto' : 'default'} ${f.default})` : ''}` : '',
    ]
      .filter(Boolean)
      .join(' — ')
  const admin = { description: { sl: description('sl'), en: description('en') } }
  // A star marks what the carrier cannot work without. It is not a Payload `required`: the value may also come from the environment.
  const label = f.required ? { sl: `${f.label.sl} *`, en: `${f.label.en} *` } : f.label
  if (f.type === 'addressSearch') return addressSearchField(f.name, f.targets)
  if (f.options?.length) {
    const def = f.options.find((o) => o.value === String(f.default ?? ''))
    return choiceField({ name: f.name, label, options: f.options, description: admin.description, placeholder: def ? { sl: `Privzeto: ${def.label}`, en: `Default: ${def.label}` } : undefined })
  }
  if (f.type === 'number') return { name: f.name, type: 'number', label, admin }
  if (f.type === 'checkbox') return { name: f.name, type: 'checkbox', label, admin }
  return {
    name: f.name,
    type: 'text',
    label,
    admin: { ...admin, ...(f.type === 'secret' ? { autoComplete: 'off' } : {}) },
    ...(f.type === 'secret' ? { hooks: secretHooks(slug, group, f.name) } : {}),
  } as Field
}

/**
 * A carrier's settings as fields. Where the carrier has a sender address of its own (`shared`
 * settings), a switch goes in front of it: on = the shop's address from the general tab is used
 * and the carrier's own fields are hidden from view; off = they are shown and filled in separately.
 * Hidden by CSS, not by a Payload condition: a condition would drop what was entered there.
 */
function carrierFields(c: Carrier, slug: string): Field[] {
  const fields = c.settings.map((f) => settingToField(f, slug, c.id))
  const isSender = (f: SettingField) => Boolean(f.shared) || (f.type === 'addressSearch' && Object.values(f.targets ?? {}).some((t) => c.settings.some((x) => x.name === t && x.shared)))
  const first = c.settings.findIndex(isSender)
  if (first < 0) return fields
  fields.splice(
    first,
    0,
    {
      name: USE_SHOP_SENDER,
      type: 'checkbox',
      defaultValue: true,
      label: { sl: 'Uporabi naslov pošiljatelja z zavihka Splošno', en: 'Use the sender address from the General tab' },
      admin: {
        description: {
          sl: `Izklopite samo, če paketi za ${c.name} odhajajo z drugega naslova – prikažejo se polja za ločen naslov.`,
          en: `Switch off only if ${c.name} parcels leave from a different address; the fields for a separate address then appear.`,
        },
      },
    } as Field,
    sharedSenderField(c.id, c.name, USE_SHOP_SENDER, c.settings.filter(isSender).map((f) => f.name)),
  )
  return fields
}

/** A colour: typed as #rrggbb or picked from a swatch. */
const color = (name: string, sl: string, en: string, descSl: string, descEn: string): Field => colorField({ name, label: { sl, en }, description: { sl: descSl, en: descEn } })

const text = (name: string, sl: string, en: string, descSl?: string, descEn?: string): Field => ({
  name,
  type: 'text',
  label: { sl, en },
  ...(descSl ? { admin: { description: { sl: descSl, en: descEn ?? descSl } } } : {}),
})

/** Whether a carrier is on when the screen has no saved answer yet. */
export const enabledByDefault = (o: { settings?: ResolvedOptions['settings'] }, id: string): boolean => {
  const list = o.settings?.enabledByDefault
  return Array.isArray(list) ? list.includes(id) : true
}

export function settingsGlobal(o: ResolvedOptions, access: (args: { req: PayloadRequest }) => boolean | Promise<boolean>): GlobalConfig {
  const ids = o.carriers.map((c) => c.id)
  return {
    slug: o.settings!.slug,
    label: { sl: 'Nastavitve dostave', en: 'Shipping settings' },
    admin: { ...(o.settings!.group ? { group: o.settings!.group } : {}) },
    access: { read: access as any, update: access as any },
    fields: [
      // One place to switch carriers on and off, above the tabs. The tab of a carrier that is off is
      // only hidden from view (not through a Payload condition, which would drop its fields from the form).
      carrierSwitchesField(o.carriers.map((c, i) => ({ id: c.id, name: c.name, on: enabledByDefault(o, c.id), tab: i + 2 }))),
      {
        type: 'tabs',
        tabs: [
          {
            name: 'general',
            label: { sl: 'Splošno', en: 'General' },
            fields: [
              choiceField({
                name: 'defaultCarrier',
                label: { sl: 'Privzeti prevoznik', en: 'Default carrier' },
                options: o.carriers.map((c) => ({ label: c.name, value: c.id })),
                description: { sl: 'Izbran je vnaprej, ko odprete naročilo. Prazno = prvi nastavljeni.', en: 'Preselected when you open an order. Empty = the first configured one.' },
                placeholder: { sl: 'Prvi nastavljeni prevoznik', en: 'The first configured carrier' },
              }),
              {
                type: 'row',
                fields: [
                  choiceField({
                    name: 'labelFormat',
                    label: { sl: 'Format nalepke', en: 'Label format' },
                    width: '50%',
                    options: [
                      { value: 'a5', label: { sl: 'A5 — nalepke na pol lista A4', en: 'A5 — half-A4 stickers' } },
                      { value: 'a5x2', label: { sl: 'A5 × 2 — dve nalepki na list A4', en: 'A5 × 2 — two labels per A4 sheet' } },
                      { value: 'a6', label: { sl: 'A6 — termalni tiskalnik', en: 'A6 — thermal printer' } },
                      { value: 'a4', label: { sl: 'A4 — štiri nalepke na list', en: 'A4 — four labels per sheet' } },
                    ],
                    placeholder: { sl: 'Privzeto: A5', en: 'Default: A5' },
                  }),
                  { name: 'labelMarginMm', type: 'number', label: { sl: 'Rob okoli nalepke (mm)', en: 'Margin around the label (mm)' }, admin: { width: '50%', description: { sl: 'Privzeto 3.', en: 'Default 3.' } } },
                ],
              },
              labelHelpField(o.collection),
              {
                name: 'sender',
                type: 'group',
                label: { sl: 'Naslov pošiljatelja', en: 'Sender address' },
                admin: {
                  description: {
                    sl: 'Naslov trgovine oziroma skladišča, od koder odhajajo paketi. Vpišete ga enkrat, uporabi pa se povsod, kjer ga prevoznik potrebuje: pri naročilu prevzema kurirja, kot pošiljatelj na nalepki (GLS) in kot naslov, kamor se vrnejo vračila. Polja z zvezdico so nujna; brez njih naročilo prevzema in vračila ne delujejo.',
                    en: 'The address of the shop or warehouse the parcels leave from. Entered once and used wherever a carrier needs it: when ordering a courier pickup, as the sender on the label (GLS) and as the address returns come back to. Fields with a star are needed; without them pickup orders and returns do not work.',
                  },
                },
                fields: [
                  {
                    type: 'row',
                    fields: [
                      text('name', 'Naziv *', 'Name *', 'Ime podjetja ali trgovine, kot naj ga vidita kurir in kupec. Natisne se kot pošiljatelj na nalepki in je naslovnik pri vračilih. Do 35 znakov (daljše prevoznik odreže).', 'The company or shop name as the courier and the customer should see it. Printed as the sender on the label and used as the recipient of returns. Up to 35 characters (carriers cut longer names).'),
                      text('contact', 'Kontaktna oseba', 'Contact person', 'Oseba, po kateri kurir vpraša ob prevzemu paketov, npr. vodja skladišča. Neobvezno.', 'The person the courier asks for when collecting parcels, e.g. the warehouse lead. Optional.'),
                    ],
                  },
                  addressSearchField(),
                  {
                    type: 'row',
                    fields: [
                      text('street', 'Ulica in hišna številka *', 'Street and number *', 'Kjer kurir prevzame pakete. Vedno s hišno številko, npr. Testna ulica 5 – DPD in GLS naslov brez nje zavrneta.', 'Where the courier collects the parcels. Always with the house number, e.g. Testna ulica 5: DPD and GLS reject an address without one.'),
                      text('postalCode', 'Poštna številka *', 'Postal code *', 'Štiri številke, npr. 1000. Po njej prevoznik določi depo in kurirja.', 'Four digits, e.g. 1000. The carrier uses it to pick the depot and the courier.'),
                      text('city', 'Kraj *', 'City *', 'Ime pošte oziroma kraja, npr. Ljubljana. Ujemati se mora s poštno številko.', 'The post town, e.g. Ljubljana. It has to match the postal code.'),
                    ],
                  },
                  {
                    type: 'row',
                    fields: [
                      text('phone', 'Telefon', 'Phone', 'Številka, na katero kurir pokliče, če ob prevzemu nikogar ne najde. Nujna za DPD-jev prevzem vračila pri kupcu. Npr. 041 123 456 ali +386 41 123 456.', 'The number the courier calls when nobody is there at collection. Needed for a DPD return collected at the customer\u2019s. E.g. 041 123 456 or +386 41 123 456.'),
                      text('email', 'E-pošta', 'E-mail', 'Nanjo prevoznik pošlje obvestila o prevzemu in težavah z dostavo (GLS, DPD-jeva vračila). Kupec je ne vidi. Neobvezno.', 'The carrier sends notices about collection and delivery problems here (GLS, DPD returns). The customer does not see it. Optional.'),
                    ],
                  },
                ],
              },
            ],
          },
          ...o.carriers.map((c) => ({
            name: c.id,
            label: c.name,
            fields: [
              // Status, test-mode warning and the "check the connection" button.
              carrierToolsField(c.id, c.name, [...c.settings.filter((f) => f.type !== 'addressSearch').map((f) => f.name), ...(c.settings.some((f) => f.shared) ? [USE_SHOP_SENDER] : [])]),
              { name: 'enabled', type: 'checkbox', defaultValue: enabledByDefault(o, c.id), label: { sl: `Uporabljaj ${c.name}`, en: `Use ${c.name}` } } as Field,
              ...carrierFields(c, o.settings!.slug),
              ...(o.checkout ? ratesFields(c) : []),
            ],
          })),
          {
            name: 'email',
            label: { sl: 'E-pošta', en: 'E-mail' },
            description: { sl: 'Videz e-pošte s številko za sledenje. Prazna polja uporabijo vrednosti iz kode. Pošilja se prek poštnega strežnika (SMTP), ki je nastavljen za vso pošto spletne strani – tukaj ga ni treba vpisovati.', en: 'Look of the tracking e-mail. Empty fields use the values from code. It is sent through the mail server (SMTP) set up for all of the site\u2019s mail; nothing needs entering here.' },
            fields: [
              // Say so up front when the project's code, not this tab, decides how the e-mail looks.
              ...(o.sendTracking ? [emailNoticeField('sending')] : o.email?.render ? [emailNoticeField('template')] : []),
              {
                type: 'row',
                fields: [
                  text('brandName', 'Ime trgovine', 'Shop name', 'Izpiše se v glavi (če ni logotipa) in v nogi e-pošte.', 'Shown in the header (when there is no logo) and in the footer.'),
                  text('siteUrl', 'Naslov trgovine (URL)', 'Shop URL', 'Klik na logotip odpre to stran, npr. https://www.trgovina.si.', 'A click on the logo opens this page, e.g. https://www.shop.com.'),
                ],
              },
              ...(o.settings!.mediaCollection
                ? [
                    {
                      name: 'logo',
                      type: 'upload',
                      relationTo: o.settings!.mediaCollection,
                      label: { sl: 'Logotip', en: 'Logo' },
                      admin: { description: { sl: 'Izberite ali naložite sliko PNG ali JPG (ne SVG). Ima prednost pred naslovom URL spodaj.', en: 'Choose or upload a PNG or JPG (not SVG). Wins over the URL below.' } },
                    } as Field,
                  ]
                : []),
              {
                type: 'row',
                fields: [
                  text('logoUrl', 'Logotip (URL)', 'Logo (URL)', 'Polni naslov slike PNG ali JPG (ne SVG – poštni programi ga ne prikažejo). Prazno = ime trgovine kot besedilo.', 'Absolute URL of a PNG or JPG (not SVG: mail apps do not show it). Empty = the shop name as text.'),
                  { name: 'logoWidth', type: 'number', label: { sl: 'Širina logotipa (px)', en: 'Logo width (px)' }, admin: { description: { sl: 'Od 40 do 480. Privzeto 160.', en: '40 to 480. Default 160.' } } },
                ],
              },
              {
                type: 'row',
                fields: [
                  text('supportEmail', 'E-pošta za vprašanja', 'Support e-mail', 'Izpiše se v stavku »Vprašanja? … pišite na …«. Prazno = stavka ni.', 'Shown in the line "Questions? … write to …". Empty = no such line.'),
                  text('fontFamily', 'Pisava (CSS)', 'Font (CSS)', 'Npr. Arial, Helvetica, sans-serif. Prazno = sistemska pisava naprave. Spletne pisave v e-pošti večinoma ne delujejo.', 'E.g. Arial, Helvetica, sans-serif. Empty = the device\u2019s system font. Web fonts mostly do not work in e-mail.'),
                ],
              },
              {
                type: 'row',
                fields: [
                  color('primaryColor', 'Glavna barva', 'Primary colour', 'Gumb, značka in številka za sledenje. Barve vpišite kot #rrggbb, npr. #e30613.', 'Button, badge and tracking number. Enter colours as #rrggbb, e.g. #e30613.'),
                  color('onPrimaryColor', 'Besedilo na glavni barvi', 'Text on primary', 'Napis na gumbu in znački. Privzeto belo.', 'Text on the button and badge. Default white.'),
                  color('headerColor', 'Ozadje glave', 'Header background', 'Pas z logotipom na vrhu. Privzeto kot kartica.', 'The strip with the logo at the top. Default: same as the card.'),
                  color('onHeaderColor', 'Besedilo v glavi', 'Header text', 'Barva imena trgovine, kadar ni logotipa.', 'Colour of the shop name when there is no logo.'),
                ],
              },
              {
                type: 'row',
                fields: [
                  color('textColor', 'Barva besedila', 'Text colour', 'Naslov in glavno besedilo.', 'Heading and body text.'),
                  color('mutedColor', 'Barva oznak', 'Muted colour', 'Manjši napisi (»Naročilo«, »Prevoznik«) in noga.', 'Small labels ("Order", "Carrier") and the footer.'),
                  color('backgroundColor', 'Ozadje strani', 'Page background', 'Površina okoli kartice.', 'The area around the card.'),
                  color('cardColor', 'Ozadje kartice', 'Card background', 'Bel okvir z vsebino.', 'The box that holds the content.'),
                  color('borderColor', 'Barva črt', 'Border colour', 'Robovi kartice in črte med vrsticami.', 'Card edges and the lines between rows.'),
                ],
              },
              { name: 'radius', type: 'number', label: { sl: 'Zaobljenost vogalov (px)', en: 'Corner radius (px)' }, admin: { description: { sl: 'Kartica in gumb. 0 = ostri vogali. Privzeto 8.', en: 'Card and button. 0 = square corners. Default 8.' } } },
              { name: 'footer', type: 'textarea', label: { sl: 'Noga (vsaka vrstica posebej)', en: 'Footer (one line each)' }, admin: { description: { sl: 'Pod imenom trgovine na dnu e-pošte, npr. naziv podjetja, naslov, telefon.', en: 'Under the shop name at the bottom of the e-mail, e.g. company name, address, phone.' } } },
              {
                type: 'row',
                fields: [
                  text('from', 'Pošiljatelj (From)', 'From', 'Npr. Trgovina <info@trgovina.si>. Prazno = pošiljatelj, nastavljen za vso pošto spletne strani. Naslov mora biti dovoljen na poštnem strežniku, sicer pošta konča med vsiljeno.', 'E.g. Shop <info@shop.com>. Empty = the sender set for all of the site\u2019s mail. The address must be allowed on the mail server, or the mail lands in spam.'),
                  text('replyTo', 'Odgovor na (Reply-To)', 'Reply-To', 'Kam gre odgovor kupca. Prazno = privzeta nastavitev spletne strani.', 'Where a customer\u2019s reply goes. Empty = the site\u2019s default.'),
                  text('bcc', 'Skrita kopija (Bcc)', 'Bcc', 'Naslov, ki dobi kopijo vsake e-pošte s sledenjem. Prazno = brez kopije.', 'An address that gets a copy of every tracking e-mail. Empty = no copy.'),
                ],
              },
              // A shop that sends the e-mail itself (sendTracking) has nothing here to preview.
              ...(o.sendTracking ? [] : [emailPreviewField()]),
            ],
          },
        ],
      },
    ],
  }
}

/** The settings global's data, or {} when it is switched off / not saved yet. */
export async function loadSettings(o: Pick<ResolvedOptions, 'settings'>, req: PayloadRequest): Promise<Doc> {
  if (!o.settings) return {}
  try {
    // Not passed `req`: the context flag that unmasks the credentials must not stick to the caller's request.
    return ((await req.payload.findGlobal({ slug: o.settings.slug as any, depth: 0, overrideAccess: true, context: { [RAW_CONTEXT]: true } })) as Doc) ?? {}
  } catch {
    return {}
  }
}

export type ResolvedCarrier = {
  carrier: Carrier
  settings: CarrierSettings
  enabled: boolean
  configured: boolean
  client: CarrierClient | null
  /** Set when a stored credential could not be decrypted (the encryption key changed) — it has to be entered again. */
  problem?: string
}

/** Stored credentials of one carrier, decrypted. A value that cannot be decrypted is dropped and reported. */
export function decryptScreen(carrier: Carrier, screen: Doc, req: PayloadRequest): { values: Doc; problem?: string } {
  const values = { ...screen }
  let problem: string | undefined
  for (const f of carrier.settings) {
    if (f.type !== 'secret') continue
    const v = values[f.name]
    if (v === SECRET_MASK) delete values[f.name]
    else if (isEncrypted(v)) {
      try {
        values[f.name] = decryptSecret(v, encryptionSecret(req.payload))
      } catch {
        delete values[f.name]
        problem = `${carrier.name}: ${f.label.sl} — shranjene vrednosti ni mogoče odšifrirati (šifrirni ključ se je spremenil). Vpišite jo znova v Nastavitve dostave.`
      }
    }
  }
  return { values, problem }
}

/** Environment → settings screen → `carrierSettings` from code, for every carrier. */
export async function resolveCarriers(o: Pick<ResolvedOptions, 'carriers' | 'carrierSettings'> & { settings?: ResolvedOptions['settings'] }, req: PayloadRequest, saved: Doc): Promise<ResolvedCarrier[]> {
  const out: ResolvedCarrier[] = []
  for (const carrier of o.carriers) {
    const screen = (saved?.[carrier.id] ?? {}) as Doc
    const { values, problem } = decryptScreen(carrier, screen, req)
    const { enabled: enabledFlag, [USE_SHOP_SENDER]: _useShop, ...fromScreen } = values
    let settings = mergeSettings(settingsFromEnv(carrier), fromScreen)
    // The carrier's sender address: the shop's from the general tab while "use the shop's address" is on
    // (the carrier's own value only fills a gap); with it off, the carrier's own, and the shop's fills gaps.
    settings = fillShared(carrier, settings, saved?.general?.sender, { prefer: usesShopSender(carrier, values) })
    settings = mergeSettings(settings, await o.carrierSettings?.({ req, carrier }))
    const enabled = (enabledFlag ?? enabledByDefault(o, carrier.id)) !== false
    const configured = carrier.isConfigured(settings)
    let client: CarrierClient | null = null
    if (enabled && configured) {
      try {
        client = carrier.connect(settings)
      } catch {
        client = null
      }
    }
    out.push({ carrier, settings, enabled, configured: configured && client !== null, client, ...(problem ? { problem } : {}) })
  }
  return out
}

export const generalSettings = (saved: Doc): { defaultCarrier?: string; labelFormat: LabelFormat; labelMarginMm: number; sender: Doc | null } => {
  const g = (saved?.general ?? {}) as Doc
  const margin = Number(g.labelMarginMm)
  const s = g.sender ?? {}
  return {
    defaultCarrier: g.defaultCarrier || undefined,
    labelFormat: labelFormat(g.labelFormat, labelFormat(process.env.SHIPPING_LABEL_FORMAT, 'a5')),
    labelMarginMm: g.labelMarginMm == null || Number.isNaN(margin) ? 3 : margin,
    sender: s.name && s.street && s.postalCode && s.city ? s : null,
  }
}

/** The e-mail tab laid over a brand from code. */
export function brandFromSettings(saved: Doc, base?: EmailBrand): EmailBrand {
  const e = (saved?.email ?? {}) as Doc
  const pick = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : (v as any))
  const colors = {
    ...(base?.colors ?? {}),
    ...Object.fromEntries(
      Object.entries({
        primary: pick(e.primaryColor),
        onPrimary: pick(e.onPrimaryColor),
        header: pick(e.headerColor),
        onHeader: pick(e.onHeaderColor),
        text: pick(e.textColor),
        muted: pick(e.mutedColor),
        background: pick(e.backgroundColor),
        card: pick(e.cardColor),
        border: pick(e.borderColor),
      }).filter(([, v]) => v !== undefined),
    ),
  }
  return {
    ...(base ?? { name: '' }),
    name: pick(e.brandName) ?? base?.name ?? '',
    logoUrl: pick(e.logoUrl) ?? base?.logoUrl,
    logoWidth: pick(e.logoWidth) ?? base?.logoWidth,
    url: pick(e.siteUrl) ?? base?.url,
    supportEmail: pick(e.supportEmail) ?? base?.supportEmail,
    fontFamily: pick(e.fontFamily) ?? base?.fontFamily,
    radius: pick(e.radius) ?? base?.radius,
    footer: pick(e.footer) ?? base?.footer,
    colors,
  }
}

export const mailHeaders = (saved: Doc, opts?: { from?: string; replyTo?: string; bcc?: string | string[] }) => {
  const e = (saved?.email ?? {}) as Doc
  const from = e.from || opts?.from
  const replyTo = e.replyTo || opts?.replyTo
  const bcc = e.bcc || opts?.bcc
  return { ...(from ? { from } : {}), ...(replyTo ? { replyTo } : {}), ...(bcc ? { bcc } : {}) }
}
