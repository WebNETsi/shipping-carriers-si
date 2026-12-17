# Checkout

Everything the storefront needs to let a customer choose how the order is delivered:

- **delivery options with prices** for the cart — per carrier, to the door or to a parcel locker / parcel shop;
- **price lists** the shop's administrator edits on the settings screen;
- a **pickup-point picker** — search by address, list of the nearest points, optional map;
- a **server-side check** when the order is placed, so the price cannot be tampered with;
- the choice **stored on the order** and preselected in the shipping panel.

It is on by default with the Payload plugin (`checkout: false` switches it off).

## How the pieces fit

```
storefront                         your server                        admin
──────────                         ───────────                        ─────
<DeliveryOptions cart … />
   │  POST /api/shipping/options            ← price lists from "Nastavitve dostave"
   │  GET  /api/shipping/pickup-points      ← collection "Prevzemna mesta"
   ▼
customer picks "dpd:pickup" + point
   │  (your checkout form submits optionId + pickupPointId)
   ▼
                                   shippingCheckout(payload).verify(…)
                                   → price that is valid now + `delivery` data
                                   → you create the order with it
                                                                      order screen: carrier,
                                                                      service and pickup point
                                                                      are already filled in
```

## 1. Price lists

On the settings screen each carrier's tab has **Cenik — dostava na dom** and, for carriers that can deliver to pickup points, **Cenik — prevzem v paketomatu / na prevzemnem mestu**.

| Field | |
|---|---|
| Ponudi kupcem v košarici | The option is offered only when ticked. |
| Ime v košarici | Optional. Empty = "Dostava na dom — DPD" in the customer's language (sl, en, de, hr, sr, mk). A name you type is shown as typed, in every language. |
| **Območja** | A zone is a group of countries with one price list: `SI`, or `HR, AT, IT`. `*` means every other country. A country in no zone does not get this delivery. |
| ↳ Cene po teži | Brackets: up to 2 kg → 3,90 €, up to 10 kg → 5,50 € … The first bracket the cart fits into applies. **A cart heavier than the last bracket cannot use this delivery** — that is how you keep 40 kg orders out of lockers. |
| ↳ Brezplačno nad zneskom | Order value from which this delivery is free. |
| ↳ Brezplačno le do teže | Free delivery only up to this weight. |
| Dovoli plačilo po povzetju | Untick to hide the option from customers paying on delivery. |
| Doplačilo za povzetje | Added to the total when the customer pays on delivery. |
| Največja teža | Hide the option above this weight regardless of the brackets. |
| Rok dostave od / do | Shown as "1–2 delovnih dni". |

Prices are shown to the customer exactly as entered — enter them the way your product prices are (with VAT, for a consumer shop).

A carrier is offered at checkout only when it is switched on, has working credentials, and has an enabled price list. Entering prices for a carrier you cannot ship with does nothing.

Price lists can also come from code (`checkout.rates`), laid over the screen — for multi-tenant projects or prices you want in git.

## 2. Pickup points

Points live in the collection **Prevzemna mesta** (`shipping-pickup-points`) and get there in one of two ways:

**Sync** — for carriers whose list can be fetched (GLS, Express One):

```bash
curl -X POST https://shop.example/api/shipping/pickup-points/sync \
  -H 'Content-Type: application/json' -H 'Authorization: users API-Key …' \
  -d '{"carrier":"gls"}'
```

Run it from a scheduled job (daily is plenty). Points that left the carrier's list are marked inactive, not deleted. In code: `shippingCheckout(payload).sync('gls')`. GLS's list is public, so this works without GLS credentials being verified — but the carrier still has to be configured to be offered at checkout.

**Import** — for a list you get from the carrier some other way (DPD's is not in its API):

```bash
curl -X POST https://shop.example/api/shipping/pickup-points/import … \
  -d '{"carrier":"dpd","replace":true,"points":[{"id":"SI10234","name":"Paketomat Šiška","type":"locker","street":"Celovška cesta 150","postalCode":"1000","city":"Ljubljana","country":"SI","lat":46.0689,"lng":14.4897,"cod":true}]}'
```

`replace: true` retires stored points that are not in the new list; an empty list is refused rather than wiping everything. Both routes need the same access as the settings screen.

Until a carrier has a stored list, the picker has nothing to show for it. The order check then accepts whatever pickup code your form sends — useful if you integrate a carrier's own map widget in the meantime.

**Which carriers can deliver to pickup points:** GLS, DPD and Express One. Pošta Slovenije's paketomat delivery is not in this package yet (the adapter has no service for it), so Pošta is offered for door delivery only.

## 3. Address search (GURS)

To list the *nearest* points the picker needs coordinates for the customer's address. For Slovenia these come from the national **Register of Addresses** (Register naslovov) of the Surveying and Mapping Authority — a public service, no key, every house in the country.

- The storefront never calls GURS directly; `/api/shipping/pickup-points?q=…` and `/api/shipping/geocode?q=…` do it on the server and cache answers for a day.
- "Celovška cesta 492, 1210 Ljubljana" finds the house. "Kranj" or "4000" finds a place inside the area, which is close enough to rank pickup points.
- If the register is down or the address is not found, the search falls back to matching the text against the points' town, postal code and name — the checkout keeps working.
- Licence: CC BY 4.0. The picker shows the required attribution line under the results (`GURS_ATTRIBUTION`).
- Other countries: no geocoder is built in; text search is used. Plug one in with `checkout.geocode`.

## 4. Storefront components

```tsx
'use client'
import { DeliveryOptions, type DeliverySelection } from '@webnetsi/shipping-carriers/checkout/client'
import 'leaflet/dist/leaflet.css'                       // only when you use the map

const [delivery, setDelivery] = useState<DeliverySelection | null>(null)

<DeliveryOptions
  cart={{ country: 'SI', weightGrams: cartWeight, value: cartTotal, payOnDelivery: payment === 'cod' }}
  value={delivery ? { optionId: delivery.optionId, pickupPoint: delivery.pickupPoint } : null}
  onChange={setDelivery}
  address={`${street}, ${postalCode} ${city}`}          // the picker starts with the nearest points
  locale={locale}
  map={{ leaflet: () => import('leaflet') }}            // leave out for a list without a map
/>
```

`onChange` gives `{ optionId, option, pickupPoint, complete }`. Enable "place order" when `delivery?.complete`; add `delivery.option.total` to the cart total; submit `optionId` and `pickupPoint?.id` with the order.

The component refetches when the cart changes. If the selected option stops being offered (cart got too heavy for a locker, customer switched to pay-on-delivery), `onChange(null)` is called.

`<PickupPointPicker>` is exported on its own, and `useDeliveryOptions()` if you want to render the list yourself.

**The map** uses [Leaflet](https://leafletjs.com), which the shop installs (`pnpm add leaflet`) and hands to the component — the package itself has no map dependency. Tiles come from OpenStreetMap's public server by default; its usage policy is meant for light use, so for a shop with real traffic pass `tileUrl` and `attribution` for a tile provider you have an agreement with.

**Styling.** Markup uses `wsc-*` classes with a small default stylesheet. Set the variables on `.wsc` to match the shop, or pass `styles={false}` and write the CSS yourself:

```css
.wsc { --wsc-accent: #e30613; --wsc-radius: 4px; --wsc-border: #ddd; --wsc-selected: #fff5f5; }
```

**Texts** are built in for sl, en, de, hr, sr and mk; override any with `texts={{ choosePoint: '…' }}`.

## 5. When the order is placed

Never store a delivery price that came from the browser. In your order route:

```ts
import { shippingCheckout } from '@webnetsi/shipping-carriers/payload'
import { ShippingValidationError } from '@webnetsi/shipping-carriers'

const cart = { country, weightGrams, value, payOnDelivery, freeShipping: coupon?.freeShipping }   // computed on the server
try {
  const { option, delivery } = await shippingCheckout(payload).verify({ cart, optionId, pickupPointId, locale })
  await payload.create({
    collection: 'orders',
    data: { …, shippingCost: option.price, codFee: delivery.codFee, delivery },
  })
} catch (err) {
  if (err instanceof ShippingValidationError) return Response.json({ error: err.message }, { status: 400 })   // text for the customer
  throw err
}
```

`verify` recomputes the options for the server's cart and returns the chosen one with the price valid now. It refuses an option that is not available for this cart, a missing pickup point, a point that is no longer on the list, and a point that takes no cash when the customer pays on delivery.

`freeShipping` (a coupon, a loyalty rule) is yours to set on the server. The public options endpoint ignores it, so a request cannot grant itself free delivery; if you want the checkout to *show* a coupon's free delivery, fetch the options in your own route with `shippingCheckout(payload).options(cart)` and pass them to `<DeliveryOptions options={…} />`.

The `delivery` object goes into the order's `delivery` group (added by the plugin). When staff open the order, the shipping panel shows what the customer chose and has the carrier, a matching service and the pickup point already selected.

## Public endpoints

| | |
|---|---|
| `POST /api/shipping/options` | Body `{ country, weightGrams, value, payOnDelivery?, bulky?, locale? }` → `{ options: DeliveryOption[] }`, cheapest first |
| `GET /api/shipping/pickup-points?carrier=&q=` or `&lat=&lng=` | `&country=`, `&limit=`, `&cod=1` → `{ points, origin, attribution }` |
| `GET /api/shipping/geocode?q=&country=SI` | → `{ results: [{ label, lat, lng, … }], attribution }` |

They need no login — a checkout is public — and are limited to 60 requests per minute and IP (`checkout.rateLimit`). The limiter is in memory, per server process; behind several instances or a CDN, add your platform's own rate limiting. `checkout: { endpoints: false }` removes them if you serve the storefront through your own routes.

## Options

```ts
shippingPlugin({
  checkout: {
    pointsSlug: 'shipping-pickup-points',
    endpoints: true,
    rateLimit: 60,
    rates: ({ carrier, req }) => null,                        // price lists from code
    geocode: async ({ query, country }) => [],                // your own geocoder, or false
  },
  fields: { delivery: 'delivery' },
})
```

## Without Payload

The engine is plain functions in `@webnetsi/shipping-carriers/checkout`:

```ts
import { quoteOptions, verifySelection, nearestPoints, searchPoints, geocodeGurs } from '@webnetsi/shipping-carriers/checkout'

const options = quoteOptions({
  cart: { country: 'SI', weightGrams: 1500, value: 40 },
  carriers: [{ carrier: dpd(), rates: { door: { enabled: true, zones: [{ countries: ['SI'], brackets: [{ upToKg: 31.5, price: 4.9 }], freeOver: 80 }] } } }],
})
```
