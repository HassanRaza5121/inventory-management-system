# Office Inventory Management System

An internal application for office equipment custody, quantity stock, purchasing, maintenance and employee clearance. See the [pilot proposal](docs/PROPOSAL.md) and [delivery status](docs/PROGRESS.md).

## Phase 1 setup

Use Git, Node.js 24 and npm 11 on Linux or a compatible shell. In a checkout with a Git working tree, run:

```sh
npm ci
npm run check
git config commit.template .gitmessage
```

Use `npm run format` to apply formatting. The repository checks cover formatting, secret detection on tracked files and dependency audit. Husky runs staged checks and validates commit messages when committing locally.

Phase 2 introduces the application and the local PostgreSQL setup. See [Contributing](CONTRIBUTING.md) and [Security](SECURITY.md) before sharing changes.
