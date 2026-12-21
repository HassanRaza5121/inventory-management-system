#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! "$1" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?/?$ ]]; then
  printf 'Usage: %s https://inventory.example.com\n' "$0" >&2
  exit 2
fi

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
origin="${1%/}"
response="$(curl --proto '=https' --silent --show-error --fail --connect-timeout 5 --max-time 12 -- "$origin/api/ready")"
if [[ "$(printf '%s' "$response" | tr -d '[:space:]')" != '{"status":"ok"}' ]]; then
  printf 'Unexpected application readiness response\n' >&2
  exit 1
fi

# PostgreSQL access uses the operator's normal libpq configuration.
psql -Xq -w -v ON_ERROR_STOP=1 -f "$root/checks/inventory-integrity.sql" >&2
psql -XqAt -w -v ON_ERROR_STOP=1 -f "$root/checks/rehearsal-evidence.sql"
psql -XqAt -w -v ON_ERROR_STOP=1 -f "$root/checks/release-evidence.sql"
