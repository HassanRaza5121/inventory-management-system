import { ConflictException } from "@nestjs/common";
import { Prisma, PurchaseOrder } from "../generated/prisma/client";

export const supportedCurrencies = [
  "PKR",
  "USD",
  "EUR",
  "GBP",
  "AED",
  "SAR",
] as const;
export const maximumMoney = new Prisma.Decimal("9999999999999999.99");

function minorUnits(value: Prisma.Decimal, places: number) {
  return BigInt(value.toFixed(places).replace(".", ""));
}

function fromCents(value: bigint) {
  const digits = value.toString().padStart(3, "0");
  return new Prisma.Decimal(`${digits.slice(0, -2)}.${digits.slice(-2)}`);
}

export function convertToPkr(amount: Prisma.Decimal, rate: Prisma.Decimal) {
  const product = minorUnits(amount, 2) * minorUnits(rate, 6);
  return fromCents((product + 500_000n) / 1_000_000n);
}

export function proratedTotal(
  total: Prisma.Decimal,
  part: Prisma.Decimal,
  full: Prisma.Decimal,
) {
  const denominator = minorUnits(full, 3);
  const numerator = minorUnits(total, 2) * minorUnits(part, 3);
  return fromCents((numerator * 2n + denominator) / (denominator * 2n));
}

export function fiscalYear(now = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en", {
      timeZone: "Asia/Karachi",
      year: "numeric",
    }).format(now),
  );
}

type Tx = Prisma.TransactionClient;

export async function budgetAmounts(
  tx: Tx,
  departmentCode: string,
  year: number,
) {
  const [totals] = await tx.$queryRaw<
    { actual: Prisma.Decimal; committed: Prisma.Decimal }[]
  >`
    SELECT coalesce(sum(amounts.actual), 0)::numeric AS actual,
           coalesce(sum(amounts.committed), 0)::numeric AS committed
    FROM (
      SELECT round(o.reporting_total * o.accepted / o.quantity, 2) - coalesce(c.credit, 0) AS actual,
        CASE WHEN o.state IN ('APPROVED','ISSUED')
          THEN o.reporting_total - round(o.reporting_total * o.accepted / o.quantity, 2)
          ELSE 0 END AS committed
      FROM purchase_orders o
      JOIN supply_requests r ON r.id = o.request_id
      LEFT JOIN LATERAL (
        SELECT sum(reporting_pkr) AS credit FROM supplier_credits
        WHERE order_id = o.id AND state = 'APPROVED'
      ) c ON true
      WHERE o.budget_year = ${year} AND r.department = ${departmentCode}
    ) amounts`;
  return totals;
}

export async function checkBudget(
  tx: Tx,
  departmentCode: string,
  year: number,
  proposed: Prisma.Decimal,
) {
  const budget = await tx.departmentBudget.findUnique({
    where: { departmentCode_year: { departmentCode, year } },
  });
  if (!budget) throw new ConflictException();
  const totals = await budgetAmounts(tx, departmentCode, year);
  if (totals.actual.plus(totals.committed).plus(proposed).gt(budget.allocation))
    throw new ConflictException();
}

export async function acceptedWithoutCredits(
  tx: Tx,
  order: PurchaseOrder,
  quantity = order.accepted,
) {
  const credits = await tx.supplierCredit.aggregate({
    where: { orderId: order.id, state: "APPROVED" },
    _sum: { reportingPkr: true },
  });
  return proratedTotal(order.reportingTotal, quantity, order.quantity).minus(
    credits._sum.reportingPkr ?? 0,
  );
}
