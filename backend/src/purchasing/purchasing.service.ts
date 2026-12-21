import { lotFingerprint } from "../stock/dto";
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
import { dateOnly, officeToday } from "../deadlines/calendar";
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
  DeliveryInput,
  FulfillmentInput,
  OrderQuery,
  PurchaseDecision,
  PurchaseQuery,
  ReceiptInput,
  RequestInput,
  TermsInput,
} from "./dto";

import { cost, lockPurchasing, shortfall } from "./purchasing-rules";
import { landed, selectQuote } from "../sourcing/sourcing-rules";
import {
  acceptedWithoutCredits,
  checkBudget,
  fiscalYear,
  maximumMoney,
} from "../finance/finance-rules";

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
  minimumQuotes: true,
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
    promisedOn: row.promisedOn,
    trackingReference: row.trackingReference,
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

  async orders(query: OrderQuery, context: AuthRequest) {
    const actor = context.sessionAccount;
    if (!actor) throw new UnauthorizedException();
    if (!has(actor, readers)) throw new ForbiddenException();
    const where: Prisma.PurchaseOrderWhereInput =
      query.view === "receiving" || query.view === "overdue"
        ? {
            state: "ISSUED",
            quantity: { gt: this.db.purchaseOrder.fields.accepted },
            promisedOn:
              query.view === "overdue" ? { lt: officeToday() } : undefined,
          }
        : { state: query.view };
    const rows = await this.db.purchaseOrder.findMany({
      where,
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

  async updateDelivery(id: string, input: DeliveryInput, context: AuthRequest) {
    return this.write(
      context,
      ["PROCUREMENT"],
      async (tx, actor, requestId) => {
        const order = await this.order(tx, id);
        if (
          !["APPROVED", "ISSUED"].includes(order.state) ||
          order.accepted.gte(order.quantity)
        )
          throw new ConflictException();
        const promisedOn = input.promisedOn ? dateOnly(input.promisedOn) : null;
        const trackingReference = input.trackingReference?.trim() || null;
        if (
          order.promisedOn?.getTime() === promisedOn?.getTime() &&
          order.trackingReference === trackingReference
        )
          return publicOrder(order, actor);
        const updated = await tx.purchaseOrder.update({
          where: { id },
          data: { promisedOn, trackingReference },
        });
        await this.record(
          tx,
          actor,
          requestId,
          "purchase.delivery_updated",
          id,
          {
            previousPromisedOn:
              order.promisedOn?.toISOString().slice(0, 10) ?? null,
            promisedOn: promisedOn?.toISOString().slice(0, 10) ?? null,
            trackingReference,
          },
        );
        return publicOrder(updated, actor);
      },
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
      const policy = await tx.sourcingPolicy.findUniqueOrThrow({
        where: { id: 1 },
      });
      const row = await tx.supplyRequest.create({
        data: {
          employeeRef: actor.employeeRef,
          requesterId: actor.id,
          department: staff.orgUnit.parentCode ?? staff.orgUnit.code,
          itemCode: input.itemCode,
          locationCode: input.locationCode,
          kind: item.kind,
          quantity,
          minimumQuotes: policy.minimumQuotes,
          financeRequired: true,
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
    return { ...(await shortfall(this.db, row)), requestId: id };
  }

  async propose(id: string, input: TermsInput, context: AuthRequest) {
    return this.write(context, ["IT_HEAD"], async (tx, actor, requestId) => {
      const row = await this.request(tx, id);
      await lockStockItem(tx, row.itemCode);
      await this.validateReferences(tx, row);
      await this.activeRequester(tx, row);
      const { shortage, onHand } = await shortfall(tx, row);
      const current = await tx.purchaseOrder.findUnique({
        where: { requestId: row.id },
      });
      if (current && !["PENDING", "REJECTED"].includes(current.state))
        throw new ConflictException();

      let quote: Awaited<ReturnType<typeof selectQuote>> | null = null;
      if (row.minimumQuotes > 0) {
        if (!input.quoteId || input.vendorCode || input.unitPrice)
          throw new BadRequestException();
        quote = await selectQuote(
          tx,
          row,
          input.quoteId,
          shortage,
          input.selectionReason?.trim(),
        );
      } else if (
        !input.vendorCode ||
        !input.unitPrice ||
        input.quoteId ||
        input.selectionReason
      ) {
        throw new BadRequestException();
      }

      const vendor = await tx.vendor.findFirst({
        where: { code: quote?.vendorCode ?? input.vendorCode, active: true },
        select: { code: true },
      });
      if (!vendor) throw new ConflictException();
      const unitPrice =
        quote?.unitPrice ?? new Prisma.Decimal(input.unitPrice!);
      const pricing = quote
        ? landed(shortage, quote)
        : {
            native: cost(shortage, unitPrice),
            reporting: cost(shortage, unitPrice),
          };
      if (
        shortage.lte(0) ||
        unitPrice.lte(0) ||
        pricing.native.lte(0) ||
        pricing.native.gt(maximumMoney) ||
        pricing.reporting.lte(0) ||
        pricing.reporting.gt(maximumMoney)
      )
        throw new BadRequestException();

      const budgetYear = row.financeRequired ? fiscalYear() : null;
      const policy = row.financeRequired
        ? await tx.purchaseApprovalPolicy.findFirstOrThrow({
            orderBy: { version: "desc" },
          })
        : null;
      if (budgetYear !== null)
        await checkBudget(tx, row.department, budgetYear, pricing.reporting);
      const rowData = {
        vendorCode: vendor.code,
        quoteId: quote?.id ?? null,
        quoteVersion: quote?.version ?? null,
        selectionReason: quote ? (input.selectionReason?.trim() ?? null) : null,
        proposedBy: actor.id,
        quantity: shortage,
        unitPrice,
        total: pricing.native,
        currency: quote?.currency ?? "PKR",
        freight: quote?.freight ?? new Prisma.Decimal(0),
        duties: quote?.duties ?? new Prisma.Decimal(0),
        exchangeRate: quote?.exchangeRate ?? new Prisma.Decimal(1),
        exchangeDate: quote?.exchangeDate ?? null,
        exchangeSource: quote?.exchangeSource ?? null,
        reportingTotal: pricing.reporting,
        budgetYear,
        policyVersion: policy?.version ?? null,
        requiresSecond:
          policy !== null && pricing.reporting.gte(policy.secondApprovalFrom),
        firstApprover: null,
        firstApprovedAt: null,
        firstApprovalNote: null,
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
        total: rowData.total.toString(),
        currency: rowData.currency,
        reportingTotal: rowData.reportingTotal.toString(),
        exchangeRate: rowData.exchangeRate.toString(),
        freight: rowData.freight.toString(),
        duties: rowData.duties.toString(),
        policyVersion: rowData.policyVersion,
        requiresSecond: rowData.requiresSecond,
        ...(quote
          ? {
              quoteId: quote.id,
              quoteVersion: quote.version,
              selectionReason: rowData.selectionReason,
            }
          : {}),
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
      let action: string = input.action;
      if (input.action === "approve" || input.action === "reject") {
        if (order.state !== "PENDING") throw new ConflictException();
        if (actor.id === request.requesterId || actor.id === order.proposedBy)
          throw new ForbiddenException();
        if (input.action === "reject" && !note) throw new BadRequestException();
        if (input.action === "approve") {
          await this.checkOrderStillNeeded(tx, request, order);
          if (order.budgetYear !== null) {
            if (order.budgetYear !== fiscalYear())
              throw new ConflictException();
            await checkBudget(
              tx,
              request.department,
              order.budgetYear,
              order.reportingTotal,
            );
          }
          if (order.requiresSecond && order.firstApprover === actor.id)
            throw new ForbiddenException();
        }
        if (
          input.action === "approve" &&
          order.requiresSecond &&
          !order.firstApprover
        ) {
          action = "first_approval";
          data = {
            firstApprover: actor.id,
            firstApprovedAt: new Date(),
            firstApprovalNote: note,
          };
        } else {
          data = {
            state: input.action === "approve" ? "APPROVED" : "REJECTED",
            approvedBy: input.action === "approve" ? actor.id : null,
            note,
            decidedAt: new Date(),
          };
        }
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
      await this.record(tx, actor, requestId, `purchase.${action}`, id, {
        state: updated.state,
        note,
      });
      return publicOrder(updated, actor);
    });
  }

  async fulfill(id: string, input: FulfillmentInput, context: AuthRequest) {
    const quantity = new Prisma.Decimal(input.quantity);
    const requestKey = input.requestKey.toLowerCase();
    const hash = tokenHash(
      JSON.stringify([id, quantity.toString(), ...lotFingerprint(input)]),
    );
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
          if (input.lotCode) throw new BadRequestException();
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
            await this.ledger.postBaseUnits(
              tx,
              actor,
              requestId,
              row.itemCode,
              row.locationCode,
              quantity,
              "ISSUE",
              row.id,
              null,
              input,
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
        ...lotFingerprint(input),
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
        if (
          (input.lotCode || input.expiresOn) &&
          (row.kind === "ASSET" || accepted.lte(0))
        )
          throw new BadRequestException();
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
              await this.ledger.postBaseUnits(
                tx,
                actor,
                requestId,
                row.itemCode,
                row.locationCode,
                accepted,
                "RECEIPT",
                reference,
                null,
                input,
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
      if (
        (
          await acceptedWithoutCredits(
            tx,
            order,
            order.accepted.minus(receipt.accepted),
          )
        ).isNegative()
      ) {
        throw new ConflictException();
      }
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
    if (row.minimumQuotes > 0) {
      if (!order.quoteId) throw new ConflictException();
      const quote = await selectQuote(
        tx,
        row,
        order.quoteId,
        order.quantity,
        order.selectionReason ?? undefined,
      );
      if (
        quote.version !== order.quoteVersion ||
        !quote.unitPrice.eq(order.unitPrice) ||
        !landed(order.quantity, quote).reporting.eq(order.reportingTotal)
      )
        throw new ConflictException();
    }
    if (!(await shortfall(tx, row)).shortage.eq(order.quantity))
      throw new ConflictException();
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
          await lockPurchasing(tx);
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
