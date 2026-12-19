#!/bin/sh
set -eu
if [ "$#" -ne 3 ]; then
  printf '%s\n' 'Usage: restore-rehearsal.sh ENV_FILE DUMP_PATH rehearsal_NAME' >&2
  exit 2
fi
env_file=$1
dump=$2
target=$3
case "$target" in rehearsal_?*) ;; *) printf '%s\n' 'Use a new database beginning with rehearsal_.' >&2; exit 2 ;; esac
case "$target" in *[!a-z0-9_]*) printf '%s\n' 'Use lowercase letters, digits and underscores in the rehearsal name.' >&2; exit 2 ;; esac
if [ "${#target}" -gt 63 ] || [ ! -s "$dump" ]; then
  printf '%s\n' 'Use a PostgreSQL database name up to 63 characters and a nonempty dump.' >&2
  exit 2
fi
compose_file="$(dirname "$0")/compose.production.yml"
check_file="$(dirname "$0")/checks/inventory-integrity.sql"
run_db() { docker compose --env-file "$env_file" -f "$compose_file" exec -T db "$@"; }
run_db createdb -U inventory_bootstrap -O inventory_migrator "$target"
run_db pg_restore --exit-on-error --single-transaction --no-owner --no-acl \
  -U inventory_bootstrap --role inventory_migrator -d "$target" < "$dump"
run_db psql -v ON_ERROR_STOP=1 -U inventory_bootstrap -d "$target" < "$check_file"
