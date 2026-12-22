# User stories and acceptance criteria

These stories translate the project's [requirements](REQUIREMENTS.md) into user goals and observable outcomes. They describe the implemented workflows and the expected behavior for pilot testing. Record company acceptance separately with the [release checklist](RELEASE_ACCEPTANCE.md).

A user story identifies who needs a capability, what they want to do, and why it matters. Acceptance criteria describe what a tester should observe.

## Sign-in and role access

### US-01 · Open the correct workspace

As a staff member, I want to sign in and land in the workspace for my role so I can find the tools I’m authorized to use.

- In the synthetic preview, selecting an available demo profile fills the matching credentials. A successful sign-in opens the corresponding workspace.
- A restricted module stays closed when opened directly. Returning from an authorized module preserves the session and opens the same role workspace.
- Signing out ends the session. The ordinary deployment follows the configured company sign-in methods.

Requirements and verification. `AUTH-02`, `SEC-01`, `UI-DASH-01`. [Demo sign-in](DEMO_SIGN_IN.md) and [authentication guide](AUTHENTICATION.md).

### US-02 · Manage staff access

As a Super Administrator, I want to provision accounts and grant only the roles staff need so access stays aligned with their responsibilities.

- A new staff account starts with the Employee role. An authorized administrator can grant supported roles and HR department coverage.
- A role change or disabled account invalidates existing sessions. The audit trail records the access change.

Requirements and verification. `AUTH-01`, `SEC-01`, `AUD-01`. [Account administration](ADMINISTRATION.md).

## Onboarding and custody

### US-03 · Request a starter kit

As an HR coordinator, I want to request all the equipment and supplies a new hire needs together so they can start work on time.

- HR can submit a multi-item request for an active staff record in a covered department, including a person whose sign-in account is still being provisioned.
- The request identifies the hire, department, due date, location and quantities. Its first state is awaiting department approval.
- A request for a person outside HR’s coverage is denied.

Requirements and verification. `HR-02`, `REQ-02`. [Equipment requests](EQUIPMENT_REQUESTS.md).

### US-04 · Decide a department request

As a Department Manager, I want to approve or reject requests in my department so I can confirm the need before Stores acts.

- I can decide an eligible pending request in my own department if I am neither its requester nor its beneficiary.
- Rejection requires a reason. An approval is visible in the request history, and Stores can act on its approved lines.
- A pending or rejected request cannot be fulfilled through Stores.

Requirements and verification. `REQ-02`, `AUD-01`. [Equipment requests](EQUIPMENT_REQUESTS.md).

### US-05 · Fulfill an approved request

As a Stores clerk, I want to check availability and issue approved items so inventory and custody match what left the stockroom.

- I can issue available quantities from an approved request and leave remaining quantities open. Each consumable issue posts to the stock ledger.
- Issuing tagged equipment creates a handover for the named recipient. An expired stock lot cannot be issued.
- Once all lines are issued, unacknowledged tagged handovers keep the request open.

Requirements and verification. `HR-02`, `AST-01`, `STK-01`, `STK-LOT-01`. [Equipment requests](EQUIPMENT_REQUESTS.md) and [stock ledger](STOCK_LEDGER.md).

## Receive a delivery from Excel

As a Stores operator, I want to review and post all lines from one delivery spreadsheet so I can update stock without typing each line separately.

- I can see the quantities, base units, locations, delivery references and lot dates before I confirm.
- Invalid rows tell me what to fix. Confirming posts the whole delivery, updates balances and records the receipts and audit trail.
- Uploading the same delivery again gives me the original posting.

Requirements and verification. `STK-IMP-01`. [Excel delivery walkthrough](STOCK_LEDGER.md#receive-a-delivery-from-excel).

### US-06 · Acknowledge my equipment

As a new hire, I want to confirm receipt of my tagged equipment so my custody record reflects what I received.

- I can open my own handover and acknowledge it. Another employee cannot retrieve my private receipt or act on my handover.
- After all lines have been issued and all tagged handovers acknowledged, the request displays **Fulfilled**.

Requirements and verification. `SEC-01`, `AST-02`, `HR-02`. [Run Maya Tariq’s demo workflow](DEMO_SIGN_IN.md#walk-through-client-services-onboarding).

### US-07 · Return equipment and close clearance

As an HR coordinator, I want to track outstanding equipment and access tasks so I can confirm an employee’s departure once obligations are resolved.

- Stores can verify the physical return and record condition and accessories. Requesting a return by itself keeps custody open.
- HR can confirm a case only within assigned coverage, after required asset, license and IT steps are resolved.

Requirements and verification. `HR-01`, `AST-RET-01`, `LIC-01`. [Clearance](CLEARANCE.md) and [asset custody](ASSET_CUSTODY.md).

## Purchasing and service

### US-08 · Source a shortage and track delivery

As a Procurement officer, I want to compare offers for the shortage and track an issued order so Stores knows what is coming and when.

- The request uses live availability to determine the shortage. The configured supplier comparison or approved exception must be satisfied before ordering.
- For an issued order I can record the supplier’s promise and tracking reference. A partial receipt keeps the outstanding quantity visible.

Requirements and verification. `REQ-01`, `PUR-01`, `PUR-03`. [Sourcing](SOURCING.md) and [operational deadlines](OPERATIONAL_DEADLINES.md).

### US-09 · Review spend independently

As a Finance Manager, I want to see what is committed and what was received so I can make an independent purchase sign-off when policy requires it.

- The budget distinguishes committed and actual values. Receipt and approved credit activity are reflected in the totals.
- When Finance sign-off is required, Executive approval waits for it. A requester, beneficiary or proposer cannot sign off, and the Finance signer cannot later give Executive approval on that order.

Requirements and verification. `FIN-01`, `FIN-02`, `PUR-05`. [Procurement finance](PROCUREMENT_FINANCE.md).

### US-10 · Assign work and service equipment

As an IT Head, I want to assign repair jobs and schedule preventive work so equipment has an accountable owner and service history.

- An assigned Technician can update the job with permitted actions. An unrelated Technician cannot update it.
- A preventive plan records completion and advances to the next occurrence. Releasing or disposing of equipment requires the designated authority.

Requirements and verification. `MNT-01`, `MNT-TECH-01`, `MNT-PM-01`, `AST-03`. [Maintenance](MAINTENANCE.md).

## Reconciliation and oversight

### US-11 · Reconcile a physical count

As a Stores counter, I want to record what I find without seeing the expected stock so the count is independent.

- The assigned counter sees the count scope and their observations. Expected quantities stay hidden during the active blind count.
- An independent reviewer decides variances. An approved correction posts once.

Requirements and verification. `CNT-01`, `REC-01`. [Inventory counts](COUNTS.md).

### US-12 · Review decisions and reconcile reports

As an Executive, I want to trace decisions and reconcile scoped reports so I can review how stock and spending changed.

- An allowed reviewer can see the history of an approval or receipt. Scoped reports and exports reconcile to recorded movements and actions.
- A staff account without the relevant role cannot open the restricted audit or export.

Requirements and verification. `AUD-01`, `RPT-01`, `RPT-OPS-01`. [Audit and administration](ADMINISTRATION.md) and [reporting](REPORTS.md).
