/**
 * A shop that ships with all four carriers. Credentials are entered on the
 * "Nastavitve dostave" screen in the admin (or in .env as a fallback).
 */
import { shippingPlugin, type OrderShipment } from '@webnetsi/shipping-carriers/payload'
import { posta } from '@webnetsi/shipping-carriers/posta'
import { dpd } from '@webnetsi/shipping-carriers/dpd'
import { expressOne } from '@webnetsi/shipping-carriers/expressone'
import { gls } from '@webnetsi/shipping-carriers/gls'

/* eslint-disable @typescript-eslint/no-explicit-any */

const PACKAGING_GRAMS = 150

export const shipping = shippingPlugin({
  carriers: [posta(), dpd(), expressOne(), gls()],
  collection: 'orders',

  // Staff only — also guards the settings screen, which holds the credentials.
  access: ({ req }) => ['admin', 'staff'].includes((req.user as any)?.role),

  mapOrder: ({ order }): OrderShipment => {
    const a = order.shippingAddress ?? {}
    const grams = (order.items ?? []).reduce((sum: number, i: any) => sum + (Number(i.weightGrams) || 0) * (Number(i.quantity) || 1), 0)
    const cod = order.paymentMethod === 'cod'
    return {
      addressee: {
        name: [a.firstName, a.lastName].filter(Boolean).join(' '),
        name2: a.company,
        street: a.street, // with the house number
        postalCode: a.postalCode,
        city: a.city,
        country: a.country ?? 'SI',
        phone: a.phone,
        email: order.email,
      },
      weightGrams: grams ? grams + PACKAGING_GRAMS : undefined,
      weightNote: grams ? undefined : 'Izdelki nimajo vpisane mase — stehtajte paket.',
      codAmount: cod && !order.paidAt ? Number(order.total) : 0,
      payOnDelivery: cod,
      pickupPointId: order.pickupPointId, // chosen at checkout, if you offer parcel shops
      note: order.customerNote,
      reference: `Narocilo ${order.orderNumber ?? order.id}`,
    }
  },

  email: {
    // The client can override all of this on the settings screen (E-pošta tab).
    brand: { name: 'Moja trgovina', url: 'https://example.si', supportEmail: 'info@example.si', colors: { primary: '#0f766e' } },
    locale: ({ order }) => order.locale,
    orderNumber: ({ order }) => order.orderNumber ?? order.id,
    afterSend: ({ order }) => (order.status === 'paid' ? { status: 'shipped' } : undefined),
  },

  hooks: {
    beforeCreate: ({ order }) => {
      if (order.status === 'cancelled') throw new Error('Naročilo je preklicano.')
    },
  },
})

// payload.config.ts:  plugins: [shipping]
