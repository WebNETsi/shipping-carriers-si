import { PDFDocument } from 'pdf-lib'

/**
 * Label PDFs in the formats a packing table uses.
 *
 *   a5  one label per A5 page (half of A4, common sticker sheets) — default
 *   a6  the carriers' own size
 *   a4  four A6 labels on an A4 sheet
 *
 * Carriers hand out A6. A5 is that label laid onto an A5 page here, scaled
 * proportionally (never stretched) with a small margin; the page stays vector,
 * so barcodes stay sharp. (Pošta confirmed this is fine for its labels.)
 */

export type LabelFormat = 'a5' | 'a6' | 'a4'
export const LABEL_FORMATS: LabelFormat[] = ['a5', 'a6', 'a4']

/** `v` if it is a known format, else `fallback`. */
export const labelFormat = (v: unknown, fallback: LabelFormat = 'a5'): LabelFormat =>
  v === 'a6' || v === 'a4' || v === 'a5' ? v : fallback

const A5: [number, number] = [419.53, 595.28]

/** Lay every page of `pdf` onto its own A5 page, scaled to fit inside `marginMm`. */
export async function toA5(pdf: Buffer | Uint8Array, marginMm = 3): Promise<Buffer> {
  const src = await PDFDocument.load(pdf)
  const out = await PDFDocument.create()
  /**
   * Safeguard: should Pošta ever send a single label on its A4 sheet (four A6
   * slots), take the top-left A6 slot rather than shrinking the whole sheet.
   */
  const pages = await Promise.all(
    src.getPages().map((p) => {
      const { width, height } = p.getSize()
      const a4 = Math.min(width, height) > 560 && Math.max(width, height) > 800
      return a4
        ? out.embedPage(p, { left: 0, bottom: height / 2, right: width / 2, top: height })
        : out.embedPage(p)
    }),
  )
  const m = (Math.max(0, Number(marginMm) || 0) * 72) / 25.4
  for (const ep of pages) {
    const page = out.addPage(A5)
    const s = Math.min((A5[0] - 2 * m) / ep.width, (A5[1] - 2 * m) / ep.height)
    const w = ep.width * s
    const h = ep.height * s
    page.drawPage(ep, { x: (A5[0] - w) / 2, y: (A5[1] - h) / 2, width: w, height: h })
  }
  return Buffer.from(await out.save())
}

const A4: [number, number] = [595.28, 841.89]

/** Lay the pages of `pdf` (A6 labels) four to an A4 sheet: two columns, two rows. */
export async function toA4Sheet(pdf: Buffer | Uint8Array, marginMm = 3): Promise<Buffer> {
  const src = await PDFDocument.load(pdf)
  const out = await PDFDocument.create()
  const pages = await out.embedPages(src.getPages())
  const m = (Math.max(0, Number(marginMm) || 0) * 72) / 25.4
  const cellW = A4[0] / 2
  const cellH = A4[1] / 2
  let sheet = null as ReturnType<typeof out.addPage> | null
  pages.forEach((ep, i) => {
    const slot = i % 4
    if (slot === 0) sheet = out.addPage(A4)
    const scale = Math.min((cellW - 2 * m) / ep.width, (cellH - 2 * m) / ep.height)
    const w = ep.width * scale
    const h = ep.height * scale
    const col = slot % 2
    const row = Math.floor(slot / 2)
    sheet!.drawPage(ep, { x: col * cellW + (cellW - w) / 2, y: A4[1] - (row + 1) * cellH + (cellH - h) / 2, width: w, height: h })
  })
  return Buffer.from(await out.save())
}

/** How many pages a PDF has; 0 when it cannot be read. Used to spot the empty PDF some carriers return. */
export async function pdfPageCount(pdf: Buffer | Uint8Array): Promise<number> {
  try {
    return (await PDFDocument.load(pdf)).getPageCount()
  } catch {
    return 0
  }
}

export const isPdf = (buf: Buffer | Uint8Array | null | undefined) => Boolean(buf && buf.length > 4 && Buffer.from(buf.subarray(0, 4)).toString() === '%PDF')

/** An A6 label PDF in the requested format. `a4` uses `nativeA4` when the carrier supplied its own sheet. */
export async function convertLabel(a6: Buffer, format: LabelFormat, opts: { marginMm?: number; nativeA4?: Buffer } = {}): Promise<Buffer> {
  if (format === 'a6') return a6
  if (format === 'a4') return opts.nativeA4 ?? toA4Sheet(a6, opts.marginMm ?? 3)
  return toA5(a6, opts.marginMm ?? 3)
}
