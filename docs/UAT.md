# Release rehearsal and user acceptance

## Rehearse the upgrade

1. Agree on the source owner, cutoff, legacy ID mapping, opening count, and exception list. Record the existing release, database version, backup timestamp, and intended recovery targets. Use an approved copy and a disposable target with no live traffic.
2. Record the source reconciliation with the [integrity check](../deploy/checks/inventory-integrity.sql) and the [rehearsal evidence query](../deploy/checks/rehearsal-evidence.sql). For example, use `psql -XqAt -f deploy/checks/rehearsal-evidence.sql` from a session configured for the source database. Save the result in restricted storage. It contains aggregates and digests.
3. Create the backup and restore it using the [production procedure](PRODUCTION.md). With the candidate images built, run `deploy/migrate-rehearsal.sh /secure/inventory.env rehearsal_sample`. It applies the candidate's migrations twice to verify there are no pending migrations after the first run. Retain the original database as the rollback reference. Run the integrity and evidence queries again using the rehearsal database connection. Compare the manifests with `diff -u` and investigate any unexpected change.
4. In the isolated deployment, verify role access, readiness, inventory reconciliation, and a sample attachment that an approved operator can open. Record actual restore and verification duration against the approved target. Rehearse switching back to the preserved pre-upgrade data and image. Review the differences before authorizing any cutoff.

The evidence query records stock balances by item and location and an aggregate digest of stored attachment bytes. Run it on schema versions that have the Phase 18 tables. For older schemas, document the source totals before the upgrade and compare the fields available on both schemas.

## Synthetic rehearsal results

The Phase 18 integration database was backed up and restored into a separate PostgreSQL 17 database. The candidate migration image ran twice and found all 16 migrations already applied. The source and restored evidence matched for 28 tagged assets, five open handovers, 36 stock ledger entries, four purchase receipts with nine accepted units, three license entitlements and two active grants. The stock-position and attachment digests matched for the stored handover, fault photo and supplier sample files. The cross-module integrity check passed. A deliberately failing SQL change on the rehearsal database rolled back and the evidence still matched the backup source.

## Train operators and record acceptance

| Participant            | Exercise                                                                            | Expected outcome                                                           |
| ---------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Employee and IT        | Acknowledge a handover, transfer the laptop, and attach signed proof                | The outgoing handover closes and exactly one current custodian is visible  |
| HR and IT              | Start a departure, return the equipment, and confirm clearance                      | Login is revoked and open custody prevents premature clearance             |
| Stores and verifier    | Receive consumables, run a blind count, and review a variance                       | The counter cannot view book quantity, and approved changes post to ledger |
| Purchasing and finance | Compare quotations, approve an order, receive a partial delivery, and review credit | Approval remains independent, and accepted value and budget reconcile      |
| IT and license owner   | Record a fault, complete a repair, and grant or revoke a software entitlement       | Asset history remains visible and license limits and scope are respected   |
| Auditor and IT ops     | Run a report, deny a restricted export, restore a backup, and reconcile data        | Authorized export works, restricted requests are denied, and totals match  |
| Stores and IT          | Print a label and scan with the planned scanners and devices                        | Printed Code 128 labels resolve to the expected asset, item, or bin        |

Use a separate account for each participant. For each exercise, record the date, participant role, scenario, expected result, observed result, evidence location, disposition, defect owner, and retest date. Retain only approved evidence. The sponsor records acceptance and authorizes the point at which the legacy register becomes read-only.

## Company acceptance

Named operators, approved source data, physical opening counts, actual Microsoft Entra access, scanner and printer trials, recovery targets, and the sponsor's sign-off are pending. Use the [pilot guide](PILOT.md) to schedule the supervised session and record exceptions.

For the consolidated checklist covering approvals, QR, service operations and the new release evidence manifest, see [Production release acceptance](RELEASE_ACCEPTANCE.md).
