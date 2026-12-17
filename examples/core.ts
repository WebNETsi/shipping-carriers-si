/**
 * Without Payload: one parcel with DPD, label saved to disk.
 *   DPD_USER=… DPD_PASS=… npx tsx examples/core.ts
 * DPD has no test environment — this creates a REAL parcel. Cancel it afterwards.
 */
import { writeFile } from 'node:fs/promises'
import { convertLabel, settingsFromEnv, ShippingValidationError } from '@webnetsi/shipping-carriers'
import { dpd } from '@webnetsi/shipping-carriers/dpd'

const carrier = dpd()
const settings = settingsFromEnv(carrier)
if (!carrier.isConfigured(settings)) throw new Error('Set DPD_USER and DPD_PASS.')
const client = carrier.connect(settings)

console.log(await client.check())

try {
  const shipment = await client.create({
    service: client.suggestService({ grams: 2400, country: 'SI' }),
    weightGrams: 2400,
    options: [],
    reference: 'Narocilo 1024',
    addressee: { name: 'Janez Novak', street: 'Celovška cesta 492', postalCode: '1000', city: 'Ljubljana', country: 'SI', phone: '041 223 441', email: 'janez@example.com' },
  })
  if (shipment.state !== 'ok') throw new Error(shipment.error)
  console.log('Tracking:', shipment.trackingNumber, shipment.trackingUrl)

  // DPD hands the label out once — keep it.
  const a6 = shipment.label ?? (await client.label({ ref: shipment.ref, trackingNumbers: shipment.parcels.map((p) => p.trackingNumber) }))
  await writeFile(`label-${shipment.trackingNumber}.pdf`, await convertLabel(a6, 'a5'))

  // await client.cancel({ ref: shipment.ref, trackingNumbers: shipment.parcels.map((p) => p.trackingNumber) })
} catch (err) {
  if (err instanceof ShippingValidationError) console.error(err.problems.join('\n'))
  else throw err
}
