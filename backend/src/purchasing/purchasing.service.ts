import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { AssetCustodyService } from "../assets/asset-custody.service";
import { eligibleEmployee } from "../assets/asset-read.service";
import { AuditService } from "../audit/audit.service";
import { AccountView, AuthRequest, findSessionAccount } from "../auth/access";
import { tokenHash } from "../auth/tokens";
import { page } from "../catalog/catalog.service";
import { DatabaseService } from "../database/database.service";
import {
  AppRole,
  AssetStatus,
  ItemKind,
  Prisma,
  PurchaseOrder,
  SupplyRequest,
} from "../generated/prisma/client";
import { lockStockItem } from "../stock/stock-access";
import { StockLedgerService } from "../stock/stock-ledger.service";
import {
  checkLocations,
  getScale,
  validateQuantity,
} from "../stock/stock-rules";
import {
  CorrectionInput,
  FulfillmentInput,
  PurchaseDecision,
  PurchaseQuery,
  ReceiptInput,
  RequestInput,
  TermsInput,
} from "./dto";

type Tx = Prisma.TransactionClient;
const readers: AppRole[] = [
  "STORE_ADMIN",
  "IT_HEAD",
  "PROCUREMENT",
  "EXECUTIVE",
];
const priceReaders: AppRole[] = ["IT_HEAD", "PROCUREMENT", "EXECUTIVE"];
const requestFields = {
  id: true,
  requesterId: true,
  employeeRef: true,
  department: true,
  itemCode: true,
  locationCode: true,
  kind: true,
  quantity: true,
  fulfilled: true,
  purpose: true,
  needBy: true,
  createdAt: true,
} satisfies Prisma.SupplyRequestSelect;
const receiptFields = {
  id: true,
  orderId: true,
  receivedBy: true,
  accepted: true,
  rejected: true,
  reference: true,
  rejectionReason: true,
  stockMovementId: true,
  assetIds: true,
  postedAt: true,
  correction: true,
} satisfies Prisma.PurchaseReceiptSelect;

function has(actor: AccountView, roles: AppRole[]): boolean {
  return roles.some((role) => actor.roles.includes(role));
}
function publicOrder(row: PurchaseOrder, actor: AccountView) {
  if (has(actor, priceReaders)) return row;
  return {
    id: row.id,
    requestId: row.requestId,
    vendorCode: row.vendorCode,
    proposedBy: row.proposedBy,
    approvedBy: row.approvedBy,
    issuedBy: row.issuedBy,
    state: row.state,
    quantity: row.quantity,
    accepted: row.accepted,
    createdAt: row.createdAt,
    decidedAt: row.decidedAt,
    issuedAt: row.issuedAt,
  };
}
function matchReplay(
  row: { payloadHash: string },
  hash: string,
  actorId: string,
  ownerId: string,
): void {
  if (row.payloadHash !== hash || actorId !== ownerId)
    throw new ConflictException();
}
function cost(quantity: Prisma.Decimal, price: Prisma.Decimal): Prisma.Decimal {
  const mills = BigInt(quantity.toFixed(3).replace(".", ""));
  const cents = BigInt(price.toFixed(2).replace(".", ""));
  const rounded = ((mills * cents + 500n) / 1000n).toString().padStart(3, "0");
  return new Prisma.Decimal(`${rounded.slice(0, -2)}.${rounded.slice(-2)}`);
}

@Injectable()
export class PurchasingService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly assets: AssetCustodyService,
    private readonly ledger: StockLedgerService,
  ) {}

  async itemOptions(search?: string) {
    const contains = search?.trim();
    return this.db.itemDefinition.findMany({
      where: {
        active: true,
        category: {
          active: true,
          group: { active: true },
          kind: { in: ["ASSET", "CONSUMABLE"] },
        },
        OR: contains
          ? [
              { code: { contains, mode: "insensitive" } },
              { name: { contains, mode: "insensitive" } },
            ]
          : undefined,
      },
      orderBy: { code: "asc" },
      take: 50,
      select: { code: true, name: true, baseUnit: true },
    });
  }

  async requests(query: PurchaseQuery, context: AuthRequest) {
    const actor = context.sessionAccount;
    if (!actor) throw new UnauthorizedException();
    const where = has(actor, readers) ? {} : { requesterId: actor.id };
    if (
      query.after &&
      !(await this.db.supplyRequest.findFirst({
        where: { id: query.after, ...where },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException();
    }
    const rows = await this.db.supplyRequest.findMany({
      where,
      select: requestFields,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
    });
    return page(rows, (row) => row.id);
  }

  async orders(query: PurchaseQuery, context: AuthRequest) {
    const actor = context.sessionAccount;
    if (!actor) throw new UnauthorizedException();
    if (!has(actor, readers)) throw new ForbiddenException();
    const rows = await this.db.purchaseOrder.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 51,
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
      include: {
        request: { select: { itemCode: true, locationCode: true, kind: true } },
      },
    });
    return page(
      rows.map(({ request, ...row }) => ({
        ...publicOrder(row, actor),
        request,
        outstanding: row.quantity.minus(row.accepted),
      })),
      (row) => row.id,
    );
  }

  async receipts(orderId: string, query: PurchaseQuery, context: AuthRequest) {
    if (!context.sessionAccount || !has(context.sessionAccount, readers))
      throw new ForbiddenException();
    if (
      !(await this.db.purchaseOrder.findUnique({
        where: { id: orderId },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    if (
      query.after &&
      !(await this.db.purchaseReceipt.findFirst({
        where: { id: query.after, orderId },
        select: { id: true },
      }))
    ) {
      throw new NotFoundException();
    }
    const rows = await this.db.purchaseReceipt.findMany({
      where: { orderId },
      orderBy: [{ postedAt: "desc" }, { id: "desc" }],
      take: 51,
      select: receiptFields,
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
    });
    return page(rows, (row) => row.id);
  }

  async createRequest(input: RequestInput, context: AuthRequest) {
    const needBy = new Date(`${input.needBy}T00:00:00Z`);
    if (
      Number.isNaN(needBy.getTime()) ||
      !needBy.toISOString().startsWith(input.needBy)
    )
      throw new BadRequestException();
    const quantity = new Prisma.Decimal(input.quantity);
    const purpose = input.purpose.trim();
    const requestKey = input.requestKey.toLowerCase();
    const hash = tokenHash(
      JSON.stringify([
        input.itemCode,
        input.locationCode,
        quantity.toString(),
        purpose,
        input.needBy,
      ]),
    );
    return this.write(context, [], async (tx, actor, requestId) => {
      if (!actor.employeeRef) throw new ForbiddenException();
      const earlier = await tx.supplyRequest.findUnique({
        where: { requestKey },
      });
      if (earlier) {
        matchReplay(earlier, hash, actor.id, earlier.requesterId);
        return tx.supplyRequest.findUniqueOrThrow({
          where: { id: earlier.id },
          select: requestFields,
        });
      }
      await lockStockItem(tx, input.itemCode);
      await checkLocations(tx, input.locationCode);
      const item = await this.item(tx, input.itemCode);
      await this.checkQuantity(tx, item.kind, input.itemCode, quantity, false);
      const staff = await tx.employee.findUnique({
        where: { employeeRef: actor.employeeRef },
        include: { orgUnit: true },
      });
      if (!staff?.active || !staff.orgUnit?.active)
        throw new ConflictException();
      const row = await tx.supplyRequest.create({
        data: {
          employeeRef: actor.employeeRef,
          requesterId: actor.id,
          department: staff.orgUnit.parentCode ?? staff.orgUnit.code,
          itemCode: input.itemCode,
          locationCode: input.locationCode,
          kind: item.kind,
          quantity,
          purpose,
          needBy,
          requestKey,
          payloadHash: hash,
        },
        select: requestFields,
      });
      await this.record(tx, actor, requestId, "supply.requested", row.id);
      return row;
    });
  }

  async availability(id: string, context: AuthRequest) {
    const actor = context.sessionAccount;
    if (!actor || !has(actor, readers)) throw new ForbiddenException();
    const row = await this.request(this.db, id);
    return { ...(await this.shortfall(this.db, row)), requestId: id };
  }

  async propose(id: string, input: TermsInput, context: AuthRequest) {
    return this.write(context, ["IT_HEAD"], async (tx, actor, requestId) => {
      const row = await this.request(tx, id);
      await lockStockItem(tx, row.itemCode);
      await this.validateReferences(tx, row);
      await this.activeRequester(tx, row);
      const vendor = await tx.vendor.findFirst({
        where: { code: input.vendorCode, active: true },
      });
      if (!vendor) throw new ConflictException();
      const unitPrice = new Prisma.Decimal(input.unitPrice);
      const { shortage, onHand } = await this.shortfall(tx, row);
      const total = cost(shortage, unitPrice);
      if (unitPrice.lte(0) || total.lte(0)) throw new BadRequestException();
      const current = await tx.purchaseOrder.findUnique({
        where: { requestId: row.id },
      });
      if (current && !["PENDING", "REJECTED"].includes(current.state))
        throw new ConflictException();
      const rowData = {
        vendorCode: vendor.code,
        proposedBy: actor.id,
        quantity: shortage,
        unitPrice,
        total,
        state: "PENDING" as const,
        approvedBy: null,
        decidedAt: null,
        note: null,
      };
      const order = await tx.purchaseOrder.upsert({
        where: { requestId: row.id },
        create: { requestId: row.id, ...rowData },
        update: rowData,
      });
      await this.record(tx, actor, requestId, "purchase.proposed", order.id, {
        onHand: onHand.toString(),
        quantity: shortage.toString(),
        vendor: vendor.code,
        unitPrice: unitPrice.toString(),
        total: total.toString(),
        currency: "PKR",
      });
      return publicOrder(order, actor);
    });
  }

  async changeOrder(id: string, input: PurchaseDecision, context: AuthRequest) {
    const allowed: AppRole[] =
      input.action === "issue"
        ? ["PROCUREMENT"]
        : input.action === "cancel"
          ? ["PROCUREMENT", "IT_HEAD"]
          : ["EXECUTIVE"];
    return this.write(context, allowed, async (tx, actor, requestId) => {
      const order = await this.order(tx, id);
      const request = await this.request(tx, order.requestId);
      const note = input.note?.trim() ?? null;
      let data: Prisma.PurchaseOrderUpdateInput;
      if (input.action === "approve" || input.action === "reject") {
        if (order.state !== "PENDING") throw new ConflictException();
        if (actor.id === request.requesterId || actor.id === order.proposedBy)
          throw new ForbiddenException();
        if (input.action === "reject" && !note) throw new BadRequestException();
        if (input.action === "approve")
          await this.checkOrderStillNeeded(tx, request, order);
        data = {
          state: input.action === "approve" ? "APPROVED" : "REJECTED",
          approvedBy: input.action === "approve" ? actor.id : null,
          note,
          decidedAt: new Date(),
        };
      } else if (input.action === "issue") {
        if (order.state !== "APPROVED") throw new ConflictException();
        await this.checkOrderStillNeeded(tx, request, order);
        data = { state: "ISSUED", issuedBy: actor.id, issuedAt: new Date() };
      } else {
        if (order.state === "CANCELLED" || order.accepted.eq(order.quantity))
          throw new ConflictException();
        if (!note) throw new BadRequestException();
        data = { state: "CANCELLED", note };
      }
      const updated = await tx.purchaseOrder.update({ where: { id }, data });
      await this.record(tx, actor, requestId, `purchase.${input.action}`, id, {
        state: updated.state,
        note,
      });
      return publicOrder(updated, actor);
    });
  }

  async fulfill(id: string, input: FulfillmentInput, context: AuthRequest) {
    const quantity = new Prisma.Decimal(input.quantity);
    const requestKey = input.requestKey.toLowerCase();
    const hash = tokenHash(JSON.stringify([id, quantity.toString()]));
    return this.write(
      context,
      ["STORE_ADMIN"],
      async (tx, actor, requestId) => {
        const prior = await tx.supplyFulfillment.findUnique({
          where: { requestKey },
        });
        if (prior) {
          matchReplay(prior, hash, actor.id, prior.actorId);
          const { payloadHash, requestKey: key, ...view } = prior;
          if (payloadHash !== hash || key !== requestKey)
            throw new ConflictException();
          return view;
        }
        const row = await this.request(tx, id);
        await lockStockItem(tx, row.itemCode);
        await this.validateReferences(tx, row);
        await this.activeRequester(tx, row);
        await this.checkQuantity(tx, row.kind, row.itemCode, quantity, false);
        if (quantity.gt(row.quantity.minus(row.fulfilled)))
          throw new ConflictException();
        const assignments: string[] = [];
        let stockMovementId: string | undefined;
        if (row.kind === "ASSET") {
          const count = this.assetCount(quantity);
          const assets = await tx.asset.findMany({
            where: {
              itemCode: row.itemCode,
              physicalLocationCode: row.locationCode,
              status: "IN_STOCK",
            },
            orderBy: { id: "asc" },
            take: count,
            select: { id: true, version: true },
          });
          if (assets.length !== count) throw new ConflictException();
          for (const asset of assets) {
            const allocation = await this.assets.issueWithinTransaction(
              tx,
              asset.id,
              {
                employeeRef: row.employeeRef,
                locationCode: row.locationCode,
                expectedVersion: asset.version,
              },
              actor,
              requestId,
            );
            assignments.push(allocation.id);
          }
        } else {
          stockMovementId = (
            await this.ledger.postForPurchasing(
              tx,
              actor,
              requestId,
              row.itemCode,
              row.locationCode,
              quantity,
              "ISSUE",
              row.id,
            )
          ).id;
        }
        const record = await tx.supplyFulfillment.create({
          data: {
            requestId: id,
            requestKey,
            payloadHash: hash,
            actorId: actor.id,
            quantity,
            stockMovementId,
            assignmentIds: assignments,
          },
          select: {
            id: true,
            requestId: true,
            actorId: true,
            quantity: true,
            stockMovementId: true,
            assignmentIds: true,
            postedAt: true,
          },
        });
        await tx.supplyRequest.update({
          where: { id },
          data: { fulfilled: { increment: quantity } },
        });
        await this.record(tx, actor, requestId, "supply.fulfilled", record.id, {
          requestId: id,
          quantity: quantity.toString(),
        });
        return record;
      },
    );
  }

  async receive(id: string, input: ReceiptInput, context: AuthRequest) {
    const accepted = new Prisma.Decimal(input.accepted);
    const rejected = new Prisma.Decimal(input.rejected);
    const reason = input.reason?.trim() ?? null;
    const serials = input.serials?.map((serial) => serial.trim()) ?? [];
    const reference = input.reference.trim();
    const requestKey = input.requestKey.toLowerCase();
    const hash = tokenHash(
      JSON.stringify([
        id,
        accepted.toString(),
        rejected.toString(),
        reason,
        reference,
        serials,
      ]),
    );
    return this.write(
      context,
      ["STORE_ADMIN"],
      async (tx, actor, requestId) => {
        const prior = await tx.purchaseReceipt.findUnique({
          where: { requestKey },
        });
        if (prior) {
          matchReplay(prior, hash, actor.id, prior.receivedBy);
          return this.receiptResult(tx, prior.id);
        }
        const order = await this.order(tx, id);
        if (order.issuedBy === actor.id) throw new ForbiddenException();
        if (order.state !== "ISSUED") throw new ConflictException();
        if (
          await tx.purchaseReceipt.findFirst({
            where: {
              orderId: id,
              reference: { equals: reference, mode: "insensitive" },
            },
            select: { id: true },
          })
        ) {
          throw new ConflictException();
        }
        const row = await this.request(tx, order.requestId);
        await lockStockItem(tx, row.itemCode);
        await this.validateReferences(tx, row);
        await this.checkQuantity(tx, row.kind, row.itemCode, accepted, true);
        await this.checkQuantity(tx, row.kind, row.itemCode, rejected, true);
        if (
          accepted.plus(rejected).lte(0) ||
          rejected.gt(0) !== Boolean(reason)
        )
          throw new BadRequestException();
        if (accepted.plus(rejected).gt(order.quantity.minus(order.accepted)))
          throw new ConflictException();
        const assets: string[] = [];
        let stockMovementId: string | undefined;
        if (row.kind === "ASSET") {
          const count = this.assetCount(accepted);
          if (serials.length > 0 && serials.length !== count)
            throw new BadRequestException();
          for (let index = 0; index < count; index++) {
            const asset = await this.assets.registerWithinTransaction(
              tx,
              {
                requestKey: randomUUID(),
                itemCode: row.itemCode,
                locationCode: row.locationCode,
                condition: "GOOD",
                serial: serials[index],
              },
              actor,
              requestId,
            );
            assets.push(asset.id);
          }
        } else {
          if (serials.length) throw new BadRequestException();
          if (accepted.gt(0))
            stockMovementId = (
              await this.ledger.postForPurchasing(
                tx,
                actor,
                requestId,
                row.itemCode,
                row.locationCode,
                accepted,
                "RECEIPT",
                reference,
              )
            ).id;
        }
        const receipt = await tx.purchaseReceipt.create({
          data: {
            orderId: id,
            receivedBy: actor.id,
            accepted,
            rejected,
            reference,
            rejectionReason: reason,
            requestKey,
            payloadHash: hash,
            stockMovementId,
            assetIds: assets,
          },
          select: { id: true },
        });
        await tx.purchaseOrder.update({
          where: { id },
          data: { accepted: { increment: accepted } },
        });
        await this.record(
          tx,
          actor,
          requestId,
          "purchase.received",
          receipt.id,
          {
            orderId: id,
            accepted: accepted.toString(),
            rejected: rejected.toString(),
          },
        );
        return this.receiptResult(tx, receipt.id);
      },
    );
  }

  async correct(
    receiptId: string,
    input: CorrectionInput,
    context: AuthRequest,
  ) {
    return this.write(context, ["EXECUTIVE"], async (tx, actor, requestId) => {
      const receipt = await tx.purchaseReceipt.findUnique({
        where: { id: receiptId },
        include: { correction: true },
      });
      if (!receipt) throw new NotFoundException();
      if (receipt.receivedBy === actor.id) throw new ForbiddenException();
      if (receipt.correction) {
        if (
          receipt.correction.actorId === actor.id &&
          receipt.correction.reason === input.reason.trim()
        )
          return receipt.correction;
        throw new ConflictException();
      }
      const order = await this.order(tx, receipt.orderId);
      if (order.state !== "ISSUED") throw new ConflictException();
      const row = await this.request(tx, order.requestId);
      await lockStockItem(tx, row.itemCode);
      let stockMovementId: string | undefined;
      const reason = input.reason.trim();
      if (receipt.stockMovementId) {
        stockMovementId = (
          await this.ledger.reversePurchaseReceipt(
            tx,
            actor,
            requestId,
            receipt.stockMovementId,
            reason,
          )
        ).id;
      }
      if (receipt.assetIds.length) {
        await tx.$queryRaw`SELECT id FROM "assets" WHERE id IN (${Prisma.join(receipt.assetIds.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
        const stock = await tx.asset.findMany({
          where: {
            id: { in: receipt.assetIds },
            status: "IN_STOCK",
            version: 0,
            assignments: { none: {} },
          },
          select: { id: true },
        });
        if (stock.length !== receipt.assetIds.length)
          throw new ConflictException();
        await tx.asset.updateMany({
          where: { id: { in: receipt.assetIds } },
          data: { status: AssetStatus.RETIRED, version: { increment: 1 } },
        });
      }
      const correction = await tx.receiptCorrection.create({
        data: { receiptId, actorId: actor.id, reason, stockMovementId },
      });
      await tx.purchaseOrder.update({
        where: { id: order.id },
        data: { accepted: { decrement: receipt.accepted } },
      });
      await this.record(
        tx,
        actor,
        requestId,
        "purchase.receipt_corrected",
        receiptId,
        { orderId: order.id, reason, assetIds: receipt.assetIds },
      );
      return correction;
    });
  }

  private async receiptResult(tx: Tx, id: string) {
    const receipt = await tx.purchaseReceipt.findUniqueOrThrow({
      where: { id },
      select: receiptFields,
    });
    const assets = await tx.asset.findMany({
      where: { id: { in: receipt.assetIds } },
      select: { id: true, tag: true },
      orderBy: { tag: "asc" },
    });
    return { ...receipt, assets };
  }

  private async item(tx: Tx, code: string) {
    const item = await tx.itemDefinition.findFirst({
      where: {
        code,
        active: true,
        category: {
          active: true,
          group: { active: true },
          kind: { in: ["ASSET", "CONSUMABLE"] },
        },
      },
      select: { category: { select: { kind: true } } },
    });
    if (!item) throw new ConflictException();
    return item.category;
  }

  private async validateReferences(tx: Tx, row: SupplyRequest) {
    if ((await this.item(tx, row.itemCode)).kind !== row.kind)
      throw new ConflictException();
    await checkLocations(tx, row.locationCode);
  }

  private async activeRequester(tx: Tx, row: SupplyRequest) {
    if (
      !(await tx.employee.findFirst({
        where: { employeeRef: row.employeeRef, ...eligibleEmployee },
        select: { employeeRef: true },
      }))
    )
      throw new ConflictException();
  }

  private async checkQuantity(
    tx: Tx,
    kind: ItemKind,
    itemCode: string,
    value: Prisma.Decimal,
    allowZero: boolean,
  ) {
    validateQuantity(
      value,
      kind === "ASSET" ? 0 : await getScale(tx, itemCode),
    );
    if ((!allowZero && value.eq(0)) || (kind === "ASSET" && value.gt(500)))
      throw new BadRequestException();
  }

  private assetCount(quantity: Prisma.Decimal): number {
    if (!quantity.isInteger() || quantity.lt(0) || quantity.gt(100))
      throw new BadRequestException();
    return quantity.toNumber();
  }

  private async checkOrderStillNeeded(
    tx: Tx,
    row: SupplyRequest,
    order: PurchaseOrder,
  ) {
    await lockStockItem(tx, row.itemCode);
    await this.validateReferences(tx, row);
    await this.activeRequester(tx, row);
    if (
      !(await tx.vendor.findFirst({
        where: { code: order.vendorCode, active: true },
        select: { code: true },
      }))
    )
      throw new ConflictException();
    if (!(await this.shortfall(tx, row)).shortage.eq(order.quantity))
      throw new ConflictException();
  }

  private async shortfall(tx: Tx, request: SupplyRequest) {
    const remaining = request.quantity.minus(request.fulfilled);
    const onHand =
      request.kind === "ASSET"
        ? new Prisma.Decimal(
            await tx.asset.count({
              where: {
                itemCode: request.itemCode,
                physicalLocationCode: request.locationCode,
                status: "IN_STOCK",
              },
            }),
          )
        : ((
            await tx.stockPosition.findUnique({
              where: {
                itemCode_locationCode: {
                  itemCode: request.itemCode,
                  locationCode: request.locationCode,
                },
              },
              select: { onHand: true },
            })
          )?.onHand ?? new Prisma.Decimal(0));
    return {
      remaining,
      onHand,
      shortage: Prisma.Decimal.max(remaining.minus(onHand), 0),
    };
  }

  private async order(tx: Tx, id: string) {
    const order = await tx.purchaseOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException();
    return order;
  }

  private async request(tx: Tx, id: string) {
    const row = await tx.supplyRequest.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    return row;
  }

  private async write<T>(
    context: AuthRequest,
    roles: AppRole[],
    operation: (tx: Tx, actor: AccountView, requestId: string) => Promise<T>,
  ): Promise<T> {
    if (!context.sessionHash) throw new UnauthorizedException();
    if (
      roles.length &&
      (!context.sessionAccount || !has(context.sessionAccount, roles))
    )
      throw new ForbiddenException();
    const hash = context.sessionHash;
    try {
      return await this.db.$transaction(
        async (tx) => {
          // Phase 7 serializes purchasing operations before taking the shared catalog and stock locks.
          await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(867433, 1)`;
          const actor = await findSessionAccount(tx, hash);
          if (!actor) throw new UnauthorizedException();
          if (roles.length && !has(actor, roles))
            throw new ForbiddenException();
          return operation(tx, actor, context.requestId ?? randomUUID());
        },
        { timeout: 25000 },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException();
      throw error;
    }
  }

  private async record(
    tx: Tx,
    actor: AccountView,
    requestId: string,
    action: string,
    entityId: string,
    details?: Prisma.InputJsonObject,
  ) {
    await this.audit.append(tx, {
      actorId: actor.id,
      requestId,
      action,
      entityId,
      entityType: "purchasing",
      details,
    });
  }
}
