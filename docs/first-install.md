# First install in a project, and what to test

A walk-through for adding the package to a Payload project that has never used it, followed by a checklist to tick off before the shop goes live. Each section links to the reference page with the details.

## 1. Install

```bash
pnpm add @webnetsi/shipping-carriers
```

Needs Node 20 or later and Payload 3. The package is public on the npm registry, so no token is needed.

## 2. Add the plugin

```ts
// payload.config.ts
import { shippingPlugin } from '@webnetsi/shipping-carriers/payload'
import { posta } from '@webnetsi/shipping-carriers/posta'
import { dpd } from '@webnetsi/shipping-carriers/dpd'
import { expressOne } from '@webnetsi/shipping-carriers/expressone'
import { gls } from '@webnetsi/shipping-carriers/gls'

export default buildConfig({
  plugins: [
    shippingPlugin({
      // List every carrier once; the shop switches them on and off on the settings screen.
      carriers: [posta(), dpd(), expressOne(), gls()],
      settings: { enabledByDefault: ['posta'] },
      collection: 'orders',
      mapOrder: ({ order }) => ({
        addressee: { name: order.name, street: order.street, postalCode: order.postalCode, city: order.city, country: 'SI', phone: order.phone, email: order.email },
        weightGrams: 1000,
      }),
      // Leave `email` out if the shop sends the tracking e-mail itself.
      email: { brand: { name: 'My shop' } },
    }),
  ],
})
```

`mapOrder` is the only part that is different in every project: it turns one of your orders into an addressee, a weight and (when paid on delivery) an amount. See [payload-plugin.md](payload-plugin.md).

## 3. Three commands after every install or upgrade

```bash
pnpm payload generate:importmap   # the admin components (panel, dropdowns, preview, switches)
pnpm payload generate:types
pnpm dev                          # or your migration step: the plugin adds fields and one settings table
```

If a part of the admin screen is missing after an upgrade (a switch, a dropdown, the preview), the import map was not regenerated: Payload skips a component it cannot find without an error.

Projects on Next.js 16 with `cacheComponents` and `partialPrefetching`: add `export const instant = false` to the Payload `layout.tsx` and admin `page.tsx`, or the dev overlay reports the admin as a "Blocking Route". This is about Payload's admin in general, not about this package.

## 4. Enter the settings

In the admin, open **Nastavitve dostave** (Shipping settings):

1. Switch on the carriers the shop has a contract with (the row above the tabs).
2. On each carrier's tab, enter its credentials and click **Preveri povezavo**; the status at the top of the tab turns to "Pripravljen" after saving. Passwords and keys are stored encrypted with `SHIPPING_ENCRYPTION_KEY`, or `PAYLOAD_SECRET` when that is not set. If that key ever changes, they must be entered again.
3. On **Splošno**: label format and the sender address.
4. On **E-pošta**: shop name, logo, colours; check the preview. The e-mail is sent through the project's own Payload e-mail adapter (SMTP); if the project has none, Payload only prints it to the console.

Values can also come from environment variables ([.env.example](../.env.example)); a field on the screen wins over its variable. See [settings.md](settings.md).

## 5. Decide where delivery prices come from

There are two ways, and a project uses one of them:

- **The package's checkout (default).** Each carrier's tab on the settings screen has price lists for delivery to the door and to a pickup point: country zones, weight brackets, free delivery over an amount, a cash-on-delivery surcharge. The customer picks a carrier and delivery type in the basket and the server recalculates the price when the order is placed. See [checkout.md](checkout.md).
- **The project's own pricing.** Set `checkout: false` in the plugin options. The price lists, the pickup-point collection and the public checkout endpoints are then not added; the package only creates shipments, labels and the tracking e-mail, and the project keeps charging delivery its own way. This suits a shop that already has delivery pricing and one price per order regardless of carrier.

Switching later from the second to the first is work on the project's basket and order code, not a setting.

## 6. Check the connection

```bash
npx shipping-carriers check --carrier=posta
```

Reads the credentials from the environment and makes a harmless call. Carrier-specific test commands and what each carrier needs before going live are in [carriers.md](carriers.md) and [posta-going-live.md](posta-going-live.md).

## Checklist before going live

Copy this list, fill it in per project, and keep it with the project. "n/a" is a valid answer.

**Project:** …  **Package version:** …  **Date:** …  **Tested by:** …

Admin
- [ ] Settings screen opens; carrier switches show; a switched-off carrier's tab disappears and comes back with its values
- [ ] Credentials saved; after reload they show as a mask, not as text
- [ ] Address search fills street, postal code and city for a real address
- [ ] Test label prints whole and in the right place on the shop's printer and paper
- [ ] Several orders: review table opens from the order list, shipments are created, all labels print as one PDF
- [ ] The label folder (`shipping-labels`) is kept across deploys and is in the backups
- [ ] Status cron job is set up and its answer shows `checked` going up
- [ ] E-mail preview shows the right template in every language the shop uses
- [ ] "Preveri povezavo" answers "Povezava deluje" for every carrier that is switched on
- [ ] "Pošlji test" delivers the tracking e-mail to a real mailbox

Per carrier that is switched on (repeat for each)
- [ ] Carrier: … Environment: test / production
- [ ] Order screen offers the carrier; form is prefilled from the order
- [ ] Shipment created; tracking number stored on the order
- [ ] Label opens and prints at the right size on the shop's printer (format: …)
- [ ] Tracking link opens the carrier's page for that parcel
- [ ] Cancel works before handover, and the order is free for a new shipment
- [ ] Cash on delivery: amount on the label and in the carrier's system is right
- [ ] Two parcels in one shipment: two labels, two numbers
- [ ] Pickup point / parcel locker delivery (if used)
- [ ] Delivery status: "Osveži stanje" shows a sensible status; after delivery it says "Dostavljeno"
- [ ] Return label created, prints, and reaches the customer by e-mail (if the carrier offers it)
- [ ] Collection at the customer ordered and confirmed by the carrier (if the carrier offers it)
- [ ] The carrier confirmed the test shipments look right on their side (if they ask for it)

Tracking e-mail
- [ ] Arrives at a real mailbox; sender and reply-to are right
- [ ] Looks right on a phone; the button opens tracking

Checkout (only if the package's checkout is used)
- [ ] Options and prices match the price lists for a light, a heavy and a foreign order
- [ ] Free delivery starts at the right amount
- [ ] Pickup-point picker: search and map work; the chosen point is on the order

Problems found: …
