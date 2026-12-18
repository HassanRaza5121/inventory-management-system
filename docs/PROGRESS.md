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
- Live Entra tenant, directory mappings, shared HTTPS and final operator recovery drills remain pending. Next milestone is Phase 4 catalog and employee data.
