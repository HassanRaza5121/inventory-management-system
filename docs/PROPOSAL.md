# Office inventory pilot proposal

The project owner authorized the Phase 0 recommendation as the basis for the MVP and asked to start Phase 1. The engineering brief supplies the assessment requirements and describes an office of roughly 200 employees, two occupied floors out of three, and a LAN-only Linux server operated by IT. The existing register, current practices and company policies still need confirmation. The approved planning assumptions are recorded in [Decisions](DECISIONS.md).

## Business case and pilot boundary

A more structured spreadsheet could improve consistency quickly. An existing tool could reduce delivery time if its purchasing and custody workflows fit. A custom application fits the assessment because it demonstrates requirements gathering, controlled workflows and a complete technical handover. It carries an ongoing maintenance cost that IT should review before rollout.

Start with one store and one department. We expect stores to benefit from accurate custody and on-hand balances, purchasing from a mandatory stock check, and HR from clear return obligations. Demonstrate the system with synthetic data. Ask the sponsor to nominate a pilot reviewer and the IT Head to coordinate stores, HR, purchasing, Finance and participating employees.

| Journey   | Proposed flow                                                                                                                            | Exception to demonstrate                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Receive   | Check stock before requesting a purchase. Approve, order, inspect and post only accepted goods.                                          | A rejected unit stays out of availability and remains due for replacement.                            |
| Issue     | Record a laptop's location, custodian and condition. The recipient acknowledges or disputes the handover. Issue stationery by base unit. | A conflicting issue fails without posting a second movement.                                          |
| Return    | Stores inspects the actual return and HR tracks outstanding items through clearance.                                                     | A damaged return goes to inspection. Access cutoff can precede clearance.                             |
| Maintain  | IT records fault, inspection, repair possession and the authorized outcome.                                                              | Equipment under repair cannot be issued and an unrepairable finding requires independent disposition. |
| Reconcile | Count at a defined cutoff and review differences before posting corrections.                                                             | A missing item stays visible for investigation.                                                       |

Current steps for each journey are unknown. Interview operators about recent examples before adopting rules that depend on their real procedures.

## Scope and evidence

- **Must** cover controlled sign-in, people and locations, catalog, opening balances, tagged assets and quantity stock, request and stock check, approved PO and partial receipts, handover and transfers, returns and clearance, basic repair and independent disposition, low-stock reporting, reconciliation and audit. Rehearse migration and recovery and give staff instructions.
- **Should** retain quotations, approval tiers, budgets, licenses, labels, blind counts, richer reports and imports in the backlog. Promote a dependency if company policy requires it for the pilot.
- **Could** include multiple currencies, landed costs, supplier samples, phone scanning and advanced dashboards after the pilot.
- **Excluded by default** are warranty management, depreciation, idle-asset reports, Kanban, public access, email notifications, native mobile apps and AI.
- Under schedule pressure, defer advanced features first. Keep the core approval and correction paths, access controls and recovery evidence.

Stores will sample physically checked assets and record the fraction whose tag, holder and location all match. IT will track median request-to-completed-issue time for fulfilled requests. HR will count unresolved returnable items at departure. Agree the sampling window, baselines, targets and review date with the named roles before evaluating the pilot.

## Design and demonstration

Use Next.js and NestJS with one transactional PostgreSQL database managed through Prisma. Use a private HTTPS endpoint on Ubuntu LTS with Docker Compose, private database and attachment storage, and encrypted backups on separate storage. Entra ID is preferred pending tenant and network confirmation. The design keeps the inventory ledger, custody history and business events consistent on a deployment IT can operate.

Conceptually a category classifies items. An individually tracked item has assets, each with assignment history and its own physical location. A quantity item records movements by location. An employee request leads to fulfillment or a requisition and an approved order. Order lines can have many receipt lines. Maintenance follows the asset, and clearance follows the employee and their outstanding obligations.

Employees see their own requests and equipment. Stores handles physical inventory. IT handles stock reviews and repairs. HR sees staff within explicit coverage. Purchasing issues orders and independent approvers decide purchases and dispositions. Administration of users and permissions never overrides separation of duties. License details and audit records have separate restricted access.

The first demonstration follows **Assets → Register laptop → Issue → My equipment → Acknowledge → Return → Review history**. A second employee is denied access to the handover. At pilot scope, add a laptop journey through purchasing, repair and clearance, and a stationery journey through receiving, issue, low stock and reconciliation. Show a safe receipt retry.

The initial engineering estimate is 17–28 working days for the first demonstration and 40–65 for pilot scope, assuming one experienced engineer and timely decisions. Live use depends on a reconciled migration, documented operator testing, verified restoration and IT ownership. Keep the old register available for the agreed fallback during cutover. See the [milestone backlog](ISSUES_BACKLOG.md) and [open decisions](OPEN_ITEMS.md).
