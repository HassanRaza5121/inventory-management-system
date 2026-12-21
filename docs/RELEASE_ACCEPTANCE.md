# Production release acceptance

This procedure follows the [deployment runbook](PRODUCTION.md) and [migration rehearsal](UAT.md). Use the exact release commit and a disposable rehearsal database before requesting office rollout. Keep evidence and backups in approved restricted storage.

## Reconcile and prove recovery

1. Record the release commit, PostgreSQL version, source database, cutoff time and test operator. Confirm the approved backup location and recovery targets with IT.
2. On a deployment of this release, configure the operator's PostgreSQL connection with the normal libpq service or protected environment. Run `deploy/verify-release.sh https://inventory.example.com > before.txt`. The verifier checks trusted HTTPS readiness and database integrity, then prints aggregates and digests. It does not write to the application or database.
3. Create a backup, restore it into an isolated database and run the same check through the isolated app. Compare the resulting manifests with `diff -u before.txt after.txt`. If the source predates this release, compare the shared metrics from [the compatibility evidence query](../deploy/checks/rehearsal-evidence.sql) and start the new evidence baseline after the migration.
4. Record actual backup time, recovery time, access retest, discrepancies and rollback result. Verify monitoring routes and who receives readiness or backup failures. Preserve the previous compatible image and backup until acceptance.

## Role walkthrough

| Sign-off owner                    | Demonstrate and record                                                                                                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HR and Department Manager         | Submit a multi-item new-hire request, show an out-of-scope denial, approve and review the decision history.                                                                  |
| Stores and employee               | Fulfill the available lines, acknowledge a tagged handover, request a return, verify serial and accessories, and reconcile the resulting stock and custody.                  |
| IT Head and technician            | Assign an incident, deny a different technician, record a repair and warranty expiry, then record an authorized release.                                                     |
| Finance, Purchasing and Executive | Enable Finance sign-off in a rehearsal policy, separate Finance and Executive actors, issue and receive an approved order, and reconcile the spend export.                   |
| IT operations and Stores          | Test Entra identities, supported browsers, QR and Code 128 print size, keyboard scanners and camera scanning through trusted HTTPS. Record the physical devices and results. |
| Sponsor                           | Approve the physical opening counts, migration exceptions, permissions and operating procedures. Record the cutover decision and rollback authority.                         |

A production sign-off needs the named participants, approved Entra tenant and company endpoint, physical inventory and devices, and acceptance evidence from the office.

## Notifications and integrations

- Use scoped in-app reminders for the initial rollout. An email or Teams integration needs an approved tenant, sender, recipient rules and retention decision before enabling outbound delivery.
- Use the validated [directory CSV import](CATALOG.md) for HR exchange. Use the audited [procurement reports](REPORTS.md) for accounting reconciliation. Keep automated vendor synchronization separate until the company names the systems and approves field mapping, identities, retry rules and audit requirements.
- Use recognized purchase costs and commitments for operational spending. Finance must approve valuation and depreciation methods before any accounting values or journal entries are calculated.

## Synthetic rehearsal record

The latest synthetic purchasing and custody fixtures were restored into a fresh PostgreSQL database. The source and restored copies passed the integrity checks. All 21 evidence entries matched, including nine tagged assets, eight ledger entries, and one recorded Finance sign-off. Both Code 128 and QR PDF layouts passed automated generation tests. Physical print and camera trials are part of office acceptance.
