// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/* eslint-disable @typescript-eslint/no-explicit-any */

let language = 'sl'
vi.mock('@payloadcms/ui', () => ({
  useDocumentInfo: () => ({ id: 7, collectionSlug: 'orders' }),
  useConfig: () => ({ config: { serverURL: '', routes: { api: '/api' } } }),
  useTranslation: () => ({ i18n: { language } }),
}))

import { ShippingPanel } from '../src/payload/client'

;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const caps = (over: any = {}) => ({ cod: true, declaredValue: true, multiParcel: false, manifest: false, pickup: false, refresh: false, storeLabel: false, pickupPoints: false, status: false, ...over })
const POSTA = {
  id: 'posta', name: 'Pošta Slovenije', test: true, homeCountry: 'SI', service: '133', capabilities: caps({ manifest: true, refresh: true }),
  services: [
    { id: '138', label: 'MojPaket Mini', maxGrams: 500, domestic: true },
    { id: '133', label: 'MojPaket Midi', maxGrams: 31500, domestic: true },
    { id: '107', label: 'Paket – mednarodni', maxGrams: 30000, domestic: false, cod: false },
  ],
  options: [{ code: 'D+1', label: 'Garancija dostave naslednji dan', services: ['138', '133'] }, { code: 'DOB', label: 'Dobavnica', services: ['135'] }],
}
const DPD = {
  id: 'dpd', name: 'DPD', test: false, homeCountry: 'SI', service: 'D-B2C', capabilities: caps({ declaredValue: false, multiParcel: true, manifest: true, pickup: true, storeLabel: true }),
  services: [
    { id: 'D-B2C', label: 'DPD Home', maxGrams: 31500 },
    { id: 'D-B2C-PSD', label: 'DPD Pickup', pickupPoint: true, dimensions: true },
    { id: 'D-TYRE', label: 'Pnevmatike', cod: false },
  ],
  options: [{ code: 'return_of_document', label: 'Vračilo dokumentov', services: ['D-B2C'] }],
}

const summary = (over: any = {}) => ({
  configured: true,
  carrier: 'posta',
  carriers: [POSTA, DPD],
  carrierNames: { posta: 'Pošta Slovenije', dpd: 'DPD' },
  canSendTracking: false,
  canPreviewEmail: false,
  labelFormat: 'a5',
  payOnDelivery: true,
  weightNote: 'Izdelki 2250 g + embalaža',
  state: { id: 7, trackingNumber: '', trackingUrl: '', trackingEmailSentAt: null, shipping: null },
  defaults: {
    weightGrams: 2400, parcels: 1, codAmount: 59.9, declaredValue: 0, options: [], pickupPointId: '', note: '', notifyEmail: true,
    addressee: { name: 'Janez Novak', name2: '', street: 'Prešernova ulica 12', postalCode: '4000', city: 'Kranj', country: 'SI', phone: '041111222', email: 'janez@example.com' },
  },
  ...over,
})

let root: Root
let host: HTMLDivElement
const requests: { url: string; init?: RequestInit }[] = []

async function mount(data: any, post: (url: string) => { status: number; body: any } = () => ({ status: 200, body: { ok: true } }), props: any = {}) {
  requests.length = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    requests.push({ url, init })
    const r = init?.method === 'POST' ? post(url) : { status: 200, body: data }
    return new Response(JSON.stringify(r.body), { status: r.status })
  })
  vi.stubGlobal('confirm', () => true)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => {
    root.render(<ShippingPanel {...props} />)
  })
  await act(async () => {})
}

const text = () => host.textContent ?? ''
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement
const selects = () => [...host.querySelectorAll('select')] as HTMLSelectElement[]
const change = async (el: HTMLSelectElement | HTMLInputElement, value: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}
const body = () => JSON.parse(String(requests.find((r) => r.init?.method === 'POST')!.init!.body))

beforeEach(() => {
  language = 'sl'
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('ShippingPanel', () => {
  it('shows the form for the preferred carrier with the order\'s defaults', async () => {
    await mount(summary())
    expect(requests[0].url).toBe('/api/orders/7/shipping')
    expect(text()).toContain('Pošiljka')
    expect(text()).toContain('testno okolje')
    expect(text()).toContain('Naslovnik: Janez Novak, Prešernova ulica 12, 4000 Kranj')
    expect(text()).toContain('Izdelki 2250 g + embalaža')
    const [carrier, service] = selects()
    expect([...carrier.options].map((o) => o.value)).toEqual(['posta', 'dpd'])
    expect(carrier.value).toBe('posta')
    // Domestic order: the international type is not offered.
    expect([...service.options].map((o) => o.value)).toEqual(['138', '133'])
    expect(service.value).toBe('133')
    expect(text()).toContain('Garancija dostave naslednji dan')
    expect(text()).not.toContain('Dobavnica')
    expect(text()).toContain('Označena vrednost')
    expect(text()).not.toContain('Število paketov')
    expect([...host.querySelectorAll('a.wps-link')].map((a) => a.getAttribute('href'))).toEqual([
      expect.stringMatching(/^\/api\/orders\/shipping\/manifest\?carrier=posta&date=\d{4}-\d\d-\d\d$/),
      expect.stringMatching(/^\/api\/orders\/shipping\/manifest\?carrier=dpd&date=/),
    ])
  })

  it('submits the form for the chosen carrier', async () => {
    await mount(summary())
    await act(async () => {
      button('Ustvari pošiljko in nalepko').click()
    })
    expect(requests.find((r) => r.init?.method === 'POST')!.url).toBe('/api/orders/7/shipping')
    expect(body()).toMatchObject({ carrier: 'posta', service: '133', weightGrams: 2400, parcels: 1, codAmount: 59.9, declaredValue: 0, notifyEmail: true })
    expect(body().addressee.city).toBe('Kranj')
    expect(text()).toContain('Pošiljka je ustvarjena. Natisnite nalepko.')
  })

  it('switching the carrier swaps services, options and the fields that carrier supports', async () => {
    await mount(summary())
    await change(selects()[0], 'dpd')
    expect(text()).not.toContain('testno okolje')
    expect([...selects()[1].options].map((o) => o.value)).toEqual(['D-B2C', 'D-B2C-PSD', 'D-TYRE'])
    expect(selects()[1].value).toBe('D-B2C')
    expect(text()).toContain('Število paketov')
    expect(text()).not.toContain('Označena vrednost')
    expect(text()).toContain('Vračilo dokumentov')
    expect(text()).not.toContain('Garancija dostave')

    await change(selects()[1], 'D-B2C-PSD')
    expect(text()).toContain('Oznaka prevzemnega mesta')
    expect(text()).toContain('Dimenzije (cm)')
    await change(selects()[1], 'D-TYRE')
    // No COD for tyres: the box is disabled and the amount is not sent.
    expect((host.querySelector('input[type=checkbox]') as HTMLInputElement).disabled).toBe(true)
    await act(async () => {
      button('Ustvari pošiljko').click()
    })
    expect(body()).toMatchObject({ carrier: 'dpd', service: 'D-TYRE', codAmount: 0, declaredValue: 0 })
  })

  it('shows the carrier\'s refusal and keeps the form; reminds about COD', async () => {
    await mount(summary({ defaults: { ...summary().defaults, codAmount: 0 } }), () => ({ status: 422, body: { error: 'Napačna pošta naslovnika' } }))
    expect(text()).toContain('Naročilo je po povzetju — ali naj bo odkupnina vključena?')
    await act(async () => {
      button('Ustvari pošiljko').click()
    })
    await act(async () => {})
    expect(text()).toContain('Napačna pošta naslovnika')
    expect(button('Ustvari pošiljko')).toBeTruthy()
  })

  it('with a shipment: carrier name, tracking number, label links, cancel, and the tracking e-mail when enabled', async () => {
    const state = {
      id: 7, trackingNumber: '16972000336597', trackingUrl: 'https://track/16972000336597', trackingEmailSentAt: '2026-12-16T10:00:00.000Z',
      shipping: { carrier: 'dpd', status: 'ok', ref: '16972000336597', service: 'D-B2C', weightGrams: 2400, parcels: 2, codAmount: 59.9, submittedAt: '2026-12-16T09:00:00.000Z' },
    }
    await mount(summary({ state, canSendTracking: true, canPreviewEmail: true, trackingNote: 'Status se nastavi sam.', trackingSentMessage: 'Poslano, naročilo je odposlano.' }), undefined, { className: 'ao-posta', styles: false })
    expect(host.querySelector('section')!.className).toBe('wps ao-posta')
    expect(host.querySelector('style')).toBeNull()
    expect(host.querySelector('h4')!.textContent).toBe('Pošiljka · DPD')
    expect(text()).toContain('16972000336597')
    expect(text()).toContain('DPD Home · 2400 g · 2 paketov')
    expect(button('Natisni nalepko (A5)')).toBeTruthy()
    expect([...host.querySelectorAll('a.wps-btn')].map((a) => a.getAttribute('href'))).toEqual([
      '/api/orders/7/shipping/label?format=a5', '/api/orders/7/shipping/label?format=a5x2', '/api/orders/7/shipping/label?format=a6', '/api/orders/7/shipping/label?format=a4', state.trackingUrl,
    ])
    expect(host.querySelector('a.wps-link')!.getAttribute('href')).toBe('/api/orders/7/shipping/email-preview')
    expect(text()).toContain('na janez@example.com')
    expect(text()).toContain('Status se nastavi sam.')
    await act(async () => {
      button('Pošlji ponovno').click()
    })
    expect(requests.at(-1)!.url).toBe('/api/orders/7/shipping/send-tracking')
    expect(text()).toContain('Poslano, naročilo je odposlano.')
    expect(button('Prekliči pošiljko')).toBeTruthy()
  })

  it('orders a courier pickup for a carrier that supports it', async () => {
    await mount(summary(), () => ({ status: 200, body: { ok: true, ref: 'ESae24' } }))
    expect(button('Naroči prevzem · DPD')).toBeTruthy()
    expect(button('Naroči prevzem · Pošta')).toBeUndefined()
    await act(async () => {
      button('Naroči prevzem · DPD').click()
    })
    expect(text()).toContain('Naročilo prevzema · DPD')
    await act(async () => {
      ;[...host.querySelectorAll('.wps-pickup button')].find((b) => b.textContent === 'Naroči prevzem')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await act(async () => {})
    const post = requests.find((r) => r.init?.method === 'POST')!
    expect(post.url).toBe('/api/orders/shipping/pickup')
    expect(JSON.parse(String(post.init!.body))).toMatchObject({ carrier: 'dpd', from: '12:00', to: '16:00', parcels: 1 })
    expect(text()).toContain('Prevzem je naročen (ESae24).')
  })

  it('processing and not-configured states; a single carrier needs no carrier select', async () => {
    await mount(summary({ state: { ...summary().state, shipping: { carrier: 'posta', status: 'processing', submittedAt: '2026-11-10T09:00:00.000Z' } } }))
    expect(button('Preveri status')).toBeTruthy()
    act(() => root.unmount())
    await mount({ configured: false, carriers: [], carrierNames: {}, hasSettings: true, problems: ['DPD: Geslo — shranjene vrednosti ni mogoče odšifrirati.'], state: summary().state })
    expect(text()).toContain('Noben prevoznik ni nastavljen. Vpišite podatke v Nastavitve dostave')
    expect(text()).toContain('DPD: Geslo — shranjene vrednosti ni mogoče odšifrirati.')
    expect(host.querySelector('button')).toBeNull()
    act(() => root.unmount())
    await mount(summary({ carriers: [POSTA] }))
    expect(selects()).toHaveLength(1)
    expect(host.querySelector('h4')!.textContent).toBe('Pošiljka · Pošta Slovenije')
  })

  it('shows what the customer chose at checkout', async () => {
    await mount(summary({ carrier: 'dpd', chosenDelivery: { label: 'Prevzem v paketomatu — DPD', pickupPointName: 'Paketomat Šiška', pickupPointAddress: 'Celovška cesta 150, 1000 Ljubljana' }, defaults: { ...summary().defaults, pickupPointId: 'LJ01' }, carriers: [POSTA, { ...DPD, service: 'D-B2C-PSD' }] }))
    expect(text()).toContain('Kupec je izbral: Prevzem v paketomatu — DPD — Paketomat Šiška, Celovška cesta 150, 1000 Ljubljana')
    expect(selects()[0].value).toBe('dpd')
    expect(selects()[1].value).toBe('D-B2C-PSD')
    expect([...host.querySelectorAll('input')].some((i) => i.value === 'LJ01')).toBe(true)
  })

  it('speaks English when the admin does', async () => {
    language = 'en'
    await mount(summary())
    expect(button('Create shipment and label')).toBeTruthy()
    expect(text()).toContain('test environment')
  })
})
