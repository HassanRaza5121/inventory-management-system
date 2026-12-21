# Procurement budgets and landed costs

## Configure a budget

1. A Super Admin opens **Procurement budgets**, enters an active department and calendar year, and sets its PKR allocation. The year is based on the Asia/Karachi calendar. New requests use that department’s budget when the purchase is proposed. Requests created before budget controls retain their original approval path.
2. Publish an approval policy if the initial PKR 250,000 threshold needs to change. Proposed orders capture the current policy version. Below the threshold, one independent Executive approves. At or above it, two distinct Executives approve in order. Reviewers must be different from the request owner and order proposer.
3. Approved orders reserve budget. Physical acceptance moves the proportional value of the received quantity from commitments to actuals. Cancelling the remaining quantity releases the remaining commitment. A budget cannot be reduced below the sum of commitments and actuals.

## Compare prices and landed costs

Record the supplier’s unit price, currency, order-level freight and duties or fees. For a foreign currency, enter the rate as PKR per one unit of supplier currency, the rate date and the source. The supported pilot currencies are PKR, USD, EUR, GBP, AED and SAR. The application multiplies the rounded merchandise subtotal plus charges by the captured rate and rounds the reporting amount to two decimals.

The sourcing comparison uses the same shortfall for each offer and compares landed totals in PKR. The order retains the native currency amount, cost components, and rate snapshot. An updated quote requires the proposer to submit the revised terms for approval.

## Apply a supplier credit

After goods have been received, Procurement can open **Supplier credits** on the order and submit the supplier’s credit reference, amount in the order currency and supporting reason. A different Executive approves or rejects it. Approval reduces the received value in PKR using the purchase order’s rate. The remaining quantity and physical stock stay unchanged.

Approved credits cannot exceed the received value. A physical receipt correction through the receiving workflow is blocked if it would bring received value below the existing approved credits. Use the receipt-correction process for inventory changes and the supplier-credit process for invoice allowances.

Use the budget report to review allocation, open commitments, accepted value net of approved credits, and available balance. Confirm the company’s approved rate sources, budget allocations, threshold and accounting posting process before using real supplier records.

## Independent Finance sign-off

Super Admin can require Finance sign-off when publishing a purchase approval policy. New and revised budget-controlled purchase orders snapshot that setting. Assign the Finance Manager role to a separate eligible reviewer. In **Requests and purchasing → Orders → Awaiting Finance sign-off**, review the price and budget context before recording sign-off or rejection. A rejection needs a reason.

The requester, beneficiary, and proposal author cannot sign off. The Finance signer cannot also approve the same order as Executive. Existing approval thresholds still determine whether one or two Executive approvals are needed after Finance. Policy changes apply on the next proposal or revision, so historical commitments retain their controls.
