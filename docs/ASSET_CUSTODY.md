# Asset custody

## Pilot walkthrough

1. In the catalog, create an **Asset** category and item definition for a laptop. Create an active storage room, area or bin and a handover location. Provision a synthetic Store Admin and two synthetic employees with their own accounts.
2. Sign in as Stores and open **Assets and handovers**. Register the laptop against its item and physical storage location. Serial and legacy IDs are optional. The server allocates a permanent tag such as `IT.LAP.000001`.
3. Select the tag and issue it to the intended employee. Enter an active handover location. Stores records who physically handed over the item and its condition.
4. Sign in as the recipient and open **My handovers**. Acknowledge receipt or record a dispute with a reason. The recipient and authorized reviewers can download the PDF receipt. A second employee should see only their own records, and the first employee's receipt link returns 404.
5. When the laptop is physically returned, Stores opens the same asset and records the condition and storage location. Review the closed handover and confirm its acknowledgment and return are still visible. A damaged return is held for inspection and cannot be issued again.

Use synthetic records. Role grants, tenant configuration and production data remain governed by the [authentication guide](AUTHENTICATION.md).

## State and records

| Current state | Action                                                       | Result                                                          |
| ------------- | ------------------------------------------------------------ | --------------------------------------------------------------- |
| Unregistered  | Register in an active storage location                       | In stock, or pending inspection if registered damaged           |
| In stock      | Issue to an eligible employee at an active handover location | Assigned with one open handover                                 |
| Assigned      | Recipient acknowledges or disputes once                      | Response recorded. The open assignment remains                  |
| Assigned      | Stores accepts a physical return to an active location       | In stock for usable items. Pending inspection for damaged items |

Only Stores can register, issue and accept returns. IT Head and Executive have read access for review. Emergency and account administrators need a separate custody role for operational actions. Employees can list their own open and historical handovers, respond to their own open handovers, and download their own receipts. An earlier holder's history never displays the current holder or the asset's current location. HR and department access remain closed pending an explicit record scope.

Assignment and physical location are separate. The asset keeps its current physical location. Each handover retains its custodian, issue and return locations, actor snapshots, times and conditions. PostgreSQL enforces one open assignment per asset and exactly one custodian reference. Initial issue assigns to employees. Transfers also support accountable departments and locations. See the [maintenance guide](MAINTENANCE.md) for inspection release, missing items and loss decisions. No general status edit is available.

A tag counter is scoped to the item's group and category. Periods delimit the catalog codes and counter because catalog codes can contain hyphens. The registration transaction checks active references and records the audit event. Search covers tag, serial, legacy ID and item name. Serial and legacy IDs are unique without regard to case. Review duplicates before registering an item. Registering again with the same request key and input returns the same asset and does not allocate a second tag. The PDF uses stable references and UTC times. The authorized screen shows actor names and the full dispute reason.

For an issue, the API checks the current asset version while holding a row lock. Returns are addressed to a specific assignment, so a stale return cannot close a newer handover. Business changes and audit entries commit together. The catalog lock protects active reference checks against concurrent archive operations.

## API

All endpoints require a session. Writes also require the configured origin.

| Route                                                                 | Purpose                                                                                                           |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `GET /api/assets`                                                     | Reviewer register with `search`, `status` and tag cursor `after`                                                  |
| `GET /api/assets/<id>`                                                | Reviewer asset details and paged custody history                                                                  |
| `GET /api/assets/mine`                                                | Employee's handovers with an optional assignment cursor                                                           |
| `GET /api/assets/recipients`                                          | Stores lookup of eligible employees by name or reference                                                          |
| `GET /api/assets/item-options` and `GET /api/assets/location-options` | Stores lookups for active asset items and usable locations                                                        |
| `GET /api/assets/handovers/<id>/receipt`                              | Scoped, audited PDF download                                                                                      |
| `POST /api/assets`                                                    | Register with `requestKey`, `itemCode`, `locationCode`, `condition`, and optional `serial` and `legacyIdentifier` |
| `POST /api/assets/<id>/issue`                                         | Issue with `employeeRef`, `locationCode` and `expectedVersion`                                                    |
| `POST /api/assets/handovers/<id>/response`                            | Submit `ACKNOWLEDGED` or `DISPUTED` with a reason required for disputes                                           |
| `POST /api/assets/handovers/<id>/return`                              | Accept the assigned asset with `condition` and `locationCode`                                                     |

## Transfers and signed handovers

1. In **Assets and handovers**, open an assigned asset. Under **Transfer custody**, select an employee, department or accountable location. Assign an eligible employee as delegate for department and location custody. A department delegate must work in that department or one of its teams.
2. Enter the physical destination and reason, then record the transfer. The original handover stays in history with its transfer date and response. The successor is the only open handover and starts with its own acknowledgment. The previous custodian retains access to their own handover.
3. Download the handover PDF for signature. Attach the signed PDF under the corresponding handover. Stores can attach evidence to historical handovers. A recipient or delegate can attach evidence while their handover is open.
4. Stores, IT Head, Executive and the relevant recipient or delegate can download the evidence. The application records attachments and downloads in the audit trail.

Each handover accepts up to three distinct PDF files, each up to 2 MiB. An exact repeat returns the existing attachment. Treat the uploaded document as user-supplied material. Signature verification, malware scanning and retention policy require a company decision before use with live signed records.

Enter an optional expected return date when issuing an asset. Stores can revise it in the open handover, and the employee can see it in their own record. See [operational deadlines](OPERATIONAL_DEADLINES.md).

## Return requests and physical verification

Employees and accountable delegates can request a return and record a reason from **Assets and handovers**. The request stays attached to that handover. Stores can filter the register to **Return requests only**. A request leaves custody open until Stores verifies the actual asset.

When accepting a requested return or a physical return during offboarding, verify the tag and the serial when the asset has one. Record the condition and whether accessories are complete, missing or inapplicable. Describe missing accessories in the return notes. Damaged equipment is held for inspection. Legacy unscheduled returns can still be accepted through the established API.
