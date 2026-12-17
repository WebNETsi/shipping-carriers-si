// @vitest-environment jsdom
import React, { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DeliveryOptions, PickupPointPicker, type DeliverySelection } from '../src/checkout/client'

/* eslint-disable @typescript-eslint/no-explicit-any */
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true

const opt = (over: any) => ({ carrierName: 'DPD', carrier: 'dpd', type: 'door', price: 3.9, listPrice: 3.9, free: false, codAvailable: true, codFee: 1.5, total: 3.9, needsPickupPoint: false, ...over })
const DOOR = opt({ id: 'dpd:door', label: 'Dostava na dom — DPD', days: { from: 1, to: 2 }, amountToFree: 40 })
const PICKUP = opt({ id: 'dpd:pickup', type: 'pickup', label: 'Prevzem v paketomatu ali na prevzemnem mestu — DPD', price: 2.9, total: 2.9, needsPickupPoint: true, codFee: 0 })
const FREE = opt({ id: 'posta:door', carrier: 'posta', label: 'Dostava na dom — Pošta Slovenije', price: 0, total: 0, free: true, days: { from: 1, to: 1 } })
const LJ = { id: 'LJ01', name: 'Paketomat Šiška', type: 'locker', street: 'Celovška cesta 150', postalCode: '1000', city: 'Ljubljana', lat: 46.0689, lng: 14.4897, cod: true, distanceKm: 4.31 }
const KR = { id: 'KR01', name: 'Petrol Kranj', type: 'parcelshop', street: 'Koroška cesta 1', postalCode: '4000', city: 'Kranj', lat: 46.2437, lng: 14.3557, cod: false, distanceKm: 17.4 }

let root: Root
let host: HTMLDivElement
const requests: { url: string; body?: any }[] = []

function stubFetch(handler: (url: string, body: any) => { status?: number; body: any }) {
  requests.length = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    requests.push({ url, body })
    const r = handler(url, body)
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 })
  })
}
async function mount(node: React.ReactNode) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root.render(node))
  await act(async () => {})
}
const flush = () => act(async () => {})
const text = () => host.textContent ?? ''
const radios = () => [...host.querySelectorAll('input[type=radio]')] as HTMLInputElement[]
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement
const click = (el: Element) => act(async () => void el.dispatchEvent(new MouseEvent('click', { bubbles: true })))
const type = (el: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

/** A parent that keeps the selection, as a checkout page would. */
function Harness(props: { cart: any; log: (DeliverySelection | null)[]; extra?: any }) {
  const [sel, setSel] = useState<DeliverySelection | null>(null)
  return (
    <DeliveryOptions
      cart={props.cart}
      value={sel ? { optionId: sel.optionId, pickupPoint: sel.pickupPoint } : null}
      onChange={(s) => {
        props.log.push(s)
        setSel(s)
      }}
      address="Celovška cesta 492, 1210 Ljubljana"
      {...props.extra}
    />
  )
}

describe('DeliveryOptions', () => {
  it('lists the options with prices, selects the cheapest, and reports the choice', async () => {
    stubFetch((url) => (url.includes('/options') ? { body: { options: [FREE, PICKUP, DOOR] } } : { body: { points: [] } }))
    const log: any[] = []
    await mount(<Harness cart={{ country: 'SI', weightGrams: 1500, value: 40 }} log={log} />)
    expect(requests[0]).toEqual({ url: '/api/shipping/options', body: { country: 'SI', weightGrams: 1500, value: 40, payOnDelivery: false, bulky: false, locale: 'sl' } })
    expect(radios().map((r) => r.value)).toEqual(['posta:door', 'dpd:pickup', 'dpd:door'])
    expect(host.querySelector('[data-option="posta:door"]')!.textContent).toBe('Dostava na dom — Pošta Slovenije1 delovni danBrezplačno')
    expect(text()).toMatch(/1–2 delovnih dni · Še 40,00\s€ do brezplačne dostave/)
    expect(text()).toMatch(/3,90\s€/)
    expect(log.at(-1)).toMatchObject({ optionId: 'posta:door', complete: true, pickupPoint: null })
    expect(radios()[0].checked).toBe(true)

    await click(radios()[2])
    expect(log.at(-1)).toMatchObject({ optionId: 'dpd:door', complete: true })
    expect(host.querySelector('[data-option="dpd:door"]')!.getAttribute('data-selected')).toBe('true')
  })

  it('a pickup option opens the picker with the nearest points to the customer’s address, and is complete once a point is chosen', async () => {
    stubFetch((url) => (url.includes('/options') ? { body: { options: [PICKUP, DOOR] } } : { body: { points: [LJ, KR], origin: { lat: 46.1, lng: 14.45, label: 'Celovška cesta 492, 1210 Ljubljana - Šentvid' }, attribution: 'Vir naslovov: GURS' } }))
    const log: any[] = []
    await mount(<Harness cart={{ country: 'SI', weightGrams: 1500, value: 40 }} log={log} />)
    expect(log.at(-1)).toMatchObject({ optionId: 'dpd:pickup', complete: false, pickupPoint: null })
    await flush()
    const pts = requests.find((r) => r.url.includes('/pickup-points'))!
    const qs = new URL(pts.url, 'http://x').searchParams
    expect(Object.fromEntries(qs)).toEqual({ carrier: 'dpd', country: 'SI', limit: '20', q: 'Celovška cesta 492, 1210 Ljubljana' })
    expect(text()).toContain('Izberite prevzemno mesto')
    expect(text()).toContain('Najbližja prevzemna mesta: Celovška cesta 492, 1210 Ljubljana - Šentvid')
    expect(text()).toContain('Paketomat ŠiškaPaketomat · Celovška cesta 150, 1000 Ljubljana4.3 km')
    expect(text()).toContain('Prevzemno mesto · Koroška cesta 1, 4000 Kranj · brez plačila po povzetju17 km')
    expect(text()).toContain('Vir naslovov: GURS')
    expect(host.querySelector('.wsc-map')).toBeNull()

    await click(button('Paketomat Šiška'))
    expect(log.at(-1)).toMatchObject({ optionId: 'dpd:pickup', complete: true, pickupPoint: { id: 'LJ01' } })
    // Collapsed to the choice, with a way back.
    expect(host.querySelector('.wsc-chosen')!.textContent).toContain('Paketomat ŠiškaCelovška cesta 150, 1000 Ljubljana')
    expect(host.querySelector('.wsc-points')).toBeNull()
    await click(button('Spremeni'))
    expect(host.querySelector('.wsc-points')).not.toBeNull()

    // Switching to door delivery drops the pickup point.
    await click(radios()[1])
    expect(log.at(-1)).toMatchObject({ optionId: 'dpd:door', pickupPoint: null, complete: true })
  })

  it('follows the cart: new prices are reported, and a selection that stops being offered is cleared', async () => {
    let options = [PICKUP, DOOR]
    stubFetch((url) => (url.includes('/options') ? { body: { options } } : { body: { points: [LJ] } }))
    const log: any[] = []
    function Page() {
      const [cart, setCart] = useState<any>({ country: 'SI', weightGrams: 1500, value: 40 })
      return (
        <>
          <button onClick={() => setCart({ country: 'SI', weightGrams: 25000, value: 40 })}>heavier</button>
          <Harness cart={cart} log={log} extra={{ autoSelect: false }} />
        </>
      )
    }
    await mount(<Page />)
    expect(log).toEqual([])
    expect(radios().every((r) => !r.checked)).toBe(true)
    await click(radios()[0])
    await flush()
    await click(button('Paketomat Šiška'))
    expect(log.at(-1)).toMatchObject({ optionId: 'dpd:pickup', complete: true })

    options = [{ ...DOOR, price: 8.9, total: 8.9 }]
    await click(button('heavier'))
    await flush()
    expect(requests.filter((r) => r.url.includes('/options')).at(-1)!.body.weightGrams).toBe(25000)
    expect(log.at(-1)).toBeNull()
    expect(radios().map((r) => r.value)).toEqual(['dpd:door'])
    expect(text()).toMatch(/8,90\s€/)
  })

  it('shows the COD surcharge when paying on delivery, speaks the customer’s language, and handles nothing / failure', async () => {
    stubFetch(() => ({ body: { options: [{ ...DOOR, total: 5.4 }] } }))
    await mount(<DeliveryOptions cart={{ country: 'SI', weightGrams: 1, value: 1, payOnDelivery: true }} onChange={() => {}} locale="hr" currency="EUR" />)
    expect(text()).toMatch(/1–2 radnih dana · Još 40,00\s€ do besplatne dostave · \+ 1,50\s€ za plaćanje pouzećem/)
    act(() => root.unmount())
    host.remove()

    stubFetch(() => ({ body: { options: [] } }))
    await mount(<DeliveryOptions cart={{ country: 'DE', weightGrams: 1, value: 1 }} onChange={() => {}} />)
    expect(text()).toContain('Za to naročilo in državo ni na voljo nobenega načina dostave.')
    act(() => root.unmount())
    host.remove()

    let fail = true
    stubFetch(() => (fail ? { status: 500, body: {} } : { body: { options: [DOOR] } }))
    const onChange = vi.fn()
    await mount(<DeliveryOptions cart={{ country: 'SI', weightGrams: 1, value: 1 }} onChange={onChange} styles={false} className="moje" />)
    expect(host.querySelector('[role=alert]')!.textContent).toContain('Načinov dostave ni bilo mogoče naložiti.')
    expect(onChange).not.toHaveBeenCalled()
    expect(host.querySelector('style')).toBeNull()
    expect(host.firstElementChild!.className).toBe('wsc wsc-options moje')
    fail = false
    await click(button('Poskusi znova'))
    await flush()
    expect(radios()).toHaveLength(1)
  })

  it('takes options you fetched yourself and makes no request', async () => {
    stubFetch(() => ({ body: {} }))
    const onChange = vi.fn()
    await mount(<DeliveryOptions cart={{ country: 'SI', weightGrams: 1, value: 1 }} options={[DOOR as any]} onChange={onChange} />)
    expect(requests).toHaveLength(0)
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ optionId: 'dpd:door' }))
  })
})

describe('PickupPointPicker', () => {
  it('searches on Enter and on the button, without submitting the form it sits in', async () => {
    stubFetch((url) => ({ body: { points: url.includes('Kranj') ? [KR] : [], origin: null } }))
    const onSubmit = vi.fn((e: any) => e.preventDefault())
    const onChange = vi.fn()
    await mount(
      <form onSubmit={onSubmit}>
        <PickupPointPicker carrier="expressone" onChange={onChange} payOnDelivery country="SI" apiUrl="https://shop.example/api" limit={5} />
      </form>,
    )
    expect(requests).toHaveLength(0)
    const input = host.querySelector('input[type=search]') as HTMLInputElement
    await type(input, 'Kranj')
    await act(async () => void input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })))
    await flush()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(Object.fromEntries(new URL(requests[0].url).searchParams)).toEqual({ carrier: 'expressone', country: 'SI', limit: '5', cod: '1', q: 'Kranj' })
    expect(requests[0].url.startsWith('https://shop.example/api/shipping/pickup-points?')).toBe(true)
    await click(button('Petrol Kranj'))
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: 'KR01' }))

    await type(input, 'Nikjer')
    await click(button('Išči'))
    await flush()
    expect(text()).toContain('Ni zadetkov. Poskusite z drugim krajem ali poštno številko.')
  })

  it('uses the device location when allowed, and says so when it is not', async () => {
    stubFetch(() => ({ body: { points: [LJ], origin: { lat: 46.05, lng: 14.5 } } }))
    const geo = { getCurrentPosition: vi.fn((ok: any) => ok({ coords: { latitude: 46.05, longitude: 14.5 } })) }
    vi.stubGlobal('navigator', { ...navigator, geolocation: geo })
    await mount(<PickupPointPicker carrier="dpd" onChange={() => {}} />)
    await click(button('Uporabi mojo lokacijo'))
    await flush()
    expect(Object.fromEntries(new URL(requests[0].url, 'http://x').searchParams)).toMatchObject({ lat: '46.05', lng: '14.5' })
    expect(text()).toContain('Paketomat Šiška')
    geo.getCurrentPosition.mockImplementation(((_ok: any, err: any) => err(new Error('denied'))) as any)
    await click(button('Uporabi mojo lokacijo'))
    expect(text()).toContain('Lokacije ni bilo mogoče določiti.')
  })

  it('draws the points on a Leaflet map handed in by the shop; clicking a pin selects', async () => {
    stubFetch(() => ({ body: { points: [LJ, KR, { id: 'NOXY', name: 'Brez koordinat' }], origin: { lat: 46.1, lng: 14.45, label: 'x' } } }))
    const markers: any[] = []
    const mapObj = { setView: vi.fn(() => mapObj), fitBounds: vi.fn(), remove: vi.fn(), getZoom: () => 9 }
    const layer = { addTo: () => layer, clearLayers: vi.fn(() => void (markers.length = 0)) }
    const L = {
      map: vi.fn(() => mapObj),
      tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
      layerGroup: () => layer,
      circleMarker: vi.fn((at: any, style: any) => {
        const m: any = { at, style, handlers: {}, bindTooltip: vi.fn(), on: (ev: string, fn: any) => void (m.handlers[ev] = fn), addTo: () => m }
        markers.push(m)
        return m
      }),
    }
    const onChange = vi.fn()
    function Page() {
      const [p, setP] = useState<any>(null)
      return <PickupPointPicker carrier="dpd" address="Ljubljana" value={p} onChange={(x) => (onChange(x), setP(x))} map={{ leaflet: async () => ({ default: L }), tileUrl: 'https://tiles.example/{z}/{x}/{y}.png', attribution: '© Example', color: '#e30613' }} />
    }
    await mount(<Page />)
    await flush()
    expect(host.querySelector('.wsc-picker-body')!.getAttribute('data-map')).toBe('true')
    expect(host.querySelector('.wsc-map')!.getAttribute('aria-label')).toBe('Zemljevid prevzemnih mest')
    expect(L.tileLayer).toHaveBeenCalledWith('https://tiles.example/{z}/{x}/{y}.png', expect.objectContaining({ attribution: '© Example' }))
    // Two points with coordinates + the customer's own position.
    expect(markers.map((m) => m.at)).toEqual([[46.0689, 14.4897], [46.2437, 14.3557], [46.1, 14.45]])
    expect(markers[0].style).toMatchObject({ color: '#e30613', fillColor: '#fff' })
    expect(mapObj.fitBounds).toHaveBeenCalled()

    await act(async () => markers[1].handlers.click())
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ id: 'KR01' }))
    act(() => root.unmount())
    expect(mapObj.remove).toHaveBeenCalled()
    await mount(<span />)
  })
})
