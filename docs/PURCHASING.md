# Requests, purchase orders and receiving

The Phase 7 pilot uses one item per request and purchase order. Quantities use the catalog base unit. Asset quantities are whole units. Stock and prices use exact decimal arithmetic. Pilot order values are in PKR with totals rounded to two decimal places. Use the company-approved purchasing process for real commitments.

New equipment requests pass through [department approval](EQUIPMENT_REQUESTS.md) before the purchasing workflow below. Use the same process to procure an approved onboarding shortfall.

## Workflow

1. A staff member with an active department assignment submits an item code, destination, quantity, need date and purpose. Staff can view their own requests. License requests remain restricted to a later workflow.
2. Stores can issue available stock from the request. Consumables go through the ledger. Assets are selected from available units at the request location and issued to the requester through normal handovers. A retry cannot issue the same quantity twice.
3. IT checks stock and proposes the shortfall using an active vendor and unit price. The proposal shows its quantity and exact total. There are no reservations. Stock is checked again before approval and issue. If the shortfall changed, IT needs to update the proposal. An approved proposal is fixed. Cancel it if it can no longer be issued.
4. An executive approves or rejects the proposal. The requester and proposal author cannot approve it, even if they have the Executive role. IT can revise a rejected proposal and submit it for another decision. Procurement issues an approved order.
5. Stores records accepted and rejected quantities against one delivery reference. The account that issued the order cannot receive it. Include a reason for rejected quantities. Partial deliveries are supported. Only accepted units become available. Rejected quantities stay due for replacement. Accepted asset units get tags. Accepted consumables go into the stock ledger. Refreshing or retrying the same delivery does not add units twice.
6. IT or Procurement can cancel the outstanding quantity of an order with a reason. Correction of an issued receipt requires a different executive. The correction keeps the original receipt, reverses posted stock where safe and permanently retires unused tags from that receipt. The correction is blocked if registered assets were handed over or a subsequent stock debit makes the receipt unsafe to undo. Resolve those cases through the relevant inventory and supplier process.

Unit values and purchase totals are visible to IT, Procurement and Executive. Stores has the figures needed to receive. Employee request views contain no order pricing. Actual receipts, fulfillment movements and their audit records post together.

## Reorder alerts

An issued purchase order supplies expected inbound for its item and location. The remaining accepted quantity due is used until the order is filled or cancelled. Rejected quantities stay due. A position with no issued order history still uses its Phase 6 planning estimate. The application keeps that estimate separate so it is not counted twice.

## Pilot limits

Each asset receipt or fulfillment can process up to 100 assets at a time. Staff can record optional serials for every accepted asset in a receipt. Budgets, adjustable approval tiers, multiple currencies, detailed supplier returns and quotation handling follow the later purchasing phases. Purchase approval here does not make a payment or contact a supplier.

## Acceptance example

Stock six pens against a request for ten. Stores issues six and the purchase proposal covers four. Separately, approve and issue a purchase order for ten laptops. A delivery of five with one rejected produces four asset tags and leaves six due. Retry the same delivery and confirm the order, four tags and audit record stay unchanged.

Routes under `/api/purchasing` cover requests, availability, fulfillment, order proposals, transitions, receipts and receipt corrections. Session and origin checks apply. Lists are paginated.

## Sourcing for new requests

Follow the [supplier sourcing guide](SOURCING.md) for new requests. The basic purchase proposal remains available on supply requests created before quotation requirements were introduced.

The [procurement finance guide](PROCUREMENT_FINANCE.md) explains budget allocation, foreign-currency pricing, approval tiers and supplier credits.

In **Orders**, use **Order queue** to find orders awaiting approval, ready to issue, or with outstanding deliveries. Outstanding deliveries includes issued orders with quantities still due.

Procurement can enter the supplier’s promised delivery date and tracking reference. Use the **Overdue deliveries** queue to find issued orders with quantities still due. See [operational deadlines](OPERATIONAL_DEADLINES.md).
