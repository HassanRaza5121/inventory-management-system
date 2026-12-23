# Requirements and acceptance evidence

These identifiers trace the agreed pilot and retained backlog. Scenarios below use synthetic records and describe expected outcomes. Add screen and API references, database constraints, automated test and UAT evidence as each requirement lands. Use the [user stories](USER_STORIES.md) for role goals, acceptance criteria and links to pilot exercises.

| ID     | Outcome and rule                                                                             | Acceptance scenario                                                                                                                  | Priority | Owner                     | Phase  |
| ------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | -------- | ------------------------- | ------ |
| SEC-01 | Employees see only their own inventory records.                                              | Another employee's PDF and restricted totals are denied without data leakage.                                                        | Must     | IT                        | 3–5    |
| ORG-01 | Stores can catalog inventory against active people and locations.                            | Archive a used room and retain prior movements while blocking new issues to it.                                                      | Must     | IT and stores             | 4      |
| AST-01 | An asset has at most one open assignment.                                                    | Two concurrent issues of the same laptop produce one assignment and one conflict.                                                    | Must     | Stores                    | 5      |
| AST-02 | Handover and transfer history survives return.                                               | Acknowledge, transfer and return a laptop. A reviewer can reconstruct both handovers and the return.                                 | Must     | Stores                    | 5, 8   |
| STK-01 | Concurrent stock issues cannot overdraw a balance.                                           | Two issues of seven from ten pens leave three and one successful issue.                                                              | Must     | Stores                    | 6      |
| STK-02 | Stock uses a base unit and paired transfers.                                                 | Receive two boxes of twelve pens, issue five and transfer six. Store has 13, room has six, total is 19.                              | Must     | Stores                    | 6      |
| STK-03 | Stores can see low stock with outstanding orders.                                            | Stock at the approved reorder point triggers an alert and shows goods already due.                                                   | Must     | Stores                    | 6      |
| REQ-01 | Purchase only the shortage after a stock check.                                              | With six available against ten requested, requisition four. Disconnecting and retrying does not double fulfill.                      | Must     | IT                        | 7      |
| PUR-01 | Accepted receipt lines post once and rejected items stay unavailable.                        | For a PO of ten laptops, accept four, reject one for replacement and retry. Four tags exist and six remain due.                      | Must     | Purchasing and stores     | 7      |
| PUR-02 | Approvals and receipts require independent actors.                                           | Requester cannot approve their own purchase and issuer cannot receive their own PO, even with multiple roles.                        | Must     | Executive                 | 7      |
| PUR-03 | Compare a configured number of distinct offers and approve exceptions independently.         | An insufficient quote set blocks purchasing until a different Executive approves a supplier exception.                               | Should   | Procurement and Executive | 11     |
| PUR-04 | Track required sample receipt, evidence and evaluation before selection.                     | A required sample blocks a proposal until IT passes the evaluation and restricted PDFs remain scoped.                                | Should   | Procurement and IT        | 11     |
| HR-01  | Account cutoff and inventory clearance are independent.                                      | A disabled employee's active session fails on the next request. Their outstanding laptop keeps clearance open.                       | Must     | HR and IT                 | 8      |
| MNT-01 | Repair custody is traceable and repaired equipment needs authorized release.                 | An assigned laptop goes into repair. A second issue fails. Only an authorized outcome releases it.                                   | Must     | IT                        | 9      |
| AST-03 | Loss and write-off require evidence and an independent decision.                             | The proposer cannot approve and a recovered missing laptop retains its history.                                                      | Must     | IT and Executive          | 9      |
| AUD-01 | Authorized reviewers can trace business actions.                                             | A receipt and its actor, time and reference can be read by a reviewer. The normal application role cannot edit audit history.        | Must     | Executive                 | 2–10   |
| IMP-01 | Migration validates identifiers and rejects stale previews.                                  | Try a duplicate or stale batch and verify no changes. Retry a successful batch and verify no duplicates.                             | Must     | IT                        | 4, 10  |
| REC-01 | Reconciliation records differences and requires independent correction.                      | Flag a missing laptop and post an approved quantity correction exactly once.                                                         | Must     | Stores and reviewer       | 10     |
| OPS-01 | Operators can restore coherent inventory and attachments.                                    | Restore into isolation and verify balances, assignments, permissions and attachments. Record elapsed time.                           | Must     | IT                        | 10, 19 |
| FIN-01 | Budgets distinguish actuals and commitments.                                                 | With a PKR 100,000 budget, a PKR 30,000 commitment and PKR 12,000 received, actual is 12,000, committed 18,000 and available 70,000. | Should   | Finance                   | 12     |
| PUR-05 | Preserve exact foreign-currency landed costs and independent approvals and credit decisions. | A high-value USD order requires two reviewers, and a credit reduces actuals without changing stock.                                  | Should   | Finance and Executive     | 12     |
| LIC-01 | Restricted licenses respect entitlements and access.                                         | An excess seat grant fails and an unrelated employee cannot see license details.                                                     | Should   | IT                        | 13     |
| LBL-01 | Print inventory labels locally and authorize scanned lookups.                                | Print an asset, item and bin label. Scan the asset as its custodian and verify an unrelated employee is denied.                      | Should   | Stores and IT             | 14     |
| RPT-01 | Reconcile inventory reports and scope their exports.                                         | Compare fixed synthetic totals and deny restricted license exports to a Stores operator.                                             | Should   | Executive and IT          | 16     |
| CNT-01 | Blind counts hide expected stock and require independent review.                             | The counter cannot see expected contents or approve their count. Approval flags the missing asset.                                   | Should   | Executive                 | 15     |

## Phase 2 evidence

- **AUD-01 foundation** — `backend/prisma/migrations/20261218000000_create_audit_events/migration.sql` adds the audit table and mutation guard. `backend/test/foundation.test.cjs` exercises transactional append and rollback and verifies that update, delete and truncate fail. Business event coverage and an authorized viewer arrive with the corresponding features.
- **Operational foundation** — `GET /api/health/live` and `GET /api/health/ready` are tested against disposable PostgreSQL, including an unmigrated database. The same suite verifies safe error responses, correlation IDs and development-only Swagger access.

## Phase 3 evidence

- **AUTH-01** — A preprovisioned Active account can sign in with Entra. Test PKCE, signed token and nonce validation, wrong tenant, unmapped users, callback expiry and replay. The live company tenant is pending.
- **AUTH-02** — Logout, role change and deactivation invalidate active sessions. Expired sessions and sign-in by Leaving or Left accounts are denied. This implements the session side of **HR-01**.
- **SEC-01 foundation** — Staff see their own account and cannot list or mutate administrative records. The API checks the administrator role and requires same-origin writes. Asset-level authorization is exercised when assets arrive.
- **AUD-01 extension** — Provisioning, sign-in, sign-out and access changes append audit events. Role and status history records before and after values without storing credentials.

## Phase 4 evidence

- **ORG-01 foundation** — Organization and location hierarchies require valid active parents. Archiving preserves codes and parent links. The integration tests reject children under archived locations and reporting cycles. The movement side of ORG-01 will be exercised when assets and stock are implemented.
- **IMP-01 employee import** — The integration tests cover row errors, duplicate employee references, invalid managers or teams, changes after preview, actor and file binding, stale previews, and concurrent retry of the same batch. Reimports preserve account roles and disabled state.
- **SEC-01 and AUD-01 extensions** — Catalog reads are role-scoped, license category and item searches exclude restricted records, and only super admins can view the directory or make changes. Successful catalog, employee and import writes append audit events.

## Phase 5 evidence

- **AST-01** — The register uses a transactional group/category tag counter, and PostgreSQL enforces one open assignment per asset and exactly one custodian. Integration tests race registration and issue requests and reject stale issue versions.
- **AST-02 Phase 5** — Stores issues and accepts a return against the specific handover. The recipient acknowledges or disputes it. History survives return and reissue. Transfer remains in Phase 8. A damaged return closes the handover and holds the asset for inspection.
- **SEC-01** — The API and browser restrict employee views to their own handovers. Tests reject cross-employee PDF reads, list cursor requests, and acknowledgment. Reviewer and operator roles are checked for each action.
- **ORG-01 movement check** — Asset registration and custody actions reject archived locations. A return goes to an active location, and previous custody locations remain traceable.
- **AUD-01 custody** — Registration, issue, response, receipt access and return generate audit entries. The test suite verifies atomic issuance and retry handling.

## Phase 6 evidence

- **STK-01** — The integration tests race two issues of seven from ten, verify one posting and a balance of three, and check PostgreSQL independently rejects negative stock.
- **STK-02** — Two boxes of twelve received, five issued, and six transferred leave 13 in Stores and six in the office. Tests also verify exact precision, factor history, matching transfer legs, return caps, append-only entries and one-time reversals.
- **STK-03** — Alerts include the configured reorder point, target, recorded inbound and the calculated suggestion. Tests verify equality, an inbound amount that covers the shortage, and the alert clearing above the threshold. Direct purchase-order integration is Phase 7.
- **ORG-01 and AUD-01 extensions** — Stock cannot post to archived locations, items or locations with a positive balance cannot be archived, and successful postings write one audit event in the same transaction.

## Phase 7 evidence

- **REQ-01** — The integration tests check six available against ten requested, six issued once and four proposed for purchase.
- **PUR-01** — The tests receive four of ten laptops with one rejected for replacement. Exactly four tags exist and six remain due after a retry.
- **PUR-02** — The requester and proposal author cannot approve. A person who issued the order cannot receive it, even with both roles.
- **STK-03** — Reorder suggestions use issued order quantities still due and account for partial receiving or corrections.

## Phase 8 evidence

- **AST-02 Phase 8** — A transfer closes the outgoing handover and opens the successor in one transaction. Employee and delegate handovers and signed PDFs are scoped to their recipient.
- **HR-01 Phase 8** — Department-scoped HR starts clearance and app sessions are revoked. An open employee or delegate handover, or pending required IT access removal, prevents confirmation.

## Phase 9 evidence

- **MNT-01** — A fault holds the asset. IT records inspection, repair custody, vendor, cost and release. Staff see their reported incident and authorized attachment. The integration test confirms that an additional issue and unauthorized release are denied.
- **AST-03** — IT records missing, recovery, and proposals. An independent executive approves or rejects with reasons and audit evidence. A finalized loss discharges outstanding custody and permits HR clearance once the other obligations are resolved.

## Phase 10 evidence

- **IMP-01 opening inventory** — The tests validate a mixed opening asset and quantity CSV, reject changed content, unauthorized commits, repeated identifiers and stale opening positions, and verify one commit under concurrent retry.
- **REC-01** — An independent reviewer approves a proposed difference. The ledger applies the correction once. Stock movement invalidates stale counts. A missing tagged item opens a maintenance incident after approval.
- **OPS-01 pilot rehearsal** — Follow the [pilot guide](PILOT.md) to restore a synthetic backup in isolation and compare custody, stock, attachment integrity and access controls.

## Phase 11 evidence

- **PUR-03** — Compare distinct quotations for the current shortage. Capture the configured minimum on new requests. Require a reason for a higher-cost selection or an independently approved exception when fewer than the required number of eligible offers are available.
- **PUR-04** — Record sample receipt, delay, evaluator, result and scoped PDF evidence. Only a passed required sample permits a proposal. An edited quote invalidates approval of the previous order price.

## Phase 12 evidence

- **FIN-01** — Department budgets reserve committed value at final approval. Accepted amounts and approved supplier credits determine actual spend. Repeated decisions do not post additional credits. The integration test verifies allocation of PKR 100,000, commitment of 10,000, actual of 20,000 and availability of 70,000 after partial receipt of a PKR 30,000 order.
- **PUR-05** — Foreign-currency orders preserve currency, landed charges and the captured rate. Versioned thresholds require a second independent Executive when the reporting total reaches the configured threshold. Financial credits and physical receipt corrections preserve coherent accepted value.

## Phase 13 evidence

- **LIC-01** — Scoped IT, Executive and administrator views protect license details. PostgreSQL enforces purchased capacity and prevents duplicate live grants. HR receives only a clearance status, and IT confirms removal before HR closure.

## Phase 14 evidence

- **LBL-01** — Stores generates local Code 128 labels, and the same label can be entered or scanned. Lookup rechecks role or active employee custody. The API tests verify both layouts and deny restricted and cross-employee lookup.

## Phase 15 evidence

- **CNT-01** — The counter receives the scope and observations only, and ordinary inventory data routes are restricted during an open count. Reject duplicate scans, stale approval and counter approval. An independent Executive can post stock adjustments and flag missing assets once. Wrong-location or unexpected records remain visible for follow-up.

## Phase 16 evidence

- **RPT-01** — The five reports use database-backed totals and role and relationship filters. Monthly receipts, corrections and approved credits reconcile to recorded landed values. CSV and Excel exports preserve exact values, escape formula-like text and append an export audit event.

## Phase 17 evidence

- **AUD-01 reviewer** — Executive and Super Admin can filter and inspect audit entries. Opening an event records the review. Integration coverage denies other roles and verifies credential-shaped detail redaction.

## Phase 19 evidence

- **OPS-01 production deployment** — Build and start the Compose bundle, confirm restricted roles and readiness, and restore a backup into a clean rehearsal database. Follow the production guide for rollout and rollback.

## Phase 20 evidence

- **OPS-01 upgrade rehearsal** — Follow the [rehearsal guide](UAT.md) to compare custody, stock, receipt and license totals and attachment digests before and after a restore. Record the operator, scenario and result during supervised acceptance.

## Role-based demo evidence

- **SEC-01 and AUTH-02** — Follow the [demo sign-in guide](DEMO_SIGN_IN.md) to verify a distinct session for each of the ten product roles, scoped navigation, forbidden deep links and sign-out. The normal API's test suite verifies that demo access is disabled.

## Operational queue evidence

- **SEC-01 and AUTH-02** — The workspace renders only after server-side session resolution. Returning from a module keeps the user signed in and shows the authorized role workspace.
- **PUR-01 and HR-01** — Order and clearance queues filter before pagination. Existing role and department access still applies, and an outstanding delivery stays visible until the issued quantity has been accepted.

## Operational deadlines evidence

- **AST-02, PUR-01 and HR-01** — Expected returns, outstanding promised deliveries and in-scope clearance due dates generate workspace reminders. Completion removes the corresponding reminder. Dates and tracking updates are audited.
- **CNT-01** — A scheduled count leaves the assigned counter’s normal access available until an authorized reviewer starts it. A retry creates only one occurrence and the recurring schedule advances to the next future due date.

## Stock lot and preventive maintenance evidence

- **STK-LOT-01** — Record optional item-level lot codes and expiry dates for incoming stock, preserve lot identity through transfers, returns and reversals, and isolate each lot balance from untracked stock. Surface dated balances in **Lots and expiry** and block issues of expired lots.
- **MNT-PM-01** — Permit IT to create recurring plans against serviceable equipment, record each due occurrence once and archive the schedule. Let executives review the plan and its immutable service log. Show upcoming service in the workspace.

## Equipment requests and onboarding

- **REQ-02 department decision** — A new employee request must receive a decision from an independent Department Manager in the request's department before sourcing, purchase proposal or stock fulfillment. The requester may withdraw a pending request. Rejection requires a reason, and retries preserve the recorded decision.
- **HR-02 onboarding** — HR may request multiple items for an eligible new joiner in an assigned department before their account exists. Stores may issue approved lines in parts. The request reaches fulfilled status once quantities are issued and the employee has acknowledged all related tagged handovers.
- **Demo coverage** — The private synthetic preview includes role-scoped accounts and Client Services cases for approval, Stores fulfillment and employee acknowledgment, with a related purchasing shortfall and repair example. See the [demo walkthrough](DEMO_SIGN_IN.md).
- **Compatibility** — Requests already recorded before migration retain their prior purchasing route. The approval decision and stock fulfillment history remain distinct.

## Return and service operations

- **AST-RET-01** — An accountable recipient can request a return. Stores verifies the physical asset before closing custody and records condition and accessory status. Clearance retains outstanding custody until an accepted return or authorized disposition.
- **MNT-TECH-01** — IT Head assigns incidents. Only the assigned technician can act on a technician's job, and only approved service actions are available. Release and disposition require their existing authorities.
- **MNT-WAR-01** — Record equipment warranty expiry and supporting references, scope writes to IT Head or an assigned technician, and display warnings to authorized users.

## Role dashboards and independent Finance sign-off

- **UI-DASH-01** — Signed-in users navigate a role-filtered sidebar, see role-focused insights, action counts and notifications from their assigned scope, and can choose Light, Dark or System in the workspace.
- **Product identity** — The welcome page, sign-in, workspace navigation and browser tab use the TallyDock name and inventory tray mark.
- **Visual theme** — The standard and demo apps share a midnight navy and electric blue palette. Workflow statuses use readable labels and retain distinct status colors in Light and Dark.
- **Workspace usability** — Module navigation highlights the current screen. At phone and desktop widths, record details and actions stay available without horizontal page overflow.
- **Request search** — Filter authorized equipment requests by employee name or reference, department, item code or purpose before pagination. Show the item name, decision, fulfillment and next step without opening record details.
- **Stock entry** — An expiry date is available after entering a lot code. Clearing the lot also clears its expiry date.
- **RPT-OPS-01** — Authorized users can view and export current stock by location, net monthly consumption, pending returns and warranty expiry.
- **FIN-02** — When enabled by policy, Finance signs off before Executive approval. The requester, beneficiary and proposer cannot record Finance sign-off. A Finance signer cannot also give Executive approval on that order.

## QR labels and release evidence

- **LBL-QR-01** — User may choose QR or Code 128 in either label layout. Both formats resolve the same record under the existing authorization rules.
- **OPS-REL-01** — Verify readiness through trusted HTTPS and capture a read-only evidence manifest for an isolated backup/restore comparison. Record office acceptance separately from synthetic evidence.

## Bulk delivery evidence

- **STK-IMP-01** — A Stores operator can review and post one Excel delivery. A batch adds every valid line to stock and records movement and audit history in one transaction. `backend/test/stock-ledger.test.cjs` verifies role access, invalid rows, conversion changes, rollback and duplicate uploads. See the [receiving walkthrough](STOCK_LEDGER.md#receive-a-delivery-from-excel).
