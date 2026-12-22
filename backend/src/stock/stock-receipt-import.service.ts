import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AuthRequest } from "../auth/access";
import { tokenHash } from "../auth/tokens";
import { DatabaseService } from "../database/database.service";
import { AppRole, Prisma } from "../generated/prisma/client";
import { PublicConflict } from "../http/public-conflict";
import {
  readReceiptWorkbook,
  receiptTemplate,
  type RowIssue,
  type WorkbookLine,
} from "./receipt-workbook";
import { authorizeStockWrite, lockStockItem } from "./stock-access";
import { StockLedgerService } from "./stock-ledger.service";

const reviewLifetime = 15 * 60 * 1000;
const transactionOptions = { timeout: 20_000 };

type ReviewLine = WorkbookLine & {
  baseQuantity: string;
  baseUnit: string;
  effectiveExpiry: string | null;
};

@Injectable()
export class StockReceiptImportService {
  constructor(
    private readonly database: DatabaseService,
    private readonly ledger: StockLedgerService,
    private readonly audit: AuditService,
  ) {}

  async template(request: AuthRequest) {
    await authorizeStockWrite(this.database, request, AppRole.STORE_ADMIN);
    return receiptTemplate();
  }

  async preview(
    file: Parameters<typeof readReceiptWorkbook>[0],
    request: AuthRequest,
  ) {
    await authorizeStockWrite(this.database, request, AppRole.STORE_ADMIN);
    const { lines, issues } = await readReceiptWorkbook(file);
    if (issues.length) return { issues };
    const seen = new Set<string>();
    for (const { row, input } of lines) {
      const key = JSON.stringify([
        input.reference,
        input.itemCode,
        input.toCode,
        input.lotCode,
      ]);
      if (seen.has(key))
        issues.push({
          row,
          message:
            "Combine rows with the same delivery reference, item, location and lot.",
        });
      seen.add(key);
    }
    if (issues.length) return { issues };
    const sheetHash = tokenHash(
      JSON.stringify(lines.map(({ input }) => JSON.stringify(input)).sort()),
    );

    return this.database.$transaction(async (tx) => {
      const actor = await authorizeStockWrite(tx, request, AppRole.STORE_ADMIN);
      const posted = await tx.stockReceiptImport.findUnique({
        where: { postedHash: sheetHash },
        select: { id: true, movementIds: true },
      });
      if (posted) return { posted: { ...posted, replayed: true } };
      const { reviewed } = await this.review(tx, lines, issues);
      if (issues.length) return { issues };

      const now = Date.now();
      await tx.stockReceiptImport.deleteMany({
        where: {
          actorId: actor.id,
          committedAt: null,
          expiresAt: { lt: new Date(now - reviewLifetime) },
        },
      });
      const batch = await tx.stockReceiptImport.create({
        data: {
          actorId: actor.id,
          sheetHash,
          expiresAt: new Date(now + reviewLifetime),
          preview: reviewed.map(({ input, ...row }) => ({
            ...row,
            input: { ...input },
          })),
        },
        select: { id: true, expiresAt: true },
      });
      return { ...batch, lines: reviewed };
    }, transactionOptions);
  }

  async commit(id: string, request: AuthRequest) {
    return this.database.$transaction(async (tx) => {
      const actor = await authorizeStockWrite(tx, request, AppRole.STORE_ADMIN);
      const batch = await tx.stockReceiptImport.findFirst({
        where: { id, actorId: actor.id },
      });
      if (!batch) throw new NotFoundException();

      // Serialize equivalent uploads even when Stores uses different previews.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(867435, hashtext(${batch.sheetHash}))`;
      await authorizeStockWrite(tx, request, AppRole.STORE_ADMIN);
      const posted = await tx.stockReceiptImport.findUnique({
        where: { postedHash: batch.sheetHash },
        select: { id: true, movementIds: true },
      });
      if (posted) return { ...posted, replayed: true };
      if (batch.expiresAt.getTime() <= Date.now())
        throw new PublicConflict("receipt_preview_expired");

      const lines = batch.preview as unknown as ReviewLine[];
      const itemCodes = [
        ...new Set(lines.map(({ input }) => input.itemCode)),
      ].sort();
      for (const code of itemCodes) await lockStockItem(tx, code);
      const currentActor = await authorizeStockWrite(
        tx,
        request,
        AppRole.STORE_ADMIN,
      );
      const issues: RowIssue[] = [];
      const { reviewed, measurements } = await this.review(tx, lines, issues);
      if (
        issues.length ||
        reviewed.some(
          (current, index) =>
            current.baseQuantity !== lines[index].baseQuantity ||
            current.baseUnit !== lines[index].baseUnit ||
            current.effectiveExpiry !== lines[index].effectiveExpiry,
        )
      )
        throw new PublicConflict("receipt_review_changed");

      const requestId = request.requestId ?? randomUUID();
      const movementIds: string[] = [];
      for (const [index, { input }] of lines.entries())
        movementIds.push(
          await this.ledger.postReceipt(
            tx,
            currentActor,
            requestId,
            input,
            measurements[index],
          ),
        );
      await this.audit.append(tx, {
        actorId: currentActor.id,
        action: "stock.receipt_batch_posted",
        entityType: "stock-receipt-import",
        entityId: batch.id,
        requestId,
        details: { lineCount: movementIds.length, movementIds },
      });
      await tx.stockReceiptImport.update({
        where: { id: batch.id },
        data: {
          postedHash: batch.sheetHash,
          committedAt: new Date(),
          movementIds,
        },
      });
      return { id: batch.id, movementIds, replayed: false };
    }, transactionOptions);
  }

  private async review(
    tx: Prisma.TransactionClient,
    lines: WorkbookLine[],
    issues: RowIssue[],
  ) {
    const reviewed: ReviewLine[] = [];
    const measurements: Awaited<
      ReturnType<StockLedgerService["inspectReceipt"]>
    >[] = [];
    const totals = new Map<string, Prisma.Decimal>();
    const expiryByLot = new Map<string, string | null>();
    for (const { row, input } of lines) {
      const position = JSON.stringify([input.itemCode, input.toCode]);
      try {
        const previous = totals.get(position) ?? new Prisma.Decimal(0);
        const measurement = await this.ledger.inspectReceipt(
          tx,
          input,
          previous,
        );
        if (input.lotCode) {
          const lot = JSON.stringify([input.itemCode, input.lotCode]);
          if (
            expiryByLot.has(lot) &&
            expiryByLot.get(lot) !== measurement.expiresOn
          ) {
            issues.push({
              row,
              column: "Expiry date",
              message:
                "Use the same expiry date on every row for this item and lot.",
            });
            continue;
          }
          expiryByLot.set(lot, measurement.expiresOn);
        }
        totals.set(position, previous.plus(measurement.baseQuantity));
        measurements.push(measurement);
        reviewed.push({
          row,
          input,
          baseQuantity: measurement.baseQuantity.toFixed(),
          baseUnit: measurement.baseUnit,
          effectiveExpiry: measurement.expiresOn,
        });
      } catch (error) {
        if (!(
          error instanceof BadRequestException ||
          error instanceof ConflictException
        ))
          throw error;
        const message =
          error instanceof PublicConflict
            ? error.message
            : error instanceof BadRequestException
              ? "Check the unit and quantity precision against the item’s stock settings."
              : "Check that the item is active consumable stock, the location accepts stock, and the new balance is within range.";
        issues.push({ row, message });
      }
    }
    return { reviewed, measurements };
  }
}
