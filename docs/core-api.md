# Core API

Everything here works without Payload.

```ts
import { settingsFromEnv, convertLabel, buildTrackingEmail, ShippingError } from '@webnetsi/shipping-carriers'
import { posta } from '@webnetsi/shipping-carriers/posta'
import { dpd } from '@webnetsi/shipping-carriers/dpd'
import { expressOne } from '@webnetsi/shipping-carriers/expressone'
import { gls } from '@webnetsi/shipping-carriers/gls'
```

## The carrier interface

A **carrier** is a definition: what it can do and which settings it needs. `connect(settings)` gives a **client** bound to one set of credentials.

```ts
const carrier = dpd()
carrier.id            // 'dpd'
carrier.name          // 'DPD'
carrier.capabilities  // { cod, declaredValue, multiParcel, manifest, pickup, refresh, storeLabel, pickupPoints, status }
carrier.settings      // SettingField[] — name, label, type, env variable, default, required
carrier.isConfigured(settings)

const client = carrier.connect(settings)                      // or connect(settings, { fetch }) to inject fetch
```

Settings can come from anywhere. Two helpers:

```ts
settingsFromEnv(carrier)                 // from process.env, by each field's `env` name
mergeSettings(base, overrides)           // overrides on top, ignoring empty values
```

### The client

| | |
|---|---|
| `services(locale?)` | Services / parcel types: `{ id, label, maxGrams?, domestic?, cod?, pickupPoint?, dimensions? }` |
| `options(locale?)` | Extra services: `{ code, label, services? }` |
| `suggestService({ grams, country })` | A sensible default |
| `validate(request, locale?)` | Problems in plain language; empty array = fine |
| `create(request, opts?)` | → `CarrierShipment` |
| `refresh(ref)` | Where creation can return `processing` (Pošta) |
| `label({ ref, trackingNumbers })` | A6 PDF, one page per parcel |
| `cancel({ ref, trackingNumbers })` | |
| `manifest({ date, ref? })` | Daily list PDF, where available |
| `requestPickup({ from, to, parcels?, note?, address? })` / `cancelPickup(ref)` | Where available |
| `pickupPoints()` | Where available |
| `status(trackingNumber)` | Where available |
| `check()` | Verifies the credentials, creates nothing |
| `trackingUrl(number)` | Public tracking link, `''` when unknown |

Optional methods are `undefined` on carriers that lack them — check `carrier.capabilities` or the method itself.

### A shipment

```ts
const shipment = await client.create({
  service: 'D-B2C',
  weightGrams: 2400,              // ONE parcel
  parcels: 1,
  codAmount: 59.9,                // whole shipment; 0 / omitted = none
  declaredValue: 0,
  options: [],
  reference: 'Narocilo 1024',
  addressee: { name, name2, street, houseNumber?, postalCode, city, country: 'SI', phone, email },
  pickupPointId, dimensionsCm, note, invoice,
}, { onSubmitted: async (ref) => { /* store ref before anything else can fail */ } })

shipment.state            // 'ok' | 'processing' | 'error'
shipment.ref              // the carrier's handle — keep it
shipment.parcels          // [{ trackingNumber, trackingUrl }]
shipment.trackingNumber   // of the first parcel
shipment.label            // A6 PDF when the carrier hands it over at creation (DPD, Express One)
shipment.error            // when state is 'error'
```

`create` **returns** `state: 'error'` when the carrier refuses the data (wrong postal code, …) and **throws** when it cannot be reached or the request is invalid — the two need different handling.

## Errors

- `ShippingError` — base class; `carrier` holds the carrier id. Each carrier has its own subclass (`PostaError`, `DpdError`, `ExpressOneError`, `GlsError`) with the carrier's code where it gives one.
- `ShippingValidationError` — `problems: string[]`, thrown by `create` before anything is sent.

Messages are written for shop staff (Slovenian by default, English with `locale: 'en'`).

## Labels

Carriers return A6. Convert locally:

```ts
await convertLabel(a6, 'a5')                 // A6 centred on an A5 landscape page — for A5 label sheets
await convertLabel(a6, 'a4')                 // up to 4 labels per A4 page
await convertLabel(a6, 'a6')                 // unchanged
toA5(pdf, marginMm), toA5Pair(pdf, marginMm), toA4Sheet(pdf, marginMm), pdfPageCount(pdf), isPdf(buf)
```

For carriers with `capabilities.storeLabel` keep the PDF from `create`: `fileLabelStore(dir)` is a ready-made folder store, or implement `LabelStore` (`save(key, pdf)`, `load(key)`).

## Tracking e-mail

```ts
const mail = buildTrackingEmail({
  brand: { name: 'Moja trgovina', url, logoUrl, supportEmail, colors: { primary: '#e30613' }, fontFamily, radius, footer },
  carrier: 'DPD',
  trackingNumber, trackingUrl,       // no trackingUrl → no button
  orderNumber: 1024,
  locale: 'hr',                      // sl · en · de · hr · sr · mk; others fall back to English
  codAmount: 59.9,
  texts: { sl: { heading: 'Paket je na poti' } },
})
// mail.subject, mail.html, mail.text
```

## Address helpers

`splitStreet('Celovška cesta 492')` → `{ street: 'Celovška cesta', number: '492' }` · `phoneInternational(raw, country)` · `phoneNational(raw, country)`.

## Checkout

`@webnetsi/shipping-carriers/checkout` holds the price engine (`quoteOptions`, `verifySelection`, `normaliseRates`), pickup-point helpers (`nearestPoints`, `searchPoints`, `distanceKm`, `d96ToWgs84`) and the Slovenian address search (`geocodeGurs`, `parseAddressQuery`). All plain functions; see [checkout.md](checkout.md#without-payload).

## Carrier-specific exports

Each carrier module also exports its lower-level pieces for cases the common interface does not cover:

- `@webnetsi/shipping-carriers/posta` — the complete eSpremnica client: `createConfig`, `configFromEnv`, `createShipment` (several records, VEČ KOS), `refreshShipment`, `cancelShipment`, `getStatus`, `getDocument`, `getPopis`, `deleteParcel`, `buildRecord`, `validateShipment`, `PARCEL_TYPES`, `OPTIONAL_SERVICES`, `trackingUrl`.
- `@webnetsi/shipping-carriers/dpd` — `createDpdConfig`, `dpdCall(cfg, method, route, params)`, `dpdImportParams`, `DPD_SERVICES`, `DPD_OPTIONS`.
- `@webnetsi/shipping-carriers/gls` — `createGlsConfig`, `glsCall(cfg, method, body)`, `glsParcel`, `glsServiceList`, `glsPointsFromJson`, `GLS_SERVICES`, `GLS_OPTIONS`.
- `@webnetsi/shipping-carriers/expressone` — `createExpressOneConfig`, `expressOneCall(cfg, method, route, { query, body })`, `expressOneCreateBody`, `EXPRESSONE_SERVICES`, `EXPRESSONE_OPTIONS`.

## CLI

```bash
npx shipping-carriers check                    # verify credentials of every configured carrier; creates nothing
npx shipping-carriers check --carrier=dpd
npx shipping-carriers posta-test               # Pošta: 10 made-up parcels to the TEST server, labels + popis saved
npx shipping-carriers posta-test --final       # Pošta: closing test
npx shipping-carriers expressone-test          # Express One: live dry run — create, label without commit, cancel
#   --env-file=<path>   default: .env      --out=<dir>
```

The CLI reads environment variables only — it does not see the Payload settings screen. `posta-test` refuses to run against production.
