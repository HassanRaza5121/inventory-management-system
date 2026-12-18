# Inventory pilot staff guide

Use the [Windows setup guide](WINDOWS_LOCAL.md) for a local Windows rehearsal. Use synthetic data in one storage location. The sponsor identifies the participating staff, cutoff, source owner, and reviewer before the supervised run.

## Opening inventory

1. Prepare active catalog items, employees, and rooms, areas or bins. Confirm stock precision in the stock settings before preparing the CSV.
2. As IT Head, open **Opening inventory and reconciliation** and download the template. Use one row per physically verified tagged asset and one row per consumable item and location.
3. Asset rows use `ASSET`, an item code, location code, legacy identifier, optional serial, and a condition of `NEW`, `GOOD`, `FAIR` or `DAMAGED`. Enter an employee reference for an already issued usable asset. Leave quantity empty. The system creates a permanent asset tag and retains the legacy identifier.
4. Stock rows use `STOCK`, an item code, a location code and a positive quantity in the item’s base units. Leave the asset-specific fields empty. Opening stock posts to the ledger without creating a purchase order.
5. Validate the file and review every row. Compare the row count, legacy identifiers, serials, holders and quantities against the signed baseline. Download and resolve validation issues. A preview covers one file and one operator for 15 minutes. This pilot accepts UTF-8 CSV up to 48 KiB and 100 records per batch.
6. Commit the reviewed file. Keep the batch reference, legacy-to-new tag list and resulting stock positions in the reconciliation record. A repeat of a successful commit returns the same result. If a reference or position changes before commit, review a new preview.

## Reconcile physical inventory

1. Run the **Inventory summary** for the pilot location. Compare asset counts and tags against the verified baseline. Review balances and movement references in the stock ledger. Ledger mismatches compare posted stock entries against the maintained balance.
2. Stores or IT submits a missing tag or a stock count difference with its evidence reference. An Executive who did not submit the discrepancy reviews the expected and observed values and records a decision.
3. An approved stock difference creates one audited adjustment. Approval for a missing tag opens a maintenance investigation and retains outstanding custody. A later loss or write-off requires its own decision. If the recorded inventory changes during review, recount and submit a new discrepancy.
4. Repeat the reports and compare the totals. Record unexplained differences, the next owner and a retest date.

## Supervised run

| Staff role    | Exercise                                                                | Evidence to record                                                          |
| ------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| IT Head       | Import a held laptop and a consumable opening                           | Import result, tag mapping, ledger reference and rejected stale preview     |
| Stores        | Issue, transfer and return a laptop. Receive part of an approved order. | Custody history, delivery reference and remaining order quantity            |
| Employee      | Acknowledge custody, attach evidence and report a fault                 | Scoped handover and incident                                                |
| HR and IT     | Start clearance, check obligations, then complete actions               | Session cutoff, outstanding custody and final result                        |
| Executive     | Independently review a stock adjustment and maintenance disposition     | Reviewer identity, reason and before and after totals                       |
| IT Operations | Rehearse isolated restore and access checks                             | Backup and restore durations, reconciliation, attachment checks and results |

Record participant roles, expected and observed results, failures, action owner, and retest outcome. Live accounts, physical checks, acceptance and go-live require the project owner’s separate authorization.

## Isolated recovery rehearsal

Run from the repository’s local development setup. The examples use the Compose PostgreSQL service and a clean destination database named `inventory_restore_rehearsal`. Confirm the source and destination first, and keep the backup outside the checkout.

```bash
umask 077
backup_dir="$(mktemp -d)"
docker compose --env-file deploy/.env -f deploy/compose.yml exec -T postgres \
  pg_dump -U inventory -Fc inventory > "$backup_dir/inventory.dump"
docker compose --env-file deploy/.env -f deploy/compose.yml exec -T postgres \
  createdb -U inventory inventory_restore_rehearsal
docker compose --env-file deploy/.env -f deploy/compose.yml exec -T postgres \
  pg_restore --exit-on-error -U inventory -d inventory_restore_rehearsal \
  < "$backup_dir/inventory.dump"
```

Point an isolated API instance at the restored database. Check readiness, compare asset tags, open handovers, stock positions and movement totals, import and reconciliation records, and audit counts. Compare binary attachment digests. Confirm an unauthorized account still fails to read scoped documents and the audit mutation trigger rejects changes. Use a fresh destination for each rehearsal. Record elapsed time and remaining failures.

### Synthetic rehearsal results

The automated rehearsal verified the opening CSV from preview through commit, a separately approved stock count correction, and a location-filtered inventory summary in Chromium. A PostgreSQL 17 restore in the Linux development environment preserved 46 assets, eight open handovers, 29 stock positions, 60 movements, two committed opening batches, seven reconciliation cases and 375 audit entries. Stock-balance and attachment digests matched. The dump took 0.36 seconds and the isolated restore took 1.14 seconds on this small fixture.

The restored API reported ready. A staff account could sign in and could not read the inventory report or another employee’s signed PDF. The restored database also rejected an audit mutation. A company-supervised run and physical inventory sign-off are pending.
