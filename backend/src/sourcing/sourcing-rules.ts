import { ConflictException } from "@nestjs/common";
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

export async function selectQuote(
  tx: Prisma.TransactionClient,
  request: SupplyRequest,
  quoteId: string,
  reason?: string,
) {
  const offers = await tx.supplierQuote.findMany({
    where: activeOffers(request.id),
    orderBy: [{ unitPrice: "asc" }, { id: "asc" }],
    select: {
      id: true,
      vendorCode: true,
      unitPrice: true,
      version: true,
      sampleState: true,
    },
  });
  const quote = offers.find(({ id }) => id === quoteId);
  if (!quote || !["NOT_REQUIRED", "PASSED"].includes(quote.sampleState))
    throw new ConflictException();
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
  if (quote.unitPrice.gt(offers[0].unitPrice) && !reason)
    throw new ConflictException();
  return quote;
}
