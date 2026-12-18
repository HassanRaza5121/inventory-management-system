import { randomUUID } from "node:crypto";
import { stdin } from "node:process";
import { AuditService } from "../audit/audit.service";
import { readEnvironment } from "../config/environment";
import { DatabaseService } from "../database/database.service";
import { AppRole } from "../generated/prisma/client";
import { hashPassword } from "./password";
import { emergencyLoginPattern } from "./settings";

async function readPassword(): Promise<string> {
  if (stdin.isTTY)
    throw new Error("Supply a password through protected standard input");
  let password = "";
  for await (const chunk of stdin.setEncoding("utf8")) {
    password += String(chunk);
    if (password.length > 258)
      throw new Error("Password exceeds the allowed length");
  }
  const value = password.replace(/\r?\n$/, "");
  if (value.length < 20 || value.length > 256)
    throw new Error("Use a password of 20 to 256 characters");
  return value;
}

async function manage(): Promise<void> {
  const [operation, login, ...extra] = process.argv.slice(2);
  if (
    !login ||
    !emergencyLoginPattern.test(login) ||
    extra.length ||
    (operation !== "create" && operation !== "disable")
  ) {
    throw new Error(
      "Expected create or disable and an individually assigned emergency login",
    );
  }
  const database = new DatabaseService(readEnvironment(process.env));
  const audit = new AuditService();
  try {
    const passwordHash =
      operation === "create" ? await hashPassword(await readPassword()) : null;
    await database.$transaction(async (tx) => {
      const account = passwordHash
        ? await tx.account.create({
            data: {
              displayName: login,
              emergencyLogin: login,
              passwordHash,
              roles: [AppRole.SUPER_ADMIN],
            },
            select: { id: true },
          })
        : await tx.account.update({
            where: { emergencyLogin: login },
            data: { enabled: false },
            select: { id: true },
          });
      if (!passwordHash)
        await tx.appSession.deleteMany({ where: { accountId: account.id } });
      await audit.append(tx, {
        actorId: null,
        action: passwordHash
          ? "account.emergency_created"
          : "account.emergency_disabled",
        entityType: "account",
        entityId: account.id,
        requestId: randomUUID(),
      });
    });
    console.log("Emergency account operation succeeded.");
  } finally {
    await database.$disconnect();
  }
}

void manage().catch(() => {
  console.error(
    "Emergency account operation failed. Check the action, login, database settings and password input.",
  );
  process.exitCode = 1;
});
