/**
 * Storefront: delivery options with prices and a pickup-point picker.
 * Put it in your checkout, e.g. app/(shop)/checkout/Delivery.tsx. Needs `pnpm add leaflet` for the map.
 * The server part is in checkout-order-route.ts.
 */
'use client'
import { useState } from 'react'
import { DeliveryOptions, type DeliverySelection } from '@webnetsi/shipping-carriers/checkout/client'
import 'leaflet/dist/leaflet.css'

export function Delivery(props: { cart: { weightGrams: number; value: number }; address: { street: string; postalCode: string; city: string; country: string }; payment: 'card' | 'cod'; locale: string; onTotal: (deliveryTotal: number) => void }) {
  const [delivery, setDelivery] = useState<DeliverySelection | null>(null)
  const { street, postalCode, city, country } = props.address

  return (
    <>
      <DeliveryOptions
        cart={{ country, weightGrams: props.cart.weightGrams, value: props.cart.value, payOnDelivery: props.payment === 'cod' }}
        value={delivery ? { optionId: delivery.optionId, pickupPoint: delivery.pickupPoint } : null}
        onChange={(d) => {
          setDelivery(d)
          props.onTotal(d?.option.total ?? 0)
        }}
        address={street && city ? `${street}, ${postalCode} ${city}` : undefined}
        locale={props.locale}
        map={{ leaflet: () => import('leaflet') }}
      />
      {/* What the order form submits. The price is NOT submitted — the server works it out again. */}
      <input type="hidden" name="deliveryOption" value={delivery?.optionId ?? ''} />
      <input type="hidden" name="pickupPoint" value={delivery?.pickupPoint?.id ?? ''} />
      <button type="submit" disabled={!delivery?.complete}>
        Oddaj naročilo
      </button>
    </>
  )
}
