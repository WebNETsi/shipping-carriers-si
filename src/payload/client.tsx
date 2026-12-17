'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { useConfig, useDocumentInfo, useTranslation } from '@payloadcms/ui'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Order screen panel: pick the carrier, create the shipment, print the label,
 * e-mail the tracking number, cancel, order a courier pickup. Talks to the
 * endpoints the plugin adds to the collection. After every action that changes
 * the order the page reloads, so the document form never saves stale tracking
 * fields over fresh ones.
 */

const T = {
  sl: {
    title: 'Pošiljka',
    testServer: 'testno okolje',
    manifestToday: 'Popis danes',
    orderPickup: 'Naroči prevzem',
    emailPreview: 'Predogled e-pošte ↗',
    to: 'na',
    loading: 'Nalagam pošiljko …',
    loadFailed: 'Podatkov o pošiljki ni bilo mogoče naložiti:',
    notConfigured: 'Noben prevoznik ni nastavljen.',
    notConfiguredSettings: 'Vpišite podatke v Nastavitve dostave (levi meni).',
    notConfiguredEnv: 'Nastavite spremenljivke okolja za prevoznika.',
    stillProcessing: 'Prevoznik podatke še obdeluje. Čez nekaj sekund kliknite »Preveri status«.',
    done: 'Opravljeno.',
    created: 'Pošiljka je ustvarjena. Natisnite nalepko.',
    cancelled: 'Pošiljka je preklicana.',
    gotNumber: 'Številka za sledenje je prejeta.',
    mailSent: 'E-pošta poslana.',
    printFailed: 'Nalepke ni bilo mogoče natisniti:',
    trackingNumber: 'Številka za sledenje',
    cod: 'odkupnina',
    submitted: 'oddano',
    parcelsN: 'paketov',
    preparing: 'Pripravljam …',
    print: 'Natisni nalepko',
    sheet: '4× na A4',
    pair: '2× A5 na A4',
    track: 'Sledenje ↗',
    sentOn: '✓ Številka poslana kupcu',
    notSent: 'Kupec številke še ni prejel.',
    resendConfirm: 'Številka je že bila poslana. Pošljem ponovno?',
    sending: 'Pošiljam …',
    resend: 'Pošlji ponovno',
    send: 'Pošlji številko za sledenje kupcu',
    cancelConfirm: (n: string) => `Prekličem pošiljko ${n} pri prevozniku? Nalepka postane neveljavna.`,
    cancelling: 'Preklicujem …',
    cancel: 'Prekliči pošiljko',
    delivery: 'Stanje dostave',
    deliveryNone: 'še ni preverjeno',
    checked: 'preverjeno',
    refreshStatus: 'Osveži stanje',
    refreshing: 'Preverjam …',
    statusDone: 'Stanje dostave je osveženo.',
    states: { created: 'Oddano prevozniku', in_transit: 'Na poti', out_for_delivery: 'V dostavi', ready_for_pickup: 'Čaka na prevzem', delivered: 'Dostavljeno', returned: 'Vrnjeno pošiljatelju', problem: 'Težava pri dostavi', cancelled: 'Preklicano', unknown: 'Neznano' } as Record<string, string>,
    returnTitle: 'Vračilo',
    returnLabel: 'Ustvari nalepko za vračilo',
    returnPickup: 'Naroči prevzem pri kupcu',
    returnLabelConfirm: 'Ustvarim nalepko za vračilo pri prevozniku? Kupec jo nalepi na paket in ga odda na prevzemnem mestu.',
    returnPickupConfirm: 'Naročim prevzem paketa pri kupcu? Kurir pride na kupčev naslov.',
    returnCreating: 'Ustvarjam …',
    returnDone: 'Vračilo je ustvarjeno.',
    returnKinds: { label: 'nalepka za kupca', pickup: 'prevzem pri kupcu' } as Record<string, string>,
    returnPrint: 'Nalepka za vračilo (PDF)',
    returnSend: 'Pošlji nalepko kupcu',
    returnSent: 'Nalepka za vračilo je poslana kupcu.',
    returnSentOn: '✓ Nalepka poslana kupcu',
    returnNoNumber: 'številko dodeli prevoznik ob prevzemu',
    processing: 'Prevoznik podatke še obdeluje',
    checking: 'Preverjam …',
    check: 'Preveri status',
    lastFailed: 'Zadnja oddaja ni uspela:',
    wasCancelled: (n: string, d: string) => `Pošiljka ${n} je bila preklicana ${d}. Lahko ustvarite novo.`,
    manualNumber: 'Ročno vpisana številka za sledenje:',
    carrier: 'Prevoznik',
    service: 'Vrsta pošiljke',
    upTo: 'do',
    weight: 'Masa paketa (g)',
    parcels: 'Število paketov',
    tooHeavy: (label: string, max: number) => `${label} sprejme največ ${max} g — izberite drugo vrsto.`,
    codBox: 'Odkupnina (po povzetju)',
    codAmount: 'Znesek odkupnine (€)',
    valueBox: 'Označena vrednost',
    value: 'Vrednost (€)',
    codReminder: 'Naročilo je po povzetju — ali naj bo odkupnina vključena?',
    pickupPoint: 'Oznaka prevzemnega mesta',
    dims: 'Dimenzije (cm): dolžina × širina × višina',
    note: 'Opomba za kurirja',
    addressee: 'Naslovnik',
    customerChose: 'Kupec je izbral',
    phoneShort: 'tel.',
    missing: 'manjka',
    name: 'Ime in priimek / naziv',
    name2: 'Dodatni naziv (podjetje)',
    street: 'Ulica in hišna številka',
    postalCode: 'Poštna št.',
    city: 'Kraj / pošta',
    country: 'Država',
    phone: 'Telefon (za obvestila in kurirja)',
    email: 'E-pošta',
    notify: 'Prevoznik naj kupca obvešča tudi po e-pošti',
    submitting: 'Oddajam prevozniku …',
    create: 'Ustvari pošiljko in nalepko',
    sameDay: 'Podatke oddajte na dan, ko paket predate prevozniku.',
    pickupTitle: 'Naročilo prevzema',
    pickupDate: 'Datum',
    pickupFrom: 'Od',
    pickupTo: 'Do',
    pickupParcels: 'Št. paketov',
    pickupNote: 'Opomba',
    pickupSend: 'Naroči prevzem',
    pickupSending: 'Naročam …',
    pickupDone: (ref: string) => `Prevzem je naročen (${ref}).`,
    close: 'Zapri',
  },
  en: {
    title: 'Shipment',
    testServer: 'test environment',
    manifestToday: 'Today’s handover list',
    orderPickup: 'Order pickup',
    emailPreview: 'E-mail preview ↗',
    to: 'to',
    loading: 'Loading the shipment …',
    loadFailed: 'The shipment data could not be loaded:',
    notConfigured: 'No carrier is configured.',
    notConfiguredSettings: 'Enter the details in Shipping settings (left menu).',
    notConfiguredEnv: 'Set the carrier’s environment variables.',
    stillProcessing: 'The carrier is still processing the data. Click “Check status” in a few seconds.',
    done: 'Done.',
    created: 'The shipment is created. Print the label.',
    cancelled: 'The shipment is cancelled.',
    gotNumber: 'The tracking number has arrived.',
    mailSent: 'E-mail sent.',
    printFailed: 'The label could not be printed:',
    trackingNumber: 'Tracking number',
    cod: 'COD',
    submitted: 'submitted',
    parcelsN: 'parcels',
    preparing: 'Preparing …',
    print: 'Print label',
    sheet: '4× on A4',
    pair: '2× A5 on A4',
    track: 'Tracking ↗',
    sentOn: '✓ Number sent to the customer',
    notSent: 'The customer has not received the number yet.',
    resendConfirm: 'The number was already sent. Send it again?',
    sending: 'Sending …',
    resend: 'Send again',
    send: 'Send the tracking number to the customer',
    cancelConfirm: (n: string) => `Cancel shipment ${n} at the carrier? The label becomes void.`,
    cancelling: 'Cancelling …',
    cancel: 'Cancel shipment',
    delivery: 'Delivery status',
    deliveryNone: 'not checked yet',
    checked: 'checked',
    refreshStatus: 'Refresh status',
    refreshing: 'Checking …',
    statusDone: 'The delivery status is refreshed.',
    states: { created: 'Handed to the carrier', in_transit: 'In transit', out_for_delivery: 'Out for delivery', ready_for_pickup: 'Waiting for collection', delivered: 'Delivered', returned: 'Returned to sender', problem: 'Delivery problem', cancelled: 'Cancelled', unknown: 'Unknown' } as Record<string, string>,
    returnTitle: 'Return',
    returnLabel: 'Create a return label',
    returnPickup: 'Order a collection from the customer',
    returnLabelConfirm: 'Create a return label at the carrier? The customer sticks it on the parcel and hands it in at a drop-off point.',
    returnPickupConfirm: 'Order a collection at the customer\u2019s address? A courier will call there.',
    returnCreating: 'Creating …',
    returnDone: 'The return is created.',
    returnKinds: { label: 'label for the customer', pickup: 'collection from the customer' } as Record<string, string>,
    returnPrint: 'Return label (PDF)',
    returnSend: 'E-mail the label to the customer',
    returnSent: 'The return label was e-mailed to the customer.',
    returnSentOn: '✓ Label e-mailed to the customer',
    returnNoNumber: 'the carrier assigns the number at collection',
    processing: 'The carrier is still processing the data',
    checking: 'Checking …',
    check: 'Check status',
    lastFailed: 'The last submission failed:',
    wasCancelled: (n: string, d: string) => `Shipment ${n} was cancelled ${d}. You can create a new one.`,
    manualNumber: 'Manually entered tracking number:',
    carrier: 'Carrier',
    service: 'Parcel type',
    upTo: 'up to',
    weight: 'Parcel weight (g)',
    parcels: 'Number of parcels',
    tooHeavy: (label: string, max: number) => `${label} takes at most ${max} g — choose another type.`,
    codBox: 'Cash on delivery',
    codAmount: 'COD amount (€)',
    valueBox: 'Declared value',
    value: 'Value (€)',
    codReminder: 'This order is paid on delivery — should COD be included?',
    pickupPoint: 'Pickup point id',
    dims: 'Dimensions (cm): length × width × height',
    note: 'Note for the courier',
    addressee: 'Addressee',
    customerChose: 'The customer chose',
    phoneShort: 'tel.',
    missing: 'missing',
    name: 'Name',
    name2: 'Second line (company)',
    street: 'Street and house number',
    postalCode: 'Postal code',
    city: 'City / post office',
    country: 'Country',
    phone: 'Phone (for notifications and the courier)',
    email: 'E-mail',
    notify: 'Let the carrier notify the customer by e-mail too',
    submitting: 'Submitting to the carrier …',
    create: 'Create shipment and label',
    sameDay: 'Submit the data on the day you hand the parcel to the carrier.',
    pickupTitle: 'Pickup order',
    pickupDate: 'Date',
    pickupFrom: 'From',
    pickupTo: 'To',
    pickupParcels: 'Parcels',
    pickupNote: 'Note',
    pickupSend: 'Order pickup',
    pickupSending: 'Ordering …',
    pickupDone: (ref: string) => `The pickup is ordered (${ref}).`,
    close: 'Close',
  },
}

/**
 * Built-in look. Two ways to restyle it from your admin CSS:
 *   1. set the --wps-* variables on `.wps` (colours, radius, font);
 *   2. write rules for the `wps-*` classes, prefixed with the class you gave
 *      the panel (`.my-posta.wps .wps-btn { … }`) so they outrank the built-in
 *      ones — or pass `styles: false` and style everything yourself.
 */
const RULES: [string, string][] = [
  ['.wps', '--wps-bg:var(--theme-elevation-50);--wps-border:var(--theme-elevation-150);--wps-radius:4px;--wps-text:var(--theme-text);--wps-muted:var(--theme-elevation-600);--wps-accent:var(--theme-elevation-900);--wps-on-accent:var(--theme-elevation-0);--wps-danger:var(--theme-error-500,#c9302c);--wps-field-bg:var(--theme-input-bg,var(--theme-elevation-0));--wps-field-border:var(--theme-elevation-250);--wps-font:inherit;margin:0 0 28px;padding:18px 20px;border:1px solid var(--wps-border);border-radius:var(--wps-radius);background:var(--wps-bg);color:var(--wps-text);font-family:var(--wps-font);display:flex;flex-direction:column;gap:14px;font-size:14px'],
  ['.wps h4', 'margin:0;font-size:16px;font-weight:700'],
  ['.wps-head', 'display:flex;align-items:center;gap:12px;flex-wrap:wrap'],
  ['.wps-head-links', 'margin-left:auto;display:flex;gap:14px;flex-wrap:wrap'],
  ['.wps-link', 'color:inherit;text-decoration:underline;font-size:13px'],
  ['.wps-badge', 'padding:2px 8px;border-radius:99px;font-size:12px;font-weight:600;background:var(--theme-warning-150,#fde9c0);color:var(--theme-warning-800,#7a4b00)'],
  ['.wps-msg', 'padding:10px 12px;border-radius:var(--wps-radius);border:1px solid var(--theme-elevation-200)'],
  ['.wps-msg-ok', 'border-color:var(--theme-success-400,#3fa873);background:var(--theme-success-100,#e3f6ec)'],
  ['.wps-msg-err', 'border-color:var(--theme-error-400,#d9534f);background:var(--theme-error-100,#fbe6e5)'],
  ['.wps-msg-info', 'border-color:var(--theme-warning-400,#e0a030);background:var(--theme-warning-100,#fdf3dc)'],
  ['.wps-mut', 'margin:0;color:var(--wps-muted);font-size:13px'],
  ['.wps-warn', 'color:var(--wps-danger)'],
  ['.wps-parcel,.wps-form', 'display:flex;flex-direction:column;gap:12px'],
  ['.wps-tn', 'display:flex;flex-direction:column;gap:2px'],
  ['.wps-tn span', 'font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--wps-muted)'],
  ['.wps-tn strong', 'font-size:22px;letter-spacing:.02em'],
  ['.wps-tn small', 'color:var(--wps-muted)'],
  ['.wps-actions', 'display:flex;align-items:center;gap:8px;flex-wrap:wrap'],
  ['.wps-btn', 'display:inline-flex;align-items:center;padding:8px 14px;border:1px solid var(--wps-field-border);border-radius:var(--wps-radius);background:var(--theme-elevation-0);color:var(--wps-text);font:inherit;font-weight:600;cursor:pointer;text-decoration:none;align-self:flex-start'],
  ['.wps-btn:hover', 'border-color:var(--theme-elevation-500)'],
  ['.wps-btn:disabled', 'opacity:.55;cursor:default'],
  ['.wps-primary', 'background:var(--wps-accent);border-color:var(--wps-accent);color:var(--wps-on-accent)'],
  ['.wps-danger', 'border-color:var(--wps-danger);color:var(--wps-danger)'],
  ['.wps-mail', 'display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--wps-border)'],
  ['.wps-mail p', 'margin:0'],
  ['.wps-row', 'display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end'],
  ['.wps-row>label', 'flex:1 1 180px'],
  ['.wps-row>label.wps-narrow', 'flex:0 1 110px'],
  ['.wps label', 'display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600'],
  ['.wps label small', 'font-weight:400;color:var(--wps-muted)'],
  ['.wps label.wps-check', 'flex-direction:row;align-items:center;gap:8px;font-weight:400;flex:0 1 auto'],
  ['.wps input:not([type=checkbox]),.wps select', 'padding:8px 10px;border:1px solid var(--wps-field-border);border-radius:var(--wps-radius);background:var(--wps-field-bg);color:var(--wps-text);font:inherit;font-weight:400;width:100%'],
  ['.wps input[readonly]', 'opacity:.7'],
  ['.wps-services', 'display:flex;flex-direction:column;gap:6px'],
  ['.wps code', 'font-size:12px;padding:1px 5px;border-radius:3px;background:var(--theme-elevation-100)'],
  ['.wps-addr', 'border:1px solid var(--wps-border);border-radius:var(--wps-radius);padding:10px 12px'],
  ['.wps-addr summary', 'cursor:pointer'],
  ['.wps-addr[open] summary', 'margin-bottom:12px'],
  ['.wps-addr .wps-row', 'margin-bottom:10px'],
  ['.wps-pickup', 'border:1px solid var(--wps-border);border-radius:var(--wps-radius);padding:10px 12px;display:flex;flex-direction:column;gap:10px'],
  ['.wps-linkbtn', 'background:none;border:0;padding:0;color:inherit;text-decoration:underline;font:inherit;font-size:13px;cursor:pointer'],
]
const CSS = RULES.map(([selector, rules]) => `${selector}{${rules}}`).join('\n')

type Tone = 'ok' | 'err' | 'info'

export type ShippingPanelProps = {
  /** Extra class on the root element. */
  className?: string
  /** false drops the built-in stylesheet. */
  styles?: boolean
}

export function ShippingPanel({ className, styles }: ShippingPanelProps = {}) {
  const { id, collectionSlug } = useDocumentInfo()
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const lang: 'sl' | 'en' = String(i18n?.language ?? 'sl').toLowerCase().startsWith('sl') ? 'sl' : 'en'
  const t = T[lang]
  const nf = lang === 'sl' ? 'sl-SI' : 'en-GB'
  const eur = (n: number) => new Intl.NumberFormat(nf, { style: 'currency', currency: 'EUR' }).format(Number(n) || 0)
  const when = (d?: string | null) =>
    d ? new Date(d).toLocaleString(nf, { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

  const base = `${config?.serverURL ?? ''}${config?.routes?.api ?? '/api'}/${collectionSlug}`
  const api = `${base}/${id}/shipping`

  const [data, setData] = useState<any>(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ tone: Tone; text: string } | null>(null)
  const [form, setForm] = useState<any>(null)
  const [codOn, setCodOn] = useState(false)
  const [valueOn, setValueOn] = useState(false)
  /** Recipient box: opens by itself only when something is missing at load, then stays as the user leaves it. */
  const [addrOpen, setAddrOpen] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [pickup, setPickup] = useState<any>(null)

  const load = useCallback(async () => {
    if (!id || !collectionSlug) return
    try {
      const r = await fetch(api, { credentials: 'include' })
      const d = await r.json()
      if (!r.ok) throw new Error(d?.error || r.statusText)
      setData(d)
      if (d.defaults) {
        const first = (d.carriers as any[]).find((c) => c.id === d.carrier) ?? d.carriers[0]
        setForm({ ...d.defaults, carrier: first?.id, service: first?.service, dims: ['', '', ''] })
        setCodOn(Number(d.defaults.codAmount) > 0)
        setAddrOpen(!d.defaults.addressee.phone || !d.defaults.addressee.city)
        setValueOn(false)
      }
    } catch (e) {
      setLoadError((e as Error).message)
    }
  }, [api, id, collectionSlug])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (key: string, url: string, init: RequestInit = {}, okText?: string) => {
    setBusy(key)
    setMsg(null)
    try {
      const r = await fetch(url, { credentials: 'include', ...init })
      const d = await r.json().catch(() => ({}))
      if (r.status === 202) {
        setMsg({ tone: 'info', text: d.warning || t.stillProcessing })
        setTimeout(() => window.location.reload(), 1500)
        return
      }
      if (!r.ok) throw new Error(d?.error || r.statusText)
      setMsg({ tone: d.warning ? 'info' : 'ok', text: d.warning || okText || t.done })
      setTimeout(() => window.location.reload(), d.warning ? 4000 : 900)
    } catch (e) {
      setMsg({ tone: 'err', text: (e as Error).message })
      void load()
    } finally {
      setBusy('')
    }
  }

  const openPdf = (blobUrl: string, printIt: boolean) => {
    if (!printIt) {
      window.open(blobUrl, '_blank')
      return
    }
    const frame = document.createElement('iframe')
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0'
    frame.src = blobUrl
    frame.onload = () =>
      setTimeout(() => {
        try {
          frame.contentWindow?.focus()
          frame.contentWindow?.print()
        } catch {
          window.open(blobUrl, '_blank')
        }
        setTimeout(() => {
          frame.remove()
          URL.revokeObjectURL(blobUrl)
        }, 60_000)
      }, 400)
    document.body.appendChild(frame)
  }

  /**
   * One click → the browser's print dialog with the label, no new tab: the PDF
   * loads in a hidden iframe and prints from there. If the browser blocks
   * printing from the frame, the PDF opens in a new tab instead.
   */
  const printPdf = async (url: string) => {
    setPrinting(true)
    setMsg(null)
    try {
      const r = await fetch(url, { credentials: 'include' })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d?.error || r.statusText)
      }
      openPdf(URL.createObjectURL(await r.blob()), true)
    } catch (e) {
      setMsg({ tone: 'err', text: `${t.printFailed} ${(e as Error).message}` })
    } finally {
      setPrinting(false)
    }
  }

  const sendPickup = async () => {
    setBusy('pickup')
    setMsg(null)
    try {
      const r = await fetch(`${base}/shipping/pickup`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pickup),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d?.error || r.statusText)
      setMsg({ tone: 'ok', text: t.pickupDone(d.ref ?? '') })
      setPickup(null)
      if (d.documentBase64) {
        const bytes = Uint8Array.from(atob(d.documentBase64), (c) => c.charCodeAt(0))
        openPdf(URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), false)
      }
    } catch (e) {
      setMsg({ tone: 'err', text: (e as Error).message })
    } finally {
      setBusy('')
    }
  }

  const carriers: any[] = data?.carriers ?? []
  const current = useMemo(() => carriers.find((c) => c.id === form?.carrier) ?? carriers[0], [carriers, form?.carrier])
  const chosen = useMemo(() => (current?.services ?? []).find((s: any) => s.id === form?.service), [current, form?.service])

  // A new, unsaved order has no id yet — nothing to ship.
  if (!id) return null

  const shell = (children: React.ReactNode) => (
    <section className={className ? `wps ${className}` : 'wps'}>
      {styles !== false && <style>{CSS}</style>}
      {children}
    </section>
  )

  if (loadError) {
    return shell(
      <div className="wps-msg wps-msg-err">
        {t.loadFailed} {loadError}
      </div>,
    )
  }
  if (!data) return shell(<p className="wps-mut">{t.loading}</p>)

  const state = data.state ?? {}
  const p = state.shipping ?? {}
  const hasParcel = Boolean(state.trackingNumber) && p.status === 'ok'
  const shippedWith = carriers.find((c) => c.id === p.carrier)
  const shippedName: string = data.carrierNames?.[p.carrier] ?? ''
  const fmt = String(data.labelFormat || 'a5')
  const recipient: string = data.defaults?.addressee?.email ?? ''
  const today = new Date().toISOString().slice(0, 10)
  const shownCarrier = hasParcel || p.status === 'processing' ? shippedWith : current

  const headBar = (
    <div className="wps-head">
      <h4>
        {t.title}
        {(hasParcel || p.status === 'processing') && shippedName ? ` · ${shippedName}` : carriers.length === 1 ? ` · ${carriers[0].name}` : ''}
      </h4>
      {shownCarrier?.test && <span className="wps-badge">{t.testServer}</span>}
      <span className="wps-head-links">
        {data.canPreviewEmail && (
          <a className="wps-link" href={`${api}/email-preview`} target="_blank" rel="noreferrer">
            {t.emailPreview}
          </a>
        )}
        {carriers
          .filter((c) => c.capabilities?.pickup)
          .map((c) => (
            <button
              key={`p-${c.id}`}
              type="button"
              className="wps-linkbtn"
              onClick={() => setPickup({ carrier: c.id, name: c.name, date: today, from: '12:00', to: '16:00', parcels: 1, note: '' })}
            >
              {t.orderPickup}
              {carriers.length > 1 ? ` · ${c.name}` : ''}
            </button>
          ))}
        {carriers
          .filter((c) => c.capabilities?.manifest)
          .map((c) => (
            <a key={`m-${c.id}`} className="wps-link" href={`${base}/shipping/manifest?carrier=${c.id}&date=${today}`} target="_blank" rel="noreferrer">
              {t.manifestToday}
              {carriers.length > 1 ? ` · ${c.name}` : ''} ↗
            </a>
          ))}
      </span>
    </div>
  )
  const head = (
    <>
      {headBar}
      {(data.problems ?? []).map((m: string) => (
        <p key={m} className="wps-msg wps-warn">
          {m}
        </p>
      ))}
    </>
  )
  const note = msg && <div className={`wps-msg wps-msg-${msg.tone}`}>{msg.text}</div>
  const pickupForm = pickup && (
    <div className="wps-pickup">
      <strong>
        {t.pickupTitle} · {pickup.name}
      </strong>
      <div className="wps-row">
        <label>
          {t.pickupDate}
          <input type="date" value={pickup.date} onChange={(e) => setPickup({ ...pickup, date: e.target.value })} />
        </label>
        <label className="wps-narrow">
          {t.pickupFrom}
          <input type="time" value={pickup.from} onChange={(e) => setPickup({ ...pickup, from: e.target.value })} />
        </label>
        <label className="wps-narrow">
          {t.pickupTo}
          <input type="time" value={pickup.to} onChange={(e) => setPickup({ ...pickup, to: e.target.value })} />
        </label>
        <label className="wps-narrow">
          {t.pickupParcels}
          <input type="number" min={1} value={pickup.parcels} onChange={(e) => setPickup({ ...pickup, parcels: Number(e.target.value) })} />
        </label>
        <label>
          {t.pickupNote}
          <input value={pickup.note} onChange={(e) => setPickup({ ...pickup, note: e.target.value })} />
        </label>
      </div>
      <div className="wps-actions">
        <button type="button" className="wps-btn wps-primary" disabled={!!busy} onClick={sendPickup}>
          {busy === 'pickup' ? t.pickupSending : t.pickupSend}
        </button>
        <button type="button" className="wps-btn" onClick={() => setPickup(null)}>
          {t.close}
        </button>
      </div>
    </div>
  )

  if (!data.configured) {
    return shell(
      <>
        {head}
        <p className="wps-mut">
          {t.notConfigured} {data.hasSettings ? t.notConfiguredSettings : t.notConfiguredEnv}
        </p>
      </>,
    )
  }

  if (hasParcel) {
    const service = (shippedWith?.services ?? []).find((s: any) => s.id === String(p.service))
    return shell(
      <>
        {head}
        {note}
        {pickupForm}
        <div className="wps-parcel">
          <div className="wps-tn">
            <span>{t.trackingNumber}</span>
            <strong>{state.trackingNumber}</strong>
            <small>
              {service?.label ?? p.service} · {p.weightGrams} g{Number(p.parcels) > 1 ? ` · ${p.parcels} ${t.parcelsN}` : ''}
              {p.codAmount > 0 ? ` · ${t.cod} ${eur(p.codAmount)}` : ''}
              {p.options ? ` · ${p.options}` : ''} · {t.submitted} {when(p.submittedAt)}
            </small>
          </div>
          <div className="wps-actions">
            <button type="button" className="wps-btn wps-primary" disabled={printing} onClick={() => printPdf(`${api}/label?format=${fmt}`)}>
              {printing ? t.preparing : `${t.print} (${fmt === 'a5x2' ? t.pair : fmt.toUpperCase()})`}
            </button>
            <a className="wps-btn" href={`${api}/label?format=a5`} target="_blank" rel="noreferrer">
              PDF A5
            </a>
            <a className="wps-btn" href={`${api}/label?format=a5x2`} target="_blank" rel="noreferrer">
              {t.pair}
            </a>
            <a className="wps-btn" href={`${api}/label?format=a6`} target="_blank" rel="noreferrer">
              A6
            </a>
            <a className="wps-btn" href={`${api}/label?format=a4`} target="_blank" rel="noreferrer">
              {t.sheet}
            </a>
            {state.trackingUrl && (
              <a className="wps-btn" href={state.trackingUrl} target="_blank" rel="noreferrer">
                {t.track}
              </a>
            )}
          </div>
          {data.canSendTracking && (
            <div className="wps-mail">
              {state.trackingEmailSentAt ? (
                <p>
                  {t.sentOn} {when(state.trackingEmailSentAt)}
                  {recipient ? ` ${t.to} ${recipient}` : ''}.
                </p>
              ) : (
                <p className="wps-mut">{t.notSent}</p>
              )}
              <button
                type="button"
                className={`wps-btn ${state.trackingEmailSentAt ? '' : 'wps-primary'}`}
                disabled={!!busy}
                onClick={() =>
                  (!state.trackingEmailSentAt || window.confirm(t.resendConfirm)) &&
                  act('mail', `${api}/send-tracking`, { method: 'POST' }, data.trackingSentMessage || t.mailSent)
                }
              >
                {busy === 'mail' ? t.sending : state.trackingEmailSentAt ? t.resend : t.send}
              </button>
              {data.trackingNote && <p className="wps-mut">{data.trackingNote}</p>}
            </div>
          )}
          {(shippedWith?.capabilities?.status || p.deliveryState) && (
            <div className="wps-mail">
              <p>
                {t.delivery}: <strong>{p.deliveryState ? (t.states[p.deliveryState] ?? p.deliveryState) : t.deliveryNone}</strong>
                {p.deliveryStatus ? ` — ${p.deliveryStatus}` : ''}
                {p.deliveryCheckedAt ? ` (${t.checked} ${when(p.deliveryCheckedAt)})` : ''}
              </p>
              {shippedWith?.capabilities?.status && (
                <button type="button" className="wps-btn" disabled={!!busy} onClick={() => act('status', `${api}/status`, { method: 'POST' }, t.statusDone)}>
                  {busy === 'status' ? t.refreshing : t.refreshStatus}
                </button>
              )}
            </div>
          )}
          {data.canReturn && (p.returnRef || p.returnNumber) ? (
            <div className="wps-mail">
              <p>
                {t.returnTitle}: <strong>{p.returnNumber || t.returnNoNumber}</strong> · {data.carrierNames?.[p.returnCarrier] ?? p.returnCarrier} · {t.returnKinds[p.returnKind] ?? p.returnKind} · {when(p.returnCreatedAt)}
                {p.returnEmailSentAt ? ` · ${t.returnSentOn} ${when(p.returnEmailSentAt)}` : ''}
              </p>
              {p.returnKind === 'label' && (
                <div className="wps-actions">
                  <a className="wps-btn" href={`${api}/return/label?format=${fmt}`} target="_blank" rel="noreferrer">
                    {t.returnPrint}
                  </a>
                  {data.canMailReturn && recipient && (
                    <button type="button" className="wps-btn" disabled={!!busy} onClick={() => act('returnMail', `${api}/return/send`, { method: 'POST' }, t.returnSent)}>
                      {busy === 'returnMail' ? t.sending : t.returnSend}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : data.canReturn && (shippedWith?.capabilities?.returns?.label || shippedWith?.capabilities?.returns?.pickup) ? (
            <div className="wps-mail">
              <p className="wps-mut">{t.returnTitle}</p>
              <div className="wps-actions">
                {shippedWith.capabilities.returns.label && (
                  <button
                    type="button"
                    className="wps-btn"
                    disabled={!!busy}
                    onClick={() => window.confirm(t.returnLabelConfirm) && act('return', `${api}/return`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'label' }) }, t.returnDone)}
                  >
                    {busy === 'return' ? t.returnCreating : t.returnLabel}
                  </button>
                )}
                {shippedWith.capabilities.returns.pickup && (
                  <button
                    type="button"
                    className="wps-btn"
                    disabled={!!busy}
                    onClick={() => window.confirm(t.returnPickupConfirm) && act('return', `${api}/return`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'pickup' }) }, t.returnDone)}
                  >
                    {busy === 'return' ? t.returnCreating : t.returnPickup}
                  </button>
                )}
              </div>
            </div>
          ) : null}
          <button
            type="button"
            className="wps-btn wps-danger"
            disabled={!!busy}
            onClick={() => window.confirm(t.cancelConfirm(state.trackingNumber)) && act('cancel', `${api}/cancel`, { method: 'POST' }, t.cancelled)}
          >
            {busy === 'cancel' ? t.cancelling : t.cancel}
          </button>
        </div>
      </>,
    )
  }

  if (p.status === 'processing') {
    return shell(
      <>
        {head}
        {note}
        <div className="wps-parcel">
          <p className="wps-mut">
            {t.processing} ({t.submitted} {when(p.submittedAt)}).
          </p>
          <button type="button" className="wps-btn wps-primary" disabled={!!busy} onClick={() => act('refresh', `${api}/refresh`, { method: 'POST' }, t.gotNumber)}>
            {busy === 'refresh' ? t.checking : t.check}
          </button>
        </div>
      </>,
    )
  }

  if (!form || !current) return shell(head)

  const set = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }))
  const setA = (k: string, v: any) => setForm((f: any) => ({ ...f, addressee: { ...f.addressee, [k]: v } }))
  const caps = current.capabilities ?? {}
  const domestic = String(form.addressee.country).toUpperCase() === String(current.homeCountry || 'SI').toUpperCase()
  const services = (current.services as any[]).filter((s) => s.domestic === undefined || s.domestic === domestic)
  const options = (current.options as any[]).filter((o) => !o.services || o.services.includes(String(form.service)))
  const codAllowed = caps.cod && chosen?.cod !== false
  const toggleOption = (code: string) =>
    setForm((f: any) => ({ ...f, options: f.options.includes(code) ? f.options.filter((c: string) => c !== code) : [...f.options, code] }))
  const pickCarrier = (cid: string) => {
    const c = carriers.find((x) => x.id === cid)
    setForm((f: any) => ({ ...f, carrier: cid, service: c?.service, options: [] }))
  }

  const create = () =>
    act(
      'create',
      api,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          carrier: form.carrier,
          service: form.service,
          weightGrams: Number(form.weightGrams),
          parcels: caps.multiParcel ? Number(form.parcels) || 1 : 1,
          codAmount: codOn && codAllowed ? Number(form.codAmount) : 0,
          declaredValue: valueOn && caps.declaredValue ? Number(form.declaredValue) : 0,
          options: form.options.filter((c: string) => options.some((o) => o.code === c)),
          notifyEmail: form.notifyEmail,
          addressee: form.addressee,
          pickupPointId: chosen?.pickupPoint ? form.pickupPointId : undefined,
          dimensionsCm: chosen?.dimensions ? form.dims.map(Number) : undefined,
          note: form.note || undefined,
        }),
      },
      t.created,
    )

  return shell(
    <>
      {head}
      {note}
      {pickupForm}
      <div className="wps-form">
        {p.status === 'error' && p.error && (
          <div className="wps-msg wps-msg-err">
            {t.lastFailed} {p.error}
          </div>
        )}
        {p.status === 'cancelled' && <p className="wps-mut">{t.wasCancelled(p.cancelledNumber, when(p.cancelledAt))}</p>}
        {state.trackingNumber && p.status !== 'ok' && (
          <p className="wps-mut">
            {t.manualNumber} {state.trackingNumber}
          </p>
        )}

        <div className="wps-row">
          {carriers.length > 1 && (
            <label>
              {t.carrier}
              <select value={form.carrier} onChange={(e) => pickCarrier(e.target.value)}>
                {carriers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {t.service}
            <select value={form.service} onChange={(e) => set('service', e.target.value)}>
              {services.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                  {x.maxGrams ? ` (${t.upTo} ${(x.maxGrams / 1000).toLocaleString(nf)} kg)` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.weight}
            <input type="number" min={1} value={form.weightGrams} onChange={(e) => set('weightGrams', Number(e.target.value))} />
            {data.weightNote && <small>{data.weightNote}</small>}
          </label>
          {caps.multiParcel && (
            <label className="wps-narrow">
              {t.parcels}
              <input type="number" min={1} value={form.parcels} onChange={(e) => set('parcels', Number(e.target.value))} />
            </label>
          )}
        </div>
        {chosen?.maxGrams && form.weightGrams > chosen.maxGrams && <div className="wps-msg wps-msg-err">{t.tooHeavy(chosen.label, chosen.maxGrams)}</div>}

        {(chosen?.pickupPoint || chosen?.dimensions) && (
          <div className="wps-row">
            {chosen?.pickupPoint && (
              <label>
                {t.pickupPoint}
                <input value={form.pickupPointId} onChange={(e) => set('pickupPointId', e.target.value)} />
              </label>
            )}
            {chosen?.dimensions && (
              <label>
                {t.dims}
                <span className="wps-row">
                  {[0, 1, 2].map((i) => (
                    <input
                      key={i}
                      type="number"
                      min={1}
                      value={form.dims[i]}
                      onChange={(e) => setForm((f: any) => ({ ...f, dims: f.dims.map((d: string, j: number) => (j === i ? e.target.value : d)) }))}
                    />
                  ))}
                </span>
              </label>
            )}
          </div>
        )}

        <div className="wps-row">
          {caps.cod && (
            <label className="wps-check">
              <input type="checkbox" checked={codOn && codAllowed} disabled={!codAllowed} onChange={(e) => setCodOn(e.target.checked)} />
              {t.codBox}
            </label>
          )}
          {codOn && codAllowed && (
            <label>
              {t.codAmount}
              <input type="number" step="0.01" min={0} value={form.codAmount} onChange={(e) => set('codAmount', e.target.value)} />
            </label>
          )}
          {caps.declaredValue && (
            <label className="wps-check">
              <input type="checkbox" checked={valueOn} onChange={(e) => setValueOn(e.target.checked)} />
              {t.valueBox}
            </label>
          )}
          {valueOn && caps.declaredValue && (
            <label>
              {t.value}
              <input type="number" step="0.01" min={0} value={form.declaredValue} onChange={(e) => set('declaredValue', e.target.value)} />
            </label>
          )}
        </div>
        {data.payOnDelivery && codAllowed && !codOn && <div className="wps-msg wps-msg-info">{t.codReminder}</div>}

        {options.length > 0 && (
          <div className="wps-services">
            {options.map((s) => (
              <label key={s.code} className="wps-check">
                <input type="checkbox" checked={form.options.includes(s.code)} onChange={() => toggleOption(s.code)} />
                {s.label} <code>{s.code}</code>
              </label>
            ))}
          </div>
        )}

        {data.chosenDelivery && (
          <p className="wps-mut wps-chosen">
            {t.customerChose}: <b>{data.chosenDelivery.label}</b>
            {data.chosenDelivery.pickupPointName ? ` — ${[data.chosenDelivery.pickupPointName, data.chosenDelivery.pickupPointAddress].filter(Boolean).join(', ')}` : ''}
          </p>
        )}

        <details className="wps-addr" open={addrOpen} onToggle={(e) => setAddrOpen((e.target as HTMLDetailsElement).open)}>
          <summary>
            {t.addressee}: {form.addressee.name}, {form.addressee.street}, {form.addressee.postalCode} {form.addressee.city} · {t.phoneShort}{' '}
            {form.addressee.phone || <b className="wps-warn">{t.missing}</b>}
          </summary>
          <div className="wps-row">
            <label>
              {t.name}
              <input value={form.addressee.name} onChange={(e) => setA('name', e.target.value)} />
            </label>
            <label>
              {t.name2}
              <input value={form.addressee.name2} onChange={(e) => setA('name2', e.target.value)} />
            </label>
          </div>
          <div className="wps-row">
            <label>
              {t.street}
              <input value={form.addressee.street} onChange={(e) => setA('street', e.target.value)} />
            </label>
            <label className="wps-narrow">
              {t.postalCode}
              <input value={form.addressee.postalCode} onChange={(e) => setA('postalCode', e.target.value)} />
            </label>
            <label>
              {t.city}
              <input value={form.addressee.city} onChange={(e) => setA('city', e.target.value)} />
            </label>
            <label className="wps-narrow">
              {t.country}
              <input value={form.addressee.country} readOnly />
            </label>
          </div>
          <div className="wps-row">
            <label>
              {t.phone}
              <input value={form.addressee.phone} onChange={(e) => setA('phone', e.target.value)} />
            </label>
            <label>
              {t.email}
              <input value={form.addressee.email} onChange={(e) => setA('email', e.target.value)} />
            </label>
          </div>
          <label>
            {t.note}
            <input value={form.note} onChange={(e) => set('note', e.target.value)} />
          </label>
        </details>
        <label className="wps-check">
          <input type="checkbox" checked={form.notifyEmail} onChange={(e) => set('notifyEmail', e.target.checked)} />
          {t.notify}
        </label>

        <div className="wps-actions">
          <button type="button" className="wps-btn wps-primary" disabled={!!busy} onClick={create}>
            {busy === 'create' ? t.submitting : t.create}
          </button>
          <span className="wps-mut">{t.sameDay}</span>
        </div>
      </div>
    </>,
  )
}

export { BulkShipping, type BulkShippingProps } from './bulk'
export { AddressSearch, CarrierSwitches, type CarrierSwitchesProps, CarrierTools, type CarrierToolsProps, ColorField, EmailPreview, LabelHelp, type LabelHelpProps, EmailTemplateNotice, SettingSelect, SharedSender, type SharedSenderProps, type AddressSearchProps, type EmailPreviewProps, type EmailTemplateNoticeProps, type SettingSelectProps } from './settingsFields'

export default ShippingPanel
