import { Injectable, NotFoundException } from "@nestjs/common";
import type { AuthRequest } from "../auth/access";
import { page } from "../catalog/catalog.service";
import { DatabaseService } from "../database/database.service";
import { Prisma } from "../generated/prisma/client";
import { requireStockReader } from "./stock-access";
import { movementView } from "./stock-ledger.service";
import { MovementQuery, PositionQuery } from "./dto";

const positionView = {
  id: true,
  itemCode: true,
  locationCode: true,
  onHand: true,
  reorderPoint: true,
  target: true,
  inbound: true,
  inboundReference: true,
  item: {
    select: {
      name: true,
      baseUnit: true,
      active: true,
      category: {
        select: { active: true, group: { select: { active: true } } },
      },
    },
  },
  location: { select: { name: true, active: true } },
} satisfies Prisma.StockPositionSelect;

type Position = Prisma.StockPositionGetPayload<{ select: typeof positionView }>;

function withReorder(row: Position) {
  const active =
    row.item.active &&
    row.item.category.active &&
    row.item.category.group.active &&
    row.location.active;
  const low =
    active && row.reorderPoint !== null && row.onHand.lte(row.reorderPoint);
  const shortage =
    low && row.target
      ? row.target.minus(row.onHand).minus(row.inbound)
      : new Prisma.Decimal(0);
  return {
    ...row,
    active,
    low,
    suggestedOrder: shortage.gt(0) ? shortage : new Prisma.Decimal(0),
  };
}

@Injectable()
export class StockReadService {
  constructor(private readonly database: DatabaseService) {}

  async positions(query: PositionQuery, request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    const search = query.search?.trim();
    const contains = search
      ? { contains: search, mode: "insensitive" as const }
      : undefined;
    const rows = await this.database.stockPosition.findMany({
      where: {
        id: query.after ? { gt: query.after } : undefined,
        itemCode: query.itemCode,
        locationCode: query.locationCode,
        ...(query.low
          ? {
              reorderPoint: { not: null },
              onHand: { lte: this.database.stockPosition.fields.reorderPoint },
              item: {
                active: true,
                category: { active: true, group: { active: true } },
              },
              location: { active: true },
            }
          : {}),
        OR: contains
          ? [
              { itemCode: contains },
              { locationCode: contains },
              { item: { name: contains } },
              { location: { name: contains } },
            ]
          : undefined,
      },
      take: 51,
      orderBy: { id: "asc" },
      select: positionView,
    });
    return page(rows.map(withReorder), (row) => row.id);
  }

  async movements(query: MovementQuery, request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    const rows = await this.database.stockMovement.findMany({
      where: {
        itemCode: query.itemCode,
        kind: query.kind,
        OR: query.locationCode
          ? [{ fromCode: query.locationCode }, { toCode: query.locationCode }]
          : undefined,
      },
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
      orderBy: [{ postedAt: "desc" }, { id: "desc" }],
      take: 51,
      select: movementView,
    });
    return page(rows, (row) => row.id);
  }

  async movement(id: string, request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    const row = await this.database.stockMovement.findUnique({
      where: { id },
      select: movementView,
    });
    if (!row) throw new NotFoundException();
    return row;
  }

  async reconcile(id: string, request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    return this.database.$transaction(
      async (tx) => {
        const row = await tx.stockPosition.findUnique({
          where: { id },
          select: positionView,
        });
        if (!row) throw new NotFoundException();
        const ledger = await tx.stockEntry.aggregate({
          where: {
            locationCode: row.locationCode,
            movement: { itemCode: row.itemCode },
          },
          _sum: { delta: true },
        });
        const ledgerOnHand = ledger._sum.delta ?? new Prisma.Decimal(0);
        return {
          position: withReorder(row),
          ledgerOnHand,
          matches: ledgerOnHand.eq(row.onHand),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
