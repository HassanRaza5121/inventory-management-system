import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { checkActor, protectReferences } from "../assets/asset-access";
import { AuditService } from "../audit/audit.service";
import { AccountView, AuthRequest } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { AppRole, Prisma } from "../generated/prisma/client";
import { isPdf, PdfUpload } from "../http/pdf-upload";
import { requireApprovedRequest } from "../purchasing/equipment-request-rules";
import { lockPurchasing, shortfall } from "../purchasing/purchasing-rules";
import {
  ExceptionDecision,
  ExceptionInput,
  QuoteInput,
  SampleInput,
} from "./dto";
import { activeOffers, landed, pricingView, utcDate } from "./sourcing-rules";

type Tx = Prisma.TransactionClient;
const offerWriters: AppRole[] = ["IT_HEAD", "PROCUREMENT"];
const offerReaders: AppRole[] = [...offerWriters, "EXECUTIVE"];

function checkRole(actor: AccountView, roles: AppRole[]) {
  if (!roles.some((role) => actor.roles.includes(role)))
    throw new ForbiddenException();
}

function date(raw: string) {
  const result = new Date(raw + "T00:00:00.000Z");
  if (
    !Number.isFinite(result.getTime()) ||
    result.toISOString().slice(0, 10) !== raw
  )
    throw new BadRequestException();
  return result;
}

const quoteView = {
  id: true,
  vendorCode: true,
  version: true,
  ...pricingView,
  deliveryDays: true,
  terms: true,
  reference: true,
  validUntil: true,
  sampleState: true,
  sampleDue: true,
  sampleReceivedAt: true,
  sampleTestedAt: true,
  sampleTestedBy: true,
  sampleNotes: true,
  sampleEvidence: true,
  vendor: { select: { name: true, active: true } },
  attachments: {
    select: { id: true, uploadedAt: true },
    orderBy: { uploadedAt: "asc" },
  },
} satisfies Prisma.SupplierQuoteSelect;

@Injectable()
export class SourcingService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private transact<T>(
    request: AuthRequest,
    roles: AppRole[],
    operation: (tx: Tx, actor: AccountView) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockPurchasing(tx);
      await protectReferences(tx);
      const actor = await checkActor(tx, request);
      checkRole(actor, roles);
      return operation(tx, actor);
    });
  }

  async policy(request: AuthRequest) {
    const actor = await checkActor(this.db, request);
    checkRole(actor, ["SUPER_ADMIN"]);
    return this.db.sourcingPolicy.findUniqueOrThrow({ where: { id: 1 } });
  }

  setPolicy(minimumQuotes: number, request: AuthRequest) {
    return this.transact(request, ["SUPER_ADMIN"], async (tx, actor) => {
      const policy = await tx.sourcingPolicy.update({
        where: { id: 1 },
        data: { minimumQuotes },
      });
      await this.log(tx, request, actor.id, "policy_updated", "1", {
        minimumQuotes,
      });
      return policy;
    });
  }

  async comparison(id: string, request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        checkRole(actor, offerReaders);
        const row = await this.request(tx, id);
        const { shortage } = await shortfall(tx, row);
        const order = await tx.purchaseOrder.findUnique({
          where: { requestId: id },
          select: { state: true },
        });
        const quotes = await tx.supplierQuote.findMany({
          where: { requestId: id },
          orderBy: [{ unitPrice: "asc" }, { id: "asc" }],
          select: quoteView,
        });
        const exception = await tx.sourcingException.findUnique({
          where: { requestId: id },
        });
        const today = utcDate();
        return {
          request: {
            id,
            itemCode: row.itemCode,
            locationCode: row.locationCode,
            minimumQuotes: row.minimumQuotes,
            shortage: shortage.toString(),
            orderState: order?.state ?? null,
          },
          quotes: quotes
            .map((quote) => ({
              ...quote,
              total: landed(shortage, quote).reporting.toFixed(2),
              nativeTotal: landed(shortage, quote).native.toFixed(2),
              active:
                quote.vendor.active &&
                quote.validUntil >= today &&
                quote.sampleState !== "FAILED",
              delayed:
                quote.sampleState === "EXPECTED" &&
                Boolean(quote.sampleDue && quote.sampleDue < today),
            }))
            .sort((a, b) => new Prisma.Decimal(a.total).comparedTo(b.total)),
          exception: exception
            ? {
                quoteId: exception.quoteId,
                quoteVersion: exception.quoteVersion,
                state: exception.state,
                rationale: exception.rationale,
                reviewNote: exception.reviewNote,
                canDecide:
                  exception.state === "PENDING" &&
                  actor.roles.includes("EXECUTIVE") &&
                  actor.id !== exception.proposerId &&
                  actor.id !== row.requesterId &&
                  actor.employeeRef !== row.employeeRef,
              }
            : null,
          canManageOffers: offerWriters.some((role) =>
            actor.roles.includes(role),
          ),
          canTest: actor.roles.includes("IT_HEAD"),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  saveQuote(requestId: string, input: QuoteInput, request: AuthRequest) {
    return this.transact(request, offerWriters, async (tx, actor) => {
      await this.mutableRequest(tx, requestId);
      const vendor = await tx.vendor.findFirst({
        where: { code: input.vendorCode, active: true },
        select: { code: true },
      });
      if (!vendor) throw new NotFoundException();
      const unitPrice = new Prisma.Decimal(input.unitPrice);
      const validUntil = date(input.validUntil);
      const sampleDue = input.sampleDue ? date(input.sampleDue) : null;
      if (
        unitPrice.lte(0) ||
        validUntil < utcDate() ||
        (sampleDue && (sampleDue < utcDate() || sampleDue > validUntil))
      ) {
        throw new BadRequestException();
      }
      const key = { requestId, vendorCode: vendor.code };
      const existing = await tx.supplierQuote.findUnique({
        where: { requestId_vendorCode: key },
        select: { id: true, sampleState: true, sampleDue: true },
      });
      if (
        !existing &&
        (await tx.supplierQuote.count({ where: { requestId } })) >= 20
      )
        throw new ConflictException();
      if (
        existing?.sampleDue &&
        (sampleDue ||
          (existing.sampleState === "EXPECTED" &&
            validUntil < existing.sampleDue))
      ) {
        throw new ConflictException();
      }
      const currency = input.currency ?? "PKR";
      const exchangeRate = new Prisma.Decimal(input.exchangeRate ?? 1);
      const exchangeDate = input.exchangeDate ? date(input.exchangeDate) : null;
      const exchangeSource = input.exchangeSource?.trim() ?? null;
      if (
        currency === "PKR"
          ? !exchangeRate.eq(1) || exchangeDate || exchangeSource
          : !input.exchangeRate ||
            exchangeRate.lte(0) ||
            !exchangeDate ||
            exchangeDate > utcDate() ||
            !exchangeSource
      ) {
        throw new BadRequestException();
      }
      const foreignTerms = {
        currency,
        exchangeRate,
        exchangeDate,
        exchangeSource,
        freight: new Prisma.Decimal(input.freight ?? 0),
        duties: new Prisma.Decimal(input.duties ?? 0),
      };
      const data = {
        ...foreignTerms,
        unitPrice,
        validUntil,
        sampleDue,
        deliveryDays: input.deliveryDays,
        terms: input.terms.trim(),
        reference: input.reference.trim(),
        sampleState: sampleDue
          ? ("EXPECTED" as const)
          : ("NOT_REQUIRED" as const),
      };
      const quote = await tx.supplierQuote.upsert({
        where: { requestId_vendorCode: key },
        create: { ...key, ...data },
        update: {
          ...data,
          sampleDue: existing?.sampleDue ?? sampleDue,
          sampleState: existing?.sampleDue
            ? existing.sampleState
            : data.sampleState,
          version: { increment: 1 },
        },
        select: quoteView,
      });
      await this.log(tx, request, actor.id, "quote_saved", quote.id, {
        requestId,
        vendorCode: vendor.code,
        unitPrice: unitPrice.toString(),
        currency,
        rateToPkr: exchangeRate.toString(),
        exchangeDate: input.exchangeDate ?? null,
        exchangeSource,
        freight: foreignTerms.freight.toString(),
        duties: foreignTerms.duties.toString(),
        reference: data.reference,
        terms: data.terms,
        version: quote.version,
        validUntil: input.validUntil,
        deliveryDays: input.deliveryDays,
        sampleDue: input.sampleDue ?? null,
      });
      return quote;
    });
  }

  sample(
    requestId: string,
    id: string,
    input: SampleInput,
    request: AuthRequest,
  ) {
    const test = input.action === "pass" || input.action === "fail";
    return this.transact(
      request,
      test ? ["IT_HEAD"] : offerWriters,
      async (tx, actor) => {
        await this.mutableRequest(tx, requestId);
        const quote = await tx.supplierQuote.findFirst({
          where: { id, requestId },
          select: quoteView,
        });
        if (!quote) throw new NotFoundException();
        if (quote.sampleState !== (test ? "RECEIVED" : "EXPECTED"))
          throw new ConflictException();
        const now = new Date();
        let patch: Prisma.SupplierQuoteUncheckedUpdateInput;
        if (input.action === "reschedule") {
          if (!input.due || input.evidenceRef) throw new BadRequestException();
          const due = date(input.due);
          if (
            !quote.sampleDue ||
            due <= quote.sampleDue ||
            due < utcDate() ||
            due > quote.validUntil
          )
            throw new ConflictException();
          patch = { sampleDue: due, sampleNotes: input.notes.trim() };
        } else if (input.action === "receive") {
          if (input.due || input.evidenceRef) throw new BadRequestException();
          patch = {
            sampleState: "RECEIVED",
            sampleReceivedAt: now,
            sampleNotes: input.notes.trim(),
          };
        } else {
          if (input.due) throw new BadRequestException();
          patch = {
            sampleState: input.action === "pass" ? "PASSED" : "FAILED",
            sampleTestedAt: now,
            sampleTestedBy: actor.id,
            sampleNotes: input.notes.trim(),
            sampleEvidence: input.evidenceRef?.trim(),
          };
        }
        const saved = await tx.supplierQuote.update({
          where: { id },
          data: patch,
          select: quoteView,
        });
        await this.log(tx, request, actor.id, `sample_${input.action}`, id, {
          requestId,
          notes: input.notes.trim(),
          due: input.due ?? null,
          evidenceRef: input.evidenceRef ?? null,
          delayed: Boolean(quote.sampleDue && utcDate(now) > quote.sampleDue),
        });
        return saved;
      },
    );
  }

  proposeException(id: string, input: ExceptionInput, request: AuthRequest) {
    return this.transact(request, offerWriters, async (tx, actor) => {
      const row = await this.mutableRequest(tx, id);
      const quote = await this.exceptionQuote(
        tx,
        id,
        input.quoteId,
        row.minimumQuotes,
      );
      const previous = await tx.sourcingException.findUnique({
        where: { requestId: id },
      });
      if (
        previous?.state === "PENDING" ||
        (previous?.state === "APPROVED" &&
          previous.quoteId === quote.id &&
          previous.quoteVersion === quote.version)
      ) {
        throw new ConflictException();
      }
      const terms = {
        quoteId: quote.id,
        quoteVersion: quote.version,
        proposerId: actor.id,
        rationale: input.rationale.trim(),
        state: "PENDING" as const,
        reviewerId: null,
        reviewedAt: null,
        reviewNote: null,
      };
      const exception = await tx.sourcingException.upsert({
        where: { requestId: id },
        create: { requestId: id, ...terms },
        update: terms,
      });
      await this.log(tx, request, actor.id, "exception_proposed", id, {
        quoteId: quote.id,
        quoteVersion: quote.version,
        rationale: terms.rationale,
        minimumQuotes: row.minimumQuotes,
      });
      return exception;
    });
  }

  decideException(id: string, input: ExceptionDecision, request: AuthRequest) {
    return this.transact(request, ["EXECUTIVE"], async (tx, actor) => {
      const row = await this.mutableRequest(tx, id);
      const exception = await tx.sourcingException.findUnique({
        where: { requestId: id },
      });
      if (!exception) throw new NotFoundException();
      if (exception.state !== "PENDING") throw new ConflictException();
      if (
        actor.id === row.requesterId ||
        actor.employeeRef === row.employeeRef ||
        actor.id === exception.proposerId
      )
        throw new ForbiddenException();
      if (input.decision === "approve") {
        const quote = await this.exceptionQuote(
          tx,
          id,
          exception.quoteId,
          row.minimumQuotes,
        );
        if (quote.version !== exception.quoteVersion)
          throw new ConflictException();
      }
      const updated = await tx.sourcingException.update({
        where: { requestId: id },
        data: {
          state: input.decision === "approve" ? "APPROVED" : "REJECTED",
          reviewerId: actor.id,
          reviewedAt: new Date(),
          reviewNote: input.notes.trim(),
        },
      });
      await this.log(tx, request, actor.id, `exception_${input.decision}`, id, {
        quoteId: exception.quoteId,
        quoteVersion: exception.quoteVersion,
        notes: input.notes.trim(),
      });
      return updated;
    });
  }

  upload(
    requestId: string,
    id: string,
    file: PdfUpload | undefined,
    request: AuthRequest,
  ) {
    if (!isPdf(file)) throw new BadRequestException();
    const digest = createHash("sha256").update(file.buffer).digest("hex");
    return this.transact(request, offerWriters, async (tx, actor) => {
      const quote = await tx.supplierQuote.findFirst({
        where: {
          id,
          requestId,
          sampleState: { in: ["RECEIVED", "PASSED", "FAILED"] },
        },
        select: { id: true },
      });
      if (!quote) throw new NotFoundException();
      const exists = await tx.supplierSampleAttachment.findUnique({
        where: { quoteId_digest: { quoteId: id, digest } },
        select: { id: true, uploadedAt: true },
      });
      if (exists) return exists;
      if (
        (await tx.supplierSampleAttachment.count({ where: { quoteId: id } })) >=
        3
      )
        throw new ConflictException();
      const saved = await tx.supplierSampleAttachment.create({
        data: { quoteId: id, digest, content: new Uint8Array(file.buffer) },
        select: { id: true, uploadedAt: true },
      });
      await this.log(tx, request, actor.id, "sample_document_uploaded", id, {
        attachmentId: saved.id,
      });
      return saved;
    });
  }

  async download(
    requestId: string,
    quoteId: string,
    id: string,
    request: AuthRequest,
  ) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      checkRole(actor, offerReaders);
      const file = await tx.supplierSampleAttachment.findFirst({
        where: { id, quoteId, quote: { requestId } },
        select: { content: true },
      });
      if (!file) throw new NotFoundException();
      await this.log(
        tx,
        request,
        actor.id,
        "sample_document_downloaded",
        quoteId,
        { attachmentId: id },
      );
      return file.content;
    });
  }

  private async request(tx: Tx, id: string) {
    const row = await tx.supplyRequest.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    await requireApprovedRequest(tx, row);
    return row;
  }

  private async mutableRequest(tx: Tx, id: string) {
    const row = await this.request(tx, id);
    const order = await tx.purchaseOrder.findUnique({
      where: { requestId: id },
      select: { state: true },
    });
    if (
      row.minimumQuotes === 0 ||
      (order && !["REJECTED", "PENDING"].includes(order.state))
    )
      throw new ConflictException();
    return row;
  }

  private async exceptionQuote(
    tx: Tx,
    id: string,
    quoteId: string,
    minimum: number,
  ) {
    const candidates = await tx.supplierQuote.findMany({
      where: activeOffers(id),
      select: { id: true, version: true },
    });
    const quote = candidates.find((entry) => entry.id === quoteId);
    if (!quote || candidates.length >= minimum) throw new ConflictException();
    return quote;
  }

  private log(
    tx: Tx,
    request: AuthRequest,
    actorId: string,
    action: string,
    entityId: string,
    details: Prisma.InputJsonObject,
  ) {
    return this.audit.append(tx, {
      actorId,
      action: `sourcing.${action}`,
      entityType: "supplier-sourcing",
      entityId,
      requestId: request.requestId ?? randomUUID(),
      details,
    });
  }
}
