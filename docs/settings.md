# The settings screen

The plugin adds a Payload **global** — *Nastavitve dostave* / *Shipping settings*, slug `shipping-settings` — where everything that used to live in `.env` is entered by the shop's administrator. The endpoints read it on every request, so a change takes effect on the next click: no rebuild, no restart.

## What is on it

| Tab | Fields |
|---|---|
| *(above the tabs)* | A switch per carrier |
| **Splošno** (General) | Default carrier · label format (a5 / a5x2 / a6 / a4) · margin around the label · the shop's sender address (pickup orders, GLS labels, returns) |
| **One tab per carrier** | "Use this carrier" switch + that carrier's settings — see [carriers.md](carriers.md) — and its checkout price lists (door, pickup point) — see [checkout.md](checkout.md) |
| **E-pošta** (E-mail) | Brand name, shop URL, logo (media library or URL) and width, support e-mail, font, colours, corner radius, footer lines, From / Reply-To / BCC · a live preview of the tracking e-mail |

The tabs are built from the `carriers` you pass to the plugin: a project with only `posta()` has only the Pošta tab.

## Switching carriers on and off

Above the tabs, **Prevozniki** has a switch per carrier. A carrier that is off has its tab hidden, is not offered on the order screen and not at checkout; its saved details are kept. So a project can list every carrier in code once and leave the choice to the shop:

```ts
shippingPlugin({
  carriers: [posta(), dpd(), expressOne(), gls()],
  settings: { enabledByDefault: ['posta'] }, // the others start off
  mapOrder,
})
```

`enabledByDefault` is only the starting value; once the screen is saved, the screen decides. Without it every listed carrier starts on. A carrier's columns exist in the database whether it is on or off, so switching needs no schema change.

Choices (environment, label format, default carrier, zone countries, …) are entered through dropdowns but stored as plain text and checked on save. That is deliberate: Payload turns a select field into a Postgres enum, and adding a carrier later would then need an enum migration.

The sender address (and GLS's sender address) has an address search above it, backed by the Slovenian Register of Addresses (GURS): pick a result and street, postal code and city are filled in.

## Checking a carrier from the screen

Each carrier's tab starts with a small panel:

- **Status** — "Pripravljen" (ready), "Manjkajo podatki: …" (naming the missing required fields) or a note that a password must be entered again after the encryption key changed. The switch above the tabs shows the same in short (for missing details only the count). The status is for the *saved* settings.
- **Testno okolje** — a warning while the carrier points at its test server.
- **Preveri povezavo** — tries the credentials as they stand in the form, unsaved entries included, against the carrier (the same harmless call as `shipping-carriers check`) and shows the carrier's answer or error. Nothing is saved or shipped.

Required fields carry a star. An empty field shows in grey where its value comes from instead: "Iz okolja (.env): …", "Privzeto: …" or "Iz kode". For a password or key it only says "Nastavljeno v okolju (.env)"; the value itself never reaches the browser.

Endpoints behind it (staff only): `GET /api/shipping/carrier-status`, `POST /api/shipping/carrier-check`.

## Order of precedence

For every single setting, the first that has a value wins:

1. `carrierSettings` in the plugin options (code — for multi-tenant projects)
2. the settings screen
3. the environment variable (names in [.env.example](../.env.example))
4. for a carrier's sender address: the shop's sender address on the Splošno tab — so it is entered once, not per carrier (see below: while the carrier's switch is on, this one comes first)
5. the carrier's default

### The shop's sender address

**Splošno → Naslov pošiljatelja** holds the shop's (or warehouse's) address: name, contact person, street with house number, postal code, city, phone, e-mail. It is used for courier pickup orders, as the sender on GLS labels, and as the address returns come back to (DPD collections need the house number and the phone). Each field explains itself on the screen.

A carrier with a sender address of its own (GLS) has the switch **Uporabi naslov pošiljatelja z zavihka Splošno** (`useShopSender`, on by default):

- **on** — the shop's address is used, shown under the switch, and the carrier's own sender fields are hidden. Where the shop's address has no value, the carrier's own field or environment variable still fills in.
- **off** — the carrier's own fields are shown and win; a field left empty takes the shop's value.

`carrierSettings` from code wins in both cases. The fields are hidden with CSS, not a Payload condition, so what was typed there survives switching back and forth.

So an existing project keeps working from `.env`, and each field entered on the screen takes over from its variable. An **empty field means "use the variable"** — to stop using a carrier, untick its switch rather than emptying the fields.

A carrier is offered on the order screen when its switch is on and its required settings are present from any of the sources.

E-mail branding works the same way: values on the screen are laid over `email.brand` from code.

The E-pošta tab does not hold mail-server settings: the tracking e-mail is sent through the project's own Payload e-mail adapter (see [payload-plugin.md](payload-plugin.md#how-it-is-sent)). Every field on the tab has an explanation under it.

The logo can be picked from the media library (the **Logotip** field) or given as a URL; the picked file wins. The picker uses the project's `media` collection, else its first upload collection; set `settings.mediaCollection` to name another, or to `false` to leave the picker out. Colour fields take `#rrggbb` typed in, or a click on the swatch.

## E-mail preview

The E-pošta tab shows the tracking e-mail as it will be sent. It redraws when a field changes, before saving, and can be switched between the six languages and between desktop and phone width. On a wide screen it sits beside the fields.

- It is rendered by the same code as a real send (`POST /api/shipping/email-preview`, staff only), with the newest order as sample data. Nothing is sent or saved.
- A project with its own template (`email.render`) sees that template in the preview, and a notice at the top of the tab says that the look fields only matter if the template reads `ctx.brand`. From / Reply-To / BCC always apply.
- A project that sends the e-mail itself (`sendTracking`) gets no preview, and a notice saying the tab is not used.
- **Pošlji test** under the preview sends that message, marked `[TEST]` in the subject, to the address you type (your own by default) through the project's mail server — the way to check that mail really arrives and who it is from. No Bcc is added; at most five a minute.
- An empty field shows in grey what it falls back to: the brand from code, the template's default, or the site-wide sender.

## Who can open it

The global holds carrier settings, so both reading and changing it are restricted:

- with `settings: { access }` — whoever that function allows;
- otherwise with the plugin's `access` option — the same people who may use the shipping endpoints;
- otherwise whoever passes the orders collection's `update` access **without a per-document condition** (a rule such as "customers may update their own orders" does not open the settings).

Anonymous requests are always refused. This covers the admin, the REST API and GraphQL alike.

## How credentials are stored

Passwords and API keys (Pošta password, DPD password, Express One API key) are **encrypted before they reach the database** and are **never sent back to the browser**.

- **Encryption:** AES-256-GCM, a fresh random IV per value. The stored value looks like `enc:v1:…`.
- **The key** is derived from `SHIPPING_ENCRYPTION_KEY` if you set it, otherwise from Payload's own secret (`PAYLOAD_SECRET`). It lives only in the server's environment, so a database dump, a backup or a read-only SQL leak does not reveal the credentials.
- **On the screen** a saved credential shows as `••••••••`. Saving the form with the dots untouched keeps the stored value; typing a new value replaces it; emptying the field removes it (the environment variable, if any, is used again). The same mask is what the REST API and GraphQL return — the stored value is not readable through any API, even by an administrator.
- **In use**, the plugin decrypts the value in memory for the call to the carrier, and nowhere else.

What this does not protect against: someone who has both the database **and** the server's environment (or can run code on the server) can decrypt the values — that is unavoidable for anything the server must be able to use. User names, IBANs and contract ids are not treated as secrets and are stored as they are.

### The key must stay the same

If `PAYLOAD_SECRET` (or `SHIPPING_ENCRYPTION_KEY`) changes, stored credentials can no longer be decrypted. Nothing breaks silently: the carrier shows as not configured and the order panel says which credential has to be entered again.

The same happens when a production database is copied to a staging site that has a different secret — which is usually what you want, since production credentials then do not work on staging.

Set `SHIPPING_ENCRYPTION_KEY` when you want to be able to rotate `PAYLOAD_SECRET` without re-entering the carrier credentials.

### Keeping secrets out of the database altogether

Leave the credential fields empty and keep those values in `.env`; the rest of the screen (default carrier, label format, e-mail look) still works.

## After adding the plugin

The global is a new table (and the orders collection gets new columns), so run your usual schema step — `payload migrate:create` + `migrate`, or let `push` do it in development. Then `payload generate:types`.

## Options

```ts
shippingPlugin({
  settings: { slug: 'dostava', group: 'Trgovina', access: ({ req }) => req.user?.role === 'admin' },
  // settings: false   → no screen; everything from env / carrierSettings
})
```

## Reading the settings yourself

```ts
import { loadSettings, generalSettings, brandFromSettings, SETTINGS_SLUG } from '@webnetsi/shipping-carriers/payload'
```

`loadSettings(options, req)` returns the saved document (or `{}`), `generalSettings(doc)` the resolved general tab, `brandFromSettings(doc, base)` an `EmailBrand`.
