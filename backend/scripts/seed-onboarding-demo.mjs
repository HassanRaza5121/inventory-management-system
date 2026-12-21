import { addDays, officeToday } from "../dist/deadlines/calendar.js";

const base = new URL(process.env.INVENTORY_DEMO_URL ?? "http://localhost:3000");
if (
  base.protocol !== "http:" ||
  !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
)
  throw new Error("Run this seed against the local private demo");

const origin = new URL(process.env.AUTH_PUBLIC_ORIGIN ?? base.origin).origin;
const cookieName = "__Host-inventory-session=";
const today = officeToday();
const date = (days) => addDays(today, days).toISOString().slice(0, 10);

async function request(path, cookie, body) {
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

const { demo } = await (await request("auth/methods")).json();
const roles = [
  "Super Administrator",
  "HR",
  "Department Manager",
  "Stores",
  "IT Head",
  "Procurement",
];
if (
  !Array.isArray(demo) ||
  ![...roles, "New Hire"].every((role) =>
    demo.some((entry) => entry.persona === role),
  )
)
  throw new Error(
    "Start the isolated preview with the full demo account roster",
  );

const sessions = new Map();
for (const role of roles) {
  const { login, password } = demo.find((entry) => entry.persona === role);
  const response = await request("auth/demo", undefined, { login, password });
  const cookie = response.headers
    .getSetCookie()
    .map((header) => header.split(";")[0])
    .find((value) => value.startsWith(cookieName));
  if (!cookie) throw new Error("Could not sign in as " + role);
  sessions.set(role, cookie);
}
async function api(role, path, body) {
  return (await request(path, sessions.get(role), body)).json();
}

async function find(role, path, match) {
  const [route, query] = path.split("?");
  const params = new URLSearchParams(query);
  do {
    const { items, nextCursor } = await api(role, route + "?" + params);
    const row = items.find(match);
    if (row || !nextCursor) return row;
    params.set("after", nextCursor);
  } while (true);
}

const admin = "Super Administrator";
const manager = "Department Manager";
const it = "IT Head";
const procurement = "Procurement";
const store = "Stores";
const list = "purchasing/equipment-requests";

async function submit(
  key,
  employeeRef,
  displayName,
  locationCode,
  purpose,
  lines,
  days,
) {
  const existing = await find("HR", list, (row) => row.id === key);
  if (existing) return existing;

  if (
    !(await find(
      admin,
      "directory/employees?search=" + employeeRef,
      (row) => row.employeeRef === employeeRef,
    ))
  )
    await api(admin, "directory/employees", {
      employeeRef,
      displayName,
      orgUnitCode: "FIELD",
    });
  return api("HR", "purchasing/onboarding", {
    requestKey: key,
    employeeRef,
    locationCode,
    needBy: date(days),
    purpose,
    lines: lines.map(([itemCode, quantity]) => ({ itemCode, quantity })),
  });
}

async function approve(row, note) {
  if (row.decision !== "PENDING") return row;
  return api(manager, `${list}/${row.id}/decision`, {
    action: "approve",
    note,
  });
}

const maya = await submit(
  "679b32d1-a71e-4923-b22f-5e1b227731a1",
  "DEMO-MAYA-TARIQ",
  "Maya Tariq",
  "STORE",
  "First-day equipment for Maya Tariq, Client Services Coordinator",
  [
    ["LAT5440", "1"],
    ["NOTEBOOK", "1"],
    ["LANYARD", "1"],
  ],
  5,
);

const ready = await approve(
  await submit(
    "679b32d1-a71e-4923-b22f-5e1b227731a2",
    "DEMO-NAVEED-ALI",
    "Naveed Ali",
    "STORE",
    "Desk setup for Naveed Ali, Client Support Associate",
    [
      ["DOCK65", "1"],
      ["USB-C-1M", "1"],
    ],
    3,
  ),
  "Desk setup confirmed by Client Services.",
);

const completed = await approve(
  await submit(
    "679b32d1-a71e-4923-b22f-5e1b227731a3",
    "DEMO-LAILA-RAZA",
    "Laila Raza",
    "ANNEX-STOCK",
    "Field induction stationery for Laila Raza, Client Services Associate",
    [["NOTEBOOK", "2"]],
    2,
  ),
  "Field induction kit confirmed.",
);
const [stationery] = completed.lines;
if (completed.decision === "APPROVED" && Number(stationery.fulfilled) === 0)
  await api(store, `purchasing/requests/${stationery.id}/fulfill`, {
    requestKey: "679b32d1-a71e-4923-b22f-5e1b227731b3",
    quantity: "2",
  });

const shortage = await approve(
  await submit(
    "679b32d1-a71e-4923-b22f-5e1b227731a4",
    "DEMO-NIDA-HUSSAIN",
    "Nida Hussain",
    "ANNEX-STOCK",
    "Field tablet for Nida Hussain, Site Visit Coordinator",
    [["TABLET", "1"]],
    14,
  ),
  "A tablet is required for supervised site visits.",
);

if (shortage.decision === "APPROVED") {
  const [tablet] = shortage.lines;
  const requestPath = "purchasing/requests/" + tablet.id;
  const priorOrder = await find(
    it,
    "purchasing/orders",
    (row) => row.requestId === tablet.id,
  );
  if (!priorOrder && Number(tablet.fulfilled) < Number(tablet.quantity)) {
    const quotePath = "purchasing/sourcing/" + tablet.id + "/quotes";
    const sourcing = await api(procurement, "purchasing/sourcing/" + tablet.id);
    const quotes = [];
    for (const [vendorCode, unitPrice, deliveryDays] of [
      ["NORTH", "62800.00", 5],
      ["ORBIT", "65100.00", 7],
      ["METRO", "67250.00", 9],
    ]) {
      const existing = sourcing.quotes.find(
        (quote) => quote.vendorCode === vendorCode,
      );
      quotes.push(
        existing ??
          (await api(procurement, quotePath, {
            vendorCode,
            unitPrice,
            currency: "PKR",
            deliveryDays,
            terms: "Payment within 30 days of acceptance",
            reference: "CS FIELD TABLET " + vendorCode,
            validUntil: date(30),
          })),
      );
    }

    const finance = await api(
      admin,
      "purchasing/finance/budgets?departmentCode=FIELD",
    );
    if (!finance.items.length)
      await api(admin, "purchasing/finance/budgets", {
        departmentCode: "FIELD",
        year: finance.year,
        allocation: "3100000.00",
      });
    if (!finance.policy.financeSignoffRequired)
      await api(admin, "purchasing/finance/policy", {
        secondApprovalFrom: finance.policy.secondApprovalFrom,
        financeSignoffRequired: true,
      });
    await api(it, requestPath + "/order", { quoteId: quotes[0].id });
  }
}

const laptop = await api(store, "assets", {
  requestKey: "679b32d1-a71e-4923-b22f-5e1b227731c1",
  itemCode: "LAT5440",
  serial: "DEMO-CS-LOAN-014",
  locationCode: "STORE",
  condition: "GOOD",
});
const problem =
  "Client Services loan laptop intermittently disconnects from its USB-C dock during calls.";
let repair = await find(
  it,
  "maintenance",
  (row) => row.asset.id === laptop.id && row.description === problem,
);
if (!repair)
  repair = await api(it, "maintenance", {
    assetId: laptop.id,
    kind: "FAULT",
    description: problem,
  });
if (!repair.closedAt && !repair.technician) {
  const technicians = await api(it, "maintenance/technicians");
  const technician = technicians.find(
    (row) => row.displayName === "Demo Technician",
  );
  if (!technician)
    throw new Error("Load the dedicated demo Technician account");
  await api(it, `maintenance/${repair.id}/technician`, {
    accountId: technician.id,
  });
}

console.log(
  "Client Services demo cases verified for Maya, Naveed, Laila and Nida.",
);
console.log(
  `Maya approval status: ${maya.decision}. Naveed approval status: ${ready.decision}.`,
);
