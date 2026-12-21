import { officeToday } from "../deadlines/calendar";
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
