# Production deployment and recovery

Run the bundle on a maintained Docker host with a trusted HTTPS reverse proxy. On Windows, prepare and run commands inside WSL 2. The web service binds to host loopback. Configure the proxy to forward the public HTTPS origin to that port. The API and PostgreSQL stay on private container networks. An Entra redirect URI uses the public origin followed by `/api/auth/entra/callback`.

## First installation

1. Copy `deploy/.env.production.example` to a protected file outside the checkout. Set a different URL-safe random password for each database role. Set the HTTPS origin, Entra settings and release image tag. Keep emergency access disabled unless the approved recovery procedure requires it.
2. From the checkout, validate and build the Compose configuration. Use the same Compose project name throughout.

```bash
docker compose --env-file /secure/inventory.env -f deploy/compose.production.yml config --quiet
docker compose --env-file /secure/inventory.env -f deploy/compose.production.yml build
docker compose --env-file /secure/inventory.env -f deploy/compose.production.yml up -d --wait
```

If the build network uses an approved TLS inspection proxy, add its CA bundle to the `api`, `web` and `migrate` builds as the BuildKit secret `build_ca` in a local Compose override. The CA is used for package and Prisma downloads during the build.

PostgreSQL creates separate bootstrap, migration and runtime roles on the first startup of a new volume. The migration job applies the stored schema as the migration owner before the API starts. The runtime user can execute application operations and read migration status. Audit and stock history retain their database protections. Changing a password in the environment file after initialization also requires rotating the corresponding database role.

Confirm `/api/ready` through the trusted HTTPS origin. Check the Compose health status and service logs. Configure host monitoring to alert on repeated readiness failure, backup failure and low disk space. Container logs use rotation. Verify Entra sign-in and recovery with approved accounts before loading live inventory.

## Backup and isolated recovery

Copy backups to separate encrypted storage under the approved retention policy. Keep database backups and metadata together. The database backup contains stored handover, incident and supplier attachments.

```bash
deploy/backup-production.sh /secure/inventory.env /secure/backups/inventory.dump
deploy/restore-rehearsal.sh /secure/inventory.env /secure/backups/inventory.dump rehearsal_sample
```

The rehearsal creates a new database and runs the stock, custody, purchasing and license integrity check. Verify approved account access and attachment digests before treating a restored environment as usable. Schedule backups and restore drills according to the organization’s approved recovery targets.

## Upgrade and rollback

Capture a verified pre-upgrade backup and the running image tag. Build the new images under a new tag, run the migration in an isolated restore, and verify readiness and inventory integrity. During the approved maintenance window, apply the prepared release and recheck the endpoints and role access. If the schema is incompatible with the previous application version, restore the pre-upgrade data into a new isolated target and pair it with the saved image tag. Confirm restored data and cutover authorization before switching traffic.

The company must approve the HTTPS endpoint, Entra mapping, storage, monitoring, recovery targets and operator responsibilities before a live rollout.
