# Shipping parcels — user guide

For the shop's staff: how to set up carriers, ship a parcel, print the label, notify the customer, follow the delivery and handle a return. Everything is done in the shop's admin.

The pictures are from a sample shop. The carrier called "Demo" in them is made up; in your shop your own carriers appear in its place.

[Slovenska različica](sl.md)

## What each carrier offers

| | Pošta Slovenije | DPD | GLS | Express One |
|---|---|---|---|---|
| Shipment and label | yes | yes | yes | yes |
| Cancel a shipment | yes | yes | yes | only before the data is handed over |
| Delivery status | no | yes | yes | yes |
| Return label | no | yes | yes (Slovenia only) | no |
| Collection at the customer | no | yes | yes | no |

## 1. First setup

Open **Shipping settings** in the left menu.

![Carriers and a carrier's tab](images/en/01-carriers.png)

1. **Switch on the carriers** you have a contract with — the switches are at the top. A carrier that is off has no tab and is not offered on orders.
2. **Open the carrier's tab** and enter the details the carrier gave you (user name, password, contract numbers). Fields with a star (*) are required.
3. Click **Check the connection**. "The connection works" means the details are right. Otherwise the reason is shown — most often a wrong password.
4. Click **Save** (top right). Under the carrier's name it should now say **Ready**.

Good to know:

- **A password is not shown again after saving** — you only see dots. To change it, type the new one; leave the dots alone if you are not changing it.
- **Grey text in an empty field** says where the value comes from when you leave the field empty (for example "Default: …" or "Set in the environment"). Such a field does not need filling in.
- **Test server**: while a carrier says "Test server", shipments and labels are not real. Before the first real shipment, choose production in the *Environment* field and save.
- **The shop's address is entered once**, on the *General* tab (Sender address); each field says what it is for. A carrier that needs a sender address (GLS) has **Use the sender address from the General tab** switched on and shows the address in use underneath. Switch it off only if parcels for that carrier leave from a different address — the fields for a separate address then appear.
- If a carrier says **Details missing (3)**, that many required fields are still empty. Open its tab — the fields are named there.

## 2. Labels and the printer

The **General** tab decides how labels are printed.

![Label settings](images/en/02-labels.png)

| Format | Use it for |
|---|---|
| **A5** | One label on its own A5 page (A5 sticker sheets) |
| **A5 × 2** | An ordinary office printer and A4 sheets with two A5 stickers: two labels per sheet. With a single label the other half stays free — turn the sheet round and use it again |
| **A6** | A thermal label printer (10 × 15 cm) |
| **A4** | Up to four labels on one A4 sticker sheet |

- Increase the **margin around the label** if the printer cuts off the edge.
- **Print a test label** prints a sample without a shipment. Use it to check paper and printer: the frame must print whole.
- The **default carrier** is the one preselected on an order.
- The **sender address** is your shop's address. It is needed for ordering a pickup and for returns; the *Find address* search fills it in faster.

Every label is stored when first printed, so you can print it again later.

## 3. Shipping a parcel

Open the order. The **Shipment** box is at the top.

![New shipment](images/en/04-new-shipment.png)

1. Check the **carrier**, the **parcel type** and the **parcel weight** in grams. Correct the weight if you weighed the parcel.
2. For an order paid on delivery, **Cash on delivery** is already ticked and the amount filled in. Check it.
3. The customer's address is in the **Addressee** line; click it if it needs correcting.
4. Click **Create shipment and label**.

If the carrier refuses the data, the reason appears above the button (for example a missing house number or phone). Correct it and try again.

Once the shipment is created, the tracking number is shown:

![Created shipment](images/en/07-shipped.png)

- **Print label** opens the print dialog in your shop's format. *PDF A5*, *2× A5 on A4*, *A6* and *4× on A4* open the label in another format.
- **Tracking** opens the carrier's page for this parcel.
- **Cancel shipment** cancels it at the carrier; the label is then void. Use it when the parcel will not be sent or the data is wrong.

## 4. Notifying the customer

Click **Send the tracking number to the customer**. The customer gets an e-mail with the number and a tracking link, in the language of their order. Afterwards the date and address are shown under the button.

How that e-mail looks is set on the **E-mail** tab of Shipping settings:

![E-mail preview](images/en/03-email.png)

- On the right is a **preview** that redraws when you change a field. At the top you choose the language and the desktop or phone view.
- **Send test** sends this message to your own address, so you can check that it arrives and who is shown as the sender.
- If a notice at the top of the tab says the shop uses its own template, the look is set by the developer; the colour and logo fields do not change it.

## 5. Several orders at once

In the order list, tick the orders (the boxes on the left) and click **Shipments for the selected orders**.

![Reviewing the selected orders](images/en/05-bulk-review.png)

1. In the table, check the carrier, service, weight and number of parcels for each order. Each can be changed in its row.
2. Untick an order on the left if you do not want to ship it.
3. Click **Create shipments**. They are created one after another; the *State* column shows the number, or the reason it failed.
4. Click **Print labels** — all labels come in one document.

![Created shipments](images/en/06-bulk-created.png)

At most 100 orders can be handled at a time. Every created shipment is a real shipment at the carrier, so try it with one or two orders the first time.

## 6. Delivery status

For carriers that offer it, the order shows a **Delivery status** line (for example *In transit*, *Out for delivery*, *Delivered*, *Delivery problem*). **Refresh status** checks it right away. If your shop has automatic checking set up, the status updates by itself a few times a day.

Pošta Slovenije has no delivery status here; use the **Tracking** button.

## 7. Returns

When a customer wants to send goods back, open their order. Under the shipment is a **Return** section (only for carriers that offer returns).

- **Create a return label** — makes a label the customer sticks on the parcel and hands in at one of the carrier's drop-off points. **E-mail the label to the customer** sends it as an attachment; you can also print it (*Return label (PDF)*).
- **Order a collection from the customer** — a courier collects the parcel at the customer's address. Some carriers assign the parcel number only at collection.

![Created return](images/en/08-return.png)

One return can be made per order. Returns must be part of your contract with the carrier.

## 8. Pickup of parcels and the handover list

Above the Shipment box there are links, when the carrier offers them:

- **Order pickup** — order a courier to collect parcels at the shop. You choose the day, the time and the number of parcels.
- **Today's handover list** — the list of parcels handed over today, to print for the carrier.

## If something does not work

| What you see | What to do |
|---|---|
| A carrier is not offered on the order | In Shipping settings, check that it is switched on and says "Ready" |
| "The password must be entered again" | Enter the password again on the carrier's tab and save |
| "The connection failed" | Check the user name and password; if they are right, the carrier's system may be unreachable for the moment — try again in a few minutes |
| The carrier refuses the shipment | Read the reason above the button; most often a house number, phone or weight is missing |
| The label is cut off or shifted | On the General tab increase the margin or choose another format, and print a test label |
| The customer did not get the e-mail | Check their address on the order; use "Send test" to see whether mail from the shop arrives at all |
| Switches, buttons or the preview are missing from the screen | Tell the developer — after an upgrade the admin's settings need refreshing |
