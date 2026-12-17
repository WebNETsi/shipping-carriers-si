# @webnetsi/shipping-carriers

Shipping carriers for Node and Payload CMS, behind one interface:

| Carrier | Import | Service |
|---|---|---|
| Pošta Slovenije | `@webnetsi/shipping-carriers/posta` | eSpremnica REST |
| DPD Slovenia / Croatia | `@webnetsi/shipping-carriers/dpd` | EasyShip web service |
| Express One Slovenia | `@webnetsi/shipping-carriers/expressone` | Client API v1 |
| GLS Slovenia / Croatia | `@webnetsi/shipping-carriers/gls` | MyGLS API |

With each you can create a shipment, get the tracking number, print the label (A5 / A6 / 4× on A4) and cancel. Where the carrier supports it: order a courier pickup, fetch the daily handover list, list parcel shops.

It also covers the **checkout**: delivery options with prices for a cart (per carrier, to the door or to a parcel locker), price lists by weight and country, free-delivery rules, a pickup-point picker with address search and an optional map, and a server-side check at order time — see [docs/checkout.md](docs/checkout.md).

On top of the carriers sits a **Payload CMS plugin** (`@webnetsi/shipping-carriers/payload`):

- a panel on the order screen — pick the carrier, create the shipment, print, e-mail the tracking number, cancel, order a pickup;
- a **settings screen** (a Payload global) for carrier credentials, the default carrier, label format, sender address and e-mail branding — read on every request, so a change needs no rebuild or restart; passwords and API keys are stored encrypted and never shown again;
- a brandable tracking e-mail in sl / en / de / hr / sr / mk;
- checkout: public endpoints for delivery options and pickup points, price lists on the settings screen, and React components for the storefront (`@webnetsi/shipping-carriers/checkout/client`).

A project loads only the carriers it imports.

## Status of each carrier

| | Built from | Checked against the live service |
|---|---|---|
| Pošta Slovenije | REST guide v1.4 + Pošta's answers; in production since November 2026 | Yes (as its predecessor package) |
| DPD | EasyShip Webservice User Manual v2.2 (3 June 2026) | **No** — no credentials yet, and DPD has no test environment |
| Express One | Public OpenAPI spec + Express One's documentation (17 December 2026) | **Partly** — the dry run `expressone-test` passed against the live service on 17 December 2026: key accepted, pickup points listed, shipment created, label fetched, uncommitted shipment cancelled. Not yet run: a committed (real) shipment, delivery status, pickup order. |
| GLS | MyGLS API documentation (ver. 25.12.11) + GLS's answers by e-mail (17 December 2026) | **No** — no credentials yet. GLS has a test environment (separate account, no COD). |

For DPD, Express One and GLS the requests follow the documentation and are covered by tests against a fake service. For DPD and GLS the first real call has not been made; for Express One the dry run has passed, but no real shipment has been sent. See [docs/carriers.md](docs/carriers.md) for what to verify.

## Install

From the npm registry:

```bash
pnpm add @webnetsi/shipping-carriers
```

A git tag still works too (`dist/` is committed, so no build step is needed): `pnpm add "git+https://github.com/WebNETsi/shipping-carriers-si.git#v0.1.3"`.

## Quick start: Payload

```ts
// payload.config.ts
import { shippingPlugin } from '@webnetsi/shipping-carriers/payload'
import { posta } from '@webnetsi/shipping-carriers/posta'
import { dpd } from '@webnetsi/shipping-carriers/dpd'

export default buildConfig({
  // …
  plugins: [
    shippingPlugin({
      carriers: [posta(), dpd()],
      collection: 'orders',
      access: ({ req }) => req.user?.role === 'admin',
      mapOrder: ({ order }) => ({
        addressee: {
          name: order.shippingAddress?.name,
          street: order.shippingAddress?.street,          // with the house number
          postalCode: order.shippingAddress?.postalCode,
          city: order.shippingAddress?.city,
          country: order.shippingAddress?.country ?? 'SI',
          phone: order.shippingAddress?.phone,
          email: order.email,
        },
        weightGrams: 2400,
        codAmount: order.paymentMethod === 'cod' ? Number(order.total) : 0,
      }),
      email: { brand: { name: 'Moja trgovina' } },       // the rest can be set on the settings screen
    }),
  ],
})
```

Then:

```bash
pnpm payload generate:importmap     # so the admin can load the panel
pnpm payload generate:types
# + your schema step: the plugin adds fields to the orders collection and a new global
```

Open **Nastavitve dostave** in the admin, enter the carrier credentials, and open an order. Full guide: [docs/payload-plugin.md](docs/payload-plugin.md).

## Quick start: without Payload

```ts
import { settingsFromEnv } from '@webnetsi/shipping-carriers'
import { dpd } from '@webnetsi/shipping-carriers/dpd'

const carrier = dpd()
const client = carrier.connect(settingsFromEnv(carrier))       // DPD_USER, DPD_PASS, …

const shipment = await client.create({
  service: 'D-B2C',
  weightGrams: 2400,
  options: [],
  reference: 'Narocilo 1024',
  addressee: { name: 'Janez Novak', street: 'Celovška cesta 492', postalCode: '1000', city: 'Ljubljana', country: 'SI', phone: '041 223 441' },
})
// shipment.trackingNumber, shipment.label (A6 PDF — DPD hands it out only once: keep it)
```

Full reference: [docs/core-api.md](docs/core-api.md).

## Documentation

- **For the shop's staff:** user guide with screenshots — [English](docs/user-guide/en.md) ([PDF](docs/user-guide/User-guide-EN.pdf)) · [slovensko](docs/user-guide/sl.md) ([PDF](docs/user-guide/Navodila-za-uporabo-SL.pdf))
- [Labels and printing](docs/labels.md) — formats and paper, where labels are kept, printing for several orders, the test label
- [First install and test checklist](docs/first-install.md) — adding the package to a new project step by step, and what to test before going live
- [Payload plugin](docs/payload-plugin.md) — options, `mapOrder`, fields, endpoints, the panel and its styling, the tracking e-mail, hooks
- [Checkout](docs/checkout.md) — delivery options and prices, price lists, pickup points, address search, storefront components, the order-time check
- [Settings screen](docs/settings.md) — what is on it, who can open it, how it combines with environment variables
- [Carriers](docs/carriers.md) — what each carrier supports, its settings, its quirks, and what is still unverified
- [Core API](docs/core-api.md) — the carrier interface, labels, the e-mail builder, errors, the CLI
- [Pošta: how the service behaves](docs/posta-notes.md) and [Pošta: going live](docs/posta-going-live.md)
- [Development](docs/development.md) — build, test, release, adding a carrier
- [Changelog](CHANGELOG.md)

Examples: [examples/payload-plugin.ts](examples/payload-plugin.ts), [examples/checkout-delivery.tsx](examples/checkout-delivery.tsx) + [examples/checkout-order-route.ts](examples/checkout-order-route.ts), [examples/core.ts](examples/core.ts).

## What it does not do

- **PHP / WordPress.** This is a Node package.
- **Payment, cart and order logic.** The checkout part answers "which delivery options, at what price, to which pickup point"; the cart, the payment and creating the order stay in your shop.
- **Pošta Slovenije paketomat delivery** — door delivery only for Pošta, for now. DPD, Express One and GLS deliver to lockers and parcel shops.
- **ZPL labels** for thermal printers — PDF only.
- **Customs forms.** Parcels outside the EU need more than this sends.
- **Tracking events.** It builds the public tracking link and can ask DPD for the latest status; it does not poll or store delivery history.
