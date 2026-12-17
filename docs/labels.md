# Labels and printing

Everything about labels in one place: formats, where they are kept, printing one or many, and checking the printer.

## Formats

The carriers produce an A6 label (105 × 148 mm; GLS 100 × 150 mm). The package lays it out for the paper you print on:

| Format | Paper | Use it with |
|---|---|---|
| `a5` (default) | One label on its own A5 page | A5 sticker sheets, or a printer loaded with A5 paper |
| `a5x2` | Two A5 labels side by side on an A4 sheet (landscape). A single label takes the left half; the other half stays free, so the sheet can be turned round and used again | An ordinary office printer and A4 sheets with two A5 stickers |
| `a6` | The carrier's label, unchanged | A thermal label printer (10 × 15 cm rolls) |
| `a4` | Up to four labels per A4 page | A4 sticker sheets with four A6 labels — economical for several parcels |

Set the shop's format and the margin (mm, default 3) on **Nastavitve dostave → Splošno**. Small pictures under the setting show how each format sits on the paper, and **Natisni testno nalepko** prints a sample in the chosen format and margin without creating a shipment — the way to check that the frame prints whole and in the right place. (`GET /api/<orders>/shipping/test-label?format=&margin=`.)

Labels are PDF. ZPL for thermal printers is not offered.

## Printing

- **One order** — on the order screen, "Natisni nalepko" opens the print dialog in the shop's format; the links beside it open the PDF in A5, 2× A5 on A4, A6 or 4× on A4.
- **Several orders** — tick them in the order list and open "Pošiljke za izbrana naročila" (see below). All labels come as one PDF; with `a4` the labels of different orders share sheets.
- From your own code: `GET /api/<orders>/:id/shipping/label?format=a5|a5x2|a6|a4` and `GET /api/<orders>/shipping/labels?ids=1,2,3&format=…` (at most 100 orders; the answer's `X-Labels-Skipped` header lists orders without a shipment).

## Where labels are kept

Every label is stored the first time it is fetched — at creation when the carrier hands it over then (DPD, GLS, Express One), otherwise at the first print (Pošta Slovenije). Later prints come from the stored copy, so a reprint never depends on the carrier being reachable, and there is one archive of what was sent. Return labels are stored the same way.

- For DPD this is essential: a second print request to DPD returns an empty PDF. GLS allows reprints but guarantees no period.
- The default store is a folder of PDF files, `./shipping-labels`, relative to where the server runs. **Keep it across deploys, include it in backups, and keep it out of git.**
- To store them elsewhere, pass `labelStore: { save(key, pdf), load(key) }` in the plugin options (an S3 example is in [payload-plugin.md](payload-plugin.md)).
- `archiveLabels: false` goes back to storing only the carriers that need it.

## Shipments for several orders

Above the order list sits **Pošiljke za izbrana naročila (n)**. It opens a review table with one row per ticked order:

- the addressee, and the carrier, service, weight and number of parcels the order would be shipped with — each can be changed in the row;
- cash on delivery as the order has it;
- orders that already have a shipment are shown as such and are included in the print.

**Ustvari pošiljke** sends the ticked rows to the carriers one after another, through the same endpoint the order screen uses — so every check and hook applies. A row that fails says why and the rest continue. **Natisni nalepke** then opens one PDF with all labels. At most 100 orders at a time. Switch the tool off with `bulk: false`.

Each created shipment is a real shipment at the carrier. With carriers that have no test environment (DPD, Express One), try it with one or two orders first.
