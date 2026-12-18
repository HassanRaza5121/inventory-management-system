# API

The NestJS HTTP API lives in `src`. Prisma uses the PostgreSQL adapter and generates its client into the ignored `src/generated/prisma` directory. Regenerate the client after changing the schema. Run `npm run build -w backend` before starting the API. The optional `dev` command restarts from compiled output when it changes.

| Endpoint                | Response                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `GET /api/health/live`  | `200` when the API responds, independent of database state.                           |
| `GET /api/health/ready` | `200` when the database and initial schema are accessible, or `503` when unavailable. |
| `GET /api/docs`         | Swagger UI when deliberately enabled on the development loopback listener.            |

Errors have `statusCode`, `message` and `requestId`. The server assigns each request ID and returns it in `X-Request-Id`. To enable Swagger locally, set `NODE_ENV=development`, leave `API_HOST=127.0.0.1`, and set `API_DOCS_ENABLED=true` in the ignored backend environment file. Keep docs disabled on shared hosts until authenticated access is in place.

## Verification

Run `npm run db:generate`, `npm run lint`, `npm run typecheck` and `npm run build` from the repository root. For database checks, apply the migration twice against a new disposable PostgreSQL instance of the same major version as Compose. The second application should report zero pending migrations. Run `npm run db:drift -w backend` to compare the resulting database with the Prisma model. Jest integration tests use `TEST_DATABASE_URL` explicitly. Point it at that disposable migrated database and keep the default `postgres` database in the same instance unmigrated for the readiness test. Run `npm test`. The suite writes synthetic audit rows.

## Audit events

Call `AuditService.append` with a Prisma transaction client inside the transaction that performs the business change. The service accepts explicit actor, action, entity and request identifiers. Null actor IDs denote machine activity. Use opaque identifiers and keep raw request bodies, credentials and personal details out of audit records. PostgreSQL blocks updates, deletes and truncation through its audit trigger. The local Compose account owns the schema for developer convenience. Provision separate migration and restricted application roles before a shared deployment. PostgreSQL administrators with DDL privileges can still change the trigger and are responsible for restricted administration and retention.

## Authentication

See the [authentication guide](../docs/AUTHENTICATION.md) for Entra registration, database-backed sessions, account administration, emergency access and the local verification setup.
