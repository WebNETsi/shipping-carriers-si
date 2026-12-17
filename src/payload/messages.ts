import type { PayloadRequest } from 'payload'
import type { Locale } from '../index'

const M = {
  forbidden: { sl: 'Dostop samo za osebje.', en: 'Staff only.' },
  notConfigured: {
    sl: 'Noben prevoznik ni nastavljen — vpišite podatke v Nastavitve dostave.',
    en: 'No carrier is configured — enter the details in Shipping settings.',
  },
  carrierUnknown: { sl: 'Prevoznik »{n}« ni na voljo ali ni nastavljen.', en: 'Carrier “{n}” is not available or not configured.' },
  noOrder: { sl: 'Naročilo ne obstaja.', en: 'The order does not exist.' },
  exists: { sl: 'Pošiljka že obstaja ({n}). Za novo jo najprej prekličite.', en: 'A shipment already exists ({n}). Cancel it first to create a new one.' },
  stillProcessing: {
    sl: 'Prejšnja oddaja se še obdeluje — kliknite »Preveri status«.',
    en: 'The previous submission is still being processed — click “Check status”.',
  },
  noSubmission: { sl: 'Za to naročilo še ni oddane pošiljke.', en: 'Nothing has been submitted for this order yet.' },
  noParcel: { sl: 'Naročilo še nima pošiljke.', en: 'The order has no shipment yet.' },
  refused: { sl: 'Prevoznik je zavrnil pošiljko.', en: 'The carrier refused the shipment.' },
  connection: { sl: 'Povezava s prevoznikom ni uspela: {n}', en: 'Could not reach the carrier: {n}' },
  badDate: { sl: 'Datum mora biti v obliki LLLL-MM-DD.', en: 'The date must be YYYY-MM-DD.' },
  noneThatDay: { sl: 'Za {n} ni oddanih pošiljk.', en: 'No shipments were submitted on {n}.' },
  noManifest: { sl: 'Ta prevoznik nima dnevnega popisa.', en: 'This carrier has no daily handover list.' },
  noPickup: { sl: 'Pri tem prevozniku prevzema ni mogoče naročiti prek servisa.', en: 'This carrier does not take pickup orders through its service.' },
  noSender: {
    sl: 'Za naročilo prevzema vpišite naslov pošiljatelja v Nastavitve dostave → Splošno.',
    en: 'To order a pickup, enter the sender address in Shipping settings → General.',
  },
  badPickupTime: { sl: 'Čas prevzema ni veljaven (od mora biti pred do).', en: 'The pickup time is not valid (from must be before to).' },
  noPickupPoints: { sl: 'Ta prevoznik ne ponuja seznama prevzemnih mest.', en: 'This carrier offers no list of pickup points.' },
  noTracking: { sl: 'Naročilo še nima številke za sledenje.', en: 'The order has no tracking number yet.' },
  noRecipient: { sl: 'Naročilo nima e-pošte kupca.', en: 'The order has no customer e-mail.' },
  mailFailed: { sl: 'E-pošte ni bilo mogoče poslati: {n}', en: 'The e-mail could not be sent: {n}' },
  labelNotStored: {
    sl: 'Pošiljka je ustvarjena, nalepke pa ni bilo mogoče shraniti ({n}). Natisnite jo takoj.',
    en: 'The shipment is created, but the label could not be stored ({n}). Print it right away.',
  },
  labelGone: {
    sl: 'Nalepke ni več mogoče prevzeti pri prevozniku in shranjene kopije ni.',
    en: 'The label can no longer be fetched from the carrier and there is no stored copy.',
  },
} as const

export type MessageKey = keyof typeof M

export const msg = (locale: Locale, key: MessageKey, n: string | number = '') => M[key][locale].replace('{n}', String(n))

/** Slovenian when the admin runs in Slovenian, English otherwise — unless forced. */
export function localeOf(req: PayloadRequest, forced: 'auto' | 'sl' | 'en'): Locale {
  if (forced === 'sl' || forced === 'en') return forced
  const lang = String((req as any)?.i18n?.language ?? 'sl').toLowerCase() // eslint-disable-line @typescript-eslint/no-explicit-any
  return lang.startsWith('sl') ? 'sl' : 'en'
}
