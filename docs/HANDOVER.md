# Office Inventory handover

## Release decision

The application is ready for synthetic evaluation. Company rollout requires a supervised pilot, approved Entra identities and role mapping, a reconciled opening count, tested physical devices, agreed monitoring and recovery targets, and sponsor sign-off. IT owns rollout and recovery. Stores and HR own their operating procedures. Purchasing and Finance own the approval policy and financial reconciliation.

## Install and operate

| Need                                            | Guide                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| First setup on Windows                          | [WSL 2 setup](WINDOWS_LOCAL.md)                                                 |
| Deployment, access and rollback                 | [Production runbook](PRODUCTION.md) and [authentication](AUTHENTICATION.md)     |
| Prepare opening balances and a supervised pilot | [Pilot](PILOT.md) and [user acceptance](UAT.md)                                 |
| Understand roles and dependencies               | [Architecture and access](ARCHITECTURE.md)                                      |
| Verify current behavior                         | [Requirements and evidence](REQUIREMENTS.md) and [delivery status](PROGRESS.md) |
| Review decisions still needed                   | [Open decisions](OPEN_ITEMS.md)                                                 |

At rollout, configure company DNS to point the approved hostname at the HTTPS proxy. Restrict inbound access to authorized office networks or the corporate VPN. Use a certificate that all approved desktops and phones trust, and verify it on the devices planned for scanning. Keep the web application's loopback port, the API, and PostgreSQL private. Follow the [production runbook](PRODUCTION.md) for readiness, backup retention, release changes, and rollback.

## Demonstrate two journeys

Use the [demo sign-in guide](DEMO_SIGN_IN.md) to switch between the Administrator, Employee and HR workspaces.

Use synthetic inventory and separate test actors for every independent approval.

1. **Tagged laptop.** An employee submits a request. Purchasing captures the supplier and prepares the purchase order. An independent approver accepts it. Stores receives the laptop and records its permanent tag. IT issues it, and the employee acknowledges it. Confirm the API denies an unrelated employee’s attempt to open the handover. The holder reports a fault, IT records repair, and the physical return clears the obligation before HR completes clearance. Review the tag's custody and repair history.
2. **Boxed stationery.** Stores configures an approved conversion from box to base units, receives a box, and issues individual units until the low-stock threshold is reached. Repeat the same issue with the original request key and verify the balance changes once. Reconcile a blind count with a second operator and locate the posted change in the stock ledger and audit history.

Record the observed results with the [user-acceptance checklist](UAT.md). Use the role-scoped audit and exports to confirm the outcomes.

## Verification record

The fresh GitHub checkout used Node.js 24, npm 11, Docker Compose 2 and PostgreSQL 17. Dependency installation from the lockfile, Prisma validation, clean and repeat migration, schema drift, lint, type checks, both production builds and 59 tests passed. The deployment rehearsal also verified readiness, restricted runtime permissions and recovery of a synthetic record in six seconds. This timing describes the small rehearsal fixture.

Earlier Chromium checks covered purchasing, custody, stock counts, reports, administration and audit scenarios with synthetic identities. The Windows WSL 2 instructions use the same Linux commands. Physical devices, a Windows host, production TLS and live Entra authentication remain company acceptance checks.

## Lot and preventive maintenance demo

Sign in as **Administrator**. Open **Stock ledger → Lots and expiry** to compare the expired, near-expiry and in-date screen-cleaning kit lots. Open **Asset maintenance → Preventive maintenance schedules** to see an overdue UPS load test, upcoming projector cleaning, and recorded UPS self-test under **Service history**.

To reload these examples on the existing local synthetic demo instance, run `node backend/scripts/seed-tracking-demo.mjs` from the repository root after building the backend and applying the migrations. The script expects the demo catalog and equipment, an active Administrator demo sign-in, and the local web app on port 3000. If the origin guard uses a different public origin, set `AUTH_PUBLIC_ORIGIN` to the same value used by the demo API. For another local port, set `INVENTORY_DEMO_URL`.
