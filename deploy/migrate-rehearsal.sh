#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
  printf '%s\n' 'Usage: migrate-rehearsal.sh ENV_FILE rehearsal_NAME' >&2
  exit 2
fi

env_file=$1
target=$2
case "$target" in rehearsal_?*) ;; *) printf '%s\n' 'Use an existing rehearsal_ database.' >&2; exit 2 ;; esac
case "$target" in *[!a-z0-9_]*) printf '%s\n' 'Use lowercase letters, digits and underscores in the rehearsal name.' >&2; exit 2 ;; esac
if [ "${#target}" -gt 63 ]; then
  printf '%s\n' 'Use a PostgreSQL database name up to 63 characters.' >&2
  exit 2
fi

compose_file="$(dirname "$0")/compose.production.yml"
docker compose --env-file "$env_file" -f "$compose_file" run --rm --no-deps --entrypoint sh migrate -ec '
  export DATABASE_URL="${DATABASE_URL%/*}/$1"
  cd /app
  npm run db:migrate -w backend
  npm run db:migrate -w backend
' sh "$target"
