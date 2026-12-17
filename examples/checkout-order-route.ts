/**
 * Server: the route that places the order, e.g. app/api/order/route.ts.
 * It works the delivery price out again — nothing about the price is taken from the browser.
 */
import { getPayload } from 'payload'
import config from '@payload-config'
import { ShippingValidationError } from '@webnetsi/shipping-carriers'
import { shippingCheckout } from '@webnetsi/shipping-carriers/payload'

/* eslint-disable @typescript-eslint/no-explicit-any */
declare function loadCart(req: Request): Promise<{ items: any[]; weightGrams: number; value: number; coupon?: { freeShipping?: boolean } }>

export async function POST(req: Request) {
  const payload = await getPayload({ config })
  const form = await req.json()
  const cart = await loadCart(req) // weight and value from YOUR data, never from the request

  try {
    const { option, delivery } = await shippingCheckout(payload).verify({
      cart: {
        country: form.address.country,
        weightGrams: cart.weightGrams,
        value: cart.value,
        payOnDelivery: form.payment === 'cod',
        freeShipping: cart.coupon?.freeShipping,
      },
      optionId: form.deliveryOption,
      pickupPointId: form.pickupPoint,
      locale: form.locale,
    })

    const order = await payload.create({
      collection: 'orders',
      data: {
        items: cart.items,
        shippingAddress: form.address,
        paymentMethod: form.payment,
        shippingCost: option.price,
        codFee: delivery.codFee,
        total: cart.value + option.price + delivery.codFee,
        delivery, // the shipping panel reads this
      } as any,
    })
    return Response.json({ id: order.id })
  } catch (err) {
    if (err instanceof ShippingValidationError) return Response.json({ error: err.message }, { status: 400 })
    throw err
  }
}
