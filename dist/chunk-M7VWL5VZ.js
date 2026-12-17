// src/email.ts
var TRACKING_EMAIL_LOCALES = ["sl", "en", "de", "hr", "sr", "mk"];
var TRACKING_EMAIL_TEXTS = {
  sl: {
    subject: "Naro\u010Dilo #{order} je odposlano \u2014 \u0161tevilka za sledenje",
    preheader: "\u0160tevilka za sledenje: {tracking}",
    badge: "Odposlano",
    heading: "Va\u0161 paket je na poti",
    hello: "Pozdravljeni,",
    intro: "Paket je prevzela dostavna slu\u017Eba {carrier}. Pot po\u0161iljke lahko spremljate s spodnjo \u0161tevilko za sledenje.",
    orderLabel: "Naro\u010Dilo",
    trackingLabel: "\u0160tevilka za sledenje",
    carrierLabel: "Prevoznik",
    button: "Sledi po\u0161iljki",
    plainLink: "Po\u0161iljko spremljate tukaj",
    cod: "Ob prevzemu poravnate {amount} (pla\u010Dilo po povzetju).",
    questions: "Vpra\u0161anja? Odgovorite na to sporo\u010Dilo ali pi\u0161ite na {email}."
  },
  en: {
    subject: "Order #{order} has shipped \u2014 tracking number",
    preheader: "Tracking number: {tracking}",
    badge: "Shipped",
    heading: "Your parcel is on its way",
    hello: "Hello,",
    intro: "Your parcel has been handed to {carrier}. You can follow it with the tracking number below.",
    orderLabel: "Order",
    trackingLabel: "Tracking number",
    carrierLabel: "Carrier",
    button: "Track parcel",
    plainLink: "Track your parcel here",
    cod: "Please pay {amount} on delivery (cash on delivery).",
    questions: "Questions? Reply to this email or write to {email}."
  },
  de: {
    subject: "Bestellung #{order} wurde versandt \u2014 Sendungsnummer",
    preheader: "Sendungsnummer: {tracking}",
    badge: "Versandt",
    heading: "Ihr Paket ist unterwegs",
    hello: "Guten Tag,",
    intro: "Ihr Paket wurde an {carrier} \xFCbergeben. Mit der Sendungsnummer unten k\xF6nnen Sie es verfolgen.",
    orderLabel: "Bestellung",
    trackingLabel: "Sendungsnummer",
    carrierLabel: "Versanddienst",
    button: "Sendung verfolgen",
    plainLink: "Sendung hier verfolgen",
    cod: "Bei Zustellung zahlen Sie {amount} (Nachnahme).",
    questions: "Fragen? Antworten Sie auf diese E-Mail oder schreiben Sie an {email}."
  },
  hr: {
    subject: "Narud\u017Eba #{order} je poslana \u2014 broj za pra\u0107enje",
    preheader: "Broj za pra\u0107enje: {tracking}",
    badge: "Poslano",
    heading: "Va\u0161 paket je na putu",
    hello: "Po\u0161tovani,",
    intro: "Paket je predan dostavnoj slu\u017Ebi {carrier}. Po\u0161iljku mo\u017Eete pratiti pomo\u0107u broja za pra\u0107enje u nastavku.",
    orderLabel: "Narud\u017Eba",
    trackingLabel: "Broj za pra\u0107enje",
    carrierLabel: "Prijevoznik",
    button: "Prati po\u0161iljku",
    plainLink: "Po\u0161iljku pratite ovdje",
    cod: "Pri preuzimanju pla\u0107ate {amount} (pla\u0107anje pouze\u0107em).",
    questions: "Pitanja? Odgovorite na ovu poruku ili pi\u0161ite na {email}."
  },
  sr: {
    subject: "Porud\u017Ebina #{order} je poslata \u2014 broj za pra\u0107enje",
    preheader: "Broj za pra\u0107enje: {tracking}",
    badge: "Poslato",
    heading: "Va\u0161 paket je na putu",
    hello: "Po\u0161tovani,",
    intro: "Paket je predat kurirskoj slu\u017Ebi {carrier}. Po\u0161iljku mo\u017Eete pratiti pomo\u0107u broja za pra\u0107enje u nastavku.",
    orderLabel: "Porud\u017Ebina",
    trackingLabel: "Broj za pra\u0107enje",
    carrierLabel: "Prevoznik",
    button: "Prati po\u0161iljku",
    plainLink: "Po\u0161iljku pratite ovde",
    cod: "Prilikom preuzimanja pla\u0107ate {amount} (pla\u0107anje pouze\u0107em).",
    questions: "Pitanja? Odgovorite na ovu poruku ili pi\u0161ite na {email}."
  },
  mk: {
    subject: "\u041D\u0430\u0440\u0430\u0447\u043A\u0430\u0442\u0430 #{order} \u0435 \u0438\u0441\u043F\u0440\u0430\u0442\u0435\u043D\u0430 \u2014 \u0431\u0440\u043E\u0458 \u0437\u0430 \u0441\u043B\u0435\u0434\u0435\u045A\u0435",
    preheader: "\u0411\u0440\u043E\u0458 \u0437\u0430 \u0441\u043B\u0435\u0434\u0435\u045A\u0435: {tracking}",
    badge: "\u0418\u0441\u043F\u0440\u0430\u0442\u0435\u043D\u043E",
    heading: "\u0412\u0430\u0448\u0430\u0442\u0430 \u043F\u0440\u0430\u0442\u043A\u0430 \u0435 \u043D\u0430 \u043F\u0430\u0442",
    hello: "\u041F\u043E\u0447\u0438\u0442\u0443\u0432\u0430\u043D\u0438,",
    intro: "\u041F\u0430\u043A\u0435\u0442\u043E\u0442 \u0435 \u043F\u0440\u0435\u0434\u0430\u0434\u0435\u043D \u043D\u0430 \u043A\u0443\u0440\u0438\u0440\u0441\u043A\u0430\u0442\u0430 \u0441\u043B\u0443\u0436\u0431\u0430 {carrier}. \u041F\u0440\u0430\u0442\u043A\u0430\u0442\u0430 \u043C\u043E\u0436\u0435\u0442\u0435 \u0434\u0430 \u0458\u0430 \u0441\u043B\u0435\u0434\u0438\u0442\u0435 \u0441\u043E \u0431\u0440\u043E\u0458\u043E\u0442 \u0437\u0430 \u0441\u043B\u0435\u0434\u0435\u045A\u0435 \u043F\u043E\u0434\u043E\u043B\u0443.",
    orderLabel: "\u041D\u0430\u0440\u0430\u0447\u043A\u0430",
    trackingLabel: "\u0411\u0440\u043E\u0458 \u0437\u0430 \u0441\u043B\u0435\u0434\u0435\u045A\u0435",
    carrierLabel: "\u041F\u0440\u0435\u0432\u043E\u0437\u043D\u0438\u043A",
    button: "\u0421\u043B\u0435\u0434\u0438 \u043F\u0440\u0430\u0442\u043A\u0430",
    plainLink: "\u0421\u043B\u0435\u0434\u0435\u0442\u0435 \u0458\u0430 \u043F\u0440\u0430\u0442\u043A\u0430\u0442\u0430 \u043E\u0432\u0434\u0435",
    cod: "\u041F\u0440\u0438 \u043F\u0440\u0435\u0437\u0435\u043C\u0430\u045A\u0435 \u043F\u043B\u0430\u045C\u0430\u0442\u0435 {amount} (\u043F\u043B\u0430\u045C\u0430\u045A\u0435 \u043F\u0440\u0438 \u0434\u043E\u0441\u0442\u0430\u0432\u0430).",
    questions: "\u041F\u0440\u0430\u0448\u0430\u045A\u0430? \u041E\u0434\u0433\u043E\u0432\u043E\u0440\u0435\u0442\u0435 \u043D\u0430 \u043E\u0432\u0430\u0430 \u043F\u043E\u0440\u0430\u043A\u0430 \u0438\u043B\u0438 \u043F\u0438\u0448\u0435\u0442\u0435 \u043D\u0430 {email}."
  }
};
var esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
var safeUrl = (v) => v && /^(https?:\/\/|mailto:)/i.test(v.trim()) ? v.trim() : "";
var css = (v, fallback) => v && !/[;{}<>"]/.test(v) ? v : fallback;
var INTL = { sl: "sl-SI", en: "en-GB", de: "de-DE", hr: "hr-HR", sr: "sr-Latn-RS", mk: "mk-MK" };
function trackingEmailLocale(locale, texts, fallback = "en") {
  const want = String(locale || "sl").toLowerCase();
  const short = want.split(/[-_]/)[0];
  const known = (l) => l in TRACKING_EMAIL_TEXTS || (texts ? l in texts : false);
  return known(want) ? want : known(short) ? short : fallback;
}
function buildTrackingEmail(input) {
  const number = String(input.trackingNumber || "").trim();
  if (!number) throw new Error("buildTrackingEmail: trackingNumber is required.");
  const brand = input.brand;
  if (!brand?.name) throw new Error("buildTrackingEmail: brand.name is required.");
  const fallback = input.fallbackLocale ?? "en";
  const locale = trackingEmailLocale(input.locale, input.texts, fallback);
  const base = TRACKING_EMAIL_TEXTS[locale] ?? TRACKING_EMAIL_TEXTS[fallback];
  const t = { ...base, ...input.texts?.[locale] ?? {} };
  const link = safeUrl(input.trackingUrl);
  const carrier = String(input.carrier || "").trim();
  if (!carrier) throw new Error("buildTrackingEmail: carrier is required.");
  const cod = Number(input.codAmount) > 0 ? Number(input.codAmount) : 0;
  const amount = cod ? new Intl.NumberFormat(INTL[locale] ?? INTL[fallback], { style: "currency", currency: input.currency || "EUR" }).format(cod) : "";
  const order = input.orderNumber == null || input.orderNumber === "" ? "" : String(input.orderNumber);
  const vars = { order, tracking: number, amount, email: brand.supportEmail ?? "", brand: brand.name, carrier };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (m, k) => k in vars ? vars[k] : m).replace(/\s*#(?=\s)/g, order ? "$&" : "").replace(/\s{2,}/g, " ").trim();
  const c = brand.colors ?? {};
  const primary = css(c.primary, "#111827");
  const onPrimary = css(c.onPrimary, "#ffffff");
  const text = css(c.text, "#1f2937");
  const muted = css(c.muted, "#6b7280");
  const bg = css(c.background, "#f3f4f6");
  const card = css(c.card, "#ffffff");
  const border = css(c.border, "#e5e7eb");
  const header = css(c.header, card);
  const onHeader = css(c.onHeader, text);
  const font = css(brand.fontFamily, "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif").replace(/"/g, "'");
  const radius = Number.isFinite(Number(brand.radius)) && brand.radius != null ? Math.max(0, Number(brand.radius)) : 8;
  const logo = safeUrl(brand.logoUrl);
  const site = safeUrl(brand.url);
  const logoWidth = Math.min(480, Math.max(40, Number(brand.logoWidth) || 160));
  const footerLines = (Array.isArray(brand.footer) ? brand.footer : brand.footer ? String(brand.footer).split("\n") : []).filter(Boolean);
  const subject = fill(t.subject);
  const notes = [cod ? fill(t.cod) : "", brand.supportEmail ? fill(t.questions) : ""].filter(Boolean);
  const rows = [
    ...order ? [[t.orderLabel, `#${order}`, false]] : [],
    [t.trackingLabel, number, true],
    [t.carrierLabel, carrier, false]
  ];
  const brandMark = logo ? `<img src="${esc(logo)}" width="${logoWidth}" alt="${esc(brand.name)}" style="display:block;border:0;outline:none;max-width:100%;height:auto;margin:0 auto">` : `<span style="font-size:20px;font-weight:700;color:${onHeader}">${esc(brand.name)}</span>`;
  const html = `<!doctype html>
<html lang="${esc(locale)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${esc(subject)}</title>
<style>@media (max-width:480px){.wps-x{padding-left:16px!important;padding-right:16px!important}.wps-o{padding-left:8px!important;padding-right:8px!important}}</style>
</head>
<body style="margin:0;padding:0;background:${bg};font-family:${font};color:${text};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(fill(t.preheader))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${bg}">
<tr><td class="wps-o" align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${card};border:1px solid ${border};border-radius:${radius}px;overflow:hidden">
<tr><td class="wps-x" align="center" style="padding:24px 28px;background:${header};border-bottom:1px solid ${border}">${site ? `<a href="${esc(site)}" style="text-decoration:none">${brandMark}</a>` : brandMark}</td></tr>
<tr><td class="wps-x" style="padding:28px 28px 8px;font-family:${font}">
<span style="display:inline-block;padding:4px 12px;border-radius:999px;background:${primary};color:${onPrimary};font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase">${esc(t.badge)}</span>
<h1 style="margin:16px 0 12px;font-size:24px;line-height:1.25;color:${text}">${esc(fill(t.heading))}</h1>
<p style="margin:0 0 8px;font-size:15px;line-height:1.6">${esc(fill(t.hello))}</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">${esc(fill(t.intro))}</p>
</td></tr>
<tr><td class="wps-x" style="padding:0 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${border};border-radius:${Math.min(radius, 8)}px">
${rows.map(
    ([label, value, strong], i) => `<tr><td style="padding:12px 16px;font-size:13px;color:${muted};font-family:${font}${i ? `;border-top:1px solid ${border}` : ""}">${esc(label)}</td><td align="right" style="padding:12px 16px;font-family:${font};font-size:${strong ? 17 : 15}px;font-weight:${strong ? 700 : 600};color:${strong ? primary : text}${i ? `;border-top:1px solid ${border}` : ""}">${esc(value)}</td></tr>`
  ).join("\n")}
</table>
</td></tr>
${link ? `<tr><td class="wps-x" align="center" style="padding:24px 28px 8px">
<a href="${esc(link)}" style="display:inline-block;padding:14px 28px;border-radius:${radius}px;background:${primary};color:${onPrimary};font-family:${font};font-size:16px;font-weight:700;text-decoration:none">${esc(t.button)}</a>
</td></tr>` : ""}
<tr><td class="wps-x" style="padding:12px 28px 28px;font-family:${font}">
${notes.map((n) => `<p style="margin:8px 0 0;font-size:14px;line-height:1.6;color:${text}">${esc(n)}</p>`).join("\n")}
</td></tr>
<tr><td class="wps-x" align="center" style="padding:18px 28px;border-top:1px solid ${border};font-family:${font};font-size:12px;line-height:1.6;color:${muted}">
${site ? `<a href="${esc(site)}" style="color:${muted};text-decoration:underline">${esc(brand.name)}</a>` : esc(brand.name)}${footerLines.map((l) => `<br>${esc(l)}`).join("")}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const plain = [
    fill(t.hello),
    "",
    fill(t.intro),
    "",
    ...order ? [`${t.orderLabel}: #${order}`] : [],
    `${t.trackingLabel}: ${number}`,
    ...link ? [`${t.plainLink}: ${link}`] : [],
    ...notes.length ? ["", ...notes] : [],
    "",
    brand.name,
    ...footerLines
  ].join("\n");
  return { subject, html, text: plain, locale };
}

// src/labelStore.ts
import { mkdir, readFile, writeFile } from "fs/promises";
import { join, resolve } from "path";
var safe = (key) => key.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 180);
function fileLabelStore(dir = "shipping-labels") {
  const root = resolve(dir);
  return {
    async save(key, pdf) {
      await mkdir(root, { recursive: true });
      await writeFile(join(root, `${safe(key)}.pdf`), pdf);
    },
    async load(key) {
      try {
        return await readFile(join(root, `${safe(key)}.pdf`));
      } catch {
        return null;
      }
    }
  };
}
function memoryLabelStore() {
  const items = /* @__PURE__ */ new Map();
  return { items, save: async (k, pdf) => void items.set(k, pdf), load: async (k) => items.get(k) ?? null };
}

export {
  TRACKING_EMAIL_LOCALES,
  TRACKING_EMAIL_TEXTS,
  trackingEmailLocale,
  buildTrackingEmail,
  fileLabelStore,
  memoryLabelStore
};
