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
import { Prisma, StockMovementKind } from "../generated/prisma/client";
import {
  authorizeStockWrite,
  lockStockItem,
  movementRole,
} from "./stock-access";
import { PostMovement, ReverseMovement } from "./dto";
import {
  checkLocations,
  decimalLimit,
  getScale,
  multiplyExactly,
  usableItem,
  validateQuantity,
} from "./stock-rules";

export const movementView = {
  id: true,
  kind: true,
  itemCode: true,
  fromCode: true,
  toCode: true,
  unit: true,
  entered: true,
  factor: true,
  baseQuantity: true,
  reference: true,
  reason: true,
  actorName: true,
  postedAt: true,
  reversesId: true,
  relatedIssueId: true,
  reversal: { select: { id: true } },
  entries: {
    select: { locationCode: true, delta: true },
    orderBy: { locationCode: "asc" },
  },
} satisfies Prisma.StockMovementSelect;

type Draft = {
  kind: StockMovementKind;
  itemCode: string;
  fromCode: string | null;
  toCode: string | null;
  unit: string;
  entered: Prisma.Decimal;
  factor: Prisma.Decimal;
  baseQuantity: Prisma.Decimal;
  reference: string;
  reason: string | null;
  relatedIssueId: string | null;
  reversesId: string | null;
};
type Posting = Prisma.StockMovementGetPayload<{ select: typeof movementView }>;

async function priorPosting(
  tx: Prisma.TransactionClient,
  requestKey: string,
  payloadHash: string,
  actorId: string,
): Promise<Posting | null> {
  const stored = await tx.stockMovement.findUnique({
    where: { requestKey },
    select: { id: true, actorId: true, payloadHash: true },
  });
  if (!stored) return null;
  if (stored.actorId !== actorId || stored.payloadHash !== payloadHash)
    throw new ConflictException();
  return tx.stockMovement.findUniqueOrThrow({
    where: { id: stored.id },
    select: movementView,
  });
}

function validateShape(
  kind: PostMovement["kind"],
  from: string | null,
  to: string | null,
  relatedIssue: string | null,
  reason: string | null,
): void {
  const incoming =
    kind === "OPENING" ||
    kind === "RECEIPT" ||
    kind === "RETURN" ||
    kind === "ADJUSTMENT_IN";
  const outgoing =
    kind === "ISSUE" || kind === "SUPPLIER_RETURN" || kind === "ADJUSTMENT_OUT";
  if (
    (incoming && (from || !to)) ||
    (outgoing && (!from || to)) ||
    (kind === "TRANSFER" && (!from || !to || from === to))
  ) {
    throw new BadRequestException();
  }
  if ((kind === "RETURN") !== Boolean(relatedIssue))
    throw new BadRequestException();
  if (
    ["SUPPLIER_RETURN", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"].includes(kind) &&
    !reason
  )
    throw new BadRequestException();
}

@Injectable()
export class StockLedgerService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async post(input: PostMovement, request: AuthRequest): Promise<Posting> {
    const { kind, itemCode, unit } = input;
    const fromCode = input.fromCode ?? null;
    const toCode = input.toCode ?? null;
    const reference = input.reference.trim();
    const reason = input.reason?.trim() ?? null;
    const relatedIssueId = input.relatedIssueId?.toLowerCase() ?? null;
    validateShape(kind, fromCode, toCode, relatedIssueId, reason);
    const entered = new Prisma.Decimal(input.quantity);
    if (entered.lte(0)) throw new BadRequestException();

    const payloadHash = tokenHash(
      JSON.stringify([
        kind,
        itemCode,
        unit,
        fromCode,
        toCode,
        entered.toString(),
        reference,
        reason,
        relatedIssueId,
      ]),
    );
    return this.transact(
      input.requestKey,
      payloadHash,
      itemCode,
      kind,
      request,
      async (tx) => {
        const item = await usableItem(tx, itemCode);
        await checkLocations(tx, fromCode, toCode);
        const factor =
          unit === item.baseUnit
            ? new Prisma.Decimal(1)
            : await this.conversion(tx, itemCode, unit);
        const baseQuantity = multiplyExactly(entered, factor);
        validateQuantity(baseQuantity, await getScale(tx, itemCode));
        if (
          kind === "OPENING" &&
          (await tx.stockEntry.findFirst({
            where: { locationCode: toCode!, movement: { itemCode } },
            select: { movementId: true },
          }))
        ) {
          throw new ConflictException();
        }
        if (relatedIssueId)
          await this.checkReturn(tx, itemCode, relatedIssueId, baseQuantity);
        return {
          kind,
          itemCode,
          fromCode,
          toCode,
          unit,
          entered,
          factor,
          baseQuantity,
          reference,
          reason,
          relatedIssueId,
          reversesId: null,
        };
      },
    );
  }

  async reverse(
    id: string,
    input: ReverseMovement,
    request: AuthRequest,
  ): Promise<Posting> {
    await authorizeStockWrite(
      this.database,
      request,
      movementRole(StockMovementKind.REVERSAL),
    );
    const original = await this.database.stockMovement.findUnique({
      where: { id },
      select: { id: true, itemCode: true },
    });
    if (!original) throw new NotFoundException();
    const reference = input.reference.trim();
    const reason = input.reason.trim();
    const payloadHash = tokenHash(
      JSON.stringify(["REVERSAL", original.id, reference, reason]),
    );
    return this.transact(
      input.requestKey,
      payloadHash,
      original.itemCode,
      StockMovementKind.REVERSAL,
      request,
      async (tx) => {
        const movement = await tx.stockMovement.findUniqueOrThrow({
          where: { id: original.id },
        });
        if (
          movement.kind === "REVERSAL" ||
          (await tx.stockMovement.findUnique({
            where: { reversesId: movement.id },
          }))
        ) {
          throw new ConflictException();
        }
        if (
          movement.kind === "ISSUE" &&
          (await tx.stockMovement.findFirst({
            where: { relatedIssueId: movement.id, reversal: null },
            select: { id: true },
          }))
        )
          throw new ConflictException();
        await usableItem(tx, movement.itemCode);
        await checkLocations(tx, movement.fromCode, movement.toCode);
        return {
          kind: "REVERSAL",
          itemCode: movement.itemCode,
          fromCode: movement.toCode,
          toCode: movement.fromCode,
          unit: movement.unit,
          entered: movement.entered,
          factor: movement.factor,
          baseQuantity: movement.baseQuantity,
          reference,
          reason,
          relatedIssueId: null,
          reversesId: movement.id,
        };
      },
    );
  }

  private async transact(
    key: string,
    payloadHash: string,
    itemCode: string,
    kind: StockMovementKind,
    request: AuthRequest,
    prepare: (tx: Prisma.TransactionClient) => Promise<Draft>,
  ): Promise<Posting> {
    const requestKey = key.toLowerCase();
    const role = movementRole(kind);
    try {
      return await this.database.$transaction(async (tx) => {
        await authorizeStockWrite(tx, request, role);
        await lockStockItem(tx, itemCode);
        // Recheck a session that may have been revoked while the locks were pending.
        const actor = await authorizeStockWrite(tx, request, role);
        const existing = await priorPosting(
          tx,
          requestKey,
          payloadHash,
          actor.id,
        );
        if (existing) return existing;
        const draft = await prepare(tx);
        await this.checkPosition(tx, draft);
        const [clock] = await tx.$queryRaw<
          { at: Date }[]
        >`SELECT clock_timestamp()::timestamptz(3) AS at`;
        const header = await tx.stockMovement.create({
          data: {
            ...draft,
            requestKey,
            payloadHash,
            actorId: actor.id,
            actorName: actor.displayName,
            postedAt: clock.at,
          },
          select: { id: true },
        });
        await tx.stockEntry.createMany({
          data: [
            ...(draft.fromCode
              ? [
                  {
                    movementId: header.id,
                    locationCode: draft.fromCode,
                    delta: draft.baseQuantity.neg(),
                  },
                ]
              : []),
            ...(draft.toCode
              ? [
                  {
                    movementId: header.id,
                    locationCode: draft.toCode,
                    delta: draft.baseQuantity,
                  },
                ]
              : []),
          ],
        });
        await this.audit.append(tx, {
          actorId: actor.id,
          action: `stock.${kind.toLowerCase()}`,
          entityType: "stock-movement",
          entityId: header.id,
          requestId: request.requestId ?? randomUUID(),
          details: {
            itemCode,
            baseQuantity: draft.baseQuantity.toString(),
            reversesId: draft.reversesId,
          },
        });
        return tx.stockMovement.findUniqueOrThrow({
          where: { id: header.id },
          select: movementView,
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const actor = await authorizeStockWrite(this.database, request, role);
        const existing = await priorPosting(
          this.database,
          requestKey,
          payloadHash,
          actor.id,
        );
        if (existing) return existing;
        throw new ConflictException();
      }
      throw error;
    }
  }

  private async conversion(
    tx: Prisma.TransactionClient,
    itemCode: string,
    unit: string,
  ): Promise<Prisma.Decimal> {
    const conversion = await tx.stockUnitConversion.findUnique({
      where: { itemCode_unit: { itemCode, unit } },
    });
    if (!conversion?.active) throw new BadRequestException();
    return conversion.factor;
  }

  private async checkReturn(
    tx: Prisma.TransactionClient,
    itemCode: string,
    relatedIssueId: string,
    baseQuantity: Prisma.Decimal,
  ): Promise<void> {
    const original = await tx.stockMovement.findFirst({
      where: { id: relatedIssueId, kind: "ISSUE", itemCode, reversal: null },
      select: { baseQuantity: true },
    });
    if (!original) throw new ConflictException();
    const prior = await tx.stockMovement.aggregate({
      where: { relatedIssueId, reversal: null },
      _sum: { baseQuantity: true },
    });
    if (
      baseQuantity.plus(prior._sum.baseQuantity ?? 0).gt(original.baseQuantity)
    )
      throw new ConflictException();
  }

  private async checkPosition(
    tx: Prisma.TransactionClient,
    draft: Draft,
  ): Promise<void> {
    if (draft.fromCode) {
      const row = await tx.stockPosition.findUnique({
        where: {
          itemCode_locationCode: {
            itemCode: draft.itemCode,
            locationCode: draft.fromCode,
          },
        },
      });
      if (!row || row.onHand.lt(draft.baseQuantity))
        throw new ConflictException();
    }
    if (draft.toCode) {
      const row = await tx.stockPosition.findUnique({
        where: {
          itemCode_locationCode: {
            itemCode: draft.itemCode,
            locationCode: draft.toCode,
          },
        },
      });
      if (draft.baseQuantity.plus(row?.onHand ?? 0).gt(decimalLimit))
        throw new ConflictException();
    }
  }
}
