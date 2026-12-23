# Progress

## Phase 1 — Repository foundation

- Scope approved after Phase 0. The published GitHub repository was verified empty before cloning, and the local origin matches the engineering brief.
- The foundation includes the proposal, requirements, decision log, open items, milestone backlog, contribution workflow and Phase 1 CI configuration.
- Local verification passed: `npm ci`, `npm run check` and `git diff --cached --check`. Dependency audit reported zero vulnerabilities. The commit message checks accept a valid header and reject an invalid one.
- The project owner authorized connecting the checkout to GitHub. The Phase 1 foundation is the initial main commit. GitHub Actions provides the remote verification record. Reviewer handles, issue tracking and branch protections are separate decisions.

## Phase 2 — Application foundation

- Built the Next.js web shell and NestJS API with liveness and migration-aware readiness. The API adds request IDs, safe errors, global input validation and opt-in development Swagger.
- Added loopback-only PostgreSQL 17 for development, Prisma client generation and a transactional initial migration. Audit records have a transaction-aware writer and database protection against update, delete and truncate.
- CI covers locked installation, lint, type checks, builds, migration replay, drift, PostgreSQL integration tests and the existing repository checks.
- Local verification passed: locked install, Prisma validation and generation, lint, type checks, both builds, all eight integration tests, clean migration and repeat migration, schema drift, and a compiled web/API smoke test for connected and unavailable states.
- The audit gate reported zero high or critical findings. It still reports moderate findings in the Jest development dependency tree. The Prisma CLI dependency override is documented in the decision log.

## Phase 3 — Authentication and scoped account access

- Implemented Entra OIDC, emergency sign-in and a same-origin account interface with audited provisioning and role management.
- Implemented short-lived PostgreSQL sessions, logout, deactivation and role-change revocation, and origin checks on authentication and account writes.
- Local verification covered all 18 automated tests, both builds, Prisma drift and a clean migration plus an upgrade from `v0.1.0` that preserved an existing audit record. Chromium confirmed synthetic emergency sign-in, the account panel and server-side logout through the built web app. The dependency audit gate reported zero high or critical findings.
- Live Entra tenant, directory mappings, shared HTTPS and final operator recovery drills remain pending.

## Phase 4 — Inventory catalog and employee directory

- Added departments, teams, manager relationships, locations, vendors, groups, categories and item definitions with guarded archive and restore.
- Linked existing staff accounts to a separate directory. Added admin-reviewed CSV preview and transactional import with stale preview protection, retry handling and audit evidence.
- Verified the locked install, formatting, secret scan, lint, type checks, both builds and all 25 automated tests. Clean migration and drift checks passed. A Phase 3 upgrade preserved a linked account, its roles, disabled status and session reference. Chromium verified department creation and preview and commit of a synthetic staff CSV. The audit reported zero high or critical findings.
- Catalog and import ownership, company reference data and live migration remain pending. Excel and configurable mappings follow advanced imports.

## Phase 5 — Asset custody

- Added permanent tagged assets, employee issue, acknowledgment and disputes, protected PDF receipts, and usable or damaged returns.
- PostgreSQL enforces one open assignment per asset. Custody transitions and audit entries are transactional. Search retains legacy IDs, and staff views are scoped to the recipient.
- Local checks covered the locked install, lint, type checks, production builds, all 32 automated tests, clean migration, repeat migration and Prisma drift. An upgrade from Phase 4 preserved existing catalog definitions and account roles. Chromium verified the full laptop walkthrough with synthetic sign-in, including a denied receipt download for a different employee.
- The Prisma PostgreSQL adapter emits a driver deprecation warning during custody reads. Recheck compatibility before a future pg 9 upgrade. The audit gate passed with zero high or critical findings.
- Transfers and signed attachments follow in Phase 8. Inspection and release actions follow in Phase 9.

## Phase 6 — Consumable stock

- Added append-only consumable movements, exact unit conversions, atomic paired transfers, linked usable returns, adjustments and reversals. PostgreSQL prevents negative stock. The stock screen compares posted on-hand quantities with the ledger.
- Added per-location reorder policies, low-stock alerts and suggestions that account for manually recorded expected inbound. Automated purchasing is the next milestone.
- Verified all 41 automated tests, including concurrent issues, exact conversion and transfer, duplicate retries, low-stock calculation, and storage guardrails. Clean and repeat migration plus Prisma drift passed. The Phase 5 upgrade preserved an open asset assignment and created no stock entries. Chromium confirmed the two-box receipt, five-unit issue, six-unit transfer, reorder suggestion and ledger reconciliation. The audit gate found zero high or critical findings.

## Phase 7 — Requests and purchasing

- Added staff requests, stock checks, stock fulfillment, and independently approved purchase orders.
- Added repeat-safe partial receipt and correction through the asset and stock transaction paths. Reorder estimates prefer outstanding issued orders.
- Verified lint, type checks, production builds, all 45 tests, migration replay and schema drift. The Phase 6 upgrade preserved the existing stock balance. Chromium verified request submission through an independently approved and issued order and a partial receipt with four tags and six units due. The audit gate reported zero high or critical findings.
- Added a Windows WSL 2 guide. The next milestone is Phase 8 custody transfers and employee clearance.

## Phase 8 — Custody transfers and employee clearance

- Added transfers to employees, departments and accountable locations. Department and location transfers require a delegate. Each transfer closes the outgoing handover and opens a successor with its own acknowledgment.
- Added private signed PDF attachments with bounded uploads, duplicate detection and audited access.
- Added explicit HR department coverage and independent IT access confirmation. Starting clearance revokes application access. Outstanding employee or delegate custody blocks closure until resolved.
- Verified both production builds, 47 automated tests, clean and repeat migrations, and schema drift. An upgrade from Phase 7 preserved an open handover and an audit record. Chromium confirmed departmental transfer, PDF attachment, session revocation, physical return, IT confirmation and HR clearance.

## Phase 9 — Asset maintenance and disposition

- Added scoped employee fault reports with an optional photo, IT inspection and repair, traceable physical custody and release.
- Added missing asset investigation, recovery and independently approved dispositions. Finalized losses discharge custody and can unblock employee clearance.
- Verified both production builds, 49 automated tests, clean and repeat migrations, and Prisma drift. A Phase 8 upgrade preserved an open handover. Chromium verified employee fault reporting through vendor repair and independent write-off, including incident history.

## Phase 10 — Opening inventory and pilot rehearsal

- Added bounded, reviewed CSV imports for tagged opening inventory, existing custody and consumable balances.
- Added independently reviewed reconciliation for stock differences and missing tagged assets, plus a location-filtered inventory summary.
- Added staff exercises, source reconciliation and isolated restore instructions. The company-supervised run remains pending.
- Verified both builds, 51 automated tests on fresh PostgreSQL, clean and repeat migrations, and Prisma drift. The Phase 9 upgrade preserved an open handover. Chromium verified CSV commit, independent count correction and a filtered summary. The isolated PostgreSQL restore preserved counts, ledger-balance and attachment digests, and scoped access checks.

## Phase 11 — Supplier sourcing and samples

- Added a quotation minimum captured on new requests, delivered PKR comparison, documented higher-cost selection and independent exception review.
- Added required sample receipt, delay, evaluation and private PDFs. Existing purchase requests retain their original workflow.
- Verified both builds, 53 automated tests, clean and repeat migrations and Prisma drift. Upgrading from Phase 10 preserved four existing purchase orders and four requests. Chromium verified comparison, sample receipt and evaluation, independent supplier exception approval and purchase order approval.

## Phase 12 — Procurement finance

- Added department budgets, versioned approval thresholds, and independent second approval for higher-value orders.
- Added foreign-currency quotations, native and PKR landed costs, proportional actuals, and independently reviewed supplier credits.
- Verified both builds, lint, type checks, 54 automated tests, clean and repeat migrations, and Prisma drift. The Phase 11 upgrade preserved seven legacy orders. Chromium verified landed costs, two independent approvals, partial receiving, supplier credits, and reconciled budget balances.

## Phase 13 — Restricted software licenses

- Added software license entitlements, restricted access and grants, renewal windows, and license clearance tasks.
- Verified 55 tests, production builds, lint, type checks, clean and repeat migrations, and Prisma drift. Chromium verified registration, renewal notices, access grants and scoped exit clearance.

## Phase 14 — Inventory labels and barcode lookup

- Added local Code 128 PDFs for permanent asset tags, consumable items and bins, including A4 and individual layouts and reprints.
- Added keyboard and manual lookup and browser camera support where Code 128 detection is available.
- Verified 56 tests, both builds, lint, type checks, and the dependency gate. Chromium verified simulated keyboard and camera scans, camera cleanup, and PDF download. PDF inspection confirmed the readable company name, asset tag and requested size. Physical device trials remain pending.

## Phase 15 — Blind inventory counts

- Added location and category counts, independent counters, and spot checks. Inventory endpoints and label lookup are blocked for the assigned account while a count is open.
- Added cutoff comparison, recount history, variances and independent stock corrections and missing-asset investigations.
- Verified 57 tests, production builds, lint, type checks, migration replay and Prisma drift. Chromium verified the blind workflow, stock correction, and missing-asset investigation after an independent decision.

## Phase 16 — Dashboards and reports

- Added role-scoped dashboards and reports for monthly procurement, asset holdings, low stock, repair outcomes and restricted license use.
- Added bounded role-checked CSV and Excel exports with formula handling and auditing.
- Verified 58 tests, builds, lint, type checks, migration replay and schema drift. Chromium confirmed report filtering, CSV and Excel downloads, and the low-stock request shortcut. Reading the generated workbook verified the numeric suggestion.

## Phase 17 — Administration and audit review

- Added a dedicated administration workspace, authorized audit filters and review, and keyboard navigation improvements.
- Verified 59 tests, builds, lint, type checks, migration replay and Prisma drift. Chromium verified audit filters and keyboard focus. Axe found no violations in its selected WCAG A and AA rules on the administration and audit screens.

## Phase 18 — Cross-module integrity and performance

- Verified 59 tests, both builds, lint, type checks, migration replay and drift. The read-only integrity check passed against integration fixtures. Production dependencies had zero advisories. See the [review](INTEGRITY_REVIEW.md) for query plans, coverage and the Prisma adapter limitation.

## Phase 19 — Production deployment and recovery

- Added the Compose image bundle, least-privilege database startup, readiness checks, log rotation, backups and isolated recovery instructions.

## Phase 20 — Migration rehearsal and operator acceptance

- Restored a synthetic Phase 18 database into an isolated PostgreSQL 17 database. Verified custody, stock, purchasing, license totals and stored attachment integrity against the source. A deliberately failing SQL change rolled back without changing the evidence.
- Added [operator training and acceptance exercises](UAT.md), a repeatable read-only comparison query and a rehearsal-only migration command. Company participation and approval remain pending.

## Phase 21 — Clean checkout and handover

- Installed dependencies and generated Prisma in a fresh clone. Verified ESLint, TypeScript, both builds, 59 tests, migration replay and drift, formatting, secret lint and the high-severity dependency gate against the release candidate on disposable PostgreSQL 17.
- Added the [handover](HANDOVER.md), two synthetic demo journeys, the [architecture and access guide](ARCHITECTURE.md), and the release decision. The candidate is ready for synthetic evaluation. Live rollout awaits documented company acceptance.

## Role-based demonstration workspace

- Redesigned the front page and added a sign-in chooser and dedicated landing routes that show each account's available modules. Direct web routes check the signed-in user's scope before opening.
- Added a private preview launcher for separate Administrator, Employee and HR demo accounts backed by the existing role and session checks. The regular API does not advertise or accept demo credentials.

- Verified 61 tests, migration replay on disposable PostgreSQL, API and web builds, and direct API permissions for the three demo accounts.

- Added Back to workspace on every module page. Chromium verified keyboard navigation back to the correct home for Administrator, Employee and HR across eight module pages. The session remained active.

## Product benchmark and operational queues

- Compared every module with [Snipe-IT, Odoo, Zoho Inventory and IBM Maximo](PRODUCT_BENCHMARK.md). Prioritized work queues and kept larger workflow changes tied to the company pilot.
- Resolve the session before rendering the workspace. Added role-scoped module search, shortcuts to active work, order and clearance queues, maintenance status filtering and report bookmarks.

## Operational deadlines and scheduled counts

- Added asset return and clearance due dates, supplier promises and tracking references, overdue delivery queues, scoped in-app reminders and count schedules.
- Counts start at reviewer request on or after the due date. One-time schedules close after starting, recurring schedules advance, and start retries reuse the existing occurrence. See the [operational guide](OPERATIONAL_DEADLINES.md).

- Verified the migration on a clean database and the existing synthetic preview. Migration replay and Prisma drift passed. Chromium verified the reminders and module controls for Administrator, Employee and HR.

## Stock lots and preventive maintenance

- Added optional lot tracking for consumable stock, purchasing receipts and fulfillment. The ledger projects lot balances by location and blocks expired stock from issue. See the [stock ledger guide](STOCK_LEDGER.md).
- Added recurring equipment service schedules, completion history, archiving and scoped workspace reminders. See the [maintenance guide](MAINTENANCE.md).
- Added synthetic expired and current stock lots, a near-expiry lot, and overdue, upcoming and completed equipment service examples. See the [handover guide](HANDOVER.md).

## Equipment requests, onboarding and department approval

- Added scoped HR equipment onboarding and department review for new requests, including approval, rejection, withdrawal and audit history.
- Preserved the existing stock-shortfall, purchasing, stock ledger and custody workflows. Request progress includes partial fulfillment and outstanding tagged handover acknowledgment. See the [equipment request guide](EQUIPMENT_REQUESTS.md).

## Return and service operations

- Added employee return requests, physical verification for requested and offboarding returns, and a department-scoped HR return checklist.
- Added technician assignment, restricted service actions, and equipment warranties with scoped expiry reminders.

## Navigation, reporting and Finance

- Added a responsive role-filtered sidebar and workspace action counts.
- Added stock-by-location, net consumption, returns, and warranty reports with scoped exports.
- Added a Finance Manager role and versioned Finance sign-off controls for purchase orders.

## QR labels and release acceptance

- Added QR labels alongside Code 128 and selected camera formats based on browser support.
- Added an operator release verifier and a role-by-role checklist for reconciliation, physical scanning and company acceptance.

## Complete demo role roster

- Added distinct demo sign-ins for all ten product roles and retained the Administrator walkthrough. Each dedicated account opens a role-specific workspace and uses the ordinary resource permissions.
- Added a repeatable seed for the isolated preview and documented the role journeys.

## Client Services onboarding demo

- Added a dedicated new-hire sign-in and seeded pending, approved and completed onboarding cases. The preview includes three supplier quotations and a Finance review for a field tablet, plus a loan-laptop repair assigned to the Technician.
- Documented the role handoffs and the repeatable seed in the [demo guide](DEMO_SIGN_IN.md).

## Welcome experience and user stories

- Redesigned the welcome page, role picker and dashboard module cards, and added an interactive overview of the new-hire workflow.
- Added [user stories](USER_STORIES.md) linking core staff goals to acceptance criteria and existing requirements.

- Verified the role picker, onboarding preview, mobile layouts and HR sign-in in Chromium. Axe found no violations in its selected WCAG A and AA rules on the welcome and sign-in views.

## In-app workspace usability

- Reviewed the dashboard and all 15 module routes. Unified the workspace navigation, module headers, forms and status presentation. Fixed off-screen content in maintenance and dashboard reminders on narrow layouts.
- Added scoped request search, item names, fulfillment progress, next steps and expandable history. The stock receipt form now enables expiry only when a lot is entered.
- Verified all 16 signed-in routes at 320, 390 and 1440 pixels in Chromium without horizontal page overflow. Ran the purchasing integration suite against a disposable PostgreSQL database.

## Excel delivery receipts

- Added an Excel template, row validation, a Stores review screen and transactional multi-line receipt posting.
- Each receipt flows through the existing stock ledger and audit system. A batch audit identifies the related movements, and confirmed sheets can be safely retried.
- Verified all 68 backend tests on disposable PostgreSQL, including rollback and concurrent retries. Chromium passed a two-line delivery with a real Excel date and confirmed the updated balances and movement history. The receipt review passed the selected WCAG A and AA checks at 390 and 1440 pixels.

## Workspace notifications and themes

- Added a signed-in toolbar that combines role-scoped reminders and actionable work queues. Read status is stored per account in each browser.
- Added Light, Dark and System themes across signed-in workspaces in both standard and demo deployments.
- Refreshed the sidebar and dashboard and added twelve demo walkthroughs with role handoffs, screen links and expected results. The demo seed includes a Design Manager login and an employee supply request alongside the Client Services cases.
- Verified 68 backend tests. Chromium exercised theme persistence, System mode, keyboard dismissal and read status on the standard workspace. The demo guide passed the selected accessibility checks, and the Employee, Design Manager and Stores completed a three-notebook request against isolated PostgreSQL.

## Workspace routing and parallel role sign-ins

- Added canonical sign-in and workspace routes and kept existing dashboard links working. Clarified sidebar group and child navigation in all workspaces.
- The Windows demo launcher serves a second loopback hostname backed by the same isolated database, with independent host-only sign-ins. Request and order queues refresh while visible.
- Added section and module icons and role-focused dashboard metrics. Procurement sees stock still due and overdue deliveries, and Executive sees the queue ready for spending review after any required Finance sign-off.
- Verified in one Chromium session that two tabs kept different role sign-ins, requests and approvals refreshed without a page reload, and signing out stayed local to its host. Checked dashboard insights for all ten roles and the selected accessibility rules in light and dark mode.

## Midnight navy and electric blue theme

- Applied shared color tokens to the welcome page, sign-in, workspace navigation, dashboard and module controls. Kept status labels and colors distinct across light and dark workspaces.
- Verified the welcome, sign-in, HR dashboard and purchasing screens in Chromium. The selected accessibility checks passed, including mobile purchasing in both themes.

## TallyDock branding

- Added the TallyDock name and inventory tray mark to the README and application. Browser tabs use the same mark as the workspace.
- Verified the production frontend in Chromium on the welcome page, mobile sign-in, light and dark workspaces, and purchasing.
