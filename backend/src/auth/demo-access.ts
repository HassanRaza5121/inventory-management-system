import { readFile } from "node:fs/promises";
import type { AppRole } from "../generated/prisma/client";
import { hashPassword, verifyPassword } from "./password";
import { emergencyLoginPattern } from "./settings";

export const demoPersonas = {
  Administrator: {
    role: "SUPER_ADMIN",
    walkthrough: true,
    description:
      "Full product walkthrough across inventory, purchasing and administration.",
  },
  Employee: {
    role: "EMPLOYEE",
    description:
      "Personal equipment, handovers, return requests and supply requests.",
  },
  "New Hire": {
    role: "EMPLOYEE",
    description: "Maya Tariq’s onboarding request and equipment handover.",
  },
  HR: {
    role: "HR",
    description: "Onboarding and clearance within covered departments.",
  },
  "Department Manager": {
    role: "DEPARTMENT_HEAD",
    description: "Equipment requests awaiting a department decision.",
  },
  "Design Manager": {
    role: "DEPARTMENT_HEAD",
    description:
      "Approve requests from the Design and Communications team, including the Employee demo profile.",
  },
  Stores: {
    role: "STORE_ADMIN",
    description: "Stock, labels, receiving, fulfillment and physical returns.",
  },
  "IT Head": {
    role: "IT_HEAD",
    description:
      "Equipment records, maintenance oversight, warranty and sourcing.",
  },
  Technician: {
    role: "TECHNICIAN",
    description: "Assigned repair work, diagnostics and warranty updates.",
  },
  Procurement: {
    role: "PROCUREMENT",
    description: "Supplier quotations, orders and delivery tracking.",
  },
  Finance: {
    role: "FINANCE_MANAGER",
    description: "Budgets, procurement spend and independent Finance sign-off.",
  },
  Executive: {
    role: "EXECUTIVE",
    description: "Independent approvals, reports and audit review.",
  },
  "Super Administrator": {
    role: "SUPER_ADMIN",
    description: "Account provisioning, role assignment and system policy.",
  },
} as const satisfies Record<
  string,
  { role: AppRole; description: string; walkthrough?: boolean }
>;

export type DemoPersona = keyof typeof demoPersonas;
const personas = Object.keys(demoPersonas) as DemoPersona[];

interface DemoAccount {
  persona: DemoPersona;
  employeeRef: string;
  login: string;
  password: string;
}

type DemoIdentity = Pick<DemoAccount, "employeeRef" | "persona">;

export interface DemoAccess {
  credentials: Array<
    Omit<DemoAccount, "employeeRef"> & { description: string }
  >;
  authenticate(
    login: string,
    password: string,
  ): Promise<DemoIdentity | undefined>;
}

export function matchesDemoRoles(
  persona: DemoPersona,
  roles: readonly AppRole[],
): boolean {
  const profile = demoPersonas[persona];
  return (
    roles.includes(profile.role) &&
    ("walkthrough" in profile ||
      roles.every((role) => role === profile.role || role === "EMPLOYEE"))
  );
}

function isDemoAccount(value: unknown): value is DemoAccount {
  if (value === null || typeof value !== "object") return false;
  const { persona, employeeRef, login, password } =
    value as Partial<DemoAccount>;
  return (
    typeof persona === "string" &&
    Object.hasOwn(demoPersonas, persona) &&
    typeof employeeRef === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(employeeRef) &&
    typeof login === "string" &&
    emergencyLoginPattern.test(login) &&
    typeof password === "string" &&
    password.length >= 12 &&
    password.length <= 256
  );
}

export function parseDemoAccounts(rows: unknown): DemoAccount[] {
  if (
    !Array.isArray(rows) ||
    rows.length === 0 ||
    rows.length > personas.length ||
    !rows.every(isDemoAccount) ||
    new Set(rows.map((row) => row.persona)).size !== rows.length ||
    new Set(rows.map((row) => row.login)).size !== rows.length ||
    new Set(rows.map((row) => row.employeeRef)).size !== rows.length ||
    new Set(rows.map((row) => row.password)).size !== rows.length
  ) {
    throw new Error(
      "Configure distinct synthetic accounts for your demo roles",
    );
  }
  return rows;
}

export async function loadDemoAccess(file: string): Promise<DemoAccess> {
  const rows = parseDemoAccounts(JSON.parse(await readFile(file, "utf8")));
  const byPersona = new Map(rows.map((row) => [row.persona, row]));
  const accounts = new Map<string, DemoIdentity & { hash: string }>();
  for (const { login, employeeRef, persona, password } of rows) {
    accounts.set(login, {
      employeeRef,
      persona,
      hash: await hashPassword(password),
    });
  }

  return {
    credentials: personas.flatMap((persona) => {
      const row = byPersona.get(persona);
      if (!row) return [];
      return [
        {
          persona,
          login: row.login,
          password: row.password,
          description: demoPersonas[persona].description,
        },
      ];
    }),
    async authenticate(login, password) {
      const account = accounts.get(login);
      const matches = await verifyPassword(password, account?.hash ?? null);
      return matches && account
        ? { employeeRef: account.employeeRef, persona: account.persona }
        : undefined;
    },
  };
}
