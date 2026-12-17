// src/labels.ts
import { degrees, PDFDocument } from "pdf-lib";
var LABEL_FORMATS = ["a5", "a5x2", "a6", "a4"];
var labelFormat = (v, fallback = "a5") => v === "a6" || v === "a4" || v === "a5" || v === "a5x2" ? v : fallback;
var A5 = [419.53, 595.28];
var embedLabels = (src, out) => Promise.all(
  src.getPages().map((p) => {
    const { width, height } = p.getSize();
    const a4 = Math.min(width, height) > 560 && Math.max(width, height) > 800;
    return a4 ? out.embedPage(p, { left: 0, bottom: height / 2, right: width / 2, top: height }) : out.embedPage(p);
  })
);
var points = (mm) => Math.max(0, Number(mm) || 0) * 72 / 25.4;
function place(sheet, ep, x0, y0, cellW, cellH, m) {
  const turn = ep.width > ep.height !== cellW > cellH && Math.abs(ep.width - ep.height) > 1;
  const [lw, lh] = turn ? [ep.height, ep.width] : [ep.width, ep.height];
  const s = Math.min((cellW - 2 * m) / lw, (cellH - 2 * m) / lh);
  const x = x0 + (cellW - lw * s) / 2;
  const y = y0 + (cellH - lh * s) / 2;
  if (turn) sheet.drawPage(ep, { x: x + lw * s, y, width: ep.width * s, height: ep.height * s, rotate: degrees(90) });
  else sheet.drawPage(ep, { x, y, width: lw * s, height: lh * s });
}
async function toA5(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await embedLabels(src, out);
  const m = points(marginMm);
  for (const ep of pages) place(out.addPage(A5), ep, 0, 0, A5[0], A5[1], m);
  return Buffer.from(await out.save());
}
async function toA5Pair(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await embedLabels(src, out);
  const m = points(marginMm);
  const W = A5[1] * Math.SQRT2;
  const cell = W / 2;
  let sheet = null;
  pages.forEach((ep, i) => {
    if (i % 2 === 0) sheet = out.addPage([W, A5[1]]);
    place(sheet, ep, i % 2 * cell, 0, cell, A5[1], m);
  });
  return Buffer.from(await out.save());
}
var A4 = [595.28, 841.89];
async function toA4Sheet(pdf, marginMm = 3) {
  const src = await PDFDocument.load(pdf);
  const out = await PDFDocument.create();
  const pages = await out.embedPages(src.getPages());
  const m = points(marginMm);
  const cellW = A4[0] / 2;
  const cellH = A4[1] / 2;
  let sheet = null;
  pages.forEach((ep, i) => {
    const slot = i % 4;
    if (slot === 0) sheet = out.addPage(A4);
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    place(sheet, ep, col * cellW, A4[1] - (row + 1) * cellH, cellW, cellH, m);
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
  if (format === "a5x2") return toA5Pair(a6, opts.marginMm ?? 3);
  return toA5(a6, opts.marginMm ?? 3);
}

export {
  LABEL_FORMATS,
  labelFormat,
  toA5,
  toA5Pair,
  toA4Sheet,
  pdfPageCount,
  isPdf,
  convertLabel
};
