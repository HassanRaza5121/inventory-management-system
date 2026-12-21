import { addDays, officeToday } from "../dist/deadlines/calendar.js";

const base = new URL(process.env.INVENTORY_DEMO_URL ?? "http://localhost:3000");
const origin = new URL(process.env.AUTH_PUBLIC_ORIGIN ?? base.origin).origin;
if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
  throw new Error("Run the seed against the local synthetic demo instance");

const cookieName = "__Host-inventory-session";
let cookie;
async function call(path, body) {
  const response = await fetch(new URL("/api/" + path, base), {
    method: body ? "POST" : "GET",
    redirect: "error",
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body ? { origin, "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok)
    throw new Error(path.split("?")[0] + " returned HTTP " + response.status);
  return response;
}

async function read(path, body) {
  return (await call(path, body)).json();
}

async function find(path, match) {
  const [route, query] = path.split("?");
  const params = new URLSearchParams(query);
  do {
    const page = await read(route + "?" + params);
    const row = page.items.find(match);
    if (row) return row;
    if (!page.nextCursor) return undefined;
    params.set("after", page.nextCursor);
  } while (true);
}

const today = officeToday();
const date = (offset) => addDays(today, offset).toISOString().slice(0, 10);

const methods = await read("auth/methods");
const administrator = methods.demo?.find(
  (account) => account.persona === "Administrator",
);
if (!administrator)
  throw new Error("The local app must be running in synthetic demo mode");

const login = await call("auth/demo", {
  login: administrator.login,
  password: administrator.password,
});
cookie = login.headers
  .getSetCookie()
  .map((header) => header.split(";")[0])
  .find((value) => value.startsWith(cookieName + "="));
if (!cookie) throw new Error("Could not start the synthetic demo session");

const cleaningKit = await find(
  "stock/positions?itemCode=CLEAN-KIT&locationCode=STORE",
  () => true,
);
const availableAsset = (itemCode) => (row) =>
  row.itemCode === itemCode &&
  ["IN_STOCK", "ASSIGNED", "UNDER_MAINTENANCE"].includes(row.status);
const ups = await find("assets?search=1000VA", availableAsset("UPS1000"));
const projector = await find(
  "assets?search=PROJECTOR",
  availableAsset("PROJECTOR"),
);
if (!cleaningKit || !ups || !projector)
  throw new Error(
    "Load the synthetic cleaning kit, UPS and projector inventory before running this seed",
  );

for (const [requestKey, lotCode, quantity, offset] of [
  ["c194edf2-88a4-4415-8535-f04c8cdafb91", "DEMO-CLEAN-EXPIRED", "4", -3],
  ["c194edf2-88a4-4415-8535-f04c8cdafb92", "DEMO-CLEAN-NEAR", "12", 8],
  ["c194edf2-88a4-4415-8535-f04c8cdafb93", "DEMO-CLEAN-CURRENT", "24", 85],
]) {
  const reference = `Synthetic receiving ${lotCode}`;
  const prior = await find(
    "stock/movements?itemCode=CLEAN-KIT&kind=RECEIPT",
    (row) => row.reference === reference && row.lot?.code === lotCode,
  );
  if (!prior)
    await read("stock/movements", {
      requestKey,
      kind: "RECEIPT",
      itemCode: "CLEAN-KIT",
      unit: "kit",
      toCode: "STORE",
      quantity,
      reference,
      lotCode,
      expiresOn: date(offset),
    });
}

for (const example of [
  {
    requestKey: "00c5d691-9eda-4126-ad88-8e89744a8f31",
    assetId: ups.id,
    task: "UPS battery load test",
    dueOn: date(-2),
    intervalDays: 30,
    instructions: "Run a short load test and record the battery result.",
  },
  {
    requestKey: "00c5d691-9eda-4126-ad88-8e89744a8f32",
    assetId: projector.id,
    task: "Projector lens and filter cleaning",
    dueOn: date(5),
    intervalDays: 60,
    instructions: "Clean the exterior lens and inspect the air filter.",
  },
  {
    requestKey: "00c5d691-9eda-4126-ad88-8e89744a8f33",
    assetId: ups.id,
    task: "UPS self-test and indicator inspection",
    dueOn: date(-1),
    intervalDays: 90,
    instructions:
      "Run the built-in self-test and check the front panel indicators.",
    notes:
      "Synthetic service visit. Self-test passed and all indicators were normal.",
  },
]) {
  const { notes, ...input } = example;
  const prior = await find(
    "maintenance/plans?status=all",
    (plan) => plan.id === input.requestKey,
  );
  const plan = prior ?? (await read("maintenance/plans", input));
  if (notes && plan.active && !plan.completions.length)
    await read(`maintenance/plans/${plan.id}/complete`, {
      dueOn: plan.nextDueOn.slice(0, 10),
      notes,
    });
}

console.log("Synthetic stock lots and preventive schedules are ready.");
