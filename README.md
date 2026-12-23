# TallyDock

![](frontend/app/icon.svg)

**Inventory and asset management**

An internal application for office equipment custody, quantity stock, purchasing, maintenance and employee clearance. See the [pilot proposal](docs/PROPOSAL.md) and [delivery status](docs/PROGRESS.md).

Start with the [handover guide](docs/HANDOVER.md) for the release decision and demo journeys. The [architecture guide](docs/ARCHITECTURE.md) describes the application, data and access model. The [user stories](docs/USER_STORIES.md) link staff workflows to their acceptance criteria. For server installation and recovery, follow the [production runbook](docs/PRODUCTION.md).

The [product benchmark](docs/PRODUCT_BENCHMARK.md) compares every module with established inventory systems and records improvements and remaining product decisions.

## Product screenshots

Screenshots are from the running TallyDock demo and use synthetic data.

### Welcome page

![TallyDock welcome page with the workspace sign-in and onboarding walkthrough](docs/screenshots/tallydock-welcome.png)

### HR workspace

![TallyDock HR dashboard in dark mode with onboarding requests, clearance reminders, and role navigation](docs/screenshots/tallydock-hr-workspace.png)

### Stores stock ledger

![TallyDock stock ledger showing on-hand quantities, low-stock alerts, and suggested reorder quantities](docs/screenshots/tallydock-stock-ledger.png)

## Local development

Windows users can follow the [WSL 2 setup guide](docs/WINDOWS_LOCAL.md).

Use Git, Node.js 24, npm 11, Docker and Docker Compose v2 on Linux or a compatible shell.

```sh
npm ci
git config commit.template .gitmessage
cp deploy/.env.example deploy/.env
cp backend/.env.example backend/.env
```

Edit the two ignored files. Set `POSTGRES_PASSWORD` in `deploy/.env`. In `backend/.env`, set `DATABASE_URL` to a connection URL that begins with `postgresql://` followed by `inventory:<password>@127.0.0.1:5432/inventory?schema=public`. Replace `<password>` with the same password, percent-encoded if needed. Keep the database port consistent across both files.

```sh
docker compose --env-file deploy/.env -f deploy/compose.yml up -d --wait
npm run db:generate
npm run db:migrate -w backend
npm run build -w backend
npm run start -w backend
```

In another terminal, run `npm run dev -w frontend` and visit [TallyDock](http://localhost:3000). The web shell reports whether the API and migrated database are reachable. If the API uses a different port, copy `frontend/.env.example` to `frontend/.env` and set `INVENTORY_API_ORIGIN`.

For endpoints and test setup, see the [API README](backend/README.md). To pause the local database while preserving its data, run `docker compose --env-file deploy/.env -f deploy/compose.yml stop`.

`npm run check` verifies formatting, scans tracked files for secrets and audits dependencies. Use `npm run format` to apply formatting. Husky runs staged checks and validates commit messages locally. See [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md) before sharing changes.

For staff sign-in and account administration, configure the backend and same-origin routing using the [authentication guide](docs/AUTHENTICATION.md).

The [catalog guide](docs/CATALOG.md) covers organization and location setup, item definitions, staff records and validated employee CSV imports.

The [asset custody guide](docs/ASSET_CUSTODY.md) covers registration, issue, transfers, signed PDFs and returns. The [employee clearance guide](docs/CLEARANCE.md) covers department access, outstanding assets and departure confirmation. The [maintenance guide](docs/MAINTENANCE.md) covers repairs, missing assets and independently approved dispositions.

The [pilot staff guide](docs/PILOT.md) covers opening inventory, reconciliation and isolated recovery.

The [stock ledger guide](docs/STOCK_LEDGER.md) covers consumable movements, unit conversions, reconciliation and reorder policy.

The [purchasing guide](docs/PURCHASING.md) covers stock-aware requests, approvals, issued orders and partial receiving.
