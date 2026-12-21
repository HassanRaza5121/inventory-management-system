import { Injectable, NotFoundException } from "@nestjs/common";
import type { AuthRequest } from "../auth/access";
import { page } from "../catalog/catalog.service";
import { DatabaseService } from "../database/database.service";
import { addDays, daysUntil, officeToday } from "../deadlines/calendar";
import { Prisma } from "../generated/prisma/client";
import { requireStockReader } from "./stock-access";
import { movementView } from "./stock-ledger.service";
import { LotQuery, MovementQuery, PositionQuery } from "./dto";

export const positionView = {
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

export async function orderInbound(
  tx: Prisma.TransactionClient,
  ids: string[],
) {
  if (!ids.length) return new Map<string, Prisma.Decimal>();
  const values = await tx.$queryRaw<{ id: string; due: Prisma.Decimal }[]>`
    SELECT p.id, SUM(CASE WHEN o.state = 'ISSUED' THEN o.quantity - o.accepted ELSE 0 END) AS due
    FROM stock_positions p
    JOIN supply_requests r ON r.item_code = p.item_code AND r.location_code = p.location_code
    JOIN purchase_orders o ON o.request_id = r.id AND o.issued_at IS NOT NULL
    WHERE p.id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
    GROUP BY p.id
  `;
  return new Map(values.map((value) => [value.id, value.due]));
}

export function withReorder(row: Position, orderDue?: Prisma.Decimal) {
  const active =
    row.item.active &&
    row.item.category.active &&
    row.item.category.group.active &&
    row.location.active;
  const low =
    active && row.reorderPoint !== null && row.onHand.lte(row.reorderPoint);
  const inbound = orderDue ?? row.inbound;
  const inboundReference =
    orderDue === undefined ? row.inboundReference : "Issued purchase orders";
  const shortage =
    low && row.target
      ? row.target.minus(row.onHand).minus(inbound)
      : new Prisma.Decimal(0);
  return {
    ...row,
    manualInbound: row.inbound,
    manualInboundReference: row.inboundReference,
    inbound,
    inboundReference,
    active,
    low,
    suggestedOrder: shortage.gt(0) ? shortage : new Prisma.Decimal(0),
  };
}

@Injectable()
export class StockReadService {
  constructor(private readonly database: DatabaseService) {}

  async lots(query: LotQuery, request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    const today = officeToday();
    const rows = await this.database.stockLotPosition.findMany({
      where: {
        onHand: { gt: 0 },
        locationCode: query.locationCode,
        lot: {
          itemCode: query.itemCode,
          expiresOn:
            query.expiry === "expired"
              ? { lt: today }
              : query.expiry === "expiring"
                ? { gte: today, lte: addDays(today, 30) }
                : undefined,
        },
      },
      orderBy: [{ lot: { expiresOn: "asc" } }, { id: "asc" }],
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
      take: 51,
      select: {
        id: true,
        onHand: true,
        locationCode: true,
        lot: {
          select: {
            code: true,
            expiresOn: true,
            itemCode: true,
            item: { select: { name: true, baseUnit: true } },
          },
        },
      },
    });
    return page(
      rows.map((row) => ({
        ...row,
        daysLeft: row.lot.expiresOn
          ? daysUntil(row.lot.expiresOn, today)
          : null,
      })),
      (row) => row.id,
    );
  }

  async positions(query: PositionQuery, request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    const search = query.search?.trim();
    const contains = search
      ? { contains: search, mode: "insensitive" as const }
      : undefined;
    return this.database.$transaction(
      async (tx) => {
        const rows = await tx.stockPosition.findMany({
          where: {
            id: query.after ? { gt: query.after } : undefined,
            itemCode: query.itemCode,
            locationCode: query.locationCode,
            ...(query.low
              ? {
                  reorderPoint: { not: null },
                  onHand: { lte: tx.stockPosition.fields.reorderPoint },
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
        const due = await orderInbound(
          tx,
          rows.map((row) => row.id),
        );
        return page(
          rows.map((row) => withReorder(row, due.get(row.id))),
          (row) => row.id,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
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
          position: withReorder(
            row,
            (await orderInbound(tx, [row.id])).get(row.id),
          ),
          ledgerOnHand,
          matches: ledgerOnHand.eq(row.onHand),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
