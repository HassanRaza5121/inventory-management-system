import { BadRequestException, ConflictException } from "@nestjs/common";
import { getScale, validateQuantity } from "../stock/stock-rules";
import { officeToday } from "../deadlines/calendar";
import { ItemKind, Prisma, SupplyRequest } from "../generated/prisma/client";

export function cost(
  quantity: Prisma.Decimal,
  price: Prisma.Decimal,
): Prisma.Decimal {
  const mills = BigInt(quantity.toFixed(3).replace(".", ""));
  const cents = BigInt(price.toFixed(2).replace(".", ""));
  const rounded = ((mills * cents + 500n) / 1000n).toString().padStart(3, "0");
  return new Prisma.Decimal(`${rounded.slice(0, -2)}.${rounded.slice(-2)}`);
}

export async function shortfall(
  tx: Prisma.TransactionClient,
  request: SupplyRequest,
) {
  const remaining = request.quantity.minus(request.fulfilled);
  const { itemCode, locationCode } = request;
  let onHand: Prisma.Decimal;
  if (request.kind === "ASSET") {
    onHand = new Prisma.Decimal(
      await tx.asset.count({
        where: {
          itemCode,
          physicalLocationCode: locationCode,
          status: "IN_STOCK",
        },
      }),
    );
  } else {
    const position = await tx.stockPosition.findUnique({
      where: { itemCode_locationCode: { itemCode, locationCode } },
      select: { onHand: true },
    });
    const expired = await tx.stockLotPosition.aggregate({
      where: {
        locationCode,
        lot: { itemCode, expiresOn: { lt: officeToday() } },
      },
      _sum: { onHand: true },
    });
    onHand = (position?.onHand ?? new Prisma.Decimal(0)).minus(
      expired._sum.onHand ?? 0,
    );
  }
  return {
    remaining,
    onHand,
    shortage: Prisma.Decimal.max(remaining.minus(onHand), 0),
  };
}

export async function lockPurchasing(
  tx: Prisma.TransactionClient,
): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(867433, 1)`;
}

export const requestFields = {
  id: true,
  requesterId: true,
  employeeRef: true,
  department: true,
  itemCode: true,
  locationCode: true,
  kind: true,
  quantity: true,
  minimumQuotes: true,
  fulfilled: true,
  purpose: true,
  needBy: true,
  createdAt: true,
  equipmentRequestId: true,
  equipmentRequest: { select: { decision: true, onboarding: true } },
} satisfies Prisma.SupplyRequestSelect;

export async function purchasableItem(
  tx: Prisma.TransactionClient,
  code: string,
) {
  const item = await tx.itemDefinition.findFirst({
    where: {
      code,
      active: true,
      category: {
        active: true,
        group: { active: true },
        kind: { in: ["ASSET", "CONSUMABLE"] },
      },
    },
    select: { category: { select: { kind: true } } },
  });
  if (!item) throw new ConflictException();
  return item.category;
}

export async function checkSupplyQuantity(
  tx: Prisma.TransactionClient,
  kind: ItemKind,
  itemCode: string,
  value: Prisma.Decimal,
  allowZero: boolean,
) {
  validateQuantity(value, kind === "ASSET" ? 0 : await getScale(tx, itemCode));
  if ((!allowZero && value.eq(0)) || (kind === "ASSET" && value.gt(500)))
    throw new BadRequestException();
}
