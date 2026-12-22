import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AccountView, AuthRequest } from "../auth/access";
import { tokenHash } from "../auth/tokens";
import { DatabaseService } from "../database/database.service";
import { dateOnly, officeToday } from "../deadlines/calendar";
import { Prisma, StockMovementKind } from "../generated/prisma/client";
import { PublicConflict } from "../http/public-conflict";
import {
  authorizeStockWrite,
  lockStockItem,
  movementRole,
} from "./stock-access";
import { LotInput, PostMovement, ReverseMovement, lotFingerprint } from "./dto";
import {
  checkLocations,
  decimalLimit,
  getScale,
  multiplyExactly,
  usableItem,
  validateQuantity,
} from "./stock-rules";

export type ReceiptLine = {
  itemCode: string;
  toCode: string;
  quantity: string;
  unit: string;
  reference: string;
  reason?: string;
} & LotInput;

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
  lot: { select: { code: true, expiresOn: true } },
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
  lotId: string | null;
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
        ...lotFingerprint(input),
      ]),
    );
    return this.transact(
      input.requestKey,
      payloadHash,
      itemCode,
      kind,
      request,
      async (tx) => {
        await checkLocations(tx, fromCode, toCode);
        const { factor, baseQuantity } = await this.measure(
          tx,
          itemCode,
          unit,
          entered,
        );
        const lotId = relatedIssueId
          ? await this.checkReturn(
              tx,
              itemCode,
              relatedIssueId,
              baseQuantity,
              input,
            )
          : await this.resolveLot(tx, itemCode, kind, input);
        if (
          kind === "OPENING" &&
          (await tx.stockEntry.findFirst({
            where: { locationCode: toCode!, movement: { itemCode } },
            select: { movementId: true },
          }))
        ) {
          throw new ConflictException();
        }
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
          lotId,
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
          (await tx.purchaseReceipt.findUnique({
            where: { stockMovementId: id },
          })) ||
          (await tx.supplyFulfillment.findUnique({
            where: { stockMovementId: id },
          }))
        )
          throw new ConflictException();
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
          lotId: movement.lotId,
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
        return this.save(
          tx,
          draft,
          actor,
          requestKey,
          payloadHash,
          request.requestId ?? randomUUID(),
        );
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

  async inspectReceipt(
    tx: Prisma.TransactionClient,
    input: ReceiptLine,
    alreadyReceiving = new Prisma.Decimal(0),
  ) {
    const entered = new Prisma.Decimal(input.quantity);
    if (entered.lte(0)) throw new BadRequestException();
    await checkLocations(tx, input.toCode);
    const { baseUnit, baseQuantity, factor } = await this.measure(
      tx,
      input.itemCode,
      input.unit,
      entered,
    );
    const { existing, date } = await this.findLot(
      tx,
      input.itemCode,
      true,
      input,
    );
    await this.checkPosition(tx, {
      itemCode: input.itemCode,
      fromCode: null,
      toCode: input.toCode,
      baseQuantity: baseQuantity.plus(alreadyReceiving),
      lotId: existing?.id ?? null,
    });
    const expiry = existing ? existing.expiresOn : date;
    return {
      entered,
      factor,
      baseQuantity,
      baseUnit,
      expiresOn: expiry?.toISOString().slice(0, 10) ?? null,
    };
  }

  async postReceipt(
    tx: Prisma.TransactionClient,
    actor: AccountView,
    requestId: string,
    input: ReceiptLine,
    measurement: Awaited<ReturnType<StockLedgerService["inspectReceipt"]>>,
  ): Promise<string> {
    const lotId = await this.resolveLot(tx, input.itemCode, "RECEIPT", input);
    const movement = await this.save(
      tx,
      {
        kind: "RECEIPT",
        itemCode: input.itemCode,
        fromCode: null,
        toCode: input.toCode,
        unit: input.unit,
        entered: measurement.entered,
        factor: measurement.factor,
        baseQuantity: measurement.baseQuantity,
        reference: input.reference,
        reason: input.reason ?? null,
        relatedIssueId: null,
        reversesId: null,
        lotId,
      },
      actor,
      randomUUID(),
      tokenHash(JSON.stringify(input)),
      requestId,
    );
    return movement.id;
  }

  async postBaseUnits(
    tx: Prisma.TransactionClient,
    actor: AccountView,
    requestId: string,
    itemCode: string,
    locationCode: string,
    quantity: Prisma.Decimal,
    kind: "ISSUE" | "RECEIPT" | "OPENING" | "ADJUSTMENT_IN" | "ADJUSTMENT_OUT",
    reference: string,
    reason: string | null = null,
    lot: LotInput = {},
  ): Promise<Posting> {
    const item = await usableItem(tx, itemCode);
    await checkLocations(tx, locationCode);
    validateQuantity(quantity, await getScale(tx, itemCode));
    if (quantity.lte(0)) throw new BadRequestException();
    const outgoing = kind === "ISSUE" || kind === "ADJUSTMENT_OUT";
    const fromCode = outgoing ? locationCode : null;
    const toCode = outgoing ? null : locationCode;
    validateShape(kind, fromCode, toCode, null, reason);
    const lotId = await this.resolveLot(tx, itemCode, kind, lot);
    if (
      kind === "OPENING" &&
      (await tx.stockEntry.findFirst({
        where: { locationCode, movement: { itemCode } },
        select: { movementId: true },
      }))
    )
      throw new ConflictException();
    return this.save(
      tx,
      {
        kind,
        itemCode,
        fromCode,
        toCode,
        unit: item.baseUnit,
        entered: quantity,
        factor: new Prisma.Decimal(1),
        baseQuantity: quantity,
        reference,
        reason,
        relatedIssueId: null,
        reversesId: null,
        lotId,
      },
      actor,
      randomUUID(),
      tokenHash(reference),
      requestId,
    );
  }

  async reversePurchaseReceipt(
    tx: Prisma.TransactionClient,
    actor: AccountView,
    requestId: string,
    movementId: string,
    reason: string,
  ): Promise<Posting> {
    const original = await tx.stockMovement.findUniqueOrThrow({
      where: { id: movementId },
    });
    if (
      original.kind !== "RECEIPT" ||
      !original.toCode ||
      (await tx.stockMovement.findUnique({ where: { reversesId: movementId } }))
    )
      throw new ConflictException();
    // A later debit from the same lot or untracked balance prevents correction.
    const debit = await tx.stockEntry.findFirst({
      where: {
        locationCode: original.toCode,
        delta: { lt: 0 },
        movement: {
          itemCode: original.itemCode,
          lotId: original.lotId,
          postedAt: { gte: original.postedAt },
        },
      },
      select: { movementId: true },
    });
    if (debit) throw new ConflictException();
    await checkLocations(tx, original.toCode);
    return this.save(
      tx,
      {
        kind: "REVERSAL",
        itemCode: original.itemCode,
        fromCode: original.toCode,
        toCode: null,
        unit: original.unit,
        entered: original.entered,
        factor: original.factor,
        baseQuantity: original.baseQuantity,
        reference: original.reference,
        reason,
        relatedIssueId: null,
        reversesId: movementId,
        lotId: original.lotId,
      },
      actor,
      randomUUID(),
      tokenHash(movementId),
      requestId,
    );
  }

  private async save(
    tx: Prisma.TransactionClient,
    draft: Draft,
    actor: AccountView,
    requestKey: string,
    payloadHash: string,
    requestId: string,
  ): Promise<Posting> {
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
      action: `stock.${draft.kind.toLowerCase()}`,
      entityType: "stock-movement",
      entityId: header.id,
      requestId,
      details: {
        itemCode: draft.itemCode,
        baseQuantity: draft.baseQuantity.toString(),
        reversesId: draft.reversesId,
        lotId: draft.lotId,
      },
    });
    return tx.stockMovement.findUniqueOrThrow({
      where: { id: header.id },
      select: movementView,
    });
  }

  private async measure(
    tx: Prisma.TransactionClient,
    itemCode: string,
    unit: string,
    entered: Prisma.Decimal,
  ) {
    const { baseUnit } = await usableItem(tx, itemCode);
    const factor =
      unit === baseUnit
        ? new Prisma.Decimal(1)
        : await this.conversion(tx, itemCode, unit);
    const baseQuantity = multiplyExactly(entered, factor);
    validateQuantity(baseQuantity, await getScale(tx, itemCode));
    return { baseUnit, baseQuantity, factor };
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
    input: LotInput,
  ): Promise<string | null> {
    const original = await tx.stockMovement.findFirst({
      where: { id: relatedIssueId, kind: "ISSUE", itemCode, reversal: null },
      select: {
        baseQuantity: true,
        lotId: true,
        lot: { select: { code: true } },
      },
    });
    if (!original) throw new ConflictException();
    if (
      input.expiresOn ||
      (input.lotCode && input.lotCode !== original.lot?.code)
    )
      throw new PublicConflict("lot_wrong_return");
    const prior = await tx.stockMovement.aggregate({
      where: { relatedIssueId, reversal: null },
      _sum: { baseQuantity: true },
    });
    if (
      baseQuantity.plus(prior._sum.baseQuantity ?? 0).gt(original.baseQuantity)
    )
      throw new ConflictException();
    return original.lotId;
  }

  private async resolveLot(
    tx: Prisma.TransactionClient,
    itemCode: string,
    kind: StockMovementKind,
    { lotCode, expiresOn }: LotInput,
  ): Promise<string | null> {
    const incoming =
      kind === "OPENING" || kind === "RECEIPT" || kind === "ADJUSTMENT_IN";
    const { existing, date } = await this.findLot(tx, itemCode, incoming, {
      lotCode,
      expiresOn,
    });
    if (!lotCode) return null;
    if (existing) {
      if (
        kind === "ISSUE" &&
        existing.expiresOn &&
        existing.expiresOn < officeToday()
      )
        throw new PublicConflict("lot_expired");
      return existing.id;
    }
    if (!incoming) throw new PublicConflict("lot_missing");
    const lot = await tx.stockLot.create({
      data: { itemCode, code: lotCode, expiresOn: date },
      select: { id: true },
    });
    return lot.id;
  }

  private async findLot(
    tx: Prisma.TransactionClient,
    itemCode: string,
    incoming: boolean,
    { lotCode, expiresOn }: LotInput,
  ) {
    if (expiresOn && (!lotCode || !incoming))
      throw new BadRequestException(
        "An expiry date requires an incoming lot code",
      );
    const date = expiresOn ? dateOnly(expiresOn) : null;
    const existing = lotCode
      ? await tx.stockLot.findUnique({
          where: { itemCode_code: { itemCode, code: lotCode } },
        })
      : null;
    if (existing && date && date.getTime() !== existing.expiresOn?.getTime())
      throw new PublicConflict("lot_expiry_mismatch");
    return { existing, date };
  }

  private async checkPosition(
    tx: Prisma.TransactionClient,
    draft: Pick<
      Draft,
      "itemCode" | "fromCode" | "toCode" | "baseQuantity" | "lotId"
    >,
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
      const available = draft.lotId
        ? ((
            await tx.stockLotPosition.findUnique({
              where: {
                lotId_locationCode: {
                  lotId: draft.lotId,
                  locationCode: draft.fromCode,
                },
              },
            })
          )?.onHand ?? new Prisma.Decimal(0))
        : (row?.onHand ?? new Prisma.Decimal(0)).minus(
            (
              await tx.stockLotPosition.aggregate({
                where: {
                  locationCode: draft.fromCode,
                  lot: { itemCode: draft.itemCode },
                },
                _sum: { onHand: true },
              })
            )._sum.onHand ?? 0,
          );
      if (available.lt(draft.baseQuantity))
        throw new PublicConflict(
          draft.lotId ? "lot_shortage" : "untracked_stock_shortage",
        );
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
