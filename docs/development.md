# Development

```bash
npm install --legacy-peer-deps
npm run check        # typecheck + tests + build
```

## Layout

```
src/
  types.ts  errors.ts  address.ts  labels.ts  labelStore.ts  email.ts     core, carrier-neutral
  carriers/posta/  carriers/dpd/  carriers/expressone/                    one folder per carrier
  checkout/        price engine, pickup-point helpers, GURS address search, storefront components (client.tsx)
  payload/         plugin, settings global, fields, endpoints, checkout service, panel (client.tsx)
  cli/
test/              vitest; carriers run against a fake fetch, the plugin against a fake Payload
docs/  examples/
dist/              COMMITTED — see below
```

## Why `dist/` is in git

Projects install this package from the npm registry (`@webnetsi/shipping-carriers`). Installing from a git tag is kept working as a fallback, and pnpm does not run a dependency's build scripts, so the built files are committed too. `npm run release:check` fails when `dist/` does not match the sources.

## Releasing

1. Update `version` in `package.json` and `CHANGELOG.md`.
2. `npm run check` (rebuilds `dist/`).
3. Commit everything including `dist/`, tag `vX.Y.Z`, push with tags.
4. `npm publish` (needs `npm login` as a member of the `webnetsi` scope). It uploads the committed `dist/` as it is, so step 2 must have been run.
5. In each project: `pnpm update @webnetsi/shipping-carriers`; when the panel or fields changed, `payload generate:importmap` and a migration.

## Tests

- `test/posta.test.ts` — includes a parity test: the records sent to Pošta are byte-identical to those of the original implementation, on recorded cases (`test/fixtures`).
- `test/carriers.test.ts` — DPD and Express One request building and flows against a fake service built from their documentation. These prove the code does what the documentation says, **not** that the documentation matches the live service.
- `test/payload.test.ts`, `test/panel.test.tsx` — plugin config, settings resolution, every endpoint, access, the e-mail, the panel (jsdom).
- `test/checkout.test.ts`, `test/payload-checkout.test.ts`, `test/checkout-client.test.tsx` — prices and availability rules, pickup points, the GURS query and coordinate conversion (against recorded answers), the public endpoints, and the storefront components (jsdom, with a fake Leaflet).

Nothing in the test suite touches the network.

## Adding a carrier

1. `src/carriers/<id>/index.ts` exporting a factory that returns a `Carrier` (see `src/types.ts`). Declare every setting in `settings` with its `env` name — the settings tab and `settingsFromEnv` come from that list. Use `type: 'secret'` for credentials.
2. Set `capabilities` truthfully (`pickupDelivery: true` only when a service delivers to parcel shops / lockers — the checkout offers pickup by it); the panel shows and hides fields by them. `storeLabel: true` when the label cannot be fetched again.
3. Refusals of the data → return `state: 'error'`; transport failures → throw a `ShippingError` subclass.
4. Add the entry to `tsup.config.ts`, the export to `package.json`, tests against a fake fetch, and a section in `docs/carriers.md` that says what was and was not verified live.
