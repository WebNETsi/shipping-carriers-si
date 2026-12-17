// src/labels.ts
import { PDFDocument } from "pdf-lib";
var LABEL_FORMATS = ["a5", "a6", "a4"];
var labelFormat = (v, fallback = "a5") => v === "a6" || v === "a4" || v === "a5" ? v : fallback;
var A5 = [419.53, 595.28];
async function toA5(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await Promise.all(
    src.getPages().map((p) => {
      const { width, height } = p.getSize();
      const a4 = Math.min(width, height) > 560 && Math.max(width, height) > 800;
      return a4 ? out.embedPage(p, { left: 0, bottom: height / 2, right: width / 2, top: height }) : out.embedPage(p);
    })
  );
  const m = Math.max(0, Number(marginMm) || 0) * 72 / 25.4;
  for (const ep of pages) {
    const page = out.addPage(A5);
    const s = Math.min((A5[0] - 2 * m) / ep.width, (A5[1] - 2 * m) / ep.height);
    const w = ep.width * s;
    const h = ep.height * s;
    page.drawPage(ep, { x: (A5[0] - w) / 2, y: (A5[1] - h) / 2, width: w, height: h });
  }
  return Buffer.from(await out.save());
}
var A4 = [595.28, 841.89];
async function toA4Sheet(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await out.embedPages(src.getPages());
  const m = Math.max(0, Number(marginMm) || 0) * 72 / 25.4;
  const cellW = A4[0] / 2;
  const cellH = A4[1] / 2;
  let sheet = null;
  pages.forEach((ep, i) => {
    const slot = i % 4;
    if (slot === 0) sheet = out.addPage(A4);
    const scale = Math.min((cellW - 2 * m) / ep.width, (cellH - 2 * m) / ep.height);
    const w = ep.width * scale;
    const h = ep.height * scale;
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    sheet.drawPage(ep, { x: col * cellW + (cellW - w) / 2, y: A4[1] - (row + 1) * cellH + (cellH - h) / 2, width: w, height: h });
  });
  return Buffer.from(await out.save());
}
async function pdfPageCount(pdf) {
  try {
    return (await PDFDocument.load(pdf)).getPageCount();
  } catch {
    return 0;
  }
}
var isPdf = (buf) => Boolean(buf && buf.length > 4 && Buffer.from(buf.subarray(0, 4)).toString() === "%PDF");
async function convertLabel(a6, format, opts = {}) {
  if (format === "a6") return a6;
  if (format === "a4") return opts.nativeA4 ?? toA4Sheet(a6, opts.marginMm ?? 3);
  return toA5(a6, opts.marginMm ?? 3);
}

export {
  LABEL_FORMATS,
  labelFormat,
  toA5,
  toA4Sheet,
  pdfPageCount,
  isPdf,
  convertLabel
};
