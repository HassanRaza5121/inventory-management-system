import { randomBytes, randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import {
  demoPersonas,
  matchesDemoRoles,
  parseDemoAccounts,
} from "../dist/auth/demo-access.js";

const database = new URL(process.env.DATABASE_URL ?? "");
if (
  !["postgres:", "postgresql:"].includes(database.protocol) ||
  database.hostname !== "127.0.0.1" ||
  database.pathname !== "/inventory_preview" ||
  database.search ||
  database.hash
)
  throw new Error("Use the isolated loopback inventory_preview database");

const file = process.env.INVENTORY_DEMO_ACCOUNTS_FILE;
if (!file || !isAbsolute(file))
  throw new Error("Set an absolute path for the private demo account file");
const destination = resolve(file);
const fromRepo = relative(
  fileURLToPath(new URL("../../", import.meta.url)),
  destination,
);
if (fromRepo !== ".." && !fromRepo.startsWith("../") && !isAbsolute(fromRepo))
  throw new Error("Keep the private demo account file outside the repository");

const roster = {
  Administrator: {
    ref: "DEMO-OPERATOR",
    login: "demo-admin",
    department: "OPS",
  },
  Employee: { ref: "CB-SANA", login: "demo-employee", department: "DESIGN" },
  "New Hire": {
    ref: "DEMO-MAYA-TARIQ",
    login: "demo-new-hire",
    department: "FIELD",
  },
  HR: { ref: "CB-HIRA", login: "demo-hr", department: "PEOPLE" },
  "Department Manager": {
    ref: "DEMO-DEPARTMENT-HEAD",
    login: "demo-manager",
    department: "FIELD",
  },
  "Design Manager": {
    ref: "DEMO-DESIGN-MANAGER",
    login: "demo-design-manager",
    department: "DESIGN",
  },
  Stores: { ref: "CB-NADIA", login: "demo-stores", department: "OPS" },
  "IT Head": { ref: "CB-UMAR", login: "demo-it", department: "IT" },
  Technician: {
    ref: "DEMO-TECHNICIAN",
    login: "demo-technician",
    department: "IT",
  },
  Procurement: {
    ref: "CB-MAHAM",
    login: "demo-procurement",
    department: "OPS",
  },
  Finance: { ref: "DEMO-FINANCE", login: "demo-finance", department: "FIN" },
  Executive: { ref: "CB-BILAL", login: "demo-executive", department: "FIN" },
  "Super Administrator": {
    ref: "DEMO-SUPER-ADMIN",
    login: "demo-super-admin",
    department: "IT",
  },
};

function displayName(persona) {
  return persona === "New Hire" ? "Maya Tariq" : "Demo " + persona;
}

const previous = await readFile(destination, "utf8")
  .then((contents) => parseDemoAccounts(JSON.parse(contents)))
  .catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
const selected = new Map(previous.map((entry) => [entry.persona, entry]));
const credentials = parseDemoAccounts(
  Object.entries(roster).map(
    ([persona, fixture]) =>
      selected.get(persona) ?? {
        persona,
        employeeRef: fixture.ref,
        login: fixture.login,
        password: randomBytes(18).toString("base64url"),
      },
  ),
);

const client = new Client({ connectionString: database.href });
await client.connect();
try {
  await client.query("BEGIN");
  const { rows: departments } = await client.query(
    "SELECT code FROM org_units WHERE kind = 'DEPARTMENT' AND active ORDER BY code",
  );
  if (!departments.length)
    throw new Error(
      "Create the synthetic demo departments before loading demo accounts",
    );
  const activeDepartments = new Set(departments.map(({ code }) => code));
  const coverageDepartment = activeDepartments.has("FIELD")
    ? "FIELD"
    : departments[0].code;

  // These synthetic identifiers satisfy the account identity model in demo mode.
  const syntheticTenant = randomUUID();
  for (const { persona, employeeRef } of credentials) {
    const profile = demoPersonas[persona];
    const department = roster[persona].department;
    const unit = activeDepartments.has(department)
      ? department
      : coverageDepartment;
    await client.query(
      "INSERT INTO employees (employee_ref, display_name, org_unit_code) VALUES ($1,$2,$3) ON CONFLICT (employee_ref) DO NOTHING",
      [employeeRef, displayName(persona), unit],
    );
    const roles =
      persona === "Administrator"
        ? [
            "EMPLOYEE",
            "SUPER_ADMIN",
            "HR",
            "IT_HEAD",
            "STORE_ADMIN",
            "EXECUTIVE",
            "PROCUREMENT",
          ]
        : [...new Set(["EMPLOYEE", profile.role])];
    await client.query(
      "INSERT INTO accounts (employee_ref, display_name, roles, tenant_id, object_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (employee_ref) DO NOTHING",
      [employeeRef, displayName(persona), roles, syntheticTenant, randomUUID()],
    );
    const {
      rows: [account],
    } = await client.query(
      "SELECT a.id, a.roles::text[] AS roles, a.enabled, a.employment_status, e.active FROM accounts a JOIN employees e USING (employee_ref) WHERE a.employee_ref = $1",
      [employeeRef],
    );
    if (
      !account?.enabled ||
      account.employment_status !== "ACTIVE" ||
      !account.active ||
      !matchesDemoRoles(persona, account.roles)
    )
      throw new Error(
        "The configured account does not have the expected active role for " +
          persona,
      );

    if (persona === "HR") {
      const {
        rows: [coverage],
      } = await client.query(
        "SELECT 1 FROM hr_coverage h JOIN org_units o ON h.department_code = o.code WHERE h.account_id = $1 AND h.active AND o.active LIMIT 1",
        [account.id],
      );
      if (!coverage) {
        await client.query(
          "INSERT INTO hr_coverage (account_id, department_code, active) VALUES ($1,$2,true) ON CONFLICT (account_id, department_code) DO UPDATE SET active = true",
          [account.id, coverageDepartment],
        );
      }
    }
  }
  await client.query("COMMIT");
} finally {
  await client.end();
}

// Write a separate restricted file before replacing the configured roster.
const temporary = destination + "." + randomUUID();
await writeFile(temporary, JSON.stringify(credentials, null, 2) + "\n", {
  mode: 0o600,
  flag: "wx",
});
await rename(temporary, destination);
console.log(`Configured ${credentials.length} private demo accounts.`);
