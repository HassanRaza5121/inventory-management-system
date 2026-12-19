# Local PostgreSQL

`compose.yml` runs PostgreSQL 17 with a persistent named volume and a port bound to IPv4 loopback. Start it using the [root setup guide](../README.md).

For testing use a separate Compose project and host port so the test volume and connection are distinct from your normal development database. This configuration uses a local development owner account. The eventual LAN deployment requires separate database roles, restricted network ingress, trusted HTTPS, backup and recovery verification.

See the [production guide](../docs/PRODUCTION.md) for the separate Compose bundle, migration job, TLS ingress and isolated recovery.
