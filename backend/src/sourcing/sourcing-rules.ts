import { ConflictException } from "@nestjs/common";
import { convertToPkr } from "../finance/finance-rules";
import { cost } from "../purchasing/purchasing-rules";
import { Prisma, SupplyRequest } from "../generated/prisma/client";

export function utcDate(value = new Date()): Date {
  return new Date(value.toISOString().slice(0, 10) + "T00:00:00.000Z");
}

export function activeOffers(
  requestId: string,
): Prisma.SupplierQuoteWhereInput {
  return {
    requestId,
    validUntil: { gte: utcDate() },
    vendor: { active: true },
    sampleState: { not: "FAILED" },
  };
}

export const pricingView = {
  currency: true,
  unitPrice: true,
  freight: true,
  duties: true,
  exchangeRate: true,
  exchangeDate: true,
  exchangeSource: true,
} satisfies Prisma.SupplierQuoteSelect;

export function landed(
  quantity: Prisma.Decimal,
  terms: {
    unitPrice: Prisma.Decimal;
    freight: Prisma.Decimal;
    duties: Prisma.Decimal;
    exchangeRate: Prisma.Decimal;
  },
) {
  const native = cost(quantity, terms.unitPrice)
    .plus(terms.freight)
    .plus(terms.duties);
  return { native, reporting: convertToPkr(native, terms.exchangeRate) };
}

export async function selectQuote(
  tx: Prisma.TransactionClient,
  request: SupplyRequest,
  quoteId: string,
  quantity: Prisma.Decimal,
  reason?: string,
) {
  const offers = await tx.supplierQuote.findMany({
    where: activeOffers(request.id),
    select: {
      ...pricingView,
      id: true,
      vendorCode: true,
      version: true,
      sampleState: true,
    },
  });
  const quote = offers.find(({ id }) => id === quoteId);
  if (!quote || !["NOT_REQUIRED", "PASSED"].includes(quote.sampleState)) {
    throw new ConflictException();
  }
  if (offers.length < request.minimumQuotes) {
    const exception = await tx.sourcingException.findUnique({
      where: { requestId: request.id },
    });
    if (
      exception?.state !== "APPROVED" ||
      exception.quoteId !== quote.id ||
      exception.quoteVersion !== quote.version
    ) {
      throw new ConflictException();
    }
  }
  const comparable = landed(quantity, quote).reporting;
  if (
    offers.some((entry) => landed(quantity, entry).reporting.lt(comparable)) &&
    !reason
  )
    throw new ConflictException();
  return quote;
}
