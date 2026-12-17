import {
  buildTrackingEmail,
  fileLabelStore
} from "../chunk-M7VWL5VZ.js";
import {
  convertLabel,
  labelFormat
} from "../chunk-RGBRMRDO.js";
import {
  mergeSettings,
  settingsFromEnv
} from "../chunk-VUCOMWQH.js";
import {
  GURS_ATTRIBUTION,
  geocodeGurs,
  nearestPoints,
  normaliseRates,
  quoteOptions,
  searchPoints,
  verifySelection
} from "../chunk-HCZLWIUM.js";
import {
  ShippingError,
  ShippingValidationError
} from "../chunk-GQZULETZ.js";

// src/payload/messages.ts
var M = {
  forbidden: { sl: "Dostop samo za osebje.", en: "Staff only." },
  notConfigured: {
    sl: "Noben prevoznik ni nastavljen \u2014 vpi\u0161ite podatke v Nastavitve dostave.",
    en: "No carrier is configured \u2014 enter the details in Shipping settings."
  },
  carrierUnknown: { sl: "Prevoznik \xBB{n}\xAB ni na voljo ali ni nastavljen.", en: "Carrier \u201C{n}\u201D is not available or not configured." },
  noOrder: { sl: "Naro\u010Dilo ne obstaja.", en: "The order does not exist." },
  exists: { sl: "Po\u0161iljka \u017Ee obstaja ({n}). Za novo jo najprej prekli\u010Dite.", en: "A shipment already exists ({n}). Cancel it first to create a new one." },
  stillProcessing: {
    sl: "Prej\u0161nja oddaja se \u0161e obdeluje \u2014 kliknite \xBBPreveri status\xAB.",
    en: "The previous submission is still being processed \u2014 click \u201CCheck status\u201D."
  },
  noSubmission: { sl: "Za to naro\u010Dilo \u0161e ni oddane po\u0161iljke.", en: "Nothing has been submitted for this order yet." },
  noParcel: { sl: "Naro\u010Dilo \u0161e nima po\u0161iljke.", en: "The order has no shipment yet." },
  refused: { sl: "Prevoznik je zavrnil po\u0161iljko.", en: "The carrier refused the shipment." },
  connection: { sl: "Povezava s prevoznikom ni uspela: {n}", en: "Could not reach the carrier: {n}" },
  badDate: { sl: "Datum mora biti v obliki LLLL-MM-DD.", en: "The date must be YYYY-MM-DD." },
  noneThatDay: { sl: "Za {n} ni oddanih po\u0161iljk.", en: "No shipments were submitted on {n}." },
  noManifest: { sl: "Ta prevoznik nima dnevnega popisa.", en: "This carrier has no daily handover list." },
  noPickup: { sl: "Pri tem prevozniku prevzema ni mogo\u010De naro\u010Diti prek servisa.", en: "This carrier does not take pickup orders through its service." },
  noSender: {
    sl: "Za naro\u010Dilo prevzema vpi\u0161ite naslov po\u0161iljatelja v Nastavitve dostave \u2192 Splo\u0161no.",
    en: "To order a pickup, enter the sender address in Shipping settings \u2192 General."
  },
  badPickupTime: { sl: "\u010Cas prevzema ni veljaven (od mora biti pred do).", en: "The pickup time is not valid (from must be before to)." },
  noPickupPoints: { sl: "Ta prevoznik ne ponuja seznama prevzemnih mest.", en: "This carrier offers no list of pickup points." },
  noTracking: { sl: "Naro\u010Dilo \u0161e nima \u0161tevilke za sledenje.", en: "The order has no tracking number yet." },
  noRecipient: { sl: "Naro\u010Dilo nima e-po\u0161te kupca.", en: "The order has no customer e-mail." },
  mailFailed: { sl: "E-po\u0161te ni bilo mogo\u010De poslati: {n}", en: "The e-mail could not be sent: {n}" },
  labelNotStored: {
    sl: "Po\u0161iljka je ustvarjena, nalepke pa ni bilo mogo\u010De shraniti ({n}). Natisnite jo takoj.",
    en: "The shipment is created, but the label could not be stored ({n}). Print it right away."
  },
  labelGone: {
    sl: "Nalepke ni ve\u010D mogo\u010De prevzeti pri prevozniku in shranjene kopije ni.",
    en: "The label can no longer be fetched from the carrier and there is no stored copy."
  }
};
var msg = (locale, key, n = "") => M[key][locale].replace("{n}", String(n));
function localeOf(req, forced) {
  if (forced === "sl" || forced === "en") return forced;
  const lang = String(req?.i18n?.language ?? "sl").toLowerCase();
  return lang.startsWith("sl") ? "sl" : "en";
}

// src/payload/secrets.ts
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
var SECRET_PREFIX = "enc:v1:";
var SECRET_MASK = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";
var RAW_CONTEXT = "shippingSettingsRaw";
var isEncrypted = (v) => typeof v === "string" && v.startsWith(SECRET_PREFIX);
var keyFrom = (secret) => createHash("sha256").update(`@webnetsi/shipping-carriers:settings:${secret}`).digest();
function encryptionSecret(payload) {
  const s = process.env.SHIPPING_ENCRYPTION_KEY || payload?.secret || "";
  if (!s) throw new Error("@webnetsi/shipping-carriers: no encryption key \u2014 set PAYLOAD_SECRET (or SHIPPING_ENCRYPTION_KEY).");
  return s;
}
function encryptSecret(plain, secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return SECRET_PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function decryptSecret(stored2, secret) {
  if (!isEncrypted(stored2)) return stored2;
  const raw = Buffer.from(stored2.slice(SECRET_PREFIX.length), "base64");
  if (raw.length < 28) throw new Error("corrupt value");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}
var isRaw = (args) => Boolean((args.context ?? args.req?.context)?.[RAW_CONTEXT]);
function secretHooks(slug, group, name) {
  return {
    beforeChange: [
      async ({ value, req }) => {
        if (value === null || value === void 0 || value === "") return null;
        const v = String(value);
        if (isEncrypted(v)) return v;
        if (v === SECRET_MASK) {
          const saved = await req.payload.findGlobal({ slug, depth: 0, overrideAccess: true, context: { [RAW_CONTEXT]: true } }).catch(() => null);
          const stored2 = saved?.[group]?.[name];
          if (!stored2 || stored2 === SECRET_MASK) return null;
          return isEncrypted(stored2) ? stored2 : encryptSecret(String(stored2), encryptionSecret(req.payload));
        }
        return encryptSecret(v.trim(), encryptionSecret(req.payload));
      }
    ],
    afterRead: [
      (args) => {
        const { value } = args;
        if (value === null || value === void 0 || value === "") return value;
        return isRaw(args) ? value : SECRET_MASK;
      }
    ]
  };
}

// src/payload/fields.ts
var PANEL_COMPONENT = "@webnetsi/shipping-carriers/payload/client#ShippingPanel";
var SELECT_COMPONENT = "@webnetsi/shipping-carriers/payload/client#SettingSelect";
var ADDRESS_COMPONENT = "@webnetsi/shipping-carriers/payload/client#AddressSearch";
var EMAIL_PREVIEW_COMPONENT = "@webnetsi/shipping-carriers/payload/client#EmailPreview";
function choiceField(args) {
  const values = args.options.map((o) => o.value);
  const list = (v) => args.multiple ? String(v ?? "").split(/[\s,;]+/).filter(Boolean) : [String(v)];
  return {
    name: args.name,
    type: "text",
    label: args.label,
    ...args.required ? { required: true } : {},
    ...args.index ? { index: true } : {},
    admin: {
      ...args.description ? { description: args.description } : {},
      ...args.width ? { width: args.width } : {},
      components: { Field: { path: SELECT_COMPONENT, clientProps: { options: args.options, multiple: Boolean(args.multiple), placeholder: args.placeholder } } }
    },
    validate: (v) => {
      if (v == null || v === "") return args.required ? "To polje je obvezno. / This field is required." : true;
      if (args.allowOther) return true;
      const bad = list(v).filter((x) => !values.includes(x));
      return bad.length ? `Dovoljene vrednosti / allowed values: ${values.join(", ")}` : true;
    }
  };
}
var addressSearchField = (name = "addressSearch", targets) => ({ name, type: "ui", admin: { components: { Field: { path: ADDRESS_COMPONENT, clientProps: { targets: targets ?? {} } } } } });
var CARRIER_SWITCHES_COMPONENT = "@webnetsi/shipping-carriers/payload/client#CarrierSwitches";
var carrierSwitchesField = (carriers, name = "carrierSwitches") => ({ name, type: "ui", admin: { components: { Field: { path: CARRIER_SWITCHES_COMPONENT, clientProps: { carriers } } } } });
var EMAIL_NOTICE_COMPONENT = "@webnetsi/shipping-carriers/payload/client#EmailTemplateNotice";
var emailNoticeField = (kind, name = "emailNotice") => ({ name, type: "ui", admin: { components: { Field: { path: EMAIL_NOTICE_COMPONENT, clientProps: { kind } } } } });
var emailPreviewField = (name = "emailPreview", group = "email") => ({ name, type: "ui", admin: { components: { Field: { path: EMAIL_PREVIEW_COMPONENT, clientProps: { group } } } } });
var COUNTRY_OPTIONS = [
  ["SI", "Slovenija", "Slovenia"],
  ["HR", "Hrva\u0161ka", "Croatia"],
  ["AT", "Avstrija", "Austria"],
  ["IT", "Italija", "Italy"],
  ["HU", "Mad\u017Earska", "Hungary"],
  ["DE", "Nem\u010Dija", "Germany"],
  ["RS", "Srbija", "Serbia"],
  ["BA", "Bosna in Hercegovina", "Bosnia and Herzegovina"],
  ["MK", "Severna Makedonija", "North Macedonia"],
  ["ME", "\u010Crna gora", "Montenegro"],
  ["BE", "Belgija", "Belgium"],
  ["BG", "Bolgarija", "Bulgaria"],
  ["CZ", "\u010Ce\u0161ka", "Czechia"],
  ["DK", "Danska", "Denmark"],
  ["EE", "Estonija", "Estonia"],
  ["FI", "Finska", "Finland"],
  ["FR", "Francija", "France"],
  ["GR", "Gr\u010Dija", "Greece"],
  ["IE", "Irska", "Ireland"],
  ["LV", "Latvija", "Latvia"],
  ["LT", "Litva", "Lithuania"],
  ["LU", "Luksemburg", "Luxembourg"],
  ["NL", "Nizozemska", "Netherlands"],
  ["PL", "Poljska", "Poland"],
  ["PT", "Portugalska", "Portugal"],
  ["RO", "Romunija", "Romania"],
  ["SK", "Slova\u0161ka", "Slovakia"],
  ["ES", "\u0160panija", "Spain"],
  ["SE", "\u0160vedska", "Sweden"],
  ["CH", "\u0160vica", "Switzerland"],
  ["GB", "Zdru\u017Eeno kraljestvo", "United Kingdom"]
].map(([value, sl, en]) => ({ value, label: { sl: `${sl} (${value})`, en: `${en} (${value})` } }));
COUNTRY_OPTIONS.push({ value: "*", label: { sl: "Vse ostale dr\u017Eave (*)", en: "Every other country (*)" } });
var dt = { date: { pickerAppearance: "dayAndTime" } };
var shippingGroupField = (name = "shipping") => ({
  name,
  type: "group",
  label: { sl: "Po\u0161iljka", en: "Shipment" },
  admin: { readOnly: true },
  fields: [
    {
      type: "row",
      fields: [
        { name: "carrier", type: "text", label: { sl: "Prevoznik", en: "Carrier" }, admin: { width: "25%" } },
        { name: "status", type: "text", label: { sl: "Stanje", en: "State" }, admin: { width: "25%" } },
        { name: "service", type: "text", label: { sl: "Storitev", en: "Service" }, admin: { width: "25%" } },
        { name: "test", type: "checkbox", label: { sl: "Testno okolje", en: "Test environment" }, admin: { width: "25%" } }
      ]
    },
    {
      type: "row",
      fields: [
        { name: "weightGrams", type: "number", label: { sl: "Masa paketa (g)", en: "Parcel weight (g)" }, admin: { width: "25%" } },
        { name: "parcels", type: "number", label: { sl: "\u0160t. paketov", en: "Parcels" }, admin: { width: "25%" } },
        { name: "codAmount", type: "number", label: { sl: "Odkupnina (\u20AC)", en: "COD (\u20AC)" }, admin: { width: "25%" } },
        { name: "declaredValue", type: "number", label: { sl: "Ozna\u010Dena vrednost (\u20AC)", en: "Declared value (\u20AC)" }, admin: { width: "25%" } }
      ]
    },
    {
      type: "row",
      fields: [
        { name: "options", type: "text", label: { sl: "Dodatne storitve", en: "Options" }, admin: { width: "50%" } },
        { name: "pickupPointId", type: "text", label: { sl: "Prevzemno mesto", en: "Pickup point" }, admin: { width: "50%" } }
      ]
    },
    {
      type: "row",
      fields: [
        { name: "ref", type: "text", label: { sl: "Oznaka pri prevozniku", en: "Carrier reference" }, admin: { width: "50%" } },
        { name: "trackingNumbers", type: "text", label: { sl: "\u0160tevilke paketov", en: "Parcel numbers" }, admin: { width: "50%" } }
      ]
    },
    {
      type: "row",
      fields: [
        { name: "submittedAt", type: "date", label: { sl: "Oddano", en: "Submitted" }, admin: { width: "33%", ...dt } },
        { name: "labelPrintedAt", type: "date", label: { sl: "Nalepka natisnjena", en: "Label printed" }, admin: { width: "33%", ...dt } },
        { name: "cancelledAt", type: "date", label: { sl: "Preklicano", en: "Cancelled" }, admin: { width: "34%", ...dt } }
      ]
    },
    {
      type: "row",
      fields: [
        { name: "processNumber", type: "text", label: { sl: "\u0160t. popisa", en: "Handover list no." }, admin: { width: "50%" } },
        { name: "cancelledNumber", type: "text", label: { sl: "Preklicana \u0161tevilka", en: "Cancelled number" }, admin: { width: "50%" } }
      ]
    },
    { name: "error", type: "textarea", label: { sl: "Napaka prevoznika", en: "Carrier error" } }
  ]
});
var trackingNumberField = (name = "trackingNumber") => ({ name, type: "text", label: { sl: "\u0160tevilka za sledenje", en: "Tracking number" } });
var trackingUrlField = (name = "trackingUrl") => ({ name, type: "text", label: { sl: "Povezava za sledenje", en: "Tracking link" } });
var trackingEmailSentAtField = (name = "trackingEmailSentAt") => ({
  name,
  type: "date",
  label: { sl: "Sledenje poslano kupcu", en: "Tracking emailed" },
  admin: { readOnly: true, ...dt }
});
var shippingFields = (names = {}, opts = {}) => [
  trackingNumberField(names.trackingNumber),
  trackingUrlField(names.trackingUrl),
  ...opts.sendTracking ? [trackingEmailSentAtField(names.trackingEmailSentAt)] : [],
  shippingGroupField(names.group)
];
var shippingPanelField = (name = "shippingPanel", options = {}) => ({
  name,
  type: "ui",
  admin: {
    components: {
      Field: options.className || options.styles === false ? { path: PANEL_COMPONENT, clientProps: { className: options.className, styles: options.styles !== false } } : PANEL_COMPONENT
    }
  }
});
function hasField(fields, name) {
  for (const f of fields) {
    if (f.name === name && f.type !== "tabs") return true;
    if ((f.type === "row" || f.type === "collapsible") && hasField(f.fields ?? [], name)) return true;
    if (f.type === "tabs") {
      for (const tab of f.tabs ?? []) {
        if (tab.name) {
          if (tab.name === name) return true;
        } else if (hasField(tab.fields ?? [], name)) return true;
      }
    }
  }
  return false;
}
function groupFieldType(fields, group, name) {
  const flat = (list) => list.flatMap((x) => x.type === "row" || x.type === "collapsible" ? flat(x.fields ?? []) : x.type === "tabs" ? (x.tabs ?? []).flatMap((t) => t.name ? [] : flat(t.fields ?? [])) : [x]);
  const g = flat(fields).find((f) => f.name === group && f.type === "group");
  return g ? flat(g.fields ?? []).find((f) => f.name === name)?.type : void 0;
}
function completeGroup(fields, name) {
  const flat = (list) => list.flatMap((x) => x.type === "row" || x.type === "collapsible" ? flat(x.fields ?? []) : [x]);
  const wanted = flat(shippingGroupField(name).fields);
  const walk = (list) => list.map((f) => {
    if (f.name === name && f.type === "group") {
      const have = new Set(flat(f.fields ?? []).map((x) => x.name));
      const missing = wanted.filter((w) => !have.has(w.name));
      return missing.length ? { ...f, fields: [...f.fields ?? [], ...missing] } : f;
    }
    if (f.type === "row" || f.type === "collapsible") return { ...f, fields: walk(f.fields ?? []) };
    if (f.type === "tabs") return { ...f, tabs: (f.tabs ?? []).map((t) => t.name ? t : { ...t, fields: walk(t.fields ?? []) }) };
    return f;
  });
  return walk(fields);
}

// src/payload/checkout.ts
var L = (sl, en) => ({ sl, en });
function ratesGroup(name, carrier) {
  const door = name === "door";
  return {
    type: "collapsible",
    label: door ? L("Cenik \u2014 dostava na dom", "Price list \u2014 home delivery") : L("Cenik \u2014 prevzem v paketomatu / na prevzemnem mestu", "Price list \u2014 parcel locker / parcel shop"),
    admin: { initCollapsed: true },
    fields: [
      {
        name,
        type: "group",
        label: false,
        fields: [
          {
            type: "row",
            fields: [
              { name: "enabled", type: "checkbox", defaultValue: false, label: L("Ponudi kupcem v ko\u0161arici", "Offer at checkout"), admin: { width: "40%" } },
              {
                name: "label",
                type: "text",
                label: L("Ime v ko\u0161arici (neobvezno)", "Name at checkout (optional)"),
                admin: { width: "60%", description: L(`Prazno = \xBB${door ? "Dostava na dom" : "Prevzem v paketomatu ali na prevzemnem mestu"} \u2014 ${carrier.name}\xAB v jeziku kupca.`, `Empty = the default name with \u201C${carrier.name}\u201D, in the customer\u2019s language.`) }
              }
            ]
          },
          {
            name: "zones",
            type: "array",
            label: L("Obmo\u010Dja in cene", "Zones and prices"),
            labels: { singular: L("Obmo\u010Dje", "Zone"), plural: L("Obmo\u010Dja", "Zones") },
            admin: { description: L("Vsako obmo\u010Dje je skupina dr\u017Eav z istim cenikom. Dr\u017Eava brez obmo\u010Dja nima te dostave.", "A zone is a group of countries with one price list. A country in no zone does not get this delivery.") },
            fields: [
              choiceField({
                name: "countries",
                label: L("Dr\u017Eave", "Countries"),
                required: true,
                multiple: true,
                allowOther: true,
                options: COUNTRY_OPTIONS,
                description: L("Izberite eno ali ve\u010D dr\u017Eav z istim cenikom. \xBBVse ostale dr\u017Eave\xAB zajame vse, ki niso v nobenem drugem obmo\u010Dju.", "Pick one or more countries that share this price list. \u201CEvery other country\u201D covers all that are in no other zone.")
              }),
              {
                name: "brackets",
                type: "array",
                label: L("Cene po te\u017Ei", "Prices by weight"),
                labels: { singular: L("Razred", "Bracket"), plural: L("Razredi", "Brackets") },
                admin: { description: L("Velja prvi razred, v katerega paket \u0161e sodi. Te\u017Ejega paketa od zadnjega razreda ta dostava ne sprejme.", "The first bracket the parcel fits into applies. A parcel heavier than the last bracket cannot use this delivery.") },
                fields: [
                  {
                    type: "row",
                    fields: [
                      { name: "upToKg", type: "number", required: true, min: 0, label: L("Do te\u017Ee (kg)", "Up to (kg)"), admin: { width: "50%", step: 0.1 } },
                      { name: "price", type: "number", required: true, min: 0, label: L("Cena (\u20AC)", "Price (\u20AC)"), admin: { width: "50%", step: 0.01 } }
                    ]
                  }
                ]
              },
              {
                type: "row",
                fields: [
                  { name: "freeOver", type: "number", min: 0, label: L("Brezpla\u010Dno nad zneskom (\u20AC)", "Free over (\u20AC)"), admin: { width: "50%", description: L("0 ali prazno = nikoli brezpla\u010Dno.", "0 or empty = never free.") } },
                  { name: "freeMaxKg", type: "number", min: 0, label: L("Brezpla\u010Dno le do te\u017Ee (kg)", "Free only up to (kg)"), admin: { width: "50%", description: L("0 ali prazno = brez omejitve.", "0 or empty = no limit.") } }
                ]
              }
            ]
          },
          {
            type: "row",
            fields: [
              ...carrier.capabilities.cod ? [
                { name: "cod", type: "checkbox", defaultValue: true, label: L("Dovoli pla\u010Dilo po povzetju", "Allow cash on delivery"), admin: { width: "25%" } },
                { name: "codFee", type: "number", min: 0, label: L("Dopla\u010Dilo za povzetje (\u20AC)", "COD surcharge (\u20AC)"), admin: { width: "25%", step: 0.01 } }
              ] : [],
              { name: "maxKg", type: "number", min: 0, label: L("Najve\u010Dja te\u017Ea (kg)", "Maximum weight (kg)"), admin: { width: "20%", description: L("Prazno = po ceniku.", "Empty = by the price list.") } },
              { name: "daysFrom", type: "number", min: 0, label: L("Rok dostave od (dni)", "Delivery from (days)"), admin: { width: "15%" } },
              { name: "daysTo", type: "number", min: 0, label: L("do (dni)", "to (days)"), admin: { width: "15%" } }
            ]
          }
        ]
      }
    ]
  };
}
var ratesFields = (carrier) => [ratesGroup("door", carrier), ...carrier.capabilities.pickupDelivery ? [ratesGroup("pickup", carrier)] : []];
var deliveryField = (name = "delivery") => ({
  name,
  type: "group",
  label: L("Izbrana dostava", "Chosen delivery"),
  admin: { readOnly: true },
  fields: [
    {
      type: "row",
      fields: [
        { name: "optionId", type: "text", label: L("Na\u010Din", "Option"), admin: { width: "25%" } },
        { name: "carrier", type: "text", label: L("Prevoznik", "Carrier"), admin: { width: "25%" } },
        { name: "type", type: "text", label: L("Vrsta", "Type"), admin: { width: "25%" } },
        { name: "label", type: "text", label: L("Ime", "Name"), admin: { width: "25%" } }
      ]
    },
    {
      type: "row",
      fields: [
        { name: "price", type: "number", label: L("Cena dostave (\u20AC)", "Delivery price (\u20AC)"), admin: { width: "25%" } },
        { name: "codFee", type: "number", label: L("Dopla\u010Dilo za povzetje (\u20AC)", "COD surcharge (\u20AC)"), admin: { width: "25%" } },
        { name: "pickupPointId", type: "text", label: L("Oznaka prevzemnega mesta", "Pickup point code"), admin: { width: "25%" } },
        { name: "pickupPointType", type: "text", label: L("Vrsta prevzemnega mesta", "Pickup point type"), admin: { width: "25%" } }
      ]
    },
    {
      type: "row",
      fields: [
        { name: "pickupPointName", type: "text", label: L("Prevzemno mesto", "Pickup point"), admin: { width: "50%" } },
        { name: "pickupPointAddress", type: "text", label: L("Naslov prevzemnega mesta", "Pickup point address"), admin: { width: "50%" } }
      ]
    }
  ]
});
function pickupPointsCollection(o, access) {
  return {
    slug: o.checkout.pointsSlug,
    labels: { singular: L("Prevzemno mesto", "Pickup point"), plural: L("Prevzemna mesta", "Pickup points") },
    admin: { useAsTitle: "name", defaultColumns: ["name", "carrier", "code", "postalCode", "city", "active"], ...o.settings?.group ? { group: o.settings.group } : {} },
    // The storefront reads through the plugin's endpoint, not through the collection's API.
    access: { read: access, create: access, update: access, delete: access },
    fields: [
      {
        type: "row",
        fields: [
          choiceField({ name: "carrier", label: L("Prevoznik", "Carrier"), required: true, index: true, width: "25%", options: o.carriers.map((c) => ({ label: c.name, value: c.id })) }),
          { name: "code", type: "text", required: true, index: true, label: L("Oznaka pri prevozniku", "Carrier code"), admin: { width: "25%" } },
          choiceField({ name: "type", label: L("Vrsta", "Type"), width: "25%", allowOther: true, options: [{ value: "locker", label: L("Paketomat", "Parcel locker") }, { value: "parcelshop", label: L("Prevzemno mesto", "Parcel shop") }] }),
          { name: "active", type: "checkbox", defaultValue: true, index: true, label: L("Aktivno", "Active"), admin: { width: "25%" } }
        ]
      },
      { name: "name", type: "text", required: true, label: L("Ime", "Name") },
      {
        type: "row",
        fields: [
          { name: "street", type: "text", label: L("Naslov", "Street"), admin: { width: "40%" } },
          { name: "postalCode", type: "text", index: true, label: L("Po\u0161tna \u0161tevilka", "Postal code"), admin: { width: "20%" } },
          { name: "city", type: "text", label: L("Kraj", "City"), admin: { width: "25%" } },
          { name: "country", type: "text", defaultValue: "SI", label: L("Dr\u017Eava", "Country"), admin: { width: "15%" } }
        ]
      },
      {
        type: "row",
        fields: [
          { name: "lat", type: "number", label: L("Zemljepisna \u0161irina", "Latitude"), admin: { width: "25%", step: 1e-6 } },
          { name: "lng", type: "number", label: L("Zemljepisna dol\u017Eina", "Longitude"), admin: { width: "25%", step: 1e-6 } },
          { name: "cod", type: "checkbox", defaultValue: true, label: L("Pla\u010Dilo po povzetju", "Cash on delivery"), admin: { width: "25%" } },
          { name: "syncedAt", type: "date", label: L("Osve\u017Eeno", "Synced"), admin: { width: "25%", readOnly: true } }
        ]
      }
    ]
  };
}
var POINTS_TTL = 10 * 6e4;
var GEOCODE_TTL = 24 * 60 * 6e4;
var GEOCODE_MAX = 2e3;
var toPoint = (d) => ({
  id: String(d.code),
  name: String(d.name ?? ""),
  type: d.type || void 0,
  street: d.street || void 0,
  postalCode: d.postalCode || void 0,
  city: d.city || void 0,
  country: d.country || void 0,
  lat: typeof d.lat === "number" ? d.lat : void 0,
  lng: typeof d.lng === "number" ? d.lng : void 0,
  cod: d.cod !== false
});
function createCheckout(o, payload) {
  if (!o.checkout) throw new Error("@webnetsi/shipping-carriers: checkout is switched off (checkout: false).");
  const ck = o.checkout;
  const pointsCache = /* @__PURE__ */ new Map();
  const geoCache = /* @__PURE__ */ new Map();
  const fakeReq = (req) => req ?? { payload, context: {} };
  const rated = async (req) => {
    const saved = await loadSettings(o, req);
    const carriers = await resolveCarriers(o, req, saved);
    const out = [];
    for (const rc of carriers) {
      if (!rc.client) continue;
      const screen = normaliseRates(saved?.[rc.carrier.id]);
      const code = await ck.rates?.({ req, carrier: rc.carrier }) ?? null;
      out.push({ carrier: rc.carrier, rates: code ? { ...screen, ...Object.fromEntries(Object.entries(code).filter(([, v]) => v)) } : screen });
    }
    return out;
  };
  const storedPoints = async (carrierId) => {
    const hit = pointsCache.get(carrierId);
    if (hit && Date.now() - hit.at < POINTS_TTL) return hit.points;
    const r = await payload.find({
      collection: ck.pointsSlug,
      where: { and: [{ carrier: { equals: carrierId } }, { active: { equals: true } }] },
      limit: 2e4,
      pagination: false,
      depth: 0,
      overrideAccess: true
    });
    const points2 = r.docs.map(toPoint);
    pointsCache.set(carrierId, { at: Date.now(), points: points2 });
    return points2;
  };
  const geocode = async (query, country = "SI") => {
    const q = String(query ?? "").trim().slice(0, 120);
    const c = String(country || "SI").toUpperCase();
    if (q.length < 2 || ck.geocode === false) return { results: [] };
    const key = `${c}|${q.toLowerCase()}`;
    const hit = geoCache.get(key);
    const gurs = !ck.geocode && c === "SI";
    const attribution = gurs ? GURS_ATTRIBUTION : void 0;
    if (hit && Date.now() - hit.at < GEOCODE_TTL) return { results: hit.results, attribution };
    let results = [];
    if (ck.geocode) results = await ck.geocode({ query: q, country: c });
    else if (gurs) results = await geocodeGurs(q);
    if (geoCache.size >= GEOCODE_MAX) geoCache.delete(geoCache.keys().next().value);
    geoCache.set(key, { at: Date.now(), results });
    return { results, attribution };
  };
  const points = async (q) => {
    const carrierId = String(q.carrier ?? "");
    if (!o.carriers.some((c) => c.id === carrierId)) return { points: [] };
    const limit = Math.min(Math.max(Math.trunc(Number(q.limit) || 20), 1), 100);
    let all = await storedPoints(carrierId);
    if (q.country) all = all.filter((p) => !p.country || p.country.toUpperCase() === String(q.country).toUpperCase());
    if (q.payOnDelivery) all = all.filter((p) => p.cod !== false);
    const lat = Number(q.lat);
    const lng = Number(q.lng);
    if (q.lat != null && q.lng != null && Number.isFinite(lat) && Number.isFinite(lng)) return { points: nearestPoints(all, { lat, lng }, limit), origin: { lat, lng } };
    const text2 = String(q.q ?? "").trim();
    if (!text2) return { points: [] };
    try {
      const g = await geocode(text2, q.country ?? "SI");
      const hit = g.results[0];
      if (hit) return { points: nearestPoints(all, hit, limit), origin: { lat: hit.lat, lng: hit.lng, label: hit.label }, attribution: g.attribution };
    } catch {
    }
    return { points: searchPoints(all, text2, limit), origin: null };
  };
  const upsert = async (carrierId, list, replace) => {
    if (!o.carriers.some((c) => c.id === carrierId)) throw new ShippingError(`Neznan prevoznik \xBB${carrierId}\xAB.`);
    const clean = /* @__PURE__ */ new Map();
    for (const p of list ?? []) {
      const id = String(p?.id ?? "").trim();
      if (id && String(p.name ?? "").trim()) clean.set(id, { ...p, id });
    }
    if (replace && !clean.size) throw new ShippingError("Seznam prevzemnih mest je prazen \u2014 obstoje\u010Da mesta ostanejo nespremenjena.");
    const existing = await payload.find({ collection: ck.pointsSlug, where: { carrier: { equals: carrierId } }, limit: 5e4, pagination: false, depth: 0, overrideAccess: true });
    const byCode = new Map(existing.docs.map((d) => [String(d.code), d]));
    const now = (/* @__PURE__ */ new Date()).toISOString();
    let created = 0;
    let updated = 0;
    let deactivated = 0;
    for (const p of clean.values()) {
      const data = {
        carrier: carrierId,
        code: p.id,
        name: String(p.name).trim(),
        type: p.type ?? null,
        street: p.street ?? null,
        postalCode: p.postalCode ?? null,
        city: p.city ?? null,
        country: (p.country || "SI").toUpperCase(),
        lat: Number.isFinite(Number(p.lat)) && p.lat != null ? Number(p.lat) : null,
        lng: Number.isFinite(Number(p.lng)) && p.lng != null ? Number(p.lng) : null,
        cod: p.cod !== false,
        active: true,
        syncedAt: now
      };
      const old = byCode.get(p.id);
      if (!old) {
        await payload.create({ collection: ck.pointsSlug, data, overrideAccess: true });
        created++;
      } else {
        const same = ["name", "type", "street", "postalCode", "city", "country", "lat", "lng"].every((k) => (old[k] ?? null) === (data[k] ?? null)) && old.cod !== false === data.cod && old.active === true;
        if (!same) {
          await payload.update({ collection: ck.pointsSlug, id: old.id, data, overrideAccess: true });
          updated++;
        }
      }
    }
    if (replace) {
      for (const [code, d] of byCode) {
        if (!clean.has(code) && d.active !== false) {
          await payload.update({ collection: ck.pointsSlug, id: d.id, data: { active: false }, overrideAccess: true });
          deactivated++;
        }
      }
    }
    pointsCache.delete(carrierId);
    return { created, updated, deactivated, total: clean.size };
  };
  return {
    options: async (cart, opts = {}) => quoteOptions({ cart, carriers: await rated(fakeReq(opts.req)), locale: opts.locale }),
    verify: async (sel, opts = {}) => {
      const option = verifySelection({ ...sel, carriers: await rated(fakeReq(opts.req)) });
      let point = null;
      if (option.needsPickupPoint) {
        const en = (sel.locale ?? "sl") !== "sl";
        const id = String(sel.pickupPointId).trim();
        const list = await storedPoints(option.carrier);
        point = list.find((p) => p.id === id) ?? null;
        if (list.length && !point) throw new ShippingValidationError([en ? "The chosen pickup point is no longer available. Please choose another." : "Izbrano prevzemno mesto ni ve\u010D na voljo. Izberite drugega."]);
        if (point && sel.cart.payOnDelivery && point.cod === false) throw new ShippingValidationError([en ? "This pickup point does not accept cash on delivery." : "To prevzemno mesto ne omogo\u010Da pla\u010Dila po povzetju."]);
      }
      return {
        option,
        point,
        delivery: {
          optionId: option.id,
          carrier: option.carrier,
          type: option.type,
          label: option.label,
          price: option.price,
          codFee: sel.cart.payOnDelivery ? option.codFee : 0,
          pickupPointId: option.needsPickupPoint ? String(sel.pickupPointId).trim() : null,
          pickupPointType: point?.type ?? null,
          pickupPointName: point?.name ?? null,
          pickupPointAddress: point ? [point.street, [point.postalCode, point.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : null
        }
      };
    },
    points,
    geocode,
    sync: async (carrierId, opts = {}) => {
      const req = fakeReq(opts.req);
      const rc = (await resolveCarriers(o, req, await loadSettings(o, req))).find((c) => c.carrier.id === carrierId);
      if (!rc?.client) throw new ShippingError(`Prevoznik \xBB${carrierId}\xAB ni nastavljen.`);
      if (!rc.client.pickupPoints) throw new ShippingError(`${rc.carrier.name} seznama prevzemnih mest ne ponuja prek vmesnika. Uvozite seznam, ki ga dobite od prevoznika.`);
      return upsert(carrierId, await rc.client.pickupPoints(), true);
    },
    importPoints: (carrierId, list, opts = {}) => upsert(carrierId, list, opts.replace === true)
  };
}
var CUSTOM_KEY = "shippingCarriers";
var instances = /* @__PURE__ */ new WeakMap();
function shippingCheckout(payload) {
  const hit = instances.get(payload);
  if (hit) return hit;
  const o = payload.config?.custom?.[CUSTOM_KEY];
  if (!o) throw new Error("@webnetsi/shipping-carriers: shippingPlugin is not in this Payload config.");
  const made = createCheckout(o, payload);
  instances.set(payload, made);
  return made;
}
function addressSearchEndpoint(staff) {
  const cache = /* @__PURE__ */ new Map();
  return {
    path: "/shipping/address-search",
    method: "get",
    handler: async (req) => {
      if (!req.user || !await staff({ req })) return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { "Content-Type": "application/json" } });
      const q = (new URL(req.url ?? "http://x").searchParams.get("q") ?? "").trim().slice(0, 120);
      const send = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
      if (q.length < 3) return send({ results: [] });
      const key = q.toLowerCase();
      const hit = cache.get(key);
      if (hit && Date.now() - hit.at < GEOCODE_TTL) return send({ results: hit.results, attribution: GURS_ATTRIBUTION });
      try {
        const results = await geocodeGurs(q, { limit: 8, suggest: true });
        if (cache.size >= 500) cache.delete(cache.keys().next().value);
        cache.set(key, { at: Date.now(), results });
        return send({ results, attribution: GURS_ATTRIBUTION });
      } catch (err) {
        return send({ error: err.message, results: [] }, 502);
      }
    }
  };
}
var json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
var ipOf = (req) => {
  const h = req.headers;
  return (h?.get?.("x-forwarded-for")?.split(",")[0] || h?.get?.("x-real-ip") || "unknown").trim();
};
function createLimiter(perMinute) {
  const hits = /* @__PURE__ */ new Map();
  return (key) => {
    if (!(perMinute > 0)) return true;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || now - h.start >= 6e4) {
      if (hits.size > 5e3) hits.clear();
      hits.set(key, { start: now, n: 1 });
      return true;
    }
    h.n++;
    return h.n <= perMinute;
  };
}
var localeIn = (v) => typeof v === "string" && /^[a-z]{2}$/i.test(v) ? v.toLowerCase() : "sl";
var numIn = (v, max) => Math.min(Math.max(Number(v) || 0, 0), max);
function checkoutEndpoints(o, staff) {
  const allow = createLimiter(o.checkout.rateLimit);
  const limited = (req) => allow(ipOf(req)) ? null : json({ error: "Too many requests." }, 429, { "Retry-After": "60" });
  const body = async (req) => {
    try {
      return await req.json?.() ?? {};
    } catch {
      return {};
    }
  };
  const failure = (err) => {
    if (err instanceof ShippingValidationError) return json({ error: err.message, problems: err.problems }, 400);
    if (err instanceof ShippingError) return json({ error: err.message }, 502);
    return json({ error: "Napaka pri izra\u010Dunu dostave." }, 500);
  };
  const publicEndpoints = [
    {
      path: "/shipping/options",
      method: "post",
      handler: async (req) => {
        const stop = limited(req);
        if (stop) return stop;
        const b = await body(req);
        const cart = {
          country: String(b.country || "SI").slice(0, 2).toUpperCase(),
          weightGrams: numIn(b.weightGrams, 1e7),
          value: numIn(b.value, 1e8),
          payOnDelivery: b.payOnDelivery === true,
          bulky: b.bulky === true
        };
        try {
          return json({ options: await shippingCheckout(req.payload).options(cart, { locale: localeIn(b.locale), req }) });
        } catch (err) {
          return failure(err);
        }
      }
    },
    {
      path: "/shipping/pickup-points",
      method: "get",
      handler: async (req) => {
        const stop = limited(req);
        if (stop) return stop;
        const p = new URL(req.url ?? "http://x").searchParams;
        try {
          return json(
            await shippingCheckout(req.payload).points({
              carrier: p.get("carrier") ?? "",
              lat: p.has("lat") ? Number(p.get("lat")) : void 0,
              lng: p.has("lng") ? Number(p.get("lng")) : void 0,
              q: (p.get("q") ?? "").slice(0, 120),
              country: (p.get("country") ?? "").slice(0, 2) || void 0,
              limit: Number(p.get("limit")) || void 0,
              payOnDelivery: p.get("cod") === "1"
            })
          );
        } catch (err) {
          return failure(err);
        }
      }
    },
    {
      path: "/shipping/geocode",
      method: "get",
      handler: async (req) => {
        const stop = limited(req);
        if (stop) return stop;
        const p = new URL(req.url ?? "http://x").searchParams;
        try {
          return json(await shippingCheckout(req.payload).geocode(p.get("q") ?? "", p.get("country") ?? "SI"));
        } catch (err) {
          return failure(err);
        }
      }
    }
  ];
  const staffEndpoints = [
    {
      path: "/shipping/pickup-points/sync",
      method: "post",
      handler: async (req) => {
        if (!req.user || !await staff({ req })) return json({ error: "Forbidden" }, 403);
        const b = await body(req);
        try {
          return json({ ok: true, ...await shippingCheckout(req.payload).sync(String(b.carrier ?? ""), { req }) });
        } catch (err) {
          return failure(err);
        }
      }
    },
    {
      path: "/shipping/pickup-points/import",
      method: "post",
      handler: async (req) => {
        if (!req.user || !await staff({ req })) return json({ error: "Forbidden" }, 403);
        const b = await body(req);
        if (!Array.isArray(b.points)) return json({ error: "Body: { carrier, points: [{ id, name, street, postalCode, city, country, lat, lng, type, cod }], replace? }" }, 400);
        try {
          return json({ ok: true, ...await shippingCheckout(req.payload).importPoints(String(b.carrier ?? ""), b.points, { replace: b.replace === true }) });
        } catch (err) {
          return failure(err);
        }
      }
    }
  ];
  return [...o.checkout.endpoints ? publicEndpoints : [], ...staffEndpoints];
}

// src/payload/settings.ts
function settingToField(f, slug, group) {
  const description = (l) => [
    f.help?.[l],
    f.type === "secret" ? l === "sl" ? "Shranjeno \u0161ifrirano in se ne prika\u017Ee ve\u010D. Za zamenjavo vpi\u0161ite novo vrednost; za odstranitev polje izpraznite." : "Stored encrypted and never shown again. Type a new value to replace it; empty the field to remove it." : "",
    f.env ? `${l === "sl" ? "Prazno = spremenljivka okolja" : "Empty = environment variable"} ${f.env}${f.default !== void 0 && f.default !== "" ? ` (${l === "sl" ? "privzeto" : "default"} ${f.default})` : ""}` : ""
  ].filter(Boolean).join(" \u2014 ");
  const admin = { description: { sl: description("sl"), en: description("en") } };
  if (f.type === "addressSearch") return addressSearchField(f.name, f.targets);
  if (f.options?.length) {
    const def = f.options.find((o) => o.value === String(f.default ?? ""));
    return choiceField({ name: f.name, label: f.label, options: f.options, description: admin.description, placeholder: def ? { sl: `Privzeto: ${def.label}`, en: `Default: ${def.label}` } : void 0 });
  }
  if (f.type === "number") return { name: f.name, type: "number", label: f.label, admin };
  if (f.type === "checkbox") return { name: f.name, type: "checkbox", label: f.label, admin };
  return {
    name: f.name,
    type: "text",
    label: f.label,
    admin: { ...admin, ...f.type === "secret" ? { autoComplete: "off" } : {} },
    ...f.type === "secret" ? { hooks: secretHooks(slug, group, f.name) } : {}
  };
}
var text = (name, sl, en, descSl, descEn) => ({
  name,
  type: "text",
  label: { sl, en },
  ...descSl ? { admin: { description: { sl: descSl, en: descEn ?? descSl } } } : {}
});
var enabledByDefault = (o, id) => {
  const list = o.settings?.enabledByDefault;
  return Array.isArray(list) ? list.includes(id) : true;
};
function settingsGlobal(o, access) {
  const ids = o.carriers.map((c) => c.id);
  return {
    slug: o.settings.slug,
    label: { sl: "Nastavitve dostave", en: "Shipping settings" },
    admin: { ...o.settings.group ? { group: o.settings.group } : {} },
    access: { read: access, update: access },
    fields: [
      // One place to switch carriers on and off, above the tabs. The tab of a carrier that is off is
      // only hidden from view (not through a Payload condition, which would drop its fields from the form).
      carrierSwitchesField(o.carriers.map((c, i) => ({ id: c.id, name: c.name, on: enabledByDefault(o, c.id), tab: i + 2 }))),
      {
        type: "tabs",
        tabs: [
          {
            name: "general",
            label: { sl: "Splo\u0161no", en: "General" },
            fields: [
              choiceField({
                name: "defaultCarrier",
                label: { sl: "Privzeti prevoznik", en: "Default carrier" },
                options: o.carriers.map((c) => ({ label: c.name, value: c.id })),
                description: { sl: "Izbran je vnaprej, ko odprete naro\u010Dilo. Prazno = prvi nastavljeni.", en: "Preselected when you open an order. Empty = the first configured one." },
                placeholder: { sl: "Prvi nastavljeni prevoznik", en: "The first configured carrier" }
              }),
              {
                type: "row",
                fields: [
                  choiceField({
                    name: "labelFormat",
                    label: { sl: "Format nalepke", en: "Label format" },
                    width: "50%",
                    options: [
                      { value: "a5", label: { sl: "A5 \u2014 nalepke na pol lista A4", en: "A5 \u2014 half-A4 stickers" } },
                      { value: "a6", label: { sl: "A6 \u2014 termalni tiskalnik", en: "A6 \u2014 thermal printer" } },
                      { value: "a4", label: { sl: "A4 \u2014 \u0161tiri nalepke na list", en: "A4 \u2014 four labels per sheet" } }
                    ],
                    placeholder: { sl: "Privzeto: A5", en: "Default: A5" }
                  }),
                  { name: "labelMarginMm", type: "number", label: { sl: "Rob okoli nalepke (mm)", en: "Margin around the label (mm)" }, admin: { width: "50%", description: { sl: "Privzeto 3.", en: "Default 3." } } }
                ]
              },
              {
                name: "sender",
                type: "group",
                label: { sl: "Naslov po\u0161iljatelja (za naro\u010Dilo prevzema)", en: "Sender address (for pickup orders)" },
                fields: [
                  { type: "row", fields: [text("name", "Naziv", "Name"), text("contact", "Kontaktna oseba", "Contact person")] },
                  addressSearchField(),
                  { type: "row", fields: [text("street", "Ulica in hi\u0161na \u0161tevilka", "Street and number"), text("postalCode", "Po\u0161tna \u0161tevilka", "Postal code"), text("city", "Kraj", "City")] },
                  text("phone", "Telefon", "Phone")
                ]
              }
            ]
          },
          ...o.carriers.map((c) => ({
            name: c.id,
            label: c.name,
            fields: [
              { name: "enabled", type: "checkbox", defaultValue: enabledByDefault(o, c.id), label: { sl: `Uporabljaj ${c.name}`, en: `Use ${c.name}` } },
              ...c.settings.map((f) => settingToField(f, o.settings.slug, c.id)),
              ...o.checkout ? ratesFields(c) : []
            ]
          })),
          {
            name: "email",
            label: { sl: "E-po\u0161ta", en: "E-mail" },
            description: { sl: "Videz e-po\u0161te s \u0161tevilko za sledenje. Prazna polja uporabijo vrednosti iz kode. Po\u0161ilja se prek po\u0161tnega stre\u017Enika (SMTP), ki je nastavljen za vso po\u0161to spletne strani \u2013 tukaj ga ni treba vpisovati.", en: "Look of the tracking e-mail. Empty fields use the values from code. It is sent through the mail server (SMTP) set up for all of the site\u2019s mail; nothing needs entering here." },
            fields: [
              // Say so up front when the project's code, not this tab, decides how the e-mail looks.
              ...o.sendTracking ? [emailNoticeField("sending")] : o.email?.render ? [emailNoticeField("template")] : [],
              {
                type: "row",
                fields: [
                  text("brandName", "Ime trgovine", "Shop name", "Izpi\u0161e se v glavi (\u010De ni logotipa) in v nogi e-po\u0161te.", "Shown in the header (when there is no logo) and in the footer."),
                  text("siteUrl", "Naslov trgovine (URL)", "Shop URL", "Klik na logotip odpre to stran, npr. https://www.trgovina.si.", "A click on the logo opens this page, e.g. https://www.shop.com.")
                ]
              },
              {
                type: "row",
                fields: [
                  text("logoUrl", "Logotip (URL)", "Logo (URL)", "Polni naslov slike PNG ali JPG (ne SVG \u2013 po\u0161tni programi ga ne prika\u017Eejo). Prazno = ime trgovine kot besedilo.", "Absolute URL of a PNG or JPG (not SVG: mail apps do not show it). Empty = the shop name as text."),
                  { name: "logoWidth", type: "number", label: { sl: "\u0160irina logotipa (px)", en: "Logo width (px)" }, admin: { description: { sl: "Od 40 do 480. Privzeto 160.", en: "40 to 480. Default 160." } } }
                ]
              },
              {
                type: "row",
                fields: [
                  text("supportEmail", "E-po\u0161ta za vpra\u0161anja", "Support e-mail", "Izpi\u0161e se v stavku \xBBVpra\u0161anja? \u2026 pi\u0161ite na \u2026\xAB. Prazno = stavka ni.", 'Shown in the line "Questions? \u2026 write to \u2026". Empty = no such line.'),
                  text("fontFamily", "Pisava (CSS)", "Font (CSS)", "Npr. Arial, Helvetica, sans-serif. Prazno = sistemska pisava naprave. Spletne pisave v e-po\u0161ti ve\u010Dinoma ne delujejo.", "E.g. Arial, Helvetica, sans-serif. Empty = the device\u2019s system font. Web fonts mostly do not work in e-mail.")
                ]
              },
              {
                type: "row",
                fields: [
                  text("primaryColor", "Glavna barva", "Primary colour", "Gumb, zna\u010Dka in \u0161tevilka za sledenje. Barve vpi\u0161ite kot #rrggbb, npr. #e30613.", "Button, badge and tracking number. Enter colours as #rrggbb, e.g. #e30613."),
                  text("onPrimaryColor", "Besedilo na glavni barvi", "Text on primary", "Napis na gumbu in zna\u010Dki. Privzeto belo.", "Text on the button and badge. Default white."),
                  text("headerColor", "Ozadje glave", "Header background", "Pas z logotipom na vrhu. Privzeto kot kartica.", "The strip with the logo at the top. Default: same as the card."),
                  text("onHeaderColor", "Besedilo v glavi", "Header text", "Barva imena trgovine, kadar ni logotipa.", "Colour of the shop name when there is no logo.")
                ]
              },
              {
                type: "row",
                fields: [
                  text("textColor", "Barva besedila", "Text colour", "Naslov in glavno besedilo.", "Heading and body text."),
                  text("mutedColor", "Barva oznak", "Muted colour", "Manj\u0161i napisi (\xBBNaro\u010Dilo\xAB, \xBBPrevoznik\xAB) in noga.", 'Small labels ("Order", "Carrier") and the footer.'),
                  text("backgroundColor", "Ozadje strani", "Page background", "Povr\u0161ina okoli kartice.", "The area around the card."),
                  text("cardColor", "Ozadje kartice", "Card background", "Bel okvir z vsebino.", "The box that holds the content."),
                  text("borderColor", "Barva \u010Drt", "Border colour", "Robovi kartice in \u010Drte med vrsticami.", "Card edges and the lines between rows.")
                ]
              },
              { name: "radius", type: "number", label: { sl: "Zaobljenost vogalov (px)", en: "Corner radius (px)" }, admin: { description: { sl: "Kartica in gumb. 0 = ostri vogali. Privzeto 8.", en: "Card and button. 0 = square corners. Default 8." } } },
              { name: "footer", type: "textarea", label: { sl: "Noga (vsaka vrstica posebej)", en: "Footer (one line each)" }, admin: { description: { sl: "Pod imenom trgovine na dnu e-po\u0161te, npr. naziv podjetja, naslov, telefon.", en: "Under the shop name at the bottom of the e-mail, e.g. company name, address, phone." } } },
              {
                type: "row",
                fields: [
                  text("from", "Po\u0161iljatelj (From)", "From", "Npr. Trgovina <info@trgovina.si>. Prazno = po\u0161iljatelj, nastavljen za vso po\u0161to spletne strani. Naslov mora biti dovoljen na po\u0161tnem stre\u017Eniku, sicer po\u0161ta kon\u010Da med vsiljeno.", "E.g. Shop <info@shop.com>. Empty = the sender set for all of the site\u2019s mail. The address must be allowed on the mail server, or the mail lands in spam."),
                  text("replyTo", "Odgovor na (Reply-To)", "Reply-To", "Kam gre odgovor kupca. Prazno = privzeta nastavitev spletne strani.", "Where a customer\u2019s reply goes. Empty = the site\u2019s default."),
                  text("bcc", "Skrita kopija (Bcc)", "Bcc", "Naslov, ki dobi kopijo vsake e-po\u0161te s sledenjem. Prazno = brez kopije.", "An address that gets a copy of every tracking e-mail. Empty = no copy.")
                ]
              },
              // A shop that sends the e-mail itself (sendTracking) has nothing here to preview.
              ...o.sendTracking ? [] : [emailPreviewField()]
            ]
          }
        ]
      }
    ]
  };
}
async function loadSettings(o, req) {
  if (!o.settings) return {};
  try {
    return await req.payload.findGlobal({ slug: o.settings.slug, depth: 0, overrideAccess: true, context: { [RAW_CONTEXT]: true } }) ?? {};
  } catch {
    return {};
  }
}
function decryptScreen(carrier, screen, req) {
  const values = { ...screen };
  let problem;
  for (const f of carrier.settings) {
    if (f.type !== "secret") continue;
    const v = values[f.name];
    if (v === SECRET_MASK) delete values[f.name];
    else if (isEncrypted(v)) {
      try {
        values[f.name] = decryptSecret(v, encryptionSecret(req.payload));
      } catch {
        delete values[f.name];
        problem = `${carrier.name}: ${f.label.sl} \u2014 shranjene vrednosti ni mogo\u010De od\u0161ifrirati (\u0161ifrirni klju\u010D se je spremenil). Vpi\u0161ite jo znova v Nastavitve dostave.`;
      }
    }
  }
  return { values, problem };
}
async function resolveCarriers(o, req, saved) {
  const out = [];
  for (const carrier of o.carriers) {
    const screen = saved?.[carrier.id] ?? {};
    const { values, problem } = decryptScreen(carrier, screen, req);
    const { enabled: enabledFlag, ...fromScreen } = values;
    let settings = mergeSettings(settingsFromEnv(carrier), fromScreen);
    settings = mergeSettings(settings, await o.carrierSettings?.({ req, carrier }));
    const enabled = (enabledFlag ?? enabledByDefault(o, carrier.id)) !== false;
    const configured = carrier.isConfigured(settings);
    let client = null;
    if (enabled && configured) {
      try {
        client = carrier.connect(settings);
      } catch {
        client = null;
      }
    }
    out.push({ carrier, settings, enabled, configured: configured && client !== null, client, ...problem ? { problem } : {} });
  }
  return out;
}
var generalSettings = (saved) => {
  const g = saved?.general ?? {};
  const margin = Number(g.labelMarginMm);
  const s = g.sender ?? {};
  return {
    defaultCarrier: g.defaultCarrier || void 0,
    labelFormat: labelFormat(g.labelFormat, labelFormat(process.env.SHIPPING_LABEL_FORMAT, "a5")),
    labelMarginMm: g.labelMarginMm == null || Number.isNaN(margin) ? 3 : margin,
    sender: s.name && s.street && s.postalCode && s.city ? s : null
  };
};
function brandFromSettings(saved, base) {
  const e = saved?.email ?? {};
  const pick = (v) => v === null || v === void 0 || v === "" ? void 0 : v;
  const colors = {
    ...base?.colors ?? {},
    ...Object.fromEntries(
      Object.entries({
        primary: pick(e.primaryColor),
        onPrimary: pick(e.onPrimaryColor),
        header: pick(e.headerColor),
        onHeader: pick(e.onHeaderColor),
        text: pick(e.textColor),
        muted: pick(e.mutedColor),
        background: pick(e.backgroundColor),
        card: pick(e.cardColor),
        border: pick(e.borderColor)
      }).filter(([, v]) => v !== void 0)
    )
  };
  return {
    ...base ?? { name: "" },
    name: pick(e.brandName) ?? base?.name ?? "",
    logoUrl: pick(e.logoUrl) ?? base?.logoUrl,
    logoWidth: pick(e.logoWidth) ?? base?.logoWidth,
    url: pick(e.siteUrl) ?? base?.url,
    supportEmail: pick(e.supportEmail) ?? base?.supportEmail,
    fontFamily: pick(e.fontFamily) ?? base?.fontFamily,
    radius: pick(e.radius) ?? base?.radius,
    footer: pick(e.footer) ?? base?.footer,
    colors
  };
}
var mailHeaders = (saved, opts) => {
  const e = saved?.email ?? {};
  const from = e.from || opts?.from;
  const replyTo = e.replyTo || opts?.replyTo;
  const bcc = e.bcc || opts?.bcc;
  return { ...from ? { from } : {}, ...replyTo ? { replyTo } : {}, ...bcc ? { bcc } : {} };
};

// src/payload/endpoints.ts
var json2 = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
var fail = (message, status = 400) => json2({ error: message }, status);
var pdf = (buf, name) => new Response(new Uint8Array(buf), {
  headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "no-store" }
});
async function readBody(req) {
  try {
    return await req.json?.() ?? {};
  } catch {
    return {};
  }
}
var idOf = (req) => req.routeParams?.id;
var param = (req, name) => new URL(req.url || "http://x").searchParams.get(name);
async function collectionAllows(collection, req, id) {
  if (!req.user) return false;
  const update = req.payload.collections?.[collection]?.config?.access?.update;
  if (typeof update !== "function") return true;
  const result = await update({ req, id });
  if (result === true) return true;
  if (!result || typeof result !== "object" || id == null) return false;
  const found = await req.payload.find({
    collection,
    where: { and: [{ id: { equals: id } }, result] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req
  });
  return found.docs.length > 0;
}
var stored = (g) => {
  const s = g ?? {};
  const numbers = String(s.trackingNumbers ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return {
    raw: s,
    carrier: s.carrier || (s.guid ? "posta" : ""),
    ref: String(s.ref ?? s.guid ?? ""),
    status: String(s.status ?? ""),
    numbers
  };
};
async function trackingEmailContext(o, req, order, saved, preview, localeOverride) {
  const F = o.fields;
  const e = o.email ?? {};
  const s = stored(order[F.group]);
  const carrier = o.carriers.find((c) => c.id === s.carrier) ?? (preview ? o.carriers[0] : void 0);
  const number = String(order[F.trackingNumber] || "") || (preview ? "CE123456789SI" : "");
  const locale = String(localeOverride || e.locale?.({ order, req }) || order.locale || "sl");
  const base = typeof e.brand === "function" ? await e.brand({ order, req, locale }) : e.brand;
  return {
    order,
    req,
    carrier,
    carrierName: carrier?.name ?? "",
    trackingNumber: number,
    trackingUrl: String(order[F.trackingUrl] || ""),
    locale,
    brand: brandFromSettings(saved, base),
    codAmount: Number(order[F.group]?.codAmount) || 0,
    orderNumber: e.orderNumber ? e.orderNumber({ order }) : order.id,
    preview
  };
}
async function renderTrackingEmail(o, ctx) {
  return o.email?.render ? await o.email.render(ctx) : buildTrackingEmail({
    brand: ctx.brand,
    carrier: ctx.carrierName || "\u2014",
    trackingNumber: ctx.trackingNumber,
    trackingUrl: ctx.trackingUrl,
    orderNumber: ctx.orderNumber,
    locale: ctx.locale,
    codAmount: ctx.codAmount,
    texts: o.email?.texts
  });
}
function defaultSender(req) {
  const e = req.payload?.email;
  const address = e?.defaultFromAddress;
  if (!address) return null;
  return e.defaultFromName ? `${e.defaultFromName} <${address}>` : String(address);
}
var EMAIL_FORM_FIELDS = ["brandName", "siteUrl", "logoUrl", "logoWidth", "supportEmail", "fontFamily", "primaryColor", "onPrimaryColor", "headerColor", "onHeaderColor", "textColor", "mutedColor", "backgroundColor", "cardColor", "borderColor", "radius", "footer", "from", "replyTo", "bcc"];
function emailPreviewEndpoint(o, staff) {
  return {
    path: "/shipping/email-preview",
    method: "post",
    handler: async (req) => {
      const l = localeOf(req, o.locale);
      if (!req.user || !await staff({ req })) return fail(msg(l, "forbidden"), 403);
      const body = await readBody(req);
      const form = body.email && typeof body.email === "object" ? body.email : {};
      const saved = await loadSettings(o, req);
      const email = { ...saved.email ?? {} };
      for (const k of EMAIL_FORM_FIELDS) if (k in form) email[k] = typeof form[k] === "string" ? form[k].slice(0, 2e3) : typeof form[k] === "number" ? form[k] : null;
      const merged = { ...saved, email };
      const F = o.fields;
      let order = null;
      try {
        const newest = (where) => req.payload.find({ collection: o.collection, limit: 1, depth: 0, sort: "-createdAt", overrideAccess: false, req, ...where ? { where } : {} });
        order = (await newest({ and: [{ [F.trackingNumber]: { exists: true } }, { [F.trackingNumber]: { not_equals: "" } }] })).docs[0] ?? (await newest()).docs[0] ?? null;
      } catch {
        order = null;
      }
      const sample = !order;
      if (!order) order = { id: 1024, email: "kupec@example.com", locale: o.locale };
      const wanted = typeof body.locale === "string" && /^[a-z]{2}$/i.test(body.locale) ? body.locale.toLowerCase() : null;
      try {
        const ctx = await trackingEmailContext(o, req, order, merged, true, wanted);
        if (!ctx.trackingUrl) {
          try {
            const rc = (await resolveCarriers(o, req, saved)).find((c) => c.client && c.carrier.id === ctx.carrier?.id);
            ctx.trackingUrl = rc?.client?.trackingUrl(ctx.trackingNumber) || "";
          } catch {
          }
          if (!ctx.trackingUrl) ctx.trackingUrl = "https://example.com/sledenje";
        }
        const mail = await renderTrackingEmail(o, ctx);
        const headers = mailHeaders(merged, o.email);
        return json2({
          subject: mail.subject,
          html: mail.html,
          locale: ctx.locale,
          // What the customer will see as the sender: the field, the code, else the site-wide default of Payload's e-mail adapter.
          from: headers.from ?? defaultSender(req),
          replyTo: headers.replyTo ?? null,
          // With the shop's own template the look fields only matter if that template reads them.
          customTemplate: Boolean(o.email?.render),
          sample,
          orderNumber: sample ? null : ctx.orderNumber
        });
      } catch (err) {
        return fail(err?.message ?? String(err), 500);
      }
    }
  };
}
function createEndpoints(o) {
  const F = o.fields;
  const loadOrder = async (req) => {
    const id = idOf(req);
    if (!id) return null;
    try {
      return await req.payload.findByID({ collection: o.collection, id, depth: 0, overrideAccess: true, req });
    } catch {
      return null;
    }
  };
  const save = async (req, id, data) => await req.payload.update({ collection: o.collection, id, data, depth: 0, overrideAccess: true, context: o.updateContext, req });
  const carrierMessage = (l, err) => err instanceof ShippingError ? err.message : msg(l, "connection", err?.message ?? String(err));
  const begin = async (req) => {
    const l = localeOf(req, o.locale);
    const ok = o.access ? Boolean(await o.access({ req, id: idOf(req) })) : await collectionAllows(o.collection, req, idOf(req));
    if (!ok) return { stop: fail(msg(l, "forbidden"), 403) };
    const saved = await loadSettings(o, req);
    const carriers = await resolveCarriers(o, req, saved);
    const usable = carriers.filter((c) => c.client);
    const pick = (id) => usable.find((c) => c.carrier.id === String(id ?? "")) ?? null;
    return { l, saved, carriers, usable, pick, general: generalSettings(saved) };
  };
  const handleOf = (order) => {
    const s = stored(order[F.group]);
    const numbers = s.numbers.length ? s.numbers : order[F.trackingNumber] ? [String(order[F.trackingNumber])] : [];
    return { ref: s.ref, trackingNumbers: numbers };
  };
  const labelKey = (carrierId, h) => `${carrierId}-${h.trackingNumbers.join("_") || h.ref}`;
  const patchFor = (order, r) => {
    const g = { ...order[F.group] ?? {} };
    if (r.processNumber != null) g.processNumber = o.numericProcessNumber ? Number(r.processNumber) || null : String(r.processNumber);
    if (r.ref) g.ref = r.ref;
    if (r.state === "ok") {
      return {
        [F.trackingNumber]: r.trackingNumber,
        [F.trackingUrl]: r.trackingUrl ?? "",
        [F.group]: { ...g, status: "ok", error: "", trackingNumbers: r.parcels.map((p) => p.trackingNumber).join(",") }
      };
    }
    if (r.state === "processing") return { [F.group]: { ...g, status: "processing" } };
    return { [F.group]: { ...g, status: "error", error: r.error ?? "" } };
  };
  const settle = async (req, l, rc, order, r, request) => {
    const client = rc.client;
    let data = patchFor(order, r);
    let warning = "";
    if (r.state === "ok") {
      if (r.label || rc.carrier.capabilities.storeLabel) {
        const h = { ref: r.ref, trackingNumbers: r.parcels.map((p) => p.trackingNumber) };
        try {
          await o.labelStore.save(labelKey(rc.carrier.id, h), r.label ?? await client.label(h));
        } catch (err) {
          warning = msg(l, "labelNotStored", err?.message ?? String(err));
        }
      }
      const extra = await o.hooks?.afterCreate?.({ order, req, carrier: rc.carrier, client, request, shipment: r });
      if (extra && typeof extra === "object") data = { ...data, ...extra };
    }
    const updated = await save(req, order.id, data);
    if (r.state === "ok") return json2({ ok: true, trackingNumber: updated[F.trackingNumber], ...warning ? { warning } : {} });
    if (r.state === "processing") return json2({ pending: true }, 202);
    return fail(updated[F.group]?.error || msg(l, "refused"), 422);
  };
  const endpoints = [
    {
      path: "/:id/shipping",
      method: "get",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, usable, general } = b;
        const order = await loadOrder(req);
        if (!order) return fail(msg(l, "noOrder"), 404);
        const problems = b.carriers.map((c) => c.problem).filter(Boolean);
        const s = stored(order[F.group]);
        const state = {
          id: order.id,
          trackingNumber: order[F.trackingNumber] ?? "",
          trackingUrl: order[F.trackingUrl] ?? "",
          trackingEmailSentAt: order[F.trackingEmailSentAt] ?? null,
          shipping: order[F.group] ? { ...order[F.group], carrier: s.carrier, ref: s.ref } : null
        };
        const canSendTracking = Boolean(o.sendTracking || o.email);
        const canPreviewEmail = Boolean(o.email && !o.sendTracking);
        const names = Object.fromEntries(o.carriers.map((c) => [c.id, c.name]));
        if (!usable.length) return json2({ configured: false, state, carriers: [], carrierNames: names, canSendTracking, canPreviewEmail, hasSettings: Boolean(o.settings), problems });
        const m = await o.mapOrder({ order, req });
        const chosen = o.checkout && order[F.delivery]?.carrier ? order[F.delivery] : null;
        if (chosen) {
          m.carrier ??= chosen.carrier;
          if (chosen.type === "pickup" && chosen.pickupPointId) m.pickupPointId ??= chosen.pickupPointId;
        }
        const pickupService = (carrierId, services) => {
          if (!chosen || chosen.type !== "pickup" || chosen.carrier !== carrierId) return null;
          const fit = services.filter((x) => x.pickupPoint);
          return (fit.find((x) => x.id === chosen.pickupPointType) ?? fit[0])?.id ?? null;
        };
        const a = m.addressee ?? {};
        const country = String(a.country || "SI").toUpperCase();
        const weightGrams = Math.max(0, Math.round(Number(m.weightGrams) || 0));
        const preferred = [m.carrier, general.defaultCarrier].find((id) => id && usable.some((c) => c.carrier.id === id)) ?? usable[0].carrier.id;
        return json2({
          configured: true,
          state,
          problems,
          carrier: preferred,
          carrierNames: names,
          carriers: usable.map((c) => {
            const services = c.client.services(l);
            const suggested = c.client.suggestService({ grams: weightGrams, country });
            return {
              id: c.carrier.id,
              name: c.carrier.name,
              test: c.client.test,
              homeCountry: c.carrier.homeCountry,
              capabilities: c.carrier.capabilities,
              services,
              options: c.client.options(l),
              service: m.service && services.some((x) => x.id === m.service) ? m.service : pickupService(c.carrier.id, services) ?? suggested
            };
          }),
          canSendTracking,
          canPreviewEmail,
          canOrderPickupWithoutSender: Boolean(general.sender),
          labelFormat: general.labelFormat,
          weightNote: m.weightNote ?? "",
          payOnDelivery: Boolean(m.payOnDelivery),
          chosenDelivery: chosen ? { label: chosen.label ?? "", pickupPointName: chosen.pickupPointName ?? "", pickupPointAddress: chosen.pickupPointAddress ?? "" } : null,
          trackingNote: m.trackingNote ?? "",
          trackingSentMessage: m.trackingSentMessage ?? "",
          defaults: {
            weightGrams,
            parcels: Math.max(1, Math.round(Number(m.parcels) || 1)),
            codAmount: Number(m.codAmount) || 0,
            declaredValue: Number(m.declaredValue) || 0,
            options: m.options ?? [],
            pickupPointId: m.pickupPointId ?? "",
            note: m.note ?? "",
            notifyEmail: m.notifyEmail !== false,
            addressee: {
              name: a.name ?? "",
              name2: a.name2 ?? "",
              street: [a.street, a.houseNumber].filter(Boolean).join(" "),
              postalCode: a.postalCode ?? "",
              city: a.city ?? "",
              country,
              phone: a.phone ?? "",
              email: a.email ?? ""
            }
          }
        });
      }
    },
    {
      path: "/:id/shipping",
      method: "post",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, usable, pick } = b;
        if (!usable.length) return fail(msg(l, "notConfigured"), 500);
        const order = await loadOrder(req);
        if (!order) return fail(msg(l, "noOrder"), 404);
        const current = stored(order[F.group]);
        if (order[F.trackingNumber] && current.status === "ok") return fail(msg(l, "exists", order[F.trackingNumber]), 409);
        if (current.status === "processing") return fail(msg(l, "stillProcessing"), 409);
        const body = await readBody(req);
        const rc = pick(body.carrier ?? (usable.length === 1 ? usable[0].carrier.id : ""));
        if (!rc) return fail(msg(l, "carrierUnknown", body.carrier ?? ""), 400);
        const client = rc.client;
        const a = body.addressee ?? {};
        const m = await o.mapOrder({ order, req });
        const dims = Array.isArray(body.dimensionsCm) && body.dimensionsCm.length === 3 && body.dimensionsCm.every((n) => Number(n) > 0);
        const optionCodes = client.options(l).map((x) => x.code);
        const request = {
          service: String(body.service ?? ""),
          weightGrams: Number(body.weightGrams),
          parcels: Math.max(1, Math.round(Number(body.parcels) || 1)),
          codAmount: Number(body.codAmount) || 0,
          declaredValue: Number(body.declaredValue) || 0,
          options: (Array.isArray(body.options) ? body.options : []).map(String).filter((c) => optionCodes.includes(c)),
          addressee: {
            name: String(a.name ?? ""),
            name2: String(a.name2 ?? ""),
            street: String(a.street ?? ""),
            postalCode: String(a.postalCode ?? ""),
            city: String(a.city ?? ""),
            country: String(a.country ?? "SI").toUpperCase(),
            phone: String(a.phone ?? ""),
            email: body.notifyEmail === false ? "" : String(a.email ?? "")
          },
          reference: m.reference || `Narocilo ${order.id}`,
          invoice: m.invoice || String(order.id),
          pickupPointId: body.pickupPointId ? String(body.pickupPointId) : void 0,
          dimensionsCm: dims ? body.dimensionsCm.map(Number) : void 0,
          note: body.note ? String(body.note) : void 0
        };
        const problems = client.validate(request, l);
        if (problems.length) return json2({ error: problems.join(" "), problems }, 400);
        try {
          await o.hooks?.beforeCreate?.({ order, req, carrier: rc.carrier, client, request });
        } catch (err) {
          return fail(err?.message ?? String(err), 400);
        }
        const base = {
          carrier: rc.carrier.id,
          ref: "",
          service: request.service,
          weightGrams: request.weightGrams,
          parcels: request.parcels,
          codAmount: request.codAmount || 0,
          declaredValue: request.declaredValue || 0,
          options: request.options.join(","),
          pickupPointId: request.pickupPointId ?? "",
          trackingNumbers: "",
          submittedAt: (/* @__PURE__ */ new Date()).toISOString(),
          test: client.test,
          status: "processing",
          error: "",
          processNumber: o.numericProcessNumber ? null : "",
          labelPrintedAt: null,
          cancelledAt: null,
          cancelledNumber: ""
        };
        let submitted = order;
        let result;
        try {
          result = await client.create(request, {
            locale: l,
            // Saved before any waiting: if the rest is cut short, the carrier's reference is not lost.
            onSubmitted: async (ref) => {
              submitted = await save(req, order.id, { [F.group]: { ...base, ref } });
            }
          });
        } catch (err) {
          if (err instanceof ShippingValidationError) return json2({ error: err.message, problems: err.problems }, 400);
          if (submitted !== order && client.refresh) return json2({ pending: true, warning: carrierMessage(l, err) }, 202);
          if (submitted !== order) {
            const g = stored(submitted[F.group]);
            const undone = await client.cancel({ ref: g.ref, trackingNumbers: g.ref.split(",").filter(Boolean) }).then(() => true, () => false);
            const text2 = `${carrierMessage(l, err)}${undone ? "" : l === "en" ? " The parcel may still exist at the carrier \u2014 check its portal." : " Paket pri prevozniku morda \u0161e obstaja \u2014 preverite v njegovem portalu."}`;
            await save(req, order.id, { [F.group]: { ...submitted[F.group], status: "error", error: text2 } });
            return fail(text2, 502);
          }
          await save(req, order.id, { [F.group]: { ...order[F.group] ?? {}, carrier: rc.carrier.id, status: "error", error: carrierMessage(l, err) } });
          return fail(carrierMessage(l, err), 502);
        }
        if (submitted === order) submitted = { ...order, [F.group]: { ...base, ref: result.ref } };
        return settle(req, l, rc, submitted, result, request);
      }
    },
    {
      path: "/:id/shipping/refresh",
      method: "post",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, pick } = b;
        const order = await loadOrder(req);
        if (!order) return fail(msg(l, "noOrder"), 404);
        const s = stored(order[F.group]);
        if (!s.ref) return fail(msg(l, "noSubmission"));
        const rc = pick(s.carrier);
        if (!rc) return fail(msg(l, "carrierUnknown", s.carrier), 400);
        if (!rc.client.refresh) return fail(msg(l, "noSubmission"));
        try {
          return await settle(req, l, rc, order, await rc.client.refresh(s.ref, { locale: l }));
        } catch (err) {
          return fail(carrierMessage(l, err), 502);
        }
      }
    },
    {
      path: "/:id/shipping/label",
      method: "get",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, pick, general } = b;
        const order = await loadOrder(req);
        const s = stored(order?.[F.group]);
        if (!order || !order[F.trackingNumber] || !s.ref) return fail(msg(l, "noParcel"), 404);
        const rc = pick(s.carrier);
        if (!rc) return fail(msg(l, "carrierUnknown", s.carrier), 400);
        const h = handleOf(order);
        const format = labelFormat(param(req, "format"), general.labelFormat);
        try {
          const key = labelKey(rc.carrier.id, h);
          let a6 = await o.labelStore.load(key);
          const fromStore = Boolean(a6);
          if (!a6) {
            try {
              a6 = await rc.client.label(h);
            } catch (err) {
              if (rc.carrier.capabilities.storeLabel) return fail(`${msg(l, "labelGone")} ${carrierMessage(l, err)}`, 502);
              throw err;
            }
            if (rc.carrier.capabilities.storeLabel) await o.labelStore.save(key, a6).catch(() => void 0);
          }
          const nativeA4 = format === "a4" && !fromStore && rc.client.labelA4 ? await rc.client.labelA4(h) : void 0;
          const file = await convertLabel(a6, format, { marginMm: general.labelMarginMm, nativeA4 });
          if (!s.raw.labelPrintedAt) await save(req, order.id, { [F.group]: { ...s.raw, labelPrintedAt: (/* @__PURE__ */ new Date()).toISOString() } });
          return pdf(file, `nalepka-${h.trackingNumbers[0] ?? order.id}-${format}.pdf`);
        } catch (err) {
          return fail(carrierMessage(l, err), 502);
        }
      }
    },
    {
      path: "/:id/shipping/cancel",
      method: "post",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, pick } = b;
        const order = await loadOrder(req);
        if (!order) return fail(msg(l, "noOrder"), 404);
        const s = stored(order[F.group]);
        const number = order[F.trackingNumber];
        const rc = pick(s.carrier);
        if (s.ref && number && s.status === "ok") {
          if (!rc) return fail(msg(l, "carrierUnknown", s.carrier), 400);
          try {
            await rc.client.cancel(handleOf(order));
          } catch (err) {
            return fail(carrierMessage(l, err), 502);
          }
        }
        let data = {
          [F.trackingNumber]: "",
          [F.trackingUrl]: "",
          [F.group]: { ...s.raw, status: "cancelled", error: "", cancelledAt: (/* @__PURE__ */ new Date()).toISOString(), cancelledNumber: number || "" }
        };
        if (rc) {
          const extra = await o.hooks?.afterCancel?.({ order, req, carrier: rc.carrier, client: rc.client, trackingNumber: number || "" });
          if (extra && typeof extra === "object") data = { ...data, ...extra };
        }
        await save(req, order.id, data);
        return json2({ ok: true });
      }
    },
    {
      path: "/shipping/manifest",
      method: "get",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, pick, usable } = b;
        const rc = pick(param(req, "carrier") ?? (usable.length === 1 ? usable[0].carrier.id : ""));
        if (!rc) return fail(msg(l, "carrierUnknown", param(req, "carrier") ?? ""), 400);
        if (!rc.client.manifest) return fail(msg(l, "noManifest"), 400);
        const date = param(req, "date") || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail(msg(l, "badDate"));
        let ref;
        if (rc.carrier.capabilities.manifestNeedsRef) {
          const start = /* @__PURE__ */ new Date(`${date}T00:00:00`);
          const end = new Date(start.getTime() + 864e5);
          const day = await req.payload.find({
            collection: o.collection,
            where: {
              and: [
                { [`${F.group}.submittedAt`]: { greater_than_equal: start.toISOString() } },
                { [`${F.group}.submittedAt`]: { less_than: end.toISOString() } }
              ]
            },
            sort: `-${F.group}.submittedAt`,
            limit: 50,
            depth: 0,
            overrideAccess: true,
            req
          });
          ref = day.docs.map((d) => stored(d[F.group])).find((x) => x.carrier === rc.carrier.id && x.ref)?.ref;
          if (!ref) return fail(msg(l, "noneThatDay", date), 404);
        }
        try {
          return pdf(await rc.client.manifest({ date, ref }), `popis-${rc.carrier.id}-${date}.pdf`);
        } catch (err) {
          return fail(carrierMessage(l, err), 502);
        }
      }
    },
    {
      path: "/shipping/pickup",
      method: "post",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, pick, usable, general } = b;
        const body = await readBody(req);
        const rc = pick(body.carrier ?? (usable.length === 1 ? usable[0].carrier.id : ""));
        if (!rc) return fail(msg(l, "carrierUnknown", body.carrier ?? ""), 400);
        if (!rc.client.requestPickup) return fail(msg(l, "noPickup"), 400);
        const date = String(body.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
        const from = /* @__PURE__ */ new Date(`${date}T${String(body.from || "12:00")}:00`);
        const to = /* @__PURE__ */ new Date(`${date}T${String(body.to || "16:00")}:00`);
        if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) return fail(msg(l, "badPickupTime"));
        try {
          const r = await rc.client.requestPickup({
            from,
            to,
            parcels: Number(body.parcels) || void 0,
            note: body.note ? String(body.note) : void 0,
            address: general.sender ? { name: general.sender.name, street: general.sender.street, postalCode: general.sender.postalCode, city: general.sender.city, contact: general.sender.contact, phone: general.sender.phone } : void 0
          });
          return json2({ ok: true, ref: r.ref, ...r.document ? { documentBase64: r.document.toString("base64") } : {} });
        } catch (err) {
          const m = carrierMessage(l, err);
          return fail(!general.sender && /naslov|address/i.test(m) ? msg(l, "noSender") : m, 502);
        }
      }
    },
    {
      path: "/shipping/pickup-points",
      method: "get",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, pick, usable } = b;
        const rc = pick(param(req, "carrier") ?? (usable.length === 1 ? usable[0].carrier.id : ""));
        if (!rc) return fail(msg(l, "carrierUnknown", param(req, "carrier") ?? ""), 400);
        if (!rc.client.pickupPoints) return fail(msg(l, "noPickupPoints"), 400);
        try {
          return json2({ points: await rc.client.pickupPoints() });
        } catch (err) {
          return fail(carrierMessage(l, err), 502);
        }
      }
    }
  ];
  const emailContext = (req, order, saved, preview, localeOverride) => trackingEmailContext(o, req, order, saved, preview, localeOverride);
  const renderEmail = (ctx) => renderTrackingEmail(o, ctx);
  if (o.email && !o.sendTracking) {
    endpoints.push({
      path: "/:id/shipping/send-tracking",
      method: "post",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, saved } = b;
        const order = await loadOrder(req);
        if (!order) return fail(msg(l, "noOrder"), 404);
        if (!order[F.trackingNumber]) return fail(msg(l, "noTracking"));
        const e = o.email;
        const to = String((e.to ? e.to({ order, req }) : order.email) || "").trim();
        if (!to) return fail(msg(l, "noRecipient"));
        let ctx;
        try {
          ctx = await emailContext(req, order, saved, false);
          const mail = await renderEmail(ctx);
          await req.payload.sendEmail({ to, subject: mail.subject, html: mail.html, ...mail.text ? { text: mail.text } : {}, ...mailHeaders(saved, e) });
        } catch (err) {
          return fail(msg(l, "mailFailed", err?.message ?? String(err)), 502);
        }
        const extra = await e.afterSend?.(ctx);
        await save(req, order.id, { [F.trackingEmailSentAt]: (/* @__PURE__ */ new Date()).toISOString(), ...extra && typeof extra === "object" ? extra : {} });
        return json2({ ok: true, sentTo: to });
      }
    });
    endpoints.push({
      path: "/:id/shipping/email-preview",
      method: "get",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l, saved } = b;
        const order = await loadOrder(req);
        if (!order) return fail(msg(l, "noOrder"), 404);
        try {
          const ctx = await emailContext(req, order, saved, true, param(req, "locale"));
          if (!ctx.trackingUrl && ctx.carrier) {
            const rc = b.pick(ctx.carrier.id);
            if (rc) ctx.trackingUrl = rc.client.trackingUrl(ctx.trackingNumber);
          }
          const mail = await renderEmail(ctx);
          return new Response(mail.html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Email-Subject": encodeURIComponent(mail.subject) } });
        } catch (err) {
          return fail(err?.message ?? String(err), 500);
        }
      }
    });
  }
  if (o.sendTracking) {
    endpoints.push({
      path: "/:id/shipping/send-tracking",
      method: "post",
      handler: async (req) => {
        const b = await begin(req);
        if (b.stop) return b.stop;
        const { l } = b;
        const order = await loadOrder(req);
        if (!order) return fail(msg(l, "noOrder"), 404);
        const number = order[F.trackingNumber];
        if (!number) return fail(msg(l, "noTracking"));
        const carrier = o.carriers.find((c) => c.id === stored(order[F.group]).carrier);
        let extra;
        try {
          extra = await o.sendTracking({ order, req, carrier, trackingNumber: number, trackingUrl: order[F.trackingUrl] ?? "" });
        } catch (err) {
          return fail(msg(l, "mailFailed", err?.message ?? String(err)), 502);
        }
        await save(req, order.id, { [F.trackingEmailSentAt]: (/* @__PURE__ */ new Date()).toISOString(), ...extra && typeof extra === "object" ? extra : {} });
        return json2({ ok: true });
      }
    });
  }
  return endpoints;
}

// src/payload/resolve.ts
var SETTINGS_SLUG = "shipping-settings";
var POINTS_SLUG = "shipping-pickup-points";
var resolveOptions = (o) => ({
  carriers: o.carriers ?? [],
  collection: o.collection || "orders",
  mapOrder: o.mapOrder,
  access: o.access,
  sendTracking: o.sendTracking,
  email: o.email,
  hooks: o.hooks,
  carrierSettings: o.carrierSettings,
  addFields: o.addFields !== false,
  panel: o.panel !== false,
  panelOptions: typeof o.panel === "object" && o.panel ? o.panel : {},
  settings: o.settings === false ? null : { slug: typeof o.settings === "object" && o.settings?.slug || SETTINGS_SLUG, group: typeof o.settings === "object" ? o.settings?.group : void 0, access: typeof o.settings === "object" ? o.settings?.access : void 0, enabledByDefault: typeof o.settings === "object" && Array.isArray(o.settings?.enabledByDefault) ? o.settings.enabledByDefault.map(String) : void 0 },
  checkout: o.checkout === false ? null : (() => {
    const c = typeof o.checkout === "object" && o.checkout ? o.checkout : {};
    return { pointsSlug: c.pointsSlug || POINTS_SLUG, endpoints: c.endpoints !== false, rateLimit: c.rateLimit ?? 60, rates: c.rates, geocode: c.geocode };
  })(),
  labelStore: o.labelStore ?? fileLabelStore(),
  updateContext: o.updateContext ?? { shippingUpdate: true },
  locale: o.locale ?? "auto",
  fields: {
    group: o.fields?.group || "shipping",
    trackingNumber: o.fields?.trackingNumber || "trackingNumber",
    trackingUrl: o.fields?.trackingUrl || "trackingUrl",
    trackingEmailSentAt: o.fields?.trackingEmailSentAt || "trackingEmailSentAt",
    delivery: o.fields?.delivery || "delivery"
  }
});

// src/payload/plugin.ts
var shippingPlugin = (options) => (incoming) => {
  if (options.disabled) return incoming;
  if (typeof options?.mapOrder !== "function") throw new Error("@webnetsi/shipping-carriers: shippingPlugin needs a mapOrder function.");
  if (!Array.isArray(options.carriers) || !options.carriers.length) throw new Error("@webnetsi/shipping-carriers: shippingPlugin needs at least one carrier, e.g. carriers: [posta()].");
  const ids = options.carriers.map((c) => c.id);
  if (new Set(ids).size !== ids.length) throw new Error(`@webnetsi/shipping-carriers: each carrier may be listed once (got ${ids.join(", ")}).`);
  const o = resolveOptions(options);
  const collections = incoming.collections ?? [];
  if (!collections.some((c) => c.slug === o.collection)) {
    throw new Error(`@webnetsi/shipping-carriers: collection "${o.collection}" not found. Set the "collection" option to your orders collection.`);
  }
  if (o.settings && (incoming.globals ?? []).some((g) => g.slug === o.settings.slug)) {
    throw new Error(`@webnetsi/shipping-carriers: a global with the slug "${o.settings.slug}" already exists. Set settings.slug to another name.`);
  }
  const settingsAccess = async ({ req }) => {
    if (o.settings?.access) return Boolean(await o.settings.access({ req }));
    if (o.access) return Boolean(await o.access({ req }));
    return collectionAllows(o.collection, req);
  };
  if (o.checkout && collections.some((c) => c.slug === o.checkout.pointsSlug)) {
    throw new Error(`@webnetsi/shipping-carriers: a collection with the slug "${o.checkout.pointsSlug}" already exists. Set checkout.pointsSlug to another name.`);
  }
  return {
    ...incoming,
    custom: { ...incoming.custom ?? {}, [CUSTOM_KEY]: o },
    endpoints: [...incoming.endpoints ?? [], ...o.settings ? [addressSearchEndpoint(settingsAccess), ...o.sendTracking ? [] : [emailPreviewEndpoint(o, settingsAccess)]] : [], ...o.checkout ? checkoutEndpoints(o, settingsAccess) : []],
    globals: o.settings ? [...incoming.globals ?? [], settingsGlobal(o, settingsAccess)] : incoming.globals,
    collections: [...collections, ...o.checkout ? [pickupPointsCollection(o, settingsAccess)] : []].map((c) => {
      if (c.slug !== o.collection) return c;
      const fields = [...c.fields];
      if (o.addFields) {
        const F = o.fields;
        if (!hasField(fields, F.trackingNumber)) fields.push(trackingNumberField(F.trackingNumber));
        if (!hasField(fields, F.trackingUrl)) fields.push(trackingUrlField(F.trackingUrl));
        if ((o.sendTracking || o.email) && !hasField(fields, F.trackingEmailSentAt)) fields.push(trackingEmailSentAtField(F.trackingEmailSentAt));
        if (!hasField(fields, F.group)) fields.push(shippingGroupField(F.group));
        else fields.splice(0, fields.length, ...completeGroup(fields, F.group));
        if (o.checkout && !hasField(fields, F.delivery)) fields.push(deliveryField(F.delivery));
      }
      o.numericProcessNumber = groupFieldType(fields, o.fields.group, "processNumber") === "number";
      if (o.panel && !hasField(fields, "shippingPanel")) fields.unshift(shippingPanelField("shippingPanel", o.panelOptions));
      return { ...c, fields, endpoints: c.endpoints === false ? false : [...c.endpoints ?? [], ...createEndpoints(o)] };
    })
  };
};

// src/payload/index.ts
var shippingEndpoints = (options) => createEndpoints(resolveOptions(options));
export {
  PANEL_COMPONENT,
  POINTS_SLUG,
  SECRET_MASK,
  SETTINGS_SLUG,
  addressSearchField,
  brandFromSettings,
  checkoutEndpoints,
  choiceField,
  completeGroup,
  createCheckout,
  decryptSecret,
  deliveryField,
  encryptSecret,
  generalSettings,
  hasField,
  isEncrypted,
  loadSettings,
  pickupPointsCollection,
  ratesFields,
  resolveCarriers,
  settingsGlobal,
  shippingCheckout,
  shippingEndpoints,
  shippingFields,
  shippingGroupField,
  shippingPanelField,
  shippingPlugin,
  trackingEmailSentAtField,
  trackingNumberField,
  trackingUrlField
};
