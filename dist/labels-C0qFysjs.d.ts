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
type LabelFormat = 'a5' | 'a5x2' | 'a6' | 'a4';
declare const LABEL_FORMATS: LabelFormat[];
/** `v` if it is a known format, else `fallback`. */
declare const labelFormat: (v: unknown, fallback?: LabelFormat) => LabelFormat;
/** Lay every page of `pdf` onto its own A5 page, scaled to fit inside `marginMm`. */
declare function toA5(pdf: Buffer | Uint8Array, marginMm?: number): Promise<Buffer>;
/**
 * Lay the pages of `pdf` two to an A4 sheet, each the size it has in `toA5`: the sheet is A4
 * landscape, cut in half down the middle (two A5 halves side by side). A single label goes on the
 * left half; the right half stays free, so the sheet can be turned round and used again.
 */
declare function toA5Pair(pdf: Buffer | Uint8Array, marginMm?: number): Promise<Buffer>;
/** Lay the pages of `pdf` (A6 labels) four to an A4 sheet: two columns, two rows. */
declare function toA4Sheet(pdf: Buffer | Uint8Array, marginMm?: number): Promise<Buffer>;
/** How many pages a PDF has; 0 when it cannot be read. Used to spot the empty PDF some carriers return. */
declare function pdfPageCount(pdf: Buffer | Uint8Array): Promise<number>;
declare const isPdf: (buf: Buffer | Uint8Array | null | undefined) => boolean;
/** An A6 label PDF in the requested format. `a4` uses `nativeA4` when the carrier supplied its own sheet. */
declare function convertLabel(a6: Buffer, format: LabelFormat, opts?: {
    marginMm?: number;
    nativeA4?: Buffer;
}): Promise<Buffer>;

export { LABEL_FORMATS as L, type LabelFormat as a, toA5 as b, convertLabel as c, toA5Pair as d, isPdf as i, labelFormat as l, pdfPageCount as p, toA4Sheet as t };
