# Carriers

| | Pošta Slovenije | DPD (SI / HR) | Express One (SI) | GLS (SI / HR) |
|---|---|---|---|---|
| Import | `posta()` from `@webnetsi/shipping-carriers/posta` | `dpd()` from `@webnetsi/shipping-carriers/dpd` | `expressOne()` from `@webnetsi/shipping-carriers/expressone` | `gls()` from `@webnetsi/shipping-carriers/gls` |
| Test environment | Yes | **No** | **No** (a dry run instead) | Yes (separate account, no COD) |
| Cash on delivery | Yes | Yes (a parcel type) | Yes | Yes |
| Declared / insured value | Yes | No | Yes | Yes (one parcel) |
| Several parcels per shipment | No (one per shipment here) | Yes | Yes | Yes |
| Label | Any time, A6 | **Once** — stored at creation | Any time (reprint) | At creation — stored; reprint possible, no guaranteed period |
| Cancel | Yes | Yes | **Only before commit — in practice no** | Yes |
| Courier pickup order | No (agreed in the contract) | Yes | Yes | No (not in the API) |
| Daily list / manifest | Yes (popis) | Yes | Pickup document | No |
| Delivery to a parcel locker / shop | **Not yet** | Yes | Yes | Yes |
| Parcel shops list | No | No (not in the API — import it) | Yes (sync) | Yes (public list, sync) |
| Delivery status | No | Yes (documented list of statuses) | Yes (scan events; state read from the wording) | Yes (status codes) |
| Return label for the customer | No | Yes (drop-off at a DPD point) | No | Yes, Slovenia only (ShopReturn) |
| Collection at the customer's address | No | Yes (collection request) | No | Yes (Pick&Return) |
| Verified against the live service | Yes | **No** | **No** | **No** |

Every carrier is used the same way — `carrier.connect(settings)` returns a client with `create`, `label`, `cancel`, … ([core-api.md](core-api.md)). The settings below are the fields on the carrier's tab of the settings screen, with the environment variable that supplies each when the field is empty.

---

## Pošta Slovenije

eSpremnica REST. Behaviour of the service: [posta-notes.md](posta-notes.md). Contract, test submissions, switching to production: [posta-going-live.md](posta-going-live.md).

| Setting | Variable | |
|---|---|---|
| `env` | `POSTA_ENV` | `test` (default) or `production` |
| `user`, `pass` | `POSTA_USER`, `POSTA_PASS` | required; the same on test and production |
| `komitentId`, `pogodbaId` | `POSTA_KOMITENT_ID`, `POSTA_POGODBA_ID` | required; differ between test and production |
| `podruznicaId` | `POSTA_PODRUZNICA_ID` | default 0 |
| `postaId` | `POSTA_POSTA_ID` | default 7773 — confirm with Pošta |
| `codCode` | `POSTA_COD_CODE` | `ODKBN` (default) or `ODK` |
| `codIban` | `POSTA_COD_IBAN` | needed for ODKBN |
| `intlParcelType` | `POSTA_INTL_PARCEL_TYPE` | default 107 — unconfirmed |
| `apiUrl` | `POSTA_API_URL` | override the server |

Services: `138` MojPaket Mini (≤ 500 g), `133` Midi, `135` Maxi, and the international type. Options: `D+1`, `DOB`, `DO10.URE`, `PO16.URI`, `D.18-20.U`, `RMA`, `AR`, `V`.

Creation is asynchronous: `create` waits a few seconds for the tracking number and otherwise returns `processing`; `refresh(ref)` asks again. The manifest (popis) call needs the `ref` of one of that day's shipments — the plugin finds it itself.

The full low-level client (`createShipment` with several records, `getStatus`, `getDocument`, `getPopis`, `deleteParcel`, …) is exported from `@webnetsi/shipping-carriers/posta` under the same names as in `@webnet/posta-slovenije`.

---

## DPD Slovenia / Croatia

EasyShip web service, from the *EasyShip Webservice User Manual* v2.2 (3 June 2026).

| Setting | Variable | |
|---|---|---|
| `user`, `pass` | `DPD_USER`, `DPD_PASS` | required — the EasyShip portal login |
| `country` | `DPD_COUNTRY` | `SI` (easyship.si, default) or `HR` (easyship.hr) |
| `codSplit` | `DPD_COD_SPLIT` | COD with several parcels: `firstonly` (default), `avg`, `all` |
| `trackingUrlTemplate` | `DPD_TRACKING_URL` | `{number}` = parcel number |
| `baseUrl` | `DPD_API_URL` | override the server |

Services: `D-B2C` DPD Home, `D` DPD Business, `D-B2C-PSD` DPD Pickup (needs the pickup point id and dimensions), `D-TYRE`, `D-TYRE-B2C`, `PAL`. Cash on delivery is not a flag at DPD but a different parcel type — the adapter switches to `D-COD`, `D-COD-B2C` or `D-B2C-COD-PSD` itself when a COD amount is given. Option: `return_of_document`.

How it behaves:

- **There is no test environment.** A parcel created through the API is a real parcel on the account. Delete it the same day if it was a trial.
- **The label can be printed once.** After the first print the service answers with an empty PDF. The adapter therefore prints immediately at creation and returns the label with the shipment; the plugin stores it ([labelStore](payload-plugin.md#labels-that-can-be-fetched-only-once)). Without Payload, keep `shipment.label` yourself.
- **The house number is a separate, mandatory field.** It is split off the street ("Celovška cesta 492" → `492`). When an address has none, creation is refused with a clear message — fill `houseNumber`.
- Cancelling tries *delete* (parcel not yet printed) and then *cancel* (printed, not yet handed over).
- Pickup orders must start at least 30 minutes ahead.
- B2C parcels are sent with Predict notifications (`predict=1`), using the addressee's phone and e-mail.

**To verify with the first real account** (nothing here has been run against DPD yet):

1. `shipping-carriers check --carrier=dpd` — login works.
2. Create one parcel to a real address, print, and compare the label with one from the portal.
3. Print it a second time through the order screen — it must come from the store.
4. The default tracking link (`DPD_TRACKING_URL`) opens the parcel. It is an assumption; DPD has been asked for the official form.
5. Cancel that parcel; order and cancel a pickup.
6. The "empty label" detection is a heuristic (a PDF with no pages, or under 700 bytes). If DPD's empty PDF looks different, a second print would return a blank page instead of an error.

---

## Express One Slovenia

Client API v1 ("Nesy Client API"). Built from the public OpenAPI description and checked against the documentation Express One sent on 17 December 2026 (30 operations, same API).

| Setting | Variable | |
|---|---|---|
| `apiKey` | `EXPRESSONE_API_KEY` | required — issued by Express One |
| `codIban`, `codBic` | `EXPRESSONE_COD_IBAN`, `EXPRESSONE_COD_BIC` | account the COD is paid to |
| `codCurrency` | `EXPRESSONE_COD_CURRENCY` | `0` national (default), `1` euro, `2` destination country's |
| `notify` | `EXPRESSONE_NOTIFY` | consignee notifications: `3` e-mail + SMS (default), `2` SMS, `1` e-mail, `0` none |
| `trackingUrlTemplate` | `EXPRESSONE_TRACKING_URL` | `{number}` = tracking number; **no default** |
| `baseUrl` | `EXPRESSONE_API_URL` | default `https://api.expressone.si/` |

Services: `standard`, `parcelshop`, `locker` (both need a pickup point id — `client.pickupPoints()` lists them). Options: `until12`, `saturday`, `personal`, `guaranteed`, `returnDocument`, `opening`.

How it behaves:

- A shipment is **created, then committed**; the label comes back from the commit. The adapter does both in one `create`, so the order screen behaves like the other carriers.
- **A committed shipment cannot be cancelled through the API** (error 7083). "Cancel" in the panel therefore fails with a message telling staff to contact Express One; the shipment stays on the order. If the commit itself fails, the Payload plugin cancels the still-uncommitted shipment so nothing is left behind; without the plugin, call `cancel` yourself in that case (the `onSubmitted` callback gives you the id).
- The tracking number is the package's barcode "used for scanning and tracking" (`multifunctionalBarcode`), read after the commit; a shipment with several packages gets one number per package.
- A parcel locker takes **one parcel per shipment**; a parcel shop takes several.
- Insurance is accepted in the national currency only.
- Only pickup points that accept deliveries are listed (some are drop-off only).
- The pickup request covers all committed shipments and returns the pickup document (PDF), which the panel offers for download.

### No test environment — the dry run

Express One has no test environment (a separate test key can be opened on request). Every committed shipment is a real one. To check an account without dispatching anything:

```bash
EXPRESSONE_API_KEY=… npx shipping-carriers expressone-test
```

It verifies the key, counts the pickup points, then creates a shipment, fetches its label with `skipimport` — which, per the documentation, returns the label *without* committing — and cancels the uncommitted shipment. An uncommitted shipment is never collected. The label is saved to `./expressone-test/`. If the cancel is refused, the command says so and prints the shipment id.

**Confirmed on 17 December 2026** (connection check and the dry run above, against the live service): the address `https://api.expressone.si/` and the API key; the list of pickup points (815 that accept deliveries); creating a shipment; the label through `skipimport`; cancelling the uncommitted shipment. Express One confirmed by e-mail the same day that the test shipment really was cancelled on their side, so the dry run leaves nothing behind and is safe to repeat. The label is **A6 landscape** (148 × 105 mm) — the A5, 2× A5 and 4× A4 layouts turn it a quarter so it fills the space.

**Still to verify with the account:**

1. Compare the label the dry run saved with one from the portal.
2. Create the first real shipment from an order and check that the tracking number on the order is the number printed on the label.
3. Ask Express One for the public tracking link and enter it in the settings — until then the tracking e-mail shows the number without a button.
4. Request a pickup and check the returned document.

---

## GLS Slovenia / Croatia

MyGLS API, from GLS's *MyGLS API* documentation (ver. 25.12.11 — the current one), with the open points answered by GLS by e-mail on 17 December 2026. It needs an active MyGLS account and a contract with GLS; the client number is assigned by GLS per customer.

| Setting | Variable | |
|---|---|---|
| `env` | `GLS_ENV` | `production` (default) or `test` (api.test.mygls…) — the test environment needs **its own account**, arranged through GLS sales |
| `user`, `pass` | `GLS_USER`, `GLS_PASS` | required — the MyGLS login (e-mail and password) |
| `clientNumber` | `GLS_CLIENT_NUMBER` | required — the client number GLS assigned |
| `country` | `GLS_COUNTRY` | `SI` (mygls.si, default) or `HR` (mygls.hr) |
| `senderName`, `senderStreet`, `senderPostalCode`, `senderCity` | `GLS_SENDER_…` | required — where GLS collects the parcels; printed on the label. By default the shop's sender address from the Splošno tab is used and these fields are hidden (switch `useShopSender`, see [settings.md](settings.md)) |
| `senderContact`, `senderPhone`, `senderEmail` | `GLS_SENDER_…` | optional; taken from the shop's sender address the same way |
| `labelType` | `GLS_LABEL_TYPE` | `ShipItThermoPdf` (100 × 150 mm, default) or `Thermo` (the older 85 × 85 mm) |
| `trackingUrlTemplate` | `GLS_TRACKING_URL` | `{number}` = parcel number; **no default** — see below |
| `baseUrl` | `GLS_API_URL` | override the server |

Services: `standard` (delivery to the address) and `psd` (GLS Parcel Locker / Parcel Shop — needs the delivery point's id and the addressee's phone and e-mail). Options: `FDS` FlexDelivery (e-mail), `FSS` FlexDelivery SMS (adds FDS), `SM2` SMS pre-advice, `CS1` courier calls first, `AOS` addressee only, `24H`, `T12`, `SAT`. A declared value is sent as insurance (`INS`), which GLS allows for a single parcel only.

How it behaves:

- **One call creates the parcel and returns the label.** `ref` holds GLS's internal ParcelIds (used to reprint and cancel); the tracking number is the ParcelNumber.
- **The sender's address travels with every parcel**, which is why it is among the settings.
- **The house number must be digits.** "492a" is sent as 492 with "a" as additional info. An address without a number is refused before sending.
- **Weight is not sent** — GLS weighs the parcel itself. The weight field in the panel is only checked against the 40 kg limit.
- **The password is never sent as text**: the API takes its SHA-512 hash.
- **Cash on delivery** sends the amount, the reference, the currency (EUR) and the service code `COD`, as GLS advises. The test environment has no COD service, so there the code is left out — a COD parcel cannot be fully tested before production.
- **Labels** are the 100 × 150 mm ShipIt label, which replaced the 85 × 85 mm Thermo one.
- **Pickup points:** `sync` asks GLS's own service first (MasterDataService / GetDeliveryPoints — what GLS recommends for production) and falls back to the public list GLS publishes for its map widget. `shippingCheckout(payload).sync('gls')`.
- **Reprinting** a label works through the API, but GLS guarantees no period and recommends keeping the PDF — the plugin stores it at creation and serves reprints from its own copy.
- **Cancelling** marks the parcel's record as deleted. It does **not** recall a parcel GLS has already collected — for that, check the status and contact GLS.
- **No tracking link by default.** GLS did not confirm an official link, nor whether it takes the number with or without the check digit, and asked that it be verified before it goes into automatic messages. Until a link is entered in the settings, the tracking e-mail shows the number without a button. The likely form to test with a real parcel number: `https://gls-group.com/SI/sl/sledenje-posiljk/?match={number}`.
- No courier-pickup order in the API; regular collection is agreed with the GLS sales contact. `PickupDate` on a parcel is an expected date, not an order for a courier.
- GLS requires no formal approval of the integration, but recommends testing per customer, since available services and rights depend on each contract.

**To verify with the first account** (test environment first; https://test.mygls.si/ has the test documentation and sample calls):

1. `shipping-carriers check --carrier=gls` — the login works.
2. Create a parcel; check the label on your printer and the A5 / A4 conversions.
3. **A shipment with 2 parcels:** GLS could not say how the pieces are returned. Check whether the order shows a tracking number per piece and the label PDF has a page per piece.
4. **A parcel to a locker** (`psd`) with an id from the synced list — GLS asks that the id be confirmed as a valid, active point for the service.
5. In production: a COD parcel — the label shows the amount.
6. The tracking link, with a real parcel number.
7. Whether `sync` got GLS's own list (the answer's encoding is not documented; the fallback covers it either way).
8. Cancel a parcel; look up a status.

If a call fails, GLS offered to look at the request and the answer — send both to prodaja@gls-slovenia.com.

---

## Delivery status and returns: what is behind each

None of this has run against a live carrier yet; it follows the carriers' documentation and is tested against fakes.

**Delivery status** — the package maps each carrier's own status to one of: `created`, `in_transit`, `out_for_delivery`, `ready_for_pickup`, `delivered`, `returned`, `problem`, `cancelled`, `unknown`, and keeps the carrier's wording beside it.

- DPD: `parcel/status`, mapped from the list in the manual (chapter 4).
- GLS: `GetParcelStatuses`; codes 5 and 92 = delivered, 4 = out for delivery, 55 / 56 = at the parcel shop, 59 = collected at the parcel shop, 23 / 40 = returned; every other code counts as in transit. Confirm the list with GLS if a status looks wrong.
- Express One: the scan events of `shipmentbyid`. The documentation lists no status ids, so the state is read from the wording ("dostavljen", "delivered", "vrnjen", …) — check the first real results.
- Pošta Slovenije: no status call in the eSpremnica service; shipments stay without a delivery status.

**Returns**

- DPD, label: `parcel/import/return` — the customer becomes the sender and hands the parcel in at a DPD pickup point; the parcel returns to the address in the EasyShip profile. Collection: `collection_request/import` from the customer to the shop's address (settings → Splošno → sender address, with house number and phone); DPD assigns the parcel number on the day of collection, so the order shows the reference until then.
- GLS: `PrintLabels` with the customer as PickupAddress and the shop as DeliveryAddress — service `SRS` (ShopReturn, listed for Slovenia and Hungary only) for a label, `PRS` (Pick&Return) for a collection. Both must be enabled on the GLS contract.
- Express One: the documentation has a return label only together with the outbound label ("2C operations") and no documented way to order a collection elsewhere, so returns are not offered. Ask Express One if you need them.
- Pošta Slovenije: not in the service used here.

## Adding another carrier

Implement `Carrier` from `@webnetsi/shipping-carriers` ([core-api.md](core-api.md#the-carrier-interface)) in `src/carriers/<id>/index.ts`, add the entry to `tsup.config.ts` and the export to `package.json`. The settings tab, the panel and the endpoints pick it up from the definition — no plugin changes. See [development.md](development.md).
