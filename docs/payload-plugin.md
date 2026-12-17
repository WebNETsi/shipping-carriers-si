# The Payload plugin

```ts
import { shippingPlugin } from '@webnetsi/shipping-carriers/payload'
import { posta } from '@webnetsi/shipping-carriers/posta'
import { dpd } from '@webnetsi/shipping-carriers/dpd'
import { expressOne } from '@webnetsi/shipping-carriers/expressone'
import { gls } from '@webnetsi/shipping-carriers/gls'

plugins: [shippingPlugin({ carriers: [posta(), dpd(), expressOne(), gls()], mapOrder })]
```

Payload 3, React 19. Tested with Payload 3.94.

## What it adds

- To the orders collection: the panel, the fields `trackingNumber`, `trackingUrl`, a `shipping` group (and `trackingEmailSentAt` when e-mail is on), and the endpoints below. Fields you already have are left alone.
- A global, **Nastavitve dostave** — [settings.md](settings.md).
- For the checkout ([checkout.md](checkout.md)): a `delivery` group on the order, the collection **Prevzemna mesta**, and root endpoints under `/api/shipping/…`.

After adding or upgrading: `payload generate:importmap`, `payload generate:types`, and your schema step (migration or dev push).

## Options

| Option | Default | |
|---|---|---|
| `carriers` | — | Required. Carrier definitions, in the order they appear in the panel. |
| `mapOrder` | — | Required. Turns an order into form defaults — below. |
| `collection` | `'orders'` | |
| `settings` | `true` | The settings screen. `false`, or `{ slug, group, access, enabledByDefault, mediaCollection }` — see [settings.md](settings.md). |
| `carrierSettings` | — | `({ req, carrier }) => settings` from code; wins over the screen and env. For multi-tenant projects. |
| `access` | collection's `update` access | `({ req, id }) => boolean` — who may use the endpoints. |
| `fields` | — | Rename `group`, `trackingNumber`, `trackingUrl`, `trackingEmailSentAt`, `delivery`. |
| `addFields` | `true` | Add the fields that are missing. |
| `panel` | `true` | `false` to place `shippingPanelField()` yourself; `{ className, styles }` to theme. |
| `checkout` | `true` | Delivery options, price lists, pickup points for the storefront — [checkout.md](checkout.md). `false`, or `{ pointsSlug, endpoints, rateLimit, rates, geocode }`. |
| `email` | — | Tracking e-mail — below. |
| `sendTracking` | — | Send the tracking number yourself (other mailer, SMS). Replaces `email`. |
| `hooks` | — | `beforeCreate`, `afterCreate`, `afterCancel`. |
| `labelStore` | files in `./shipping-labels` | Where labels are kept — [labels.md](labels.md). |
| `archiveLabels` | `true` | Keep a copy of every label, for every carrier. `false`: only carriers that hand a label out once. |
| `bulk` | `true` | "Shipments for the selected orders" above the order list — [labels.md](labels.md). |
| `statusSync` | — | `{ secret, batch, maxAgeDays }` for the delivery-status cron job — below. |
| `returns` | `true` | Returns on the order panel, where the carrier offers them — below. |
| `updateContext` | `{ shippingUpdate: true }` | `context` on every order update the plugin makes — test it in your own hooks to skip them. |
| `locale` | `'auto'` | Messages follow the admin language (sl / en), or force one. |
| `disabled` | `false` | Leave the config untouched. |

The plugin throws at start-up when the collection does not exist, when `carriers` is empty or has a carrier twice, when `mapOrder` is missing, or when the settings slug or the pickup-point collection's slug is taken.

## mapOrder

Called when the order screen opens. Everything it returns is a default the staff can still change.

```ts
mapOrder: async ({ order, req }) => ({
  addressee: { name, name2, street, postalCode, city, country, phone, email },
  weightGrams: 2400,          // one parcel, packaging included
  parcels: 1,
  codAmount: 59.9,            // 0 = none
  declaredValue: 0,
  carrier: 'dpd',             // preselect; default = settings screen's default carrier
  service: 'D-B2C',           // applied when it belongs to the chosen carrier
  options: [],
  pickupPointId: order.pickupPoint,   // only if you do not use the package's checkout — with it, the order's `delivery` group fills carrier, service and pickup point by itself
  note: order.customerNote,
  reference: `Narocilo ${order.orderNumber}`,
  payOnDelivery: order.paymentMethod === 'cod',   // the form reminds staff when COD is unticked
  weightNote: 'Izdelki 2250 g + embalaža 150 g',
})
```

`street` carries the house number; carriers that need it apart split it. `country` is ISO alpha-2.

## The panel

At the top of the order screen. Without a shipment it shows the form: carrier (when more than one is configured), service, weight, COD, and — only where the chosen carrier supports them — number of parcels, declared value, pickup point, dimensions, extra services. Services are filtered by destination (domestic / abroad).

With a shipment: carrier, tracking number, label buttons (A5 / 2× A5 on A4 / A6 / 4× on A4), tracking link, the tracking e-mail button, and cancel. Below, for carriers that have them: today's handover list and "order a pickup".

Texts are Slovenian or English, following the admin language.

### Placing it yourself

```ts
import { shippingPanelField } from '@webnetsi/shipping-carriers/payload'

shippingPlugin({ panel: false, … })
// in the collection:
fields: [ …, shippingPanelField('shippingPanel', { className: 'my-shipping' }) ]
```

### Styling

The panel uses `wps-*` classes and CSS variables on its root:

```css
.my-shipping.wps {
  --wps-accent: #e30613;
  --wps-radius: 4px;
  --wps-border: var(--theme-elevation-150);
}
```

`panel: { styles: false }` drops the built-in stylesheet entirely.

## Endpoints

All under `/api/<collection>`, all behind `access`.

| | |
|---|---|
| `GET /:id/shipping` | State, configured carriers with their services and options, form defaults |
| `POST /:id/shipping` | Create. Body: `carrier, service, weightGrams, parcels, codAmount, declaredValue, options[], pickupPointId, dimensionsCm, note, notifyEmail, addressee{}`. 200 created · 202 still processing · 400 invalid (`problems[]`) · 409 already has a shipment · 422 carrier refused · 502 carrier unreachable |
| `POST /:id/shipping/refresh` | Ask again after a 202 |
| `GET /:id/shipping/label?format=a5\|a5x2\|a6\|a4` | The label PDF |
| `POST /:id/shipping/cancel` | Cancel at the carrier and clear the tracking fields |
| `POST /:id/shipping/send-tracking` | Send the tracking e-mail (with `email` or `sendTracking`) |
| `GET /:id/shipping/email-preview?locale=` | The e-mail as HTML, nothing sent (with `email`) |
| `GET /shipping/manifest?carrier=&date=YYYY-MM-DD` | Daily handover list PDF |
| `POST /shipping/pickup` | Order a courier pickup. Body: `carrier, date, from, to, parcels, note` |
| `GET /shipping/pickup-points?carrier=` | Parcel shops / lockers, where the carrier lists them |

The three collection-wide routes require access that does not depend on a single order.

## Stored on the order

`shipping` group: `carrier`, `status` (`processing` / `ok` / `error` / `cancelled`), `ref` (the carrier's handle), `service`, `test`, `weightGrams`, `parcels`, `codAmount`, `declaredValue`, `options`, `pickupPointId`, `trackingNumbers` (all parcels, comma-separated), `submittedAt`, `labelPrintedAt`, `cancelledAt`, `processNumber`, `cancelledNumber`, `error`. Choice-like values are text, so no Postgres enums are created.

## Labels that can be fetched only once

DPD answers a second print request with an empty PDF, and GLS guarantees no period for reprints and recommends keeping the PDF. For such carriers the plugin saves the label when the shipment is created and serves every later print from the store.

The default store writes PDF files to `./shipping-labels` (relative to where the server runs). **Keep that folder across deploys and out of git** — if it is wiped, the labels of parcels not yet handed over are gone, and they have to be reprinted from the carrier's portal. If saving fails, creation still succeeds and the panel shows a warning telling staff to print right away.

For serverless or multi-instance hosting, pass your own:

```ts
labelStore: {
  save: async (key, pdf) => { await s3.put(`labels/${key}.pdf`, pdf) },
  load: async (key) => (await s3.get(`labels/${key}.pdf`)) ?? null,
}
```

## The tracking e-mail

```ts
email: {
  brand: { name: 'Moja trgovina', url: 'https://example.si', logoUrl: 'https://example.si/logo.png', supportEmail: 'info@example.si', colors: { primary: '#e30613' } },
  locale: ({ order }) => order.locale,          // sl · en · de · hr · sr · mk
  afterSend: () => ({ status: 'shipped' }),     // extra order fields to save
}
```

The built-in template is a single-column, mail-client-safe layout naming the carrier, with the tracking number, a button to the carrier's tracking page (left out when the carrier has no public link configured) and the COD amount when there is one. Sending goes through Payload's own e-mail adapter.

- **Brand from the settings screen** is laid over `brand` from code, so the client can change the logo or colour without a deploy. With a brand name on the screen, `email: {}` is enough.
- `brand` may be a function of the order — one look per language or domain.
- `texts: { sl: { heading: '…' } }` changes wording or adds a language. `{carrier}` in the intro is replaced by the carrier's name.
- `render: (ctx) => ({ subject, html })` replaces the template with your own HTML; recipient, sending, preview and `trackingEmailSentAt` stay with the plugin.
- `to`, `orderNumber`, `from`, `replyTo`, `bcc` — the last three also on the settings screen.

The panel links to a preview that works before a shipment exists (with a sample number).

### How it is sent

The package has no mail server of its own. It builds the message and hands it to Payload's `payload.sendEmail()`, so it goes out through whatever e-mail adapter the project configured in `payload.config.ts` (`email: nodemailerAdapter({ … })` with the project's SMTP settings, Resend, or another adapter), exactly like the project's other mail.

- Server, port and login always come from the project. Nothing about them is entered on the settings screen.
- Sender: the **Pošiljatelj (From)** field on the E-pošta tab, else `email.from` in the plugin options, else the adapter's `defaultFromName` / `defaultFromAddress`. Reply-To and Bcc work the same way. A From address must be one the mail server is allowed to send for (SPF / DKIM), or the mail lands in spam.
- A project without an e-mail adapter gets Payload's default behaviour: the message is written to the console and not delivered. That is also the usual setup in development.
- To send through something else entirely (another mailer, SMS), use `sendTracking` instead of `email`.

## Delivery status

For carriers with a status lookup (DPD, GLS, Express One — see [carriers.md](carriers.md)) the order keeps where the parcel is: `deliveryState` (one of `created`, `in_transit`, `out_for_delivery`, `ready_for_pickup`, `delivered`, `returned`, `problem`, `cancelled`, `unknown`), `deliveryStatus` (the carrier's wording), `deliveryCheckedAt` and `deliveredAt`, all in the shipment group.

- **By hand**: "Osveži stanje" on the order panel (`POST /api/<orders>/:id/shipping/status`).
- **On a schedule**: have your server's cron call

  ```bash
  curl -fsS -X POST -H "Authorization: Bearer $SHIPPING_CRON_SECRET" https://shop.example/api/orders/shipping/status-sync
  ```

  for example every two hours. Set `SHIPPING_CRON_SECRET` in the environment (or `statusSync.secret`); without a secret only signed-in staff can call it. Each run checks up to `statusSync.batch` (default 50) shipments that are not delivered, returned or cancelled and not older than `statusSync.maxAgeDays` (default 30), least recently checked first, and answers `{ checked, changed, delivered, skipped, failed, errors }`. A shipment whose lookup fails goes to the back of the queue.
- **Reacting**: `hooks.onDeliveryStatus({ order, status, previous, carrier, req })` runs when the status differs from last time; the object it returns is saved with the order — for example `status.state === 'delivered' ? { status: 'delivered' } : undefined`.

## Returns

When the carrier that shipped the order offers returns, the panel shows **Vračilo** under the shipment:

- **Ustvari nalepko za vračilo** — a label the customer sticks on the parcel and hands in at the carrier's point. The PDF is kept like any label; "Pošlji nalepko kupcu" e-mails it as an attachment in the order's language (sl, en, de, hr, sr, mk), through the project's mail server.
- **Naroči prevzem pri kupcu** — the courier collects the parcel at the customer's address. For DPD this needs the shop's address on the Splošno tab.

One return per order; its number, kind and time are stored in the shipment group (`returnNumber`, `returnKind`, `returnRef`, `returnCarrier`, `returnCreatedAt`). Endpoints: `POST /:id/shipping/return` (`{ kind: 'label' | 'pickup', weightGrams?, parcels?, pickupDate? }`), `GET /:id/shipping/return/label`, `POST /:id/shipping/return/send`. `hooks.afterReturn` runs after one is created. `returns: false` removes all of it.

## Hooks

```ts
hooks: {
  beforeCreate: ({ order }) => { if (order.status === 'cancelled') throw new Error('Naročilo je preklicano.') },
  afterCreate: ({ order, shipment, carrier }) => ({ shippedWith: carrier.id }),
  afterCancel: () => ({ status: 'paid' }),
}
```

A thrown message is shown to the staff. A returned object is saved to the order in the same update.

## Orders shipped with `@webnet/posta-slovenije`

The older package stored a shipment in a `posta` group with a `guid`. The new one reads that shape too — labels, cancel and the e-mail keep working for those orders — **provided the old columns still exist**. Two things make sure they do:

```ts
// 1. keep the old group in your collection, with the sub-field that holds the handle
{ name: 'posta', type: 'group', admin: { hidden: true }, fields: [{ name: 'guid', type: 'text' }] }

// 2. tell the plugin to store shipments in that group
shippingPlugin({ fields: { group: 'posta' }, … })
```

The plugin adds its own sub-fields (`carrier`, `ref`, `service`, …) to the group you declared. Without step 1 the group would be created fresh, and your next migration would drop the `guid` column along with the old shipments' handles. With the default group name (`shipping`) the old data stays in the database but is not read.

Endpoint paths changed from `/posta…` to `/shipping…`, so custom code calling them needs updating. See the [changelog](../CHANGELOG.md).
