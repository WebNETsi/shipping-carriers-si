# Changelog

## 0.1.5 — 2026-12-17

- E-pošta tab: every field has an explanation under it (what it changes, the format, what an empty field means), and the tab says that the mail goes out through the project's own mail server.
- E-mail preview shows the sender the customer will see, including the site-wide default when the From field is empty.

## 0.1.4 — 2026-12-17

Documentation only: [docs/first-install.md](docs/first-install.md) — a step-by-step first install and a test checklist to fill in per project. Publishing no longer runs the checks first (`dist/` is published as committed).

## 0.1.3 — 2026-12-17

- **Renamed to `@webnetsi/shipping-carriers`** and published on the npm registry (the `@webnet` scope belongs to someone else there). In a project: change the dependency and every import from `@webnet/shipping-carriers…` to `@webnetsi/shipping-carriers…`, then run `payload generate:importmap`. Nothing stored in the database contains the package name.
- Carriers are switched on and off on the settings screen: a switch per carrier above the tabs. A carrier that is off has its tab hidden and is not offered on orders or at checkout; what was entered on its tab is kept. The switch is the existing `<carrier>.enabled` field, so there is no schema change.
- New option `settings.enabledByDefault: ['posta']`: list every carrier in `carriers` and say which start switched on; the rest stay off until someone switches them on.
- After upgrading: `payload generate:importmap` (one new admin component).

## 0.1.2 — 2026-12-17

Settings screen:
- Choices are dropdowns now (default carrier, label format, environment, country, zone countries, …). They are still stored as text, so no Postgres enums and no schema change when an option is added.
- Address search (GURS Register naslovov) above the sender address and GLS's sender address: pick a result and street, postal code and city are filled in. New staff-only endpoint `GET /api/shipping/address-search`.
- Live preview of the tracking e-mail on the E-pošta tab: redraws as the fields change (before saving), language and desktop / phone switch, beside the fields on a wide screen. Rendered by the same code as a real send, so a project with its own template (`email.render`) sees that template. New staff-only endpoint `POST /api/shipping/email-preview`.
- A notice at the top of the E-pošta tab when the project's code decides the e-mail (own template via `email.render`, or own sending via `sendTracking`), saying which fields still apply.
- Built-in tracking e-mail: narrower side padding on phones, so a long tracking number no longer pushes the card past the screen edge.
- After upgrading: `payload generate:importmap` (four new admin components).

## 0.1.1 — 2026-12-17

For projects coming from `@webnet/posta-slovenije`:
- `labelPdf(cfg, guid, numbers, format)` is exported from `/posta` again.
- When the orders collection already has `processNumber` as a number field, the plugin writes a number (it writes text into its own field).

## 0.1.0 — 2026-12-16

First version. Successor of `@webnet/posta-slovenije` 1.1.0, restructured around a carrier interface.

### Carriers
- **Pošta Slovenije** — moved over unchanged in behaviour (the parity test against the original implementation still passes).
- **DPD Slovenia / Croatia** — new, from the EasyShip Webservice User Manual v2.2: parcels (Home, Business, Pickup, tyres, pallet), COD, several parcels per shipment, label, delete/cancel, pickup order, manifest, status. Not yet run against the live service.
- **Express One Slovenia** — new, from the public OpenAPI spec: create + commit, label reprint, cancel (before commit only), pickup request, parcel shops. Not yet run against the live service.

- **GLS Slovenia / Croatia** — new, from the MyGLS API documentation: parcels to an address or to a parcel locker / shop, COD, several parcels, insurance, FlexDelivery and SMS services, label, cancel, status; pickup points from GLS's public list. Not yet run against the live service.

- After the carriers' replies (17 December 2026) — **GLS:** COD service code added, 100 × 150 mm ShipIt label, pickup points from GLS's own service with the public list as fallback, no default tracking link. **Express One:** checked against the official documentation; tracking number per package, one parcel per locker, drop-off-only points left out, and `expressone-test`, a live dry run that dispatches nothing.

### Payload plugin
- `shippingPlugin({ carriers: [...] })` replaces `postaPlugin`. The panel has a carrier select and adapts to what each carrier supports.
- **Settings screen**: a global with a tab per carrier, general settings and e-mail branding. Read on every request; environment variables are the fallback.
- Passwords and API keys entered on the settings screen are encrypted (AES-256-GCM, key from `PAYLOAD_SECRET` or `SHIPPING_ENCRYPTION_KEY`) and masked in the admin, REST and GraphQL.
- New endpoints: `/shipping/manifest`, `/shipping/pickup`, `/shipping/pickup-points`. All paths moved from `/posta…` to `/shipping…`.
- Labels of carriers that hand them out once (DPD) are stored at creation (`labelStore`, files in `./shipping-labels` by default).
- The tracking e-mail names the carrier (`{carrier}` placeholder) and leaves the button out when there is no tracking link.

### Checkout
- Delivery options with prices for a cart: per carrier, to the door or to a pickup point; weight brackets per country zone, free delivery over an amount (with a weight limit), COD surcharge, delivery-time estimate; options that cannot work are left out.
- Price lists on the settings screen, per carrier and delivery type.
- Pickup points in their own collection, filled by sync (Express One) or import (DPD); nearest-first search through Slovenia's Register of Addresses (GURS), with a text-search fallback.
- Storefront React components (`/checkout/client`): option list and pickup-point picker with an optional Leaflet map; texts in sl / en / de / hr / sr / mk.
- `shippingCheckout(payload).verify()` for the server-side check at order time; the result is stored in the order's `delivery` group and preselects carrier, service and pickup point in the shipping panel.

### Coming from `@webnet/posta-slovenije`
- `postaPlugin` → `shippingPlugin` with `carriers: [posta()]`; `PostaPanel` → `ShippingPanel`; `postaPanelField` / `postaFields` → `shippingPanelField` / `shippingFields`.
- `mapOrder`: `addressee.post` → `addressee.city`.
- The order's group field is `shipping` by default (was `posta`), with `carrier`, `ref`, `service`, `options` in place of `guid`, `parcelType`, `services`. Shipments stored in the old shape are still read; set `fields: { group: 'posta' }` to keep the old field name.
- Core functions of the Pošta client are exported from `@webnetsi/shipping-carriers/posta` under the same names.
- CLI: `posta-slovenije check | test` → `shipping-carriers check | posta-test`.
