import { BadRequestException, ConflictException } from "@nestjs/common";
import { codePattern } from "../catalog/dto";
import { ItemKind, LocationKind, Prisma } from "../generated/prisma/client";

export const decimalLimit = new Prisma.Decimal("999999999999999.999");
const storageKinds = [LocationKind.ROOM, LocationKind.AREA, LocationKind.BIN];

export function asCode(raw: string): string {
  const code = raw.toUpperCase();
  if (!codePattern.test(code)) throw new BadRequestException();
  return code;
}

export function validateQuantity(amount: Prisma.Decimal, scale: number): void {
  if (
    amount.isNegative() ||
    amount.gt(decimalLimit) ||
    amount.decimalPlaces() > scale
  )
    throw new BadRequestException();
}

export function multiplyExactly(
  entered: Prisma.Decimal,
  factor: Prisma.Decimal,
): Prisma.Decimal {
  const mills = (value: Prisma.Decimal) =>
    BigInt(value.toFixed(3).replace(".", ""));
  const product = mills(entered) * mills(factor);
  if (product % 1_000n !== 0n) throw new BadRequestException();
  const baseMills = (product / 1_000n).toString().padStart(4, "0");
  return new Prisma.Decimal(`${baseMills.slice(0, -3)}.${baseMills.slice(-3)}`);
}

export async function usableItem(tx: Prisma.TransactionClient, code: string) {
  const item = await tx.itemDefinition.findFirst({
    where: {
      code,
      active: true,
      category: {
        active: true,
        kind: ItemKind.CONSUMABLE,
        group: { active: true },
      },
    },
    select: { code: true, baseUnit: true },
  });
  if (!item) throw new ConflictException();
  return item;
}

export async function checkLocations(
  tx: Prisma.TransactionClient,
  ...locations: (string | null)[]
): Promise<void> {
  const codes = [
    ...new Set(locations.filter((code): code is string => code !== null)),
  ];
  const count = await tx.location.count({
    where: { code: { in: codes }, active: true, kind: { in: storageKinds } },
  });
  if (count !== codes.length) throw new ConflictException();
}

export async function getScale(
  tx: Prisma.TransactionClient,
  itemCode: string,
): Promise<number> {
  const policy = await tx.stockItemPolicy.findUnique({
    where: { itemCode },
    select: { scale: true },
  });
  return policy?.scale ?? 0;
}
