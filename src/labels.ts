import { degrees, PDFDocument, type PDFEmbeddedPage, type PDFPage } from 'pdf-lib'

/**
 * Label PDFs in the formats a packing table uses.
 *
 *   a5    one label per A5 page (half of A4, common sticker sheets) — default
 *   a5x2  two A5 labels side by side on an A4 sheet (landscape) — A4 sheets with two A5 stickers
 *   a6  the carriers' own size
 *   a4  four A6 labels on an A4 sheet
 *
 * Carriers hand out A6. A5 is that label laid onto an A5 page here, scaled
 * proportionally (never stretched) with a small margin; the page stays vector,
 * so barcodes stay sharp. (Pošta confirmed this is fine for its labels.)
 */

export type LabelFormat = 'a5' | 'a5x2' | 'a6' | 'a4'
export const LABEL_FORMATS: LabelFormat[] = ['a5', 'a5x2', 'a6', 'a4']

/** `v` if it is a known format, else `fallback`. */
export const labelFormat = (v: unknown, fallback: LabelFormat = 'a5'): LabelFormat =>
  v === 'a6' || v === 'a4' || v === 'a5' || v === 'a5x2' ? v : fallback

const A5: [number, number] = [419.53, 595.28]

/**
 * The pages of `src` embedded into `out`. Safeguard: should Pošta ever send a single label on its
 * A4 sheet (four A6 slots), take the top-left A6 slot rather than shrinking the whole sheet.
 */
const embedLabels = (src: PDFDocument, out: PDFDocument) =>
  Promise.all(
    src.getPages().map((p) => {
      const { width, height } = p.getSize()
      const a4 = Math.min(width, height) > 560 && Math.max(width, height) > 800
      return a4 ? out.embedPage(p, { left: 0, bottom: height / 2, right: width / 2, top: height }) : out.embedPage(p)
    }),
  )

const points = (mm: number) => (Math.max(0, Number(mm) || 0) * 72) / 25.4

/**
 * Draw a label into a cell of a sheet, as large as fits inside the margin, centred. A label that
 * lies the other way than the cell (Express One's is landscape, the cells are portrait) is turned
 * a quarter, so it fills the cell instead of sitting small in the middle.
 */
function place(sheet: PDFPage, ep: PDFEmbeddedPage, x0: number, y0: number, cellW: number, cellH: number, m: number) {
  const turn = ep.width > ep.height !== cellW > cellH && Math.abs(ep.width - ep.height) > 1
  const [lw, lh] = turn ? [ep.height, ep.width] : [ep.width, ep.height]
  const s = Math.min((cellW - 2 * m) / lw, (cellH - 2 * m) / lh)
  const x = x0 + (cellW - lw * s) / 2
  const y = y0 + (cellH - lh * s) / 2
  // Rotation is about the drawing origin, so a turned label starts at its right-hand edge.
  if (turn) sheet.drawPage(ep, { x: x + lw * s, y, width: ep.width * s, height: ep.height * s, rotate: degrees(90) })
  else sheet.drawPage(ep, { x, y, width: lw * s, height: lh * s })
}

/** Lay every page of `pdf` onto its own A5 page, scaled to fit inside `marginMm`. */
export async function toA5(pdf: Buffer | Uint8Array, marginMm = 3): Promise<Buffer> {
  const src = await PDFDocument.load(pdf)
  const out = await PDFDocument.create()
  const pages = await embedLabels(src, out)
  const m = points(marginMm)
  for (const ep of pages) place(out.addPage(A5), ep, 0, 0, A5[0], A5[1], m)
  return Buffer.from(await out.save())
}

/**
 * Lay the pages of `pdf` two to an A4 sheet, each the size it has in `toA5`: the sheet is A4
 * landscape, cut in half down the middle (two A5 halves side by side). A single label goes on the
 * left half; the right half stays free, so the sheet can be turned round and used again.
 */
export async function toA5Pair(pdf: Buffer | Uint8Array, marginMm = 3): Promise<Buffer> {
  const src = await PDFDocument.load(pdf)
  const out = await PDFDocument.create()
  const pages = await embedLabels(src, out)
  const m = points(marginMm)
  const W = A5[1] * Math.SQRT2 // A4 long side
  const cell = W / 2
  let sheet = null as ReturnType<typeof out.addPage> | null
  pages.forEach((ep, i) => {
    if (i % 2 === 0) sheet = out.addPage([W, A5[1]])
    place(sheet!, ep, (i % 2) * cell, 0, cell, A5[1], m)
  })
  return Buffer.from(await out.save())
}

const A4: [number, number] = [595.28, 841.89]

/** Lay the pages of `pdf` (A6 labels) four to an A4 sheet: two columns, two rows. */
export async function toA4Sheet(pdf: Buffer | Uint8Array, marginMm = 3): Promise<Buffer> {
  const src = await PDFDocument.load(pdf)
  const out = await PDFDocument.create()
  const pages = await out.embedPages(src.getPages())
  const m = points(marginMm)
  const cellW = A4[0] / 2
  const cellH = A4[1] / 2
  let sheet = null as ReturnType<typeof out.addPage> | null
  pages.forEach((ep, i) => {
    const slot = i % 4
    if (slot === 0) sheet = out.addPage(A4)
    const col = slot % 2
    const row = Math.floor(slot / 2)
    place(sheet!, ep, col * cellW, A4[1] - (row + 1) * cellH, cellW, cellH, m)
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
  if (format === 'a5x2') return toA5Pair(a6, opts.marginMm ?? 3)
  return toA5(a6, opts.marginMm ?? 3)
}
