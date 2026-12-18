# Integration and integrity review

Run the read-only PostgreSQL check in [inventory-integrity.sql](../deploy/checks/inventory-integrity.sql) against an isolated restored or test database. It checks stock-ledger balances, open custody, receipt and supplier-credit totals, and license capacity. The existing integration suite covers origin checks, role scope, restricted attachment and report access, duplicate retries, count blindness, independent approval, and restoration of business invariants.

On disposable PostgreSQL 17 with synthetic data, all 59 tests passed and the integrity query passed. The compiled API files exercised by Jest had 85.72% statement and 65.79% branch coverage. These figures describe the exercised JavaScript and do not measure the browser or the Prisma client. The production-dependency audit found zero advisories. The full audit gate still reports moderate findings in the development test dependency tree.

A filtered audit query on a fixture with 20,000 added events used the new composite index and avoided the prior bitmap scan and sort. Median PostgreSQL execution time for three warm requests went from 1.90 ms to 0.41 ms. This measurement is a query-plan check on this fixture, with no production latency or concurrency target implied.

The traced pg deprecation originates inside Prisma’s PostgreSQL transaction adapter while it loads relations. This release remains on pg 8. Recheck adapter compatibility before moving to pg 9. A supervised user review, physical device checks and production capacity acceptance remain pending.
