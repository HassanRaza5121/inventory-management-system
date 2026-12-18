import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { API_SETTINGS, ApiSettings } from "../config/environment";
import { DatabaseService } from "../database/database.service";
import { AppRole, EmploymentStatus, Prisma } from "../generated/prisma/client";
import type { RequestWithId } from "../http/error.filter";
import { cookieName, readToken, tokenHash } from "./tokens";

export const accountView = {
  id: true,
  employeeRef: true,
  displayName: true,
  roles: true,
  enabled: true,
  employmentStatus: true,
} satisfies Prisma.AccountSelect;

export type AccountView = Prisma.AccountGetPayload<{
  select: typeof accountView;
}>;
export type AuthRequest = RequestWithId & {
  sessionAccount?: AccountView;
  sessionHash?: string;
  blindCounting?: boolean;
};

export function isActive(
  account: Pick<AccountView, "enabled" | "employmentStatus">,
): boolean {
  return (
    account.enabled && account.employmentStatus === EmploymentStatus.ACTIVE
  );
}

export async function findSessionAccount(
  db: Prisma.TransactionClient,
  hash: string,
): Promise<AccountView | null> {
  const session = await db.appSession.findFirst({
    where: {
      tokenHash: hash,
      expiresAt: { gt: new Date() },
      account: {
        enabled: true,
        employmentStatus: EmploymentStatus.ACTIVE,
        OR: [{ employeeRef: null }, { employee: { active: true } }],
      },
    },
    select: { account: { select: accountView } },
  });
  return session?.account ?? null;
}

export async function isBlindCounter(
  db: Prisma.TransactionClient,
  accountId: string,
): Promise<boolean> {
  return Boolean(
    await db.inventoryCount.findFirst({
      where: { counterId: accountId, state: "OPEN" },
      select: { id: true },
    }),
  );
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly database: DatabaseService,
    @Inject(API_SETTINGS) private readonly settings: ApiSettings,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = readToken(request, cookieName(this.settings.auth, "session"));
    if (!token) throw new UnauthorizedException();
    const hash = tokenHash(token);
    const account = await findSessionAccount(this.database, hash);
    if (!account) throw new UnauthorizedException();
    const blindCounting = await isBlindCounter(this.database, account.id);
    if (
      blindCounting &&
      request.path !== "/api/auth/session" &&
      !/^\/api\/counts(?:\/|$)/.test(request.path)
    ) {
      throw new ForbiddenException();
    }
    request.blindCounting = blindCounting;
    request.sessionAccount = account;
    request.sessionHash = hash;
    return true;
  }
}

@Injectable()
export class AccountAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (!request.sessionAccount?.roles.includes(AppRole.SUPER_ADMIN))
      throw new ForbiddenException();
    return true;
  }
}

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(API_SETTINGS) private readonly settings: ApiSettings) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (request.headers.origin !== this.settings.auth.origin)
      throw new ForbiddenException();
    return true;
  }
}
