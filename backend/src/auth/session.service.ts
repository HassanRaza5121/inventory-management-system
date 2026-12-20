import { Injectable, UnauthorizedException } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { DatabaseService } from "../database/database.service";
import { isActive } from "./access";
import { newToken, tokenHash } from "./tokens";

export const sessionDurationMs = 30 * 60 * 1000;

@Injectable()
export class SessionService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async issue(
    accountId: string,
    requestId: string,
    method: "entra" | "emergency" | "demo",
    oldToken?: string,
  ): Promise<string> {
    const token = newToken();
    const now = new Date();
    await this.database.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "accounts" WHERE id = ${accountId}::uuid FOR UPDATE`;
      const account = await tx.account.findUnique({
        where: { id: accountId },
        include: { employee: true },
      });
      if (
        !account ||
        !isActive(account) ||
        (account.employeeRef && !account.employee?.active)
      )
        throw new UnauthorizedException();
      await tx.appSession.deleteMany({
        where: {
          OR: [
            { expiresAt: { lte: now } },
            ...(oldToken ? [{ tokenHash: tokenHash(oldToken) }] : []),
          ],
        },
      });
      await tx.appSession.create({
        data: {
          accountId,
          tokenHash: tokenHash(token),
          expiresAt: new Date(now.getTime() + sessionDurationMs),
        },
      });
      await this.audit.append(tx, {
        action: `auth.sign_in.${method}`,
        actorId: accountId,
        entityType: "account",
        entityId: accountId,
        requestId,
      });
    });
    return token;
  }

  async revoke(token: string | undefined, requestId: string): Promise<void> {
    if (!token) return;
    const hash = tokenHash(token);
    await this.database.$transaction(async (tx) => {
      const session = await tx.appSession.findUnique({
        where: { tokenHash: hash },
        select: { accountId: true },
      });
      if (!session) return;
      const deleted = await tx.appSession.deleteMany({
        where: { tokenHash: hash },
      });
      if (deleted.count) {
        await this.audit.append(tx, {
          action: "auth.sign_out",
          actorId: session.accountId,
          entityType: "account",
          entityId: session.accountId,
          requestId,
        });
      }
    });
  }

  async recordRejection(
    method: "entra" | "emergency" | "demo",
    requestId: string,
  ): Promise<void> {
    await this.database.$transaction((tx) =>
      this.audit.append(tx, {
        action: `auth.sign_in_denied.${method}`,
        actorId: null,
        entityType: "authentication",
        entityId: "sign-in",
        requestId,
      }),
    );
  }
}
