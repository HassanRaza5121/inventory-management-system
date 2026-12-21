import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { checkActor, protectReferences } from "../assets/asset-access";
import { lockAsset } from "../assets/asset-custody.service";
import { AuthRequest } from "../auth/access";
import { tokenHash } from "../auth/tokens";
import { page } from "../catalog/catalog.service";
import { DatabaseService } from "../database/database.service";
import {
  addDays,
  dateOnly,
  daysUntil,
  officeToday,
} from "../deadlines/calendar";
import { AssetStatus, Prisma } from "../generated/prisma/client";
import {
  CompletePlan,
  CompletionQuery,
  CreatePlan,
  PlanQuery,
} from "./preventive.dto";

export const maintainableStatuses: AssetStatus[] = [
  "IN_STOCK",
  "ASSIGNED",
  "UNDER_MAINTENANCE",
];
const completionView = {
  id: true,
  dueOn: true,
  completedAt: true,
  technician: { select: { displayName: true } },
  notes: true,
} satisfies Prisma.PreventiveCompletionSelect;
const planView = {
  id: true,
  task: true,
  instructions: true,
  nextDueOn: true,
  intervalDays: true,
  active: true,
  asset: {
    select: {
      id: true,
      tag: true,
      status: true,
      item: { select: { name: true } },
    },
  },
  completions: { orderBy: { dueOn: "desc" }, take: 1, select: completionView },
} satisfies Prisma.PreventivePlanSelect;

function view(
  row: Prisma.PreventivePlanGetPayload<{ select: typeof planView }>,
  today = officeToday(),
) {
  return {
    ...row,
    daysLeft: daysUntil(row.nextDueOn, today),
    serviceable: maintainableStatuses.includes(row.asset.status),
  };
}

@Injectable()
export class PreventiveService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(query: PlanQuery, request: AuthRequest) {
    await this.actor(this.db, request);
    const today = officeToday();
    const rows = await this.db.preventivePlan.findMany({
      where: {
        active:
          query.status === "all" ? undefined : query.status !== "archived",
      },
      orderBy: [{ nextDueOn: "asc" }, { id: "asc" }],
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
      take: 51,
      select: planView,
    });
    return page(
      rows.map((row) => view(row, today)),
      (row) => row.id,
    );
  }

  async history(id: string, query: CompletionQuery, request: AuthRequest) {
    await this.actor(this.db, request);
    if (
      !(await this.db.preventivePlan.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    const rows = await this.db.preventiveCompletion.findMany({
      where: { planId: id },
      orderBy: [{ dueOn: "desc" }, { id: "asc" }],
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
      take: 51,
      select: completionView,
    });
    return page(rows, (row) => row.id);
  }

  async create(input: CreatePlan, request: AuthRequest) {
    const id = input.requestKey.toLowerCase();
    const assetId = input.assetId.toLowerCase();
    const task = input.task.trim();
    const instructions = input.instructions?.trim() ?? null;
    const nextDueOn = dateOnly(input.dueOn);
    return this.db.$transaction(async (tx) => {
      await this.actor(tx, request, true);
      await protectReferences(tx);
      // Serialize replays even when the same request key specifies a different asset.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(867434, hashtext(${id}))`;
      await lockAsset(tx, assetId);
      const actor = await this.actor(tx, request, true);
      const definitionHash = tokenHash(
        JSON.stringify([
          actor.id,
          assetId,
          task,
          instructions,
          input.dueOn,
          input.intervalDays,
        ]),
      );
      const prior = await tx.preventivePlan.findUnique({
        where: { id },
        select: { ...planView, definitionHash: true },
      });
      if (prior) {
        const { definitionHash: stored, ...plan } = prior;
        if (stored !== definitionHash)
          throw new ConflictException(
            "This request key already created a different plan",
          );
        return view(plan);
      }
      await this.serviceableAsset(tx, assetId);
      const plan = await tx.preventivePlan.create({
        data: {
          id,
          assetId,
          task,
          instructions,
          nextDueOn,
          intervalDays: input.intervalDays,
          definitionHash,
        },
        select: planView,
      });
      await this.audit.append(tx, {
        actorId: actor.id,
        action: "maintenance.preventive.created",
        entityType: "preventive-plan",
        entityId: id,
        requestId: request.requestId ?? randomUUID(),
        details: {
          assetId,
          dueOn: input.dueOn,
          intervalDays: input.intervalDays,
        },
      });
      return view(plan);
    });
  }

  async complete(id: string, input: CompletePlan, request: AuthRequest) {
    const dueOn = dateOnly(input.dueOn);
    const notes = input.notes.trim();
    return this.db.$transaction(async (tx) => {
      await this.actor(tx, request, true);
      await protectReferences(tx);
      const plan = await this.lockPlan(tx, id);
      await lockAsset(tx, plan.assetId);
      const actor = await this.actor(tx, request, true);
      const prior = await tx.preventiveCompletion.findUnique({
        where: { planId_dueOn: { planId: id, dueOn } },
      });
      if (prior) {
        if (prior.technicianId !== actor.id || prior.notes !== notes)
          throw new ConflictException("This occurrence was already recorded");
        return view(
          await tx.preventivePlan.findUniqueOrThrow({
            where: { id },
            select: planView,
          }),
        );
      }
      const today = officeToday();
      if (!plan.active || plan.nextDueOn.getTime() !== dueOn.getTime())
        throw new ConflictException(
          "The schedule has changed. Reload to see its current due date",
        );
      await this.serviceableAsset(tx, plan.assetId);
      const nextDueOn = addDays(
        dueOn,
        plan.intervalDays *
          Math.max(
            1,
            Math.floor(daysUntil(today, dueOn) / plan.intervalDays) + 1,
          ),
      );
      if (nextDueOn.getUTCFullYear() > 2099)
        throw new BadRequestException(
          "The next due date is outside the supported range",
        );
      const completed = await tx.preventiveCompletion.create({
        data: { planId: id, dueOn, technicianId: actor.id, notes },
      });
      const updated = await tx.preventivePlan.update({
        where: { id },
        data: { nextDueOn },
        select: planView,
      });
      await this.audit.append(tx, {
        actorId: actor.id,
        action: "maintenance.preventive.completed",
        entityType: "preventive-plan",
        entityId: id,
        requestId: request.requestId ?? randomUUID(),
        details: {
          completionId: completed.id,
          dueOn: input.dueOn,
          nextDueOn: nextDueOn.toISOString().slice(0, 10),
        },
      });
      return view(updated, today);
    });
  }

  async archive(id: string, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      await this.actor(tx, request, true);
      const plan = await this.lockPlan(tx, id);
      const actor = await this.actor(tx, request, true);
      if (plan.active) {
        await tx.preventivePlan.update({
          where: { id },
          data: { active: false },
        });
        await this.audit.append(tx, {
          actorId: actor.id,
          action: "maintenance.preventive.archived",
          entityType: "preventive-plan",
          entityId: id,
          requestId: request.requestId ?? randomUUID(),
          details: { assetId: plan.assetId },
        });
      }
      return view(
        await tx.preventivePlan.findUniqueOrThrow({
          where: { id },
          select: planView,
        }),
      );
    });
  }

  private async actor(
    tx: Prisma.TransactionClient,
    request: AuthRequest,
    write = false,
  ) {
    const actor = await checkActor(tx, request);
    if (
      !actor.roles.includes("IT_HEAD") &&
      (write || !actor.roles.includes("EXECUTIVE"))
    )
      throw new ForbiddenException();
    return actor;
  }

  private async lockPlan(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM preventive_plans WHERE id = ${id}::uuid FOR UPDATE`;
    const plan = await tx.preventivePlan.findUnique({ where: { id } });
    if (!plan) throw new NotFoundException();
    return plan;
  }

  private async serviceableAsset(tx: Prisma.TransactionClient, id: string) {
    const asset = await tx.asset.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!asset) throw new NotFoundException();
    if (!maintainableStatuses.includes(asset.status))
      throw new ConflictException(
        "This equipment is unavailable for preventive service",
      );
  }
}
