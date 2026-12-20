import { readFile } from "node:fs/promises";
import { hashPassword, verifyPassword } from "./password";
import { emergencyLoginPattern } from "./settings";

const personas = ["Administrator", "Employee", "HR"] as const;

interface DemoAccount {
  persona: (typeof personas)[number];
  employeeRef: string;
  login: string;
  password: string;
}

export interface DemoAccess {
  credentials: Array<Omit<DemoAccount, "employeeRef">>;
  authenticate(login: string, password: string): Promise<string | undefined>;
}

function isDemoAccount(value: unknown): value is DemoAccount {
  if (value === null || typeof value !== "object") return false;
  const { persona, employeeRef, login, password } =
    value as Partial<DemoAccount>;
  return (
    persona !== undefined &&
    personas.includes(persona) &&
    typeof employeeRef === "string" &&
    /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(employeeRef) &&
    typeof login === "string" &&
    emergencyLoginPattern.test(login) &&
    typeof password === "string" &&
    password.length >= 12 &&
    password.length <= 256
  );
}

export async function loadDemoAccess(file: string): Promise<DemoAccess> {
  const rows: unknown = JSON.parse(await readFile(file, "utf8"));
  if (
    !Array.isArray(rows) ||
    rows.length !== personas.length ||
    !rows.every(isDemoAccount) ||
    new Set(rows.map((row) => row.persona)).size !== rows.length ||
    new Set(rows.map((row) => row.login)).size !== rows.length ||
    new Set(rows.map((row) => row.employeeRef)).size !== rows.length ||
    new Set(rows.map((row) => row.password)).size !== rows.length
  ) {
    throw new Error(
      "Configure one distinct synthetic account for each demo role",
    );
  }

  const accounts = new Map<string, { employeeRef: string; hash: string }>();
  for (const { login, employeeRef, password } of rows) {
    accounts.set(login, { employeeRef, hash: await hashPassword(password) });
  }

  return {
    credentials: personas.map((persona) => {
      const { login, password } = rows.find((row) => row.persona === persona)!;
      return { persona, login, password };
    }),
    async authenticate(login, password) {
      const account = accounts.get(login);
      const matches = await verifyPassword(password, account?.hash ?? null);
      return matches ? account?.employeeRef : undefined;
    },
  };
}
