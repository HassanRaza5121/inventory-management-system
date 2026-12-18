import { Prisma, SupplyRequest } from "../generated/prisma/client";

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
  const onHand =
    request.kind === "ASSET"
      ? new Prisma.Decimal(
          await tx.asset.count({
            where: {
              itemCode: request.itemCode,
              physicalLocationCode: request.locationCode,
              status: "IN_STOCK",
            },
          }),
        )
      : ((
          await tx.stockPosition.findUnique({
            where: {
              itemCode_locationCode: {
                itemCode: request.itemCode,
                locationCode: request.locationCode,
              },
            },
            select: { onHand: true },
          })
        )?.onHand ?? new Prisma.Decimal(0));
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
