import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { checkActor } from "../assets/asset-access";
import { AuditService } from "../audit/audit.service";
import { AuthRequest, AccountView } from "../auth/access";
import { lockCatalog } from "../catalog/catalog-access";
import { DatabaseService } from "../database/database.service";
import { Prisma } from "../generated/prisma/client";
import { MaintenanceService } from "../maintenance/maintenance.service";
import { requireStockReader } from "../stock/stock-access";
import { StockLedgerService } from "../stock/stock-ledger.service";
import {
  checkLocations,
  getScale,
  usableItem,
  validateQuantity,
} from "../stock/stock-rules";
import { ReconciliationDecision, ReconciliationProposal } from "./dto";

type Tx = Prisma.TransactionClient;
type StockSnapshot = {
  itemCode: string;
  locationCode: string;
  expected: string;
  counted: string;
  entries: number;
  unit: string;
};
type AssetSnapshot = {
  assetId: string;
  tag: string;
  locationCode: string;
  version: number;
};

const view = {
  id: true,
  kind: true,
  status: true,
  createdAt: true,
  decidedAt: true,
  reason: true,
  decisionNote: true,
  snapshot: true,
  correctionId: true,
  proposerId: true,
  proposer: { select: { displayName: true } },
  reviewer: { select: { displayName: true } },
} satisfies Prisma.InventoryReconciliationSelect;

@Injectable()
export class ReconciliationService {
  constructor(
    private readonly db: DatabaseService,
    private readonly ledger: StockLedgerService,
    private readonly maintenance: MaintenanceService,
    private readonly audit: AuditService,
  ) {}

  async list(request: AuthRequest, after?: string) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      requireStockReader(actor);
      const rows = await tx.inventoryReconciliation.findMany({
        where: { id: after ? { gt: after } : undefined },
        orderBy: { id: "asc" },
        take: 51,
        select: view,
      });
      const items = rows.slice(0, 50).map(({ proposerId, ...row }) => ({
        ...row,
        canDecide:
          actor.roles.includes("EXECUTIVE") &&
          actor.id !== proposerId &&
          row.status === "PENDING",
      }));
      return { items, nextCursor: rows.length > 50 ? items[49].id : null };
    });
  }

  async propose(input: ReconciliationProposal, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const actor = await checkActor(tx, request);
      if (
        !actor.roles.some(
          (role) => role === "STORE_ADMIN" || role === "IT_HEAD",
        )
      )
        throw new ForbiddenException();
      let snapshot: AssetSnapshot | StockSnapshot;
      if (input.kind === "ASSET_MISSING") {
        if (
          !input.tag ||
          input.itemCode ||
          input.locationCode ||
          input.counted !== undefined
        )
          throw new BadRequestException();
        const asset = await tx.asset.findUnique({ where: { tag: input.tag } });
        if (!asset) throw new NotFoundException();
        if (asset.status !== "IN_STOCK" && asset.status !== "ASSIGNED")
          throw new ConflictException();
        snapshot = {
          assetId: asset.id,
          tag: asset.tag,
          locationCode: asset.physicalLocationCode,
          version: asset.version,
        };
      } else {
        if (
          !input.itemCode ||
          !input.locationCode ||
          typeof input.counted !== "string" ||
          input.tag
        )
          throw new BadRequestException();
        snapshot = await this.stockSnapshot(
          tx,
          input.itemCode,
          input.locationCode,
          input.counted,
        );
      }
      const record = await tx.inventoryReconciliation.create({
        data: {
          kind: input.kind,
          proposerId: actor.id,
          reason: input.reason.trim(),
          snapshot,
        },
        select: view,
      });
      await this.log(tx, request, actor.id, record.id, "proposed", {
        kind: record.kind,
      });
      return record;
    });
  }

  async decide(
    id: string,
    input: ReconciliationDecision,
    request: AuthRequest,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes("EXECUTIVE")) throw new ForbiddenException();
      const record = await tx.inventoryReconciliation.findUnique({
        where: { id },
        select: { ...view, reviewerId: true },
      });
      if (!record) throw new NotFoundException();
      if (record.proposerId === actor.id) throw new ForbiddenException();
      const approved = input.decision === "approve";
      const status = approved ? "APPLIED" : "REJECTED";
      const rationale = input.reason.trim();
      if (record.status !== "PENDING") {
        if (
          record.status === status &&
          record.reviewerId === actor.id &&
          record.decisionNote === rationale
        )
          return record;
        throw new ConflictException();
      }
      const correctionId = approved
        ? await this.apply(tx, record, actor, request)
        : null;
      const saved = await tx.inventoryReconciliation.update({
        where: { id },
        data: {
          status,
          reviewerId: actor.id,
          decidedAt: new Date(),
          decisionNote: rationale,
          correctionId,
        },
        select: view,
      });
      await this.log(
        tx,
        request,
        actor.id,
        id,
        approved ? "applied" : "rejected",
        { correctionId, kind: record.kind },
      );
      return saved;
    });
  }

  private async apply(
    tx: Tx,
    record: Prisma.InventoryReconciliationGetPayload<{ select: typeof view }>,
    actor: AccountView,
    request: AuthRequest,
  ) {
    if (record.kind === "ASSET_MISSING") {
      const snapshot = record.snapshot as AssetSnapshot;
      const asset = await tx.asset.findUnique({
        where: { id: snapshot.assetId },
      });
      if (
        !asset ||
        asset.version !== snapshot.version ||
        asset.physicalLocationCode !== snapshot.locationCode ||
        (asset.status !== "IN_STOCK" && asset.status !== "ASSIGNED")
      )
        throw new ConflictException();
      return (
        await this.maintenance.reportWithinTransaction(
          tx,
          asset,
          {
            assetId: asset.id,
            kind: "MISSING",
            description: record.reason,
          },
          actor,
          request,
        )
      ).id;
    }
    const snapshot = record.snapshot as StockSnapshot;
    const fresh = await this.stockSnapshot(
      tx,
      snapshot.itemCode,
      snapshot.locationCode,
      snapshot.counted,
    );
    if (
      fresh.expected !== snapshot.expected ||
      fresh.entries !== snapshot.entries ||
      fresh.unit !== snapshot.unit
    ) {
      throw new ConflictException();
    }
    const difference = new Prisma.Decimal(fresh.counted).minus(fresh.expected);
    return (
      await this.ledger.postBaseUnits(
        tx,
        actor,
        request.requestId ?? randomUUID(),
        fresh.itemCode,
        fresh.locationCode,
        difference.abs(),
        difference.isPositive() ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
        `Reconciliation ${record.id}`,
        record.reason,
      )
    ).id;
  }

  private async stockSnapshot(
    tx: Tx,
    itemCode: string,
    locationCode: string,
    counted: string,
  ): Promise<StockSnapshot> {
    const item = await usableItem(tx, itemCode);
    await checkLocations(tx, locationCode);
    const amount = new Prisma.Decimal(counted);
    validateQuantity(amount, await getScale(tx, itemCode));
    const position = await tx.stockPosition.findUnique({
      where: { itemCode_locationCode: { itemCode, locationCode } },
      select: { onHand: true },
    });
    const expected = position?.onHand ?? new Prisma.Decimal(0);
    if (amount.eq(expected)) throw new ConflictException();
    const entries = await tx.stockEntry.count({
      where: { locationCode, movement: { itemCode } },
    });
    return {
      itemCode,
      locationCode,
      expected: expected.toString(),
      counted: amount.toString(),
      entries,
      unit: item.baseUnit,
    };
  }

  private log(
    tx: Tx,
    request: AuthRequest,
    actorId: string,
    id: string,
    action: string,
    details: Prisma.InputJsonObject,
  ) {
    return this.audit.append(tx, {
      actorId,
      action: `inventory.reconciliation_${action}`,
      entityType: "inventory-reconciliation",
      entityId: id,
      requestId: request.requestId ?? randomUUID(),
      details,
    });
  }
}
