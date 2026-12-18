import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { AccountView, AuthRequest, findSessionAccount } from "../auth/access";
import { AppRole, Prisma, StockMovementKind } from "../generated/prisma/client";

export function requireStockReader(actor?: AccountView): void {
  if (!actor) throw new UnauthorizedException();
  if (
    !actor.roles.some(
      (role) =>
        role === AppRole.STORE_ADMIN ||
        role === AppRole.IT_HEAD ||
        role === AppRole.EXECUTIVE,
    )
  ) {
    throw new ForbiddenException();
  }
}

export function movementRole(kind: StockMovementKind): AppRole {
  switch (kind) {
    case StockMovementKind.OPENING:
    case StockMovementKind.ADJUSTMENT_IN:
    case StockMovementKind.ADJUSTMENT_OUT:
    case StockMovementKind.REVERSAL:
      return AppRole.IT_HEAD;
    default:
      return AppRole.STORE_ADMIN;
  }
}

export async function authorizeStockWrite(
  tx: Prisma.TransactionClient,
  request: AuthRequest,
  role: AppRole,
): Promise<AccountView> {
  if (!request.sessionHash) throw new UnauthorizedException();
  const actor = await findSessionAccount(tx, request.sessionHash);
  if (!actor) throw new UnauthorizedException();
  if (!actor.roles.includes(role)) throw new ForbiddenException();
  return actor;
}

export async function lockStockItem(
  tx: Prisma.TransactionClient,
  itemCode: string,
): Promise<void> {
  // Shares the catalog lock with custody operations and serializes stock writes per item.
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(867431, 2)`;
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(867432, hashtext(${itemCode}))`;
}
