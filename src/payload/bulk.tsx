import React, { useEffect, useRef, useState } from 'react'
import { useConfig, useSelection, useTranslation } from '@payloadcms/ui'

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Above the order list: "Shipments for the selected orders". Opens a review
 * table — one row per selected order with its carrier, service, weight and
 * parcels, each changeable — creates the shipments one after another through
 * the same endpoint the order screen uses, and prints all labels as one PDF.
 */

export type BulkShippingProps = { collection?: string }

const TEXT = {
  sl: {
    open: (n: number) => `Pošiljke za izbrana naročila (${n})`,
    hint: 'Označite naročila v seznamu, nato tukaj pregledate, ustvarite pošiljke in natisnete vse nalepke naenkrat.',
    title: 'Pošiljke za izbrana naročila',
    close: 'Zapri',
    order: 'Naročilo',
    addressee: 'Naslovnik',
    carrier: 'Prevoznik',
    service: 'Storitev',
    weight: 'Masa (g)',
    parcels: 'Paketov',
    cod: 'Odkupnina',
    state: 'Stanje',
    loading: 'Nalagam …',
    ready: 'Pripravljeno',
    shipped: 'Pošiljka obstaja',
    created: 'Ustvarjeno',
    processing: 'Prevoznik še obdeluje',
    working: 'Pošiljam …',
    notConfigured: 'Noben prevoznik ni nastavljen',
    create: (n: number) => `Ustvari pošiljke (${n})`,
    creating: (i: number, n: number) => `Ustvarjam ${i} od ${n} …`,
    print: (n: number) => `Natisni nalepke (${n})`,
    printing: 'Pripravljam nalepke …',
    include: 'Vključi naročilo',
    summary: (ok: number, bad: number) => `Ustvarjeno: ${ok}${bad ? ` · ni uspelo: ${bad} (razlog je v vrstici)` : ''}.`,
    confirm: (n: number) => `Ustvarim ${n} pošiljk pri prevoznikih? Vsaka je prava pošiljka.`,
    tooMany: 'Naenkrat lahko obdelate največ 100 naročil.',
    reload: 'Osveži seznam naročil',
  },
  en: {
    open: (n: number) => `Shipments for the selected orders (${n})`,
    hint: 'Tick orders in the list, then review them here, create the shipments and print all labels at once.',
    title: 'Shipments for the selected orders',
    close: 'Close',
    order: 'Order',
    addressee: 'Addressee',
    carrier: 'Carrier',
    service: 'Service',
    weight: 'Weight (g)',
    parcels: 'Parcels',
    cod: 'COD',
    state: 'State',
    loading: 'Loading…',
    ready: 'Ready',
    shipped: 'Shipment exists',
    created: 'Created',
    processing: 'The carrier is still processing',
    working: 'Sending…',
    notConfigured: 'No carrier is configured',
    create: (n: number) => `Create shipments (${n})`,
    creating: (i: number, n: number) => `Creating ${i} of ${n}…`,
    print: (n: number) => `Print labels (${n})`,
    printing: 'Preparing the labels…',
    include: 'Include the order',
    summary: (ok: number, bad: number) => `Created: ${ok}${bad ? ` · failed: ${bad} (the reason is in the row)` : ''}.`,
    confirm: (n: number) => `Create ${n} shipments at the carriers? Each one is a real shipment.`,
    tooMany: 'At most 100 orders can be handled at a time.',
    reload: 'Refresh the order list',
  },
}

const CSS = `
.wps-bulk{margin:0 0 calc(var(--base)*.8)}
.wps-bulk-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
.wps-bulk-bar span{font-size:12.5px;color:var(--theme-elevation-500)}
.wps-bulk button,.wps-bulk select,.wps-bulk input[type="number"]{font:inherit;font-size:13px;height:32px;border:1px solid var(--theme-elevation-250);border-radius:4px;background:var(--theme-elevation-0);color:var(--theme-elevation-800)}
.wps-bulk button{padding:0 14px;font-weight:600;cursor:pointer}
.wps-bulk button:disabled{opacity:.5;cursor:default}
.wps-bulk button.wps-go{background:var(--theme-elevation-800);border-color:var(--theme-elevation-800);color:var(--theme-elevation-0)}
.wps-bulk select{padding:0 6px;max-width:190px}
.wps-bulk input[type="number"]{padding:0 6px;width:84px}
.wps-bulk button:focus-visible,.wps-bulk select:focus-visible,.wps-bulk input:focus-visible{outline:2px solid var(--theme-success-500,#2f7ed8);outline-offset:1px}
.wps-bulk-panel{margin-top:12px;border:1px solid var(--theme-elevation-150);border-radius:6px;background:var(--theme-elevation-0)}
.wps-bulk-head{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid var(--theme-elevation-150)}
.wps-bulk-head strong{font-size:14px}
.wps-bulk-scroll{overflow-x:auto}
.wps-bulk table{width:100%;border-collapse:collapse;font-size:13px}
.wps-bulk th,.wps-bulk td{padding:8px 10px;text-align:left;vertical-align:middle;border-bottom:1px solid var(--theme-elevation-100)}
.wps-bulk th{font-size:11.5px;font-weight:600;text-transform:uppercase;letter-spacing:.03em;color:var(--theme-elevation-500);white-space:nowrap}
.wps-bulk td small{display:block;color:var(--theme-elevation-500)}
.wps-bulk-state[data-kind="ok"]{color:var(--theme-success-700,#166534);font-weight:600}
.wps-bulk-state[data-kind="err"]{color:var(--theme-error-600,#b42318)}
.wps-bulk-state[data-kind="mut"]{color:var(--theme-elevation-500)}
.wps-bulk-foot{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 12px}
.wps-bulk-foot span{font-size:13px;color:var(--theme-elevation-600)}
`

type Row = {
  id: string | number
  loading: boolean
  error?: string
  data?: any
  include: boolean
  carrier: string
  service: string
  weightGrams: string
  parcels: string
  result?: { kind: 'ok' | 'err' | 'mut'; text: string }
  trackingNumber?: string
}

export function BulkShipping(props: BulkShippingProps) {
  const collection = props.collection ?? 'orders'
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const t = String(i18n?.language ?? 'sl').startsWith('sl') ? TEXT.sl : TEXT.en
  const api = `${config?.serverURL ?? ''}${config?.routes?.api ?? '/api'}/${collection}`
  const selection = useSelection() as any
  const ids: (string | number)[] = Array.isArray(selection?.selectedIDs) ? selection.selectedIDs : typeof selection?.getSelectedIds === 'function' ? selection.getSelectedIds() : []
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [changed, setChanged] = useState(false)
  const run = useRef(0)

  const patch = (id: Row['id'], p: Partial<Row>) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...p } : r)))

  const start = () => {
    setNote(ids.length > 100 ? { kind: 'err', text: t.tooMany } : null)
    const list = ids.slice(0, 100)
    setRows(list.map((id) => ({ id, loading: true, include: true, carrier: '', service: '', weightGrams: '', parcels: '1' })))
    setOpen(true)
    const mine = ++run.current
    // A few at a time: each row asks the same endpoint the order screen uses.
    const queue = [...list]
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        try {
          const r = await fetch(`${api}/${id}/shipping`, { credentials: 'include' })
          const d = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(d?.error || r.statusText)
          if (mine !== run.current) return
          const first = (d.carriers ?? []).find((c: any) => c.id === d.carrier) ?? d.carriers?.[0]
          const shipped = Boolean(d.state?.trackingNumber) && d.state?.shipping?.status === 'ok'
          patch(id, {
            loading: false,
            data: d,
            carrier: first?.id ?? '',
            service: first?.service ?? '',
            weightGrams: String(d.defaults?.weightGrams ?? ''),
            parcels: String(d.defaults?.parcels ?? 1),
            trackingNumber: shipped ? String(d.state.trackingNumber) : undefined,
            include: !shipped && Boolean(d.configured),
            result: shipped ? { kind: 'mut', text: `${t.shipped}: ${d.state.trackingNumber}` } : d.state?.shipping?.status === 'processing' ? { kind: 'mut', text: t.processing } : !d.configured ? { kind: 'err', text: t.notConfigured } : undefined,
          })
        } catch (e) {
          if (mine === run.current) patch(id, { loading: false, include: false, error: (e as Error).message, result: { kind: 'err', text: (e as Error).message } })
        }
      }
    }
    void Promise.all([worker(), worker(), worker(), worker()])
  }

  useEffect(() => () => void run.current++, [])

  const todo = rows.filter((r) => r.include && !r.loading && !r.trackingNumber && r.data?.configured && r.data?.state?.shipping?.status !== 'processing')
  const printable = rows.filter((r) => r.trackingNumber)

  const createAll = async () => {
    if (!todo.length || !window.confirm(t.confirm(todo.length))) return
    setNote(null)
    let ok = 0
    let bad = 0
    let i = 0
    for (const row of todo) {
      setBusy(t.creating(++i, todo.length))
      patch(row.id, { result: { kind: 'mut', text: t.working } })
      try {
        const r = await fetch(`${api}/${row.id}/shipping`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...row.data.defaults, carrier: row.carrier, service: row.service, weightGrams: Math.round(Number(row.weightGrams) || 0), parcels: Math.max(1, Math.round(Number(row.parcels) || 1)) }),
        })
        const d = await r.json().catch(() => ({}))
        if (r.status === 202) {
          patch(row.id, { include: false, result: { kind: 'mut', text: t.processing } })
          continue
        }
        if (!r.ok) throw new Error(d?.error || r.statusText)
        ok++
        patch(row.id, { include: false, trackingNumber: String(d.trackingNumber ?? ''), result: { kind: 'ok', text: `${t.created}: ${d.trackingNumber ?? ''}${d.warning ? ` — ${d.warning}` : ''}` } })
      } catch (e) {
        bad++
        patch(row.id, { result: { kind: 'err', text: (e as Error).message } })
      }
    }
    setBusy('')
    setChanged(true)
    setNote({ kind: bad ? 'err' : 'ok', text: t.summary(ok, bad) })
  }

  const printAll = async () => {
    setBusy(t.printing)
    setNote(null)
    try {
      const r = await fetch(`${api}/shipping/labels?ids=${printable.map((x) => encodeURIComponent(String(x.id))).join(',')}`, { credentials: 'include' })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d?.error || r.statusText)
      }
      window.open(URL.createObjectURL(await r.blob()), '_blank')
    } catch (e) {
      setNote({ kind: 'err', text: (e as Error).message })
    } finally {
      setBusy('')
    }
  }

  const a = (r: Row) => r.data?.defaults?.addressee ?? {}
  const carriersOf = (r: Row): any[] => r.data?.carriers ?? []
  const servicesOf = (r: Row): any[] => carriersOf(r).find((c) => c.id === r.carrier)?.services ?? []

  return (
    <div className="wps-bulk">
      <style>{CSS}</style>
      <div className="wps-bulk-bar">
        <button type="button" onClick={start} disabled={!ids.length || Boolean(busy)}>
          {t.open(ids.length)}
        </button>
        {!ids.length && <span>{t.hint}</span>}
      </div>
      {open && (
        <div className="wps-bulk-panel" role="region" aria-label={t.title}>
          <div className="wps-bulk-head">
            <strong>{t.title}</strong>
            <button type="button" onClick={() => setOpen(false)} disabled={Boolean(busy)}>
              {t.close}
            </button>
          </div>
          <div className="wps-bulk-scroll">
            <table>
              <thead>
                <tr>
                  <th aria-label={t.include} />
                  <th>{t.order}</th>
                  <th>{t.addressee}</th>
                  <th>{t.carrier}</th>
                  <th>{t.service}</th>
                  <th>{t.weight}</th>
                  <th>{t.parcels}</th>
                  <th>{t.cod}</th>
                  <th>{t.state}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const locked = Boolean(busy) || r.loading || Boolean(r.trackingNumber) || !r.data?.configured
                  return (
                    <tr key={String(r.id)}>
                      <td>
                        <input type="checkbox" aria-label={`${t.include} #${r.id}`} checked={r.include} disabled={locked} onChange={(e) => patch(r.id, { include: e.target.checked })} />
                      </td>
                      <td>#{r.id}</td>
                      <td>
                        {a(r).name}
                        <small>{[a(r).street, [a(r).postalCode, a(r).city].filter(Boolean).join(' '), a(r).country].filter(Boolean).join(', ')}</small>
                      </td>
                      <td>
                        <select
                          aria-label={`${t.carrier} #${r.id}`}
                          value={r.carrier}
                          disabled={locked}
                          onChange={(e) => {
                            const c = carriersOf(r).find((x) => x.id === e.target.value)
                            patch(r.id, { carrier: e.target.value, service: c?.service ?? c?.services?.[0]?.id ?? '' })
                          }}
                        >
                          {carriersOf(r).map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                              {c.test ? ' (test)' : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <select aria-label={`${t.service} #${r.id}`} value={r.service} disabled={locked} onChange={(e) => patch(r.id, { service: e.target.value })}>
                          {servicesOf(r).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input type="number" min={0} aria-label={`${t.weight} #${r.id}`} value={r.weightGrams} disabled={locked} onChange={(e) => patch(r.id, { weightGrams: e.target.value })} />
                      </td>
                      <td>
                        <input type="number" min={1} max={99} aria-label={`${t.parcels} #${r.id}`} value={r.parcels} disabled={locked} style={{ width: 60 }} onChange={(e) => patch(r.id, { parcels: e.target.value })} />
                      </td>
                      <td>{Number(r.data?.defaults?.codAmount) > 0 ? `${Number(r.data.defaults.codAmount).toFixed(2)} €` : '—'}</td>
                      <td className="wps-bulk-state" data-kind={r.loading ? 'mut' : (r.result?.kind ?? 'ok')}>
                        {r.loading ? t.loading : (r.result?.text ?? t.ready)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="wps-bulk-foot">
            <button type="button" className="wps-go" onClick={createAll} disabled={!todo.length || Boolean(busy)}>
              {t.create(todo.length)}
            </button>
            <button type="button" onClick={printAll} disabled={!printable.length || Boolean(busy)}>
              {t.print(printable.length)}
            </button>
            {changed && !busy && (
              <button type="button" onClick={() => window.location.reload()}>
                {t.reload}
              </button>
            )}
            <span role="status" aria-live="polite" style={note?.kind === 'err' ? { color: 'var(--theme-error-600,#b42318)' } : undefined}>
              {busy || note?.text || ''}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
