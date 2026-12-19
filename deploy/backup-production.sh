#!/bin/sh
set -eu
if [ "$#" -ne 2 ]; then
  printf '%s\n' 'Usage: backup-production.sh ENV_FILE NEW_DUMP_PATH' >&2
  exit 2
fi
env_file=$1
destination=$2
if [ -e "$destination" ]; then
  printf '%s\n' 'The backup destination already exists.' >&2
  exit 2
fi
umask 077
temporary=$(mktemp "${destination}.partial.XXXXXX")
trap 'rm -f "$temporary"' EXIT
compose_file="$(dirname "$0")/compose.production.yml"
docker compose --env-file "$env_file" -f "$compose_file" exec -T db \
  pg_dump -U inventory_bootstrap -d inventory -Fc --no-owner --no-acl > "$temporary"
ln "$temporary" "$destination"
printf '%s\n' "Inventory database saved to $destination"
