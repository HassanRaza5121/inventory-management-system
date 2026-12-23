#!/usr/bin/env bash
# Run with Bash from the inventory-management-system checkout in WSL 2.
set -euo pipefail
umask 077

if [[ ! -f deploy/compose.yml || ! -f backend/scripts/seed-onboarding-demo.mjs ]]; then
  printf '%s\n' 'Open the updated inventory-management-system checkout and run this script from its root.' >&2
  exit 1
fi
if [[ "$(node -p 'process.versions.node.split(".")[0]')" != 24 || "$(npm -v)" != 11.* ]]; then
  printf '%s\n' 'Use Node.js 24 and npm 11 inside Ubuntu.' >&2
  exit 1
fi
docker info >/dev/null
docker compose version >/dev/null

state="${INVENTORY_WINDOWS_STATE:-$HOME/.local/state/office-inventory-windows-demo}"
web_port="${INVENTORY_WINDOWS_WEB_PORT:-3000}"
api_port="${INVENTORY_WINDOWS_API_PORT:-3001}"
review_api_port="${INVENTORY_WINDOWS_REVIEW_API_PORT:-3004}"
if [[ "$web_port" == "$api_port" || "$web_port" == "$review_api_port" || "$api_port" == "$review_api_port" ]]; then
  printf 'The web and API ports must be different.\n' >&2
  exit 1
fi
for port in "$web_port" "$api_port" "$review_api_port"; do
  if ss -H -ltn "sport = :$port" | grep -q .; then
    printf 'Port %s is in use. Close the previous demo launcher and retry.\n' "$port" >&2
    exit 1
  fi
done

mkdir -p "$state"
chmod 700 "$state"
if [[ ! -f "$state/postgres.env" ]]; then
  local_db_password="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(24).toString("hex"))')"
  printf 'POSTGRES_PASSWORD=%s\nPOSTGRES_PORT=55432\n' "$local_db_password" > "$state/postgres.env"
fi
# The generated password consists of hexadecimal characters only.
local_db_password="$(sed -n 's/^POSTGRES_PASSWORD=//p' "$state/postgres.env")"
[[ "$local_db_password" =~ ^[[:xdigit:]]{48}$ ]]
compose=(docker compose -p inventory-windows-demo --env-file "$state/postgres.env" -f deploy/compose.yml)
"${compose[@]}" up -d --wait
if ! "${compose[@]}" exec -T postgres psql -U inventory -d inventory -Atqc     "SELECT 1 FROM pg_database WHERE datname = 'inventory_preview'" | grep -qx 1; then
  "${compose[@]}" exec -T postgres createdb -U inventory inventory_preview
fi

export DATABASE_URL="postgresql://inventory:${local_db_password}@127.0.0.1:55432/inventory_preview"
unset local_db_password
export NODE_ENV=development
export API_HOST=127.0.0.1 API_PORT="$api_port"
export AUTH_PUBLIC_ORIGIN="http://localhost:$web_port" AUTH_ALLOW_LOOPBACK_HTTP=true AUTH_EMERGENCY_ENABLED=false
export ENTRA_TENANT_ID='' ENTRA_CLIENT_ID='' ENTRA_CLIENT_SECRET=''
export INVENTORY_API_ORIGIN="http://127.0.0.1:$api_port"
export INVENTORY_REVIEW_API_ORIGIN="http://127.0.0.1:$review_api_port"
export INVENTORY_DEMO_ACCOUNTS_FILE="$state/accounts.json"

npm ci --include=dev --prefer-offline
npm run db:generate
npm run db:migrate -w backend
npm run build -w backend
env -u NODE_ENV npm run build -w frontend

"${compose[@]}" exec -T postgres psql -U inventory -d inventory_preview -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO org_units (code,name,kind) VALUES
('OPS','Operations','DEPARTMENT'),('IT','Information Technology','DEPARTMENT'),
('FIN','Finance','DEPARTMENT'),('PEOPLE','People and Culture','DEPARTMENT'),
('DESIGN','Design and Communications','DEPARTMENT'),('FIELD','Client Services','DEPARTMENT')
ON CONFLICT (code) DO NOTHING;
INSERT INTO locations (code,name,kind,parent_code) VALUES
('DEMO-OFFICE','Demo Office','BUILDING',NULL),
('DEMO-FLOOR','Ground Floor','FLOOR','DEMO-OFFICE'),
('STORE','Supply Room','ROOM','DEMO-FLOOR'),
('ANNEX-STOCK','Annex Stockroom','ROOM','DEMO-FLOOR')
ON CONFLICT (code) DO NOTHING;
INSERT INTO vendors (code,name) VALUES ('METRO','Metroline Office Supply'),
('ORBIT','Orbit Workplace Systems'),('NORTH','Northgate Business Technology')
ON CONFLICT (code) DO NOTHING;
INSERT INTO item_groups (code,name) VALUES ('HARDWARE','Technology and Office Equipment'),
('MATERIALS','Consumable Supplies') ON CONFLICT (code) DO NOTHING;
INSERT INTO item_categories (code,name,kind,group_code) VALUES
('COMPUTING','Computers and Tablets','ASSET','HARDWARE'),
('PERIPHERALS','Monitors and Peripherals','ASSET','HARDWARE'),
('STATIONERY','Stationery and Paper','CONSUMABLE','MATERIALS'),
('IT-SUPPLIES','IT and Printing Supplies','CONSUMABLE','MATERIALS')
ON CONFLICT (code) DO NOTHING;
INSERT INTO item_definitions (code,name,base_unit,category_code) VALUES
('LAT5440','Latitude 5440 Laptop','unit','COMPUTING'),
('TABLET','10-inch Field Tablet','unit','COMPUTING'),
('DOCK65','65W USB-C Dock','unit','PERIPHERALS'),
('NOTEBOOK','A5 Ruled Notebook','unit','STATIONERY'),
('LANYARD','Staff Badge Lanyard','unit','STATIONERY'),
('USB-C-1M','1 m USB-C Cable','unit','IT-SUPPLIES')
ON CONFLICT (code) DO NOTHING;
COMMIT;
SQL
node backend/scripts/seed-demo-roles.mjs

api_pid=""
review_pid=""
web_pid=""
cleanup() {
  if [[ -n "$web_pid" ]]; then kill "$web_pid" 2>/dev/null || true; fi
  if [[ -n "$review_pid" ]]; then kill "$review_pid" 2>/dev/null || true; fi
  if [[ -n "$api_pid" ]]; then kill "$api_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

wait_for_service() {
  local endpoint="$1"
  local pid="$2"
  local log_file="$3"
  for ((attempt=0; attempt<90; attempt++)); do
    if curl --noproxy '*' -fsS --max-time 2 "$endpoint" >/dev/null 2>&1; then
      return
    fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 1
  done
  printf 'Service did not become ready. Check %s\n' "$log_file" >&2
  tail -20 "$log_file" >&2
  return 1
}

node backend/dist/demo-main.js > "$state/api.log" 2>&1 &
api_pid=$!
AUTH_PUBLIC_ORIGIN="http://review.localhost:$web_port" API_PORT="$review_api_port" \
  node backend/dist/demo-main.js > "$state/review-api.log" 2>&1 &
review_pid=$!
wait_for_service "$INVENTORY_API_ORIGIN/api/health/ready" "$api_pid" "$state/api.log"
wait_for_service "$INVENTORY_REVIEW_API_ORIGIN/api/health/ready" "$review_pid" "$state/review-api.log"

# Populate starting balances and tagged stock through the regular API.
if [[ ! -f "$state/seeded" ]]; then
  node --input-type=module <<'JS'
const base = process.env.INVENTORY_API_ORIGIN + "/api/";
const methods = await fetch(base + "auth/methods").then((response) => response.json());
const administrator = methods.demo.find((row) => row.persona === "Administrator");
let cookie;
async function post(path, body) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      origin: process.env.AUTH_PUBLIC_ORIGIN,
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(path + " returned HTTP " + response.status);
  return response;
}
const session = await post("auth/demo", {
  login: administrator.login, password: administrator.password,
});
cookie = session.headers.getSetCookie().map((header) => header.split(";")[0]).find((value) => value.startsWith("inventory-dev-session="));
if (!cookie) throw new Error("The local demo could not establish a session.");
for (const [suffix, itemCode, toCode, quantity] of [
  ["a1","NOTEBOOK","STORE","18"], ["a2","LANYARD","STORE","14"],
  ["a3","USB-C-1M","STORE","10"], ["a4","NOTEBOOK","ANNEX-STOCK","12"],
]) {
  await post("stock/movements", {
    requestKey: "94ddfe73-caf4-4a7a-87a4-af79351131" + suffix,
    kind: "RECEIPT", itemCode, unit: "unit", toCode, quantity,
    reference: "Fictional starting stock for Windows demo",
  });
}
for (const [suffix, itemCode, serial] of [
  ["b1","LAT5440","LOCAL-DEMO-LAPTOP-01"], ["b2","LAT5440","LOCAL-DEMO-LAPTOP-02"],
  ["b3","DOCK65","LOCAL-DEMO-DOCK-01"],
]) {
  await post("assets", {
    requestKey: "94ddfe73-caf4-4a7a-87a4-af79351131" + suffix,
    itemCode, serial, condition: "NEW", locationCode: "STORE",
  });
}
JS
  touch "$state/seeded"
fi

# Keep walkthrough fixtures current on existing installations, preserving progress.
INVENTORY_DEMO_URL="$INVENTORY_API_ORIGIN" node backend/scripts/seed-onboarding-demo.mjs

(
  cd frontend
  exec env -u NODE_ENV node ../node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port "$web_port"
) > "$state/web.log" 2>&1 &
web_pid=$!
wait_for_service "http://127.0.0.1:$web_port/api/ready" "$web_pid" "$state/web.log"

printf '\nOpen http://localhost:%s/sign-in and http://review.localhost:%s/sign-in in separate Chrome tabs.\n' "$web_port" "$web_port"
printf 'The two addresses share inventory and retain separate sign-ins. Leave this terminal running.\n'
wait -n "$web_pid" "$api_pid" "$review_pid"
