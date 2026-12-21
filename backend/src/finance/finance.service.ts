import { randomUUID } from "node:crypto";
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
import { AppRole, Prisma, PurchaseOrder } from "../generated/prisma/client";
import { lockPurchasing } from "../purchasing/purchasing-rules";
import {
  BudgetInput,
  BudgetQuery,
  SupplierCreditDecision,
  SupplierCreditInput,
} from "./dto";
import {
  acceptedWithoutCredits,
  budgetAmounts,
  convertToPkr,
  fiscalYear,
} from "./finance-rules";

import type { ApprovalPolicyInput } from "./dto";

const readers: AppRole[] = [
  "FINANCE_MANAGER",
  "SUPER_ADMIN",
  "IT_HEAD",
  "PROCUREMENT",
  "EXECUTIVE",
];
const priceReaders: AppRole[] = [
  "IT_HEAD",
  "PROCUREMENT",
  "EXECUTIVE",
  "FINANCE_MANAGER",
];
type Tx = Prisma.TransactionClient;

function authorize(actor: AccountView, roles: AppRole[]) {
  if (!roles.some((role) => actor.roles.includes(role)))
    throw new ForbiddenException();
}

@Injectable()
export class FinanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private write<T>(
    request: AuthRequest,
    roles: AppRole[],
    operation: (tx: Tx, actor: AccountView) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockPurchasing(tx);
      await protectReferences(tx);
      const actor = await checkActor(tx, request);
      authorize(actor, roles);
      return operation(tx, actor);
    });
  }

  async budgets(query: BudgetQuery, request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        authorize(actor, readers);
        const year = query.year ? Number(query.year) : fiscalYear();
        const rows = await tx.departmentBudget.findMany({
          where: {
            year,
            AND: [
              ...(query.departmentCode
                ? [{ departmentCode: query.departmentCode }]
                : []),
              ...(query.after ? [{ departmentCode: { gt: query.after } }] : []),
            ],
          },
          orderBy: { departmentCode: "asc" },
          take: 51,
          select: {
            year: true,
            departmentCode: true,
            department: { select: { name: true } },
            allocation: true,
          },
        });
        const items = [];
        for (const row of rows.slice(0, 50)) {
          const { actual, committed } = await budgetAmounts(
            tx,
            row.departmentCode,
            year,
          );
          items.push({
            ...row,
            allocation: row.allocation.toFixed(2),
            actual: actual.toFixed(2),
            committed: committed.toFixed(2),
            available: row.allocation.minus(actual).minus(committed).toFixed(2),
          });
        }
        const policy = await tx.purchaseApprovalPolicy.findFirstOrThrow({
          orderBy: { version: "desc" },
          select: {
            version: true,
            secondApprovalFrom: true,
            financeSignoffRequired: true,
          },
        });
        return {
          year,
          items,
          nextCursor: rows.length > 50 ? items[49].departmentCode : null,
          policy,
          canConfigure: actor.roles.includes("SUPER_ADMIN"),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  setBudget(input: BudgetInput, request: AuthRequest) {
    return this.write(request, ["SUPER_ADMIN"], async (tx, actor) => {
      const department = await tx.orgUnit.findFirst({
        where: { code: input.departmentCode, active: true, kind: "DEPARTMENT" },
        select: { code: true },
      });
      if (!department) throw new NotFoundException();
      const allocation = new Prisma.Decimal(input.allocation);
      const { actual, committed } = await budgetAmounts(
        tx,
        department.code,
        input.year,
      );
      if (actual.plus(committed).gt(allocation)) throw new ConflictException();
      const key = { year: input.year, departmentCode: department.code };
      const result = await tx.departmentBudget.upsert({
        where: { departmentCode_year: key },
        create: { ...key, allocation },
        update: { allocation },
      });
      await this.log(
        tx,
        request,
        actor.id,
        "budget_updated",
        `${department.code}/${input.year}`,
        { allocation: allocation.toString() },
      );
      return result;
    });
  }

  setPolicy(input: ApprovalPolicyInput, request: AuthRequest) {
    const secondApprovalFrom = new Prisma.Decimal(input.secondApprovalFrom);
    if (secondApprovalFrom.lte(0)) throw new BadRequestException();
    return this.write(request, ["SUPER_ADMIN"], async (tx, actor) => {
      const previous = await tx.purchaseApprovalPolicy.findFirstOrThrow({
        orderBy: { version: "desc" },
      });
      const financeSignoffRequired =
        input.financeSignoffRequired ?? previous.financeSignoffRequired;
      const policy = await tx.purchaseApprovalPolicy.create({
        data: { secondApprovalFrom, financeSignoffRequired },
      });
      await this.log(
        tx,
        request,
        actor.id,
        "policy_published",
        String(policy.version),
        {
          secondApprovalFrom: input.secondApprovalFrom,
          financeSignoffRequired,
        },
      );
      return policy;
    });
  }

  async credits(orderId: string, request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        authorize(actor, priceReaders);
        const order = await this.order(tx, orderId);
        const rows = await tx.supplierCredit.findMany({
          where: { orderId },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 100,
        });
        return {
          currency: order.currency,
          amountReceivedPkr: (await acceptedWithoutCredits(tx, order)).toFixed(
            2,
          ),
          canPropose:
            actor.roles.includes("PROCUREMENT") &&
            order.accepted.gt(0) &&
            ["ISSUED", "CANCELLED"].includes(order.state),
          items: rows.map((row) => ({
            ...row,
            canDecide:
              actor.roles.includes("EXECUTIVE") &&
              row.state === "PENDING" &&
              row.proposerId !== actor.id,
          })),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  proposeCredit(
    orderId: string,
    input: SupplierCreditInput,
    request: AuthRequest,
  ) {
    return this.write(request, ["PROCUREMENT"], async (tx, actor) => {
      const order = await this.order(tx, orderId);
      const reference = input.reference.trim().toUpperCase();
      const amount = new Prisma.Decimal(input.amount);
      const reason = input.reason.trim();
      const existing = await tx.supplierCredit.findUnique({
        where: { orderId_reference: { orderId, reference } },
      });
      if (existing) {
        if (
          existing.proposerId === actor.id &&
          existing.amount.eq(amount) &&
          existing.reason === reason
        )
          return existing;
        throw new ConflictException();
      }
      const reportingPkr = convertToPkr(amount, order.exchangeRate);
      if (!["ISSUED", "CANCELLED"].includes(order.state) || reportingPkr.lte(0))
        throw new BadRequestException();
      await this.validateCredit(tx, order, reportingPkr);
      const credit = await tx.supplierCredit.create({
        data: {
          orderId,
          reference,
          amount,
          reportingPkr,
          reason,
          proposerId: actor.id,
        },
      });
      await this.log(tx, request, actor.id, "credit_proposed", credit.id, {
        orderId,
        currency: order.currency,
        amount: amount.toString(),
        reportingPkr: reportingPkr.toString(),
        reference,
      });
      return credit;
    });
  }

  decideCredit(
    orderId: string,
    id: string,
    input: SupplierCreditDecision,
    request: AuthRequest,
  ) {
    return this.write(request, ["EXECUTIVE"], async (tx, actor) => {
      const order = await this.order(tx, orderId);
      const credit = await tx.supplierCredit.findFirst({
        where: { id, orderId },
      });
      if (!credit) throw new NotFoundException();
      if (credit.proposerId === actor.id) throw new ForbiddenException();
      const approved = input.decision === "approve";
      const state = approved ? "APPROVED" : "REJECTED";
      const note = input.reason.trim();
      if (credit.state !== "PENDING") {
        if (
          credit.state === state &&
          credit.reviewerId === actor.id &&
          credit.reviewNote === note
        )
          return credit;
        throw new ConflictException();
      }
      if (approved) await this.validateCredit(tx, order, credit.reportingPkr);
      const updated = await tx.supplierCredit.update({
        where: { id },
        data: {
          state,
          reviewerId: actor.id,
          reviewNote: note,
          decidedAt: new Date(),
        },
      });
      await this.log(tx, request, actor.id, `credit_${input.decision}`, id, {
        orderId,
        note,
        reportingPkr: credit.reportingPkr.toString(),
      });
      return updated;
    });
  }

  private async validateCredit(
    tx: Tx,
    order: PurchaseOrder,
    amount: Prisma.Decimal,
  ) {
    if (amount.gt(await acceptedWithoutCredits(tx, order)))
      throw new ConflictException();
  }

  private async order(tx: Tx, id: string) {
    const order = await tx.purchaseOrder.findUnique({ where: { id } });
    if (!order) throw new NotFoundException();
    return order;
  }

  private log(
    tx: Tx,
    request: AuthRequest,
    actorId: string,
    action: string,
    id: string,
    details: Prisma.InputJsonObject,
  ) {
    return this.audit.append(tx, {
      actorId,
      action: `finance.${action}`,
      entityType: "procurement-finance",
      entityId: id,
      requestId: request.requestId ?? randomUUID(),
      details,
    });
  }
}
