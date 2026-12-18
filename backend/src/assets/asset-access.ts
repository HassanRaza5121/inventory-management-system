import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { AccountView, AuthRequest, findSessionAccount } from "../auth/access";
import { AppRole, Prisma } from "../generated/prisma/client";

export function canReviewAssets(actor: AccountView): boolean {
  return actor.roles.some(
    (role) =>
      role === AppRole.STORE_ADMIN ||
      role === AppRole.IT_HEAD ||
      role === AppRole.EXECUTIVE,
  );
}

export function requireStore(actor: AccountView | undefined): AccountView {
  if (!actor) throw new UnauthorizedException();
  if (!actor.roles.includes(AppRole.STORE_ADMIN))
    throw new ForbiddenException();
  return actor;
}

export function requireReviewer(actor: AccountView | undefined): AccountView {
  if (!actor) throw new UnauthorizedException();
  if (!canReviewAssets(actor)) throw new ForbiddenException();
  return actor;
}

export async function checkActor(
  tx: Prisma.TransactionClient,
  request: AuthRequest,
): Promise<AccountView> {
  if (!request.sessionHash) throw new UnauthorizedException();
  const actor = await findSessionAccount(tx, request.sessionHash);
  if (!actor) throw new UnauthorizedException();
  return actor;
}

export async function protectReferences(
  tx: Prisma.TransactionClient,
): Promise<void> {
  // Shared with other asset operations and exclusive against catalog or directory changes.
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(867431, 2)`;
}
