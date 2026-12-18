# Working agreement

Start from the [milestone backlog](docs/ISSUES_BACKLOG.md). Keep one milestone active and link each change to its requirement and evidence. Use a short-lived topic branch. Review the staged diff before committing. Use a lowercase imperative Conventional Commit, for example `docs(pilot): record the acceptance scenarios`.

Run `npm run check` and the applicable application checks before review. Add schema checks, application lint, type checks, tests and builds as the relevant code arrives. Record failures and pending checks in the progress log.

Use pull requests against an established main branch. Review permissions, audit impact, migrations and rollback before requesting merge. Verify green CI and respect required reviews. Configure owners and branch protection with the project owner before relying on them. The empty repository bootstrap is recorded in [Decisions](docs/DECISIONS.md).
