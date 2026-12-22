import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { checkActor, protectReferences } from "../assets/asset-access";
import { eligibleEmployee } from "../assets/asset-read.service";
import { AuditService } from "../audit/audit.service";
import { AccountView, AuthRequest } from "../auth/access";
import { tokenHash } from "../auth/tokens";
import { page } from "../catalog/catalog.service";
import { DatabaseService } from "../database/database.service";
import {
  AppRole,
  EquipmentRequestDecision,
  Prisma,
} from "../generated/prisma/client";
import { lockStockItem } from "../stock/stock-access";
import { checkLocations } from "../stock/stock-rules";
import {
  EquipmentDecisionInput,
  EquipmentRequestQuery,
  OnboardingInput,
  RequestInput,
} from "./dto";
import { departmentUnit, requestDepartment } from "./equipment-request-rules";
import {
  checkSupplyQuantity,
  lockPurchasing,
  purchasableItem,
  requestFields,
} from "./purchasing-rules";

type Tx = Prisma.TransactionClient;
const operationsRoles: AppRole[] = [
  "STORE_ADMIN",
  "IT_HEAD",
  "PROCUREMENT",
  "EXECUTIVE",
];

const equipmentView = {
  id: true,
  onboarding: true,
  decision: true,
  decisionNote: true,
  decidedAt: true,
  decidedBy: { select: { displayName: true } },
  employeeRef: true,
  employee: { select: { displayName: true } },
  submittedById: true,
  submittedBy: { select: { displayName: true } },
  departmentCode: true,
  createdAt: true,
  lines: {
    orderBy: { itemCode: "asc" },
    select: {
      id: true,
      itemCode: true,
      kind: true,
      locationCode: true,
      quantity: true,
      fulfilled: true,
      purpose: true,
      needBy: true,
    },
  },
} satisfies Prisma.EquipmentRequestSelect;
type EquipmentView = Prisma.EquipmentRequestGetPayload<{
  select: typeof equipmentView;
}>;

@Injectable()
export class EquipmentRequestService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async createOwn(input: RequestInput, request: AuthRequest) {
    const id = input.requestKey.toLowerCase();
    const legacyHash = tokenHash(
      JSON.stringify([
        input.itemCode,
        input.locationCode,
        new Prisma.Decimal(input.quantity).toString(),
        input.purpose.trim(),
        input.needBy,
      ]),
    );
    return this.write(request, async (tx, actor) => {
      const legacy = await tx.supplyRequest.findUnique({
        where: { requestKey: id },
        select: { ...requestFields, payloadHash: true },
      });
      if (legacy && !legacy.equipmentRequestId) {
        const { payloadHash, ...view } = legacy;
        if (payloadHash !== legacyHash || legacy.requesterId !== actor.id)
          throw new ConflictException();
        return view;
      }
      if (!actor.employeeRef) throw new ForbiddenException();
      const group = await this.submit(
        tx,
        request,
        actor,
        {
          ...input,
          employeeRef: actor.employeeRef,
          lines: [input],
        },
        false,
      );
      return tx.supplyRequest.findUniqueOrThrow({
        where: { id: group.lines[0].id },
        select: requestFields,
      });
    });
  }

  async createOnboarding(input: OnboardingInput, request: AuthRequest) {
    return this.write(request, async (tx, actor) => {
      if (
        !actor.roles.includes("HR") ||
        actor.employeeRef === input.employeeRef
      )
        throw new ForbiddenException();
      return this.submit(tx, request, actor, input, true);
    });
  }

  async recipients(search: string | undefined, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes("HR")) throw new ForbiddenException();
      const departments = await this.hrDepartments(tx, actor);
      const term = search?.trim();
      const contains = term
        ? { contains: term, mode: "insensitive" as const }
        : undefined;
      return tx.employee.findMany({
        where: {
          AND: [
            eligibleEmployee,
            { employeeRef: { not: actor.employeeRef ?? "" } },
            {
              orgUnit: {
                active: true,
                OR: [
                  { kind: "DEPARTMENT", code: { in: departments } },
                  { kind: "TEAM", parentCode: { in: departments } },
                ],
              },
            },
            ...(contains
              ? [{ OR: [{ employeeRef: contains }, { displayName: contains }] }]
              : []),
          ],
        },
        orderBy: [{ displayName: "asc" }, { employeeRef: "asc" }],
        take: 30,
        select: { employeeRef: true, displayName: true },
      });
    });
  }

  async list(query: EquipmentRequestQuery, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const [manager, coverage] = await Promise.all([
        this.managerDepartment(tx, actor),
        this.hrDepartments(tx, actor),
      ]);
      const scope: Prisma.EquipmentRequestWhereInput = operationsRoles.some(
        (role) => actor.roles.includes(role),
      )
        ? {}
        : {
            OR: [
              { submittedById: actor.id },
              ...(actor.employeeRef
                ? [{ employeeRef: actor.employeeRef }]
                : []),
              ...(manager ? [{ departmentCode: manager }] : []),
              ...(coverage.length
                ? [{ departmentCode: { in: coverage }, onboarding: true }]
                : []),
            ],
          };
      const term = query.search?.trim();
      const contains = { contains: term, mode: "insensitive" as const };
      const where: Prisma.EquipmentRequestWhereInput = {
        ...scope,
        decision: query.decision,
        ...(term
          ? {
              AND: {
                OR: [
                  { employeeRef: contains },
                  { employee: { displayName: contains } },
                  { departmentCode: contains },
                  {
                    lines: {
                      some: {
                        OR: [{ purpose: contains }, { itemCode: contains }],
                      },
                    },
                  },
                ],
              },
            }
          : {}),
      };
      if (
        query.after &&
        !(await tx.equipmentRequest.findFirst({
          where: { ...where, id: query.after },
          select: { id: true },
        }))
      )
        throw new NotFoundException();
      const rows = await tx.equipmentRequest.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
        take: 51,
        select: equipmentView,
      });
      const result = page(rows, (row) => row.id);
      const waiting = await this.awaitingAcknowledgment(tx, result.items);
      const itemCodes = [
        ...new Set(
          result.items.flatMap((row) => row.lines.map((line) => line.itemCode)),
        ),
      ];
      const definitions = itemCodes.length
        ? await tx.itemDefinition.findMany({
            where: { code: { in: itemCodes } },
            select: { code: true, name: true },
          })
        : [];
      const itemNames = new Map(
        definitions.map(({ code, name }) => [code, name]),
      );
      return {
        ...result,
        items: result.items.map((row) => ({
          ...row,
          lines: row.lines.map((line) => ({
            ...line,
            itemName: itemNames.get(line.itemCode) ?? line.itemCode,
          })),
          stage: this.stage(row, waiting.has(row.id)),
          canDecide:
            row.decision === "PENDING" &&
            manager === row.departmentCode &&
            row.submittedById !== actor.id &&
            row.employeeRef !== actor.employeeRef,
          canCancel:
            row.decision === "PENDING" &&
            row.submittedById === actor.id &&
            (!row.onboarding || coverage.includes(row.departmentCode)),
        })),
      };
    });
  }

  async decide(
    id: string,
    input: EquipmentDecisionInput,
    request: AuthRequest,
  ) {
    const note = input.note?.trim() ?? null;
    if (input.action === "reject" && !note) throw new BadRequestException();
    const next: EquipmentRequestDecision =
      input.action === "approve"
        ? "APPROVED"
        : input.action === "reject"
          ? "REJECTED"
          : "CANCELLED";
    return this.write(request, async (tx, actor) => {
      const row = await tx.equipmentRequest.findUnique({ where: { id } });
      if (!row) throw new NotFoundException();
      if (next === "CANCELLED") {
        if (row.submittedById !== actor.id) throw new NotFoundException();
        if (
          row.onboarding &&
          !(await this.hrDepartments(tx, actor)).includes(row.departmentCode)
        )
          throw new ForbiddenException();
      } else {
        if ((await this.managerDepartment(tx, actor)) !== row.departmentCode)
          throw new NotFoundException();
        if (
          row.submittedById === actor.id ||
          row.employeeRef === actor.employeeRef
        )
          throw new ForbiddenException();
      }
      if (
        row.decision === next &&
        row.decidedById === actor.id &&
        row.decisionNote === note
      )
        return tx.equipmentRequest.findUniqueOrThrow({
          where: { id },
          select: equipmentView,
        });
      if (row.decision !== "PENDING") throw new ConflictException();
      if (
        next === "APPROVED" &&
        (await this.beneficiaryDepartment(tx, row.employeeRef)) !==
          row.departmentCode
      )
        throw new ConflictException();
      const saved = await tx.equipmentRequest.update({
        where: { id },
        data: {
          decision: next,
          decisionNote: note,
          decidedById: actor.id,
          decidedAt: new Date(),
        },
        select: equipmentView,
      });
      await this.audit.append(tx, {
        actorId: actor.id,
        requestId: request.requestId ?? randomUUID(),
        entityType: "equipment-request",
        entityId: id,
        action: `equipment_request.${next.toLowerCase()}`,
        details: {
          departmentCode: row.departmentCode,
          before: row.decision,
          after: next,
          note,
        },
      });
      return saved;
    });
  }

  private async submit(
    tx: Tx,
    context: AuthRequest,
    actor: AccountView,
    input: OnboardingInput,
    onboarding: boolean,
  ) {
    const id = input.requestKey.toLowerCase();
    const purpose = input.purpose.trim();
    const needBy = new Date(`${input.needBy}T00:00:00Z`);
    if (
      Number.isNaN(needBy.getTime()) ||
      needBy.toISOString().slice(0, 10) !== input.needBy
    )
      throw new BadRequestException();
    const lines = input.lines
      .map(({ itemCode, quantity }) => ({
        itemCode,
        quantity: new Prisma.Decimal(quantity),
      }))
      .sort((a, b) => a.itemCode.localeCompare(b.itemCode));
    if (new Set(lines.map(({ itemCode }) => itemCode)).size !== lines.length)
      throw new BadRequestException();
    const payloadHash = tokenHash(
      JSON.stringify([
        actor.id,
        input.employeeRef,
        onboarding,
        input.locationCode,
        purpose,
        input.needBy,
        lines.map(({ itemCode, quantity }) => [itemCode, quantity.toString()]),
      ]),
    );
    const prior = await tx.equipmentRequest.findUnique({
      where: { id },
      select: { payloadHash: true, departmentCode: true },
    });
    if (prior && prior.payloadHash !== payloadHash)
      throw new ConflictException();
    const departmentCode =
      prior?.departmentCode ??
      (await this.beneficiaryDepartment(tx, input.employeeRef));
    if (!departmentCode) {
      if (onboarding) throw new NotFoundException();
      throw new ConflictException();
    }
    if (
      onboarding &&
      !(await this.hrDepartments(tx, actor)).includes(departmentCode)
    )
      throw new NotFoundException();
    if (prior)
      return tx.equipmentRequest.findUniqueOrThrow({
        where: { id },
        select: equipmentView,
      });
    // Do not reuse a key that previously created a pre-approval request.
    if (
      await tx.supplyRequest.findUnique({
        where: { requestKey: id },
        select: { id: true },
      })
    )
      throw new ConflictException();
    await checkLocations(tx, input.locationCode);
    const policy = await tx.sourcingPolicy.findUniqueOrThrow({
      where: { id: 1 },
    });
    const lineData: Prisma.SupplyRequestUncheckedCreateWithoutEquipmentRequestInput[] =
      [];
    for (const { itemCode, quantity } of lines) {
      await lockStockItem(tx, itemCode);
      const { kind } = await purchasableItem(tx, itemCode);
      await checkSupplyQuantity(tx, kind, itemCode, quantity, false);
      lineData.push({
        requesterId: actor.id,
        employeeRef: input.employeeRef,
        department: departmentCode,
        itemCode,
        kind,
        quantity,
        locationCode: input.locationCode,
        purpose,
        needBy,
        requestKey: onboarding ? randomUUID() : id,
        payloadHash,
        minimumQuotes: policy.minimumQuotes,
        financeRequired: true,
      });
    }
    const saved = await tx.equipmentRequest.create({
      data: {
        id,
        payloadHash,
        onboarding,
        submittedById: actor.id,
        departmentCode,
        employeeRef: input.employeeRef,
        lines: { create: lineData },
      },
      select: equipmentView,
    });
    const requestId = context.requestId ?? randomUUID();
    await this.audit.append(tx, {
      actorId: actor.id,
      requestId,
      entityType: "equipment-request",
      entityId: id,
      action: "equipment_request.submitted",
      details: {
        employeeRef: input.employeeRef,
        departmentCode,
        onboarding,
        lineIds: saved.lines.map(({ id }) => id),
      },
    });
    for (const line of saved.lines)
      await this.audit.append(tx, {
        actorId: actor.id,
        requestId,
        entityType: "supply-request",
        entityId: line.id,
        action: "supply.requested",
        details: { equipmentRequestId: id, itemCode: line.itemCode },
      });
    return saved;
  }

  private async managerDepartment(tx: Tx, actor: AccountView) {
    if (!actor.roles.includes("DEPARTMENT_HEAD") || !actor.employeeRef)
      return null;
    return this.beneficiaryDepartment(tx, actor.employeeRef);
  }

  private async beneficiaryDepartment(tx: Tx, employeeRef: string) {
    const staff = await tx.employee.findFirst({
      where: { employeeRef, ...eligibleEmployee },
      select: { orgUnit: { select: departmentUnit } },
    });
    return requestDepartment(staff?.orgUnit);
  }

  private async hrDepartments(tx: Tx, actor: AccountView) {
    if (!actor.roles.includes("HR")) return [];
    const coverage = await tx.hrCoverage.findMany({
      where: {
        accountId: actor.id,
        active: true,
        department: { active: true },
      },
      select: { departmentCode: true },
    });
    return coverage.map(({ departmentCode }) => departmentCode);
  }

  private async awaitingAcknowledgment(tx: Tx, rows: EquipmentView[]) {
    const ready = rows.filter(
      (row) =>
        row.decision === "APPROVED" &&
        row.lines.every((line) => line.fulfilled.eq(line.quantity)) &&
        row.lines.some((line) => line.kind === "ASSET"),
    );
    if (!ready.length) return new Set<string>();
    // Query only finished issue quantities. The ledger itself retains each handover.
    const results = await tx.$queryRaw<{ id: string }[]>`
      SELECT DISTINCT r.equipment_request_id AS id
      FROM supply_requests r JOIN supply_fulfillments f ON f.request_id = r.id
      CROSS JOIN LATERAL unnest(f.assignment_ids) AS h(id)
      LEFT JOIN asset_assignments a ON a.id = h.id
      WHERE r.equipment_request_id IN (${Prisma.join(ready.map(({ id }) => Prisma.sql`${id}::uuid`))})
        AND a.response IS DISTINCT FROM 'ACKNOWLEDGED'
    `;
    return new Set(results.map(({ id }) => id));
  }

  private stage(row: EquipmentView, waiting: boolean) {
    if (row.decision !== "APPROVED") return row.decision;
    if (row.lines.every((line) => line.fulfilled.eq(line.quantity)))
      return waiting ? "AWAITING_ACKNOWLEDGMENT" : "FULFILLED";
    return row.lines.some((line) => line.fulfilled.gt(0))
      ? "PARTIALLY_FULFILLED"
      : "APPROVED";
  }

  private write<T>(
    request: AuthRequest,
    operation: (tx: Tx, actor: AccountView) => Promise<T>,
  ) {
    return this.db.$transaction(
      async (tx) => {
        await lockPurchasing(tx);
        await protectReferences(tx);
        const actor = await checkActor(tx, request);
        return operation(tx, actor);
      },
      { timeout: 25000 },
    );
  }
}
