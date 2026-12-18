import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { AccountView, findSessionAccount } from "../auth/access";
import { AppRole, Prisma } from "../generated/prisma/client";

export enum CatalogResource {
  Organization = "org-units",
  Locations = "locations",
  Vendors = "vendors",
  Groups = "groups",
  Categories = "categories",
  Items = "items",
}

const catalogReaders: readonly AppRole[] = [
  AppRole.SUPER_ADMIN,
  AppRole.IT_HEAD,
  AppRole.STORE_ADMIN,
  AppRole.EXECUTIVE,
];
const vendorReaders: readonly AppRole[] = [
  AppRole.SUPER_ADMIN,
  AppRole.IT_HEAD,
  AppRole.PROCUREMENT,
  AppRole.EXECUTIVE,
];
const licenseReaders: readonly AppRole[] = [
  AppRole.SUPER_ADMIN,
  AppRole.IT_HEAD,
  AppRole.EXECUTIVE,
];

export function readCatalog(
  account: AccountView | undefined,
  resource: CatalogResource,
): { showLicenses: boolean } {
  if (!account) throw new UnauthorizedException();
  const allowed =
    resource === CatalogResource.Vendors ? vendorReaders : catalogReaders;
  if (!account.roles.some((role) => allowed.includes(role)))
    throw new ForbiddenException();
  return {
    showLicenses: account.roles.some((role) => licenseReaders.includes(role)),
  };
}

export async function lockCatalog(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(867431, 2)`;
}

export async function authorizeCatalogWrite(
  tx: Prisma.TransactionClient,
  sessionHash: string | undefined,
): Promise<AccountView> {
  await lockCatalog(tx);
  if (!sessionHash) throw new UnauthorizedException();
  const actor = await findSessionAccount(tx, sessionHash);
  if (!actor) throw new UnauthorizedException();
  if (!actor.roles.includes(AppRole.SUPER_ADMIN))
    throw new ForbiddenException();
  return actor;
}

export async function bumpDirectory(
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.directoryRevision.update({
    where: { id: 1 },
    data: { version: { increment: 1 } },
  });
}
