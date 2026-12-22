# Consumable stock ledger

Open **Stock ledger** from the signed-in workspace. Stocks use only active consumable item definitions and active rooms, areas or bins. Individually tagged equipment remains in the asset register.

| Role        | Phase 6 access                                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Store Admin | Receive individually or from Excel, issue, transfer, record usable returns and return stock to a supplier. Read the ledger, balances and reorder alerts. |
| IT Head     | Set base-unit precision, conversions and reorder policy. Post opening balances, authorized adjustments and reversals. Read and reconcile stock.          |
| Executive   | Read the ledger and stock balances.                                                                                                                      |
| Other roles | Stock remains closed unless the account also has a designated role.                                                                                      |

Writes require a live session and the configured browser origin. No stock movement places a purchase order or approves spending.

## Set up units and opening balances

- Create a consumable item with its base unit, such as `each` for pens. Base-unit precision defaults to whole units. IT may set 0–3 decimal places before the first movement or reorder policy.
- Configure alternate units per item. For pens enter `box` and factor `12` to record 12 each per box. Enter quantities and conversion factors as plain decimals. The system preserves the entered quantity, unit and factor at posting. Historical entries remain unchanged after a factor changes. A conversion whose exact result exceeds the configured base precision is rejected. Quantities are bounded by PostgreSQL's precision of 18 digits with up to three decimal places.
- Post a positive opening balance once for an item/location before its first movement. Use the reconciled opening-count reference. A later correction uses an adjustment or reversal rather than another opening balance.

## Post and reconcile stock

| Movement                    | What it records                                                                                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opening balance and receipt | Stock added to one destination. Use the opening count or delivery reference. Purchase-linked receiving follows Phase 7.                                                                                                                                 |
| Issue                       | Stock removed from a source. Enter a request, recipient or department reference as appropriate.                                                                                                                                                         |
| Transfer                    | A debit from the source and an equal credit to a different destination. Both entries share one movement.                                                                                                                                                |
| Usable return               | Stock added to an active location against an existing issue. Use **Record usable return** on the issue or supply its movement ID. Net returns cannot exceed the original issue.                                                                         |
| Supplier return             | Stock removed from an active source. Record the supplier return reference and reason.                                                                                                                                                                   |
| Adjustment                  | IT posts an increase or decrease with a reference and reason. Reviewed physical count corrections follow Phase 15.                                                                                                                                      |
| Reversal                    | IT posts the exact opposite of a previous movement with a correction reference and reason. Stock must be available for any debit. An issue with usable returns still outstanding must have the returns reversed first. A movement can be reversed once. |

The application checks availability at posting. PostgreSQL also enforces non-negative stock and the correct signed entries for every movement. The append-only ledger is the source of truth. Its cached balance, audit entry and stock movement commit together. **Reconcile** compares the cache with a fresh sum of ledger entries for that position.

Repeated submission of an identical request with the same request key returns the original record. If a response is lost, retry from the same form using the same fields. A conflicting reuse fails. Review the movement history before beginning a new posting when the earlier outcome is uncertain.

An item or location with stock on hand must be emptied before archiving. Archived records and their ledger history remain visible. Restore inactive references before a correction that must post against them.

## Receive a delivery from Excel

1. Sign in as **Stores** and open **Stock ledger → Upload receipts**. Download the Excel template.
2. Fill in **Item code**, **Location code**, **Quantity**, **Unit** and **Delivery reference** for each line. Add **Lot code**, **Expiry date** and **Notes** if needed. Use an Excel date or `YYYY-MM-DD` for expiry. Enter the lot code whenever you supply an expiry date. Use unique delivery references from your delivery paperwork.
3. Upload one `.xlsx` worksheet with up to 100 lines and 512 KB. Keep the template column headings and paste values into the sheet. Select **Review spreadsheet**. Fix any flagged rows in Excel and upload the corrected sheet.
4. Verify the quantities, destinations and lot dates, then select **Post receipt lines**. If the review expires after 15 minutes or the reviewed stock settings change, review the sheet again.

Posting writes a stock receipt for each line and updates balances and lot totals in one transaction. **Movement history** shows the delivery references. Authorized audit reviewers can filter by `stock.receipt_batch_posted` to find the batch and its movement IDs. Reuploading the same delivery lines returns the existing posting, even if the rows are reordered. Combine any rows with the same delivery reference, item, location and lot before uploading.

For a trial delivery, enter `NOTEBOOK` and `USB-C-1M` at `STORE`. Use `unit` for both, enter quantities of 10 and 5, and give both lines the same new delivery reference. Check the two receipts in Movement history and the increases in Balances. Use the purchase order’s receiving workflow when a delivery must update an open purchase order.

## Reorder alerts

For an active item and location, an alert appears when **on hand is at or below the reorder point**, including equality. The page shows the point, target, expected inbound quantity, planning reference and suggested quantity.

`max(target - on hand - expected inbound, 0)`

IT records expected inbound in base units and supplies a reference for any positive quantity. Use zero when no outstanding inbound is recorded. Update the planning figure when an outstanding delivery arrives or is cancelled. The alert can still show low physical stock with a suggested order of zero if expected inbound covers the shortage. Phase 6 has no reservations or automatic purchase requests. Phase 7 will connect these calculations to actual purchase orders and receipts.

## Synthetic walkthrough

Configure pens with base unit `each` and `box = 12`. Receive two boxes into Stores, issue five each, then transfer six each to an empty office. The ledger should reconcile to **13** in Stores and **6** in the office. Configure the Stores reorder point as 13, target as 30, and expected inbound as 4 with a synthetic reference. The alert appears at equality and suggests **13 each**.

## API

- `GET /api/stock/positions` lists balances. Use `itemCode`, `locationCode`, `search`, `low=true` or the returned `after` cursor. `GET /api/stock/positions/<id>/reconciliation` also checks the ledger total.
- `GET /api/stock/movements` lists posted movements with `itemCode`, `locationCode`, `kind` and `after` filters. `GET /api/stock/movements/<id>` retrieves one movement.
- `POST /api/stock/movements` posts with `requestKey`, `kind`, `itemCode`, `unit`, `quantity` and `reference`. Include `fromCode` or `toCode` as required. Use `relatedIssueId` for usable returns. Include a reason for supplier returns and adjustments.
- `GET /api/stock/receipts/import/template` downloads the receipt workbook. `POST /api/stock/receipts/import/preview` reads the multipart `file` and returns row errors or a review ID. `POST /api/stock/receipts/import/<id>/commit` posts that review.
- `POST /api/stock/movements/<id>/reverse` requires a new `requestKey`, a reference and a reason.
- `GET /api/stock/items/<code>` lists precision and conversions. IT can update precision with `PUT /api/stock/items/<code>/scale` and set conversions with `PUT /api/stock/items/<code>/conversions`.
- IT can update reorder quantities and the inbound reference using `PUT /api/stock/items/<code>/locations/<locationCode>/reorder`. Quantities are decimal strings throughout the API.

## Lots and expiry

In **Stock ledger → Lots and expiry**, filter positive lot balances by item, location or expiry status. Dates use the Asia/Karachi office calendar. A lot is valid through its expiry date. The workspace lists expired stock and stock expiring within 30 days.

- Enter a lot code on an opening movement, receipt or positive adjustment to establish a lot. Enter its expiry at first posting if applicable. Additional receipts for that item and lot keep the recorded expiry. If a lot or expiry was recorded incorrectly, correct the posting and use the correct lot code.
- Enter the lot code on issues, transfers, supplier returns and negative adjustments that move tracked stock. One posting handles one lot. Employee returns and reversals carry the original lot. Expired lots can be transferred, removed or sent back to a supplier, and cannot be issued or used to fulfill a supply request.
- Existing balances and new postings without a lot code use the untracked balance. Physical totals include expired stock. Purchasing availability excludes it. Count sessions compare physical item totals. Reconcile a discrepancy attributable to a specific lot through a lot-specific adjustment and recount the position before closing the count.

Purchase receipts can record a lot and expiry for accepted consumables. Post separate receipts for distinct lots. For requests fulfilled from lot stock, enter the lot in **Fulfill from stock** and create a separate fulfillment for each lot.
