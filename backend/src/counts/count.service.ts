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
import { AccountView, AuthRequest, isBlindCounter } from "../auth/access";
import { tokenHash } from "../auth/tokens";
import { lockCatalog } from "../catalog/catalog-access";
import {
  addDays,
  dateOnly,
  daysUntil,
  officeToday,
} from "../deadlines/calendar";
import { DatabaseService } from "../database/database.service";
import { InventoryCount, Prisma } from "../generated/prisma/client";
import { MaintenanceService } from "../maintenance/maintenance.service";
import { StockLedgerService } from "../stock/stock-ledger.service";
import { getScale } from "../stock/stock-rules";
import {
  CountDecision,
  OpenCount,
  RecordObservation,
  ScheduleCount,
} from "./dto";
import { countFindings, stockKey } from "./count-review";
import {
  captureCountSnapshot,
  countScope,
  CountSnapshot,
  snapshotHash,
} from "./count-snapshot";

type Tx = Prisma.TransactionClient;
const cards = {
  id: true,
  counterId: true,
  state: true,
  locationCode: true,
  categoryCode: true,
  spotCheck: true,
  locationCodes: true,
  createdAt: true,
  submittedAt: true,
  reviewedAt: true,
  reviewNote: true,
  previousId: true,
  scheduleId: true,
  scheduledFor: true,
  counter: { select: { displayName: true, employeeRef: true } },
} satisfies Prisma.InventoryCountSelect;

function reviewer(actor: AccountView, request: AuthRequest) {
  return (
    !request.blindCounting &&
    actor.roles.some((role) => ["IT_HEAD", "EXECUTIVE"].includes(role))
  );
}

@Injectable()
export class CountService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
    private readonly ledger: StockLedgerService,
    private readonly maintenance: MaintenanceService,
  ) {}

  private mutate<T>(
    request: AuthRequest,
    apply: (tx: Tx, actor: AccountView) => Promise<T>,
  ) {
    return this.db.$transaction(
      async (tx) => {
        await lockCatalog(tx);
        const actor = await checkActor(tx, request);
        request.blindCounting = await isBlindCounter(tx, actor.id);
        return apply(tx, actor);
      },
      { timeout: 30_000 },
    );
  }

  async list(after: string | undefined, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const canOpen = reviewer(actor, request);
      if (!canOpen && !actor.roles.includes("STORE_ADMIN"))
        throw new ForbiddenException();
      const rows = await tx.inventoryCount.findMany({
        where: {
          id: after ? { gt: after } : undefined,
          counterId: canOpen ? undefined : actor.id,
        },
        orderBy: { id: "asc" },
        take: 51,
        select: cards,
      });
      return {
        items: rows.slice(0, 50).map((row) => ({
          ...row,
          own: row.counterId === actor.id,
        })),
        nextCursor: rows.length > 50 ? rows[49].id : null,
        canOpen,
      };
    });
  }

  async detail(id: string, request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        const count = await tx.inventoryCount.findUnique({
          where: { id },
          select: cards,
        });
        const canReview = reviewer(actor, request);
        if (!count || (count.counterId !== actor.id && !canReview))
          throw new NotFoundException();
        if (count.state === "OPEN" && count.counterId !== actor.id)
          return { ...count, own: false, canCancel: canReview };
        const observations = await tx.countObservation.findMany({
          where: { countId: id },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        });
        if (
          !canReview ||
          count.counterId === actor.id ||
          count.state === "CANCELLED"
        ) {
          return {
            ...count,
            own: count.counterId === actor.id,
            observations: observations.map(
              ({ id, kind, code, locationCode, quantity, createdAt }) => ({
                id,
                kind,
                code,
                locationCode,
                quantity,
                createdAt,
              }),
            ),
          };
        }
        const record = await this.get(tx, id);
        return {
          ...count,
          own: false,
          observations,
          findings: countFindings(
            record.snapshot as unknown as CountSnapshot,
            observations,
          ),
          posted: record.posted,
          canApprove:
            count.state === "SUBMITTED" && actor.roles.includes("EXECUTIVE"),
          canRecount: count.state === "SUBMITTED",
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  open(input: OpenCount, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      if (!reviewer(actor, request)) throw new ForbiddenException();
      return this.create(tx, input, actor, request);
    });
  }

  async schedules(after: string | undefined, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const canManage = reviewer(actor, request);
      if (!canManage && !actor.roles.includes("STORE_ADMIN"))
        throw new ForbiddenException();
      const items = await tx.inventoryCountSchedule.findMany({
        where: { active: true, counterId: canManage ? undefined : actor.id },
        orderBy: [{ nextDueOn: "asc" }, { id: "asc" }],
        take: 51,
        ...(after ? { cursor: { id: after }, skip: 1 } : {}),
        select: {
          id: true,
          counterId: true,
          locationCode: true,
          categoryCode: true,
          spotCheck: true,
          nextDueOn: true,
          intervalDays: true,
          active: true,
          counter: { select: { displayName: true, employeeRef: true } },
        },
      });
      return {
        items: items.slice(0, 50),
        nextCursor: items.length > 50 ? items[49].id : null,
        today: officeToday().toISOString().slice(0, 10),
        canManage,
      };
    });
  }

  schedule(input: ScheduleCount, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      if (!reviewer(actor, request)) throw new ForbiddenException();
      if (input.spotCheck && !input.categoryCode)
        throw new BadRequestException();
      const nextDueOn = dateOnly(input.dueOn);
      const id = input.requestKey.toLowerCase();
      const definitionHash = tokenHash(
        JSON.stringify([
          actor.id,
          input.counterRef,
          input.locationCode,
          input.categoryCode ?? null,
          input.spotCheck,
          input.dueOn,
          input.intervalDays ?? null,
        ]),
      );
      const existing = await tx.inventoryCountSchedule.findUnique({
        where: { id },
      });
      if (existing) {
        const { definitionHash: previousHash, ...view } = existing;
        if (previousHash !== definitionHash) throw new ConflictException();
        return view;
      }
      const counter = await this.eligibleCounter(
        tx,
        input.counterRef,
        actor.id,
      );
      // Check the scope now; defer the actual count snapshot until the occurrence starts.
      await countScope(tx, input.locationCode, input.categoryCode ?? null);
      const row = await tx.inventoryCountSchedule.create({
        omit: { definitionHash: true },
        data: {
          id,
          definitionHash,
          counterId: counter.id,
          locationCode: input.locationCode,
          categoryCode: input.categoryCode,
          spotCheck: input.spotCheck,
          nextDueOn,
          intervalDays: input.intervalDays,
        },
      });
      await this.scheduleAudit(tx, request, actor.id, row.id, "created", {
        dueOn: input.dueOn,
        intervalDays: input.intervalDays ?? null,
        locationCode: input.locationCode,
      });
      return row;
    });
  }

  startScheduled(id: string, dueOn: string, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      if (!reviewer(actor, request)) throw new ForbiddenException();
      const row = await this.lockSchedule(tx, id);
      const scheduledFor = dateOnly(dueOn);
      const previous = await tx.inventoryCount.findUnique({
        where: { scheduleId_scheduledFor: { scheduleId: id, scheduledFor } },
        select: cards,
      });
      if (previous) return previous;
      const today = officeToday();
      if (
        !row.active ||
        row.nextDueOn.getTime() !== scheduledFor.getTime() ||
        scheduledFor > today
      )
        throw new ConflictException();
      if (!row.counter.employeeRef) throw new ConflictException();
      const count = await this.create(
        tx,
        {
          counterRef: row.counter.employeeRef,
          locationCode: row.locationCode,
          categoryCode: row.categoryCode ?? undefined,
          spotCheck: row.spotCheck,
        },
        actor,
        request,
        undefined,
        { scheduleId: id, scheduledFor },
      );
      const interval = row.intervalDays;
      await tx.inventoryCountSchedule.update({
        where: { id },
        data: interval
          ? {
              nextDueOn: addDays(
                scheduledFor,
                interval *
                  (Math.floor(daysUntil(today, scheduledFor) / interval) + 1),
              ),
            }
          : { active: false },
      });
      await this.scheduleAudit(tx, request, actor.id, id, "started", {
        countId: count.id,
        dueOn,
      });
      return count;
    });
  }

  cancelSchedule(id: string, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      if (!reviewer(actor, request)) throw new ForbiddenException();
      const schedule = await this.lockSchedule(tx, id);
      if (!schedule.active) return;
      await tx.inventoryCountSchedule.update({
        where: { id },
        data: { active: false },
      });
      await this.scheduleAudit(tx, request, actor.id, id, "cancelled");
    });
  }

  private async scheduleAudit(
    tx: Tx,
    request: AuthRequest,
    actorId: string,
    id: string,
    action: string,
    details?: Prisma.InputJsonObject,
  ) {
    await this.audit.append(tx, {
      actorId,
      action: "count_schedule." + action,
      entityType: "inventory-count-schedule",
      entityId: id,
      requestId: request.requestId ?? randomUUID(),
      details,
    });
  }

  private async lockSchedule(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM "inventory_count_schedules" WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.inventoryCountSchedule.findUnique({
      where: { id },
      include: { counter: { select: { employeeRef: true } } },
    });
    if (!row) throw new NotFoundException();
    return row;
  }

  private async eligibleCounter(tx: Tx, counterRef: string, actorId: string) {
    const counter = await tx.account.findFirst({
      where: {
        employeeRef: counterRef,
        enabled: true,
        employmentStatus: "ACTIVE",
        roles: { has: "STORE_ADMIN" },
        employee: { active: true },
      },
      select: { id: true, roles: true },
    });
    if (!counter) throw new NotFoundException();
    if (counter.id === actorId || counter.roles.includes("SUPER_ADMIN"))
      throw new ForbiddenException();
    return counter;
  }

  private async create(
    tx: Tx,
    input: OpenCount,
    actor: AccountView,
    request: AuthRequest,
    previousId?: string,
    occurrence?: { scheduleId: string; scheduledFor: Date },
  ) {
    if (input.spotCheck && !input.categoryCode) throw new BadRequestException();
    const counter = await this.eligibleCounter(tx, input.counterRef, actor.id);
    if (
      await tx.inventoryCount.findFirst({
        where: { counterId: counter.id, state: "OPEN" },
        select: { id: true },
      })
    )
      throw new ConflictException();
    const snapshot = await captureCountSnapshot(
      tx,
      input.locationCode,
      input.categoryCode ?? null,
    );
    const saved = await tx.inventoryCount.create({
      data: {
        counterId: counter.id,
        proposedBy: actor.id,
        locationCode: input.locationCode,
        categoryCode: input.categoryCode,
        spotCheck: input.spotCheck,
        locationCodes: snapshot.locations,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        fingerprint: snapshotHash(snapshot),
        previousId,
        ...occurrence,
      },
      select: cards,
    });
    await this.log(tx, request, actor.id, "opened", saved.id, {
      previousId: previousId ?? null,
      locationCode: input.locationCode,
    });
    return saved;
  }

  record(id: string, input: RecordObservation, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      const count = await this.counter(tx, id, actor);
      if (!count.locationCodes.includes(input.locationCode))
        throw new BadRequestException();
      const code = input.code.toUpperCase();
      let key: string;
      let observedCode = code;
      if (input.kind === "STOCK") {
        observedCode = code.startsWith("I:") ? code.slice(2) : code;
        if (
          !/^[A-Z0-9][A-Z0-9_-]{0,31}$/.test(observedCode) ||
          typeof input.quantity !== "string"
        )
          throw new BadRequestException();
        key = stockKey(observedCode, input.locationCode);
      } else {
        if (
          input.quantity != null ||
          code.startsWith("I:") ||
          code.startsWith("L:")
        )
          throw new BadRequestException();
        const chunks = code.startsWith("A:")
          ? code.slice(2).match(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/)
          : null;
        const resolved = await tx.asset.findFirst({
          where: chunks
            ? { id: chunks.slice(1).join("-").toLowerCase() }
            : { tag: code },
          select: { id: true },
        });
        key = `A:${resolved?.id ?? code}`;
      }
      if (
        await tx.countObservation.findUnique({
          where: { countId_key: { countId: id, key } },
          select: { id: true },
        })
      ) {
        throw new ConflictException();
      }
      if ((await tx.countObservation.count({ where: { countId: id } })) >= 600)
        throw new ConflictException();
      const row = await tx.countObservation.create({
        data: {
          countId: id,
          kind: input.kind,
          code: observedCode,
          locationCode: input.locationCode,
          key,
          quantity: input.quantity,
        },
        select: {
          id: true,
          kind: true,
          code: true,
          locationCode: true,
          quantity: true,
          createdAt: true,
        },
      });
      await this.log(tx, request, actor.id, "observation_recorded", id, {
        observationId: row.id,
      });
      return row;
    });
  }

  remove(id: string, observationId: string, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      await this.counter(tx, id, actor);
      const removed = await tx.countObservation.deleteMany({
        where: { countId: id, id: observationId },
      });
      if (!removed.count) throw new NotFoundException();
      await this.log(tx, request, actor.id, "observation_withdrawn", id, {
        observationId,
      });
      return { id: observationId };
    });
  }

  submit(id: string, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      await this.counter(tx, id, actor);
      const result = await tx.inventoryCount.update({
        where: { id },
        data: { state: "SUBMITTED", submittedAt: new Date() },
        select: cards,
      });
      await this.log(tx, request, actor.id, "submitted", id);
      return result;
    });
  }

  review(id: string, input: CountDecision, request: AuthRequest) {
    return this.mutate(request, async (tx, actor) => {
      if (
        !reviewer(actor, request) ||
        (input.action === "approve" && !actor.roles.includes("EXECUTIVE"))
      )
        throw new ForbiddenException();
      const record = await this.get(tx, id);
      if (record.counterId === actor.id) throw new ForbiddenException();
      const note = input.reason.trim();
      if (
        input.action === "approve" &&
        record.state === "APPROVED" &&
        record.reviewedBy === actor.id &&
        record.reviewNote === note
      ) {
        return { id, state: record.state, posted: record.posted };
      }
      if (
        record.state !== "SUBMITTED" &&
        !(record.state === "OPEN" && input.action === "cancel")
      )
        throw new ConflictException();
      const data = {
        reviewedAt: new Date(),
        reviewedBy: actor.id,
        reviewNote: note,
      };
      if (input.action === "recount") {
        if (!input.counterRef) throw new BadRequestException();
        await tx.inventoryCount.update({
          where: { id },
          data: { ...data, state: "RECOUNTED" },
        });
        const next = await this.create(
          tx,
          {
            counterRef: input.counterRef,
            locationCode: record.locationCode,
            categoryCode: record.categoryCode ?? undefined,
            spotCheck: record.spotCheck,
          },
          actor,
          request,
          id,
        );
        await this.log(tx, request, actor.id, "recounted", id, {
          nextId: next.id,
          reason: note,
        });
        return next;
      }
      if (input.counterRef) throw new BadRequestException();
      if (input.action === "cancel") {
        const cancelled = await tx.inventoryCount.update({
          where: { id },
          data: { ...data, state: "CANCELLED" },
          select: cards,
        });
        await this.log(tx, request, actor.id, "cancelled", id, {
          reason: note,
        });
        return cancelled;
      }
      const posted = await this.apply(tx, record, actor, request, note);
      const approved = await tx.inventoryCount.update({
        where: { id },
        data: { ...data, state: "APPROVED", posted },
        select: { id: true, state: true, posted: true },
      });
      await this.log(tx, request, actor.id, "approved", id, {
        reason: note,
        ...posted,
      });
      return approved;
    });
  }

  private async apply(
    tx: Tx,
    record: InventoryCount,
    actor: AccountView,
    request: AuthRequest,
    note: string,
  ) {
    const fresh = await captureCountSnapshot(
      tx,
      record.locationCode,
      record.categoryCode,
    );
    if (snapshotHash(fresh) !== record.fingerprint)
      throw new ConflictException();
    const observed = await tx.countObservation.findMany({
      where: { countId: record.id },
      orderBy: { id: "asc" },
    });
    const findings = countFindings(fresh, observed);
    const movementIds: string[] = [];
    const incidentIds: string[] = [];
    const followUp =
      findings.unexpected.length +
      findings.assets.filter(
        (row) =>
          row.result === "WRONG_LOCATION" ||
          (row.result === "MISSING" && row.status === "UNDER_MAINTENANCE"),
      ).length;
    for (const row of findings.stock) {
      const difference = new Prisma.Decimal(row.variance);
      if (difference.isZero()) continue;
      const scale = await getScale(tx, row.itemCode);
      if (difference.decimalPlaces() > scale) throw new ConflictException();
      const posted = await this.ledger.postBaseUnits(
        tx,
        actor,
        request.requestId ?? randomUUID(),
        row.itemCode,
        row.locationCode,
        difference.abs(),
        difference.isPositive() ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
        `Count ${record.id}`,
        note,
      );
      movementIds.push(posted.id);
    }
    for (const asset of findings.assets) {
      if (asset.result !== "MISSING" || asset.status === "UNDER_MAINTENANCE")
        continue;
      const result = await this.maintenance.reportWithinTransaction(
        tx,
        asset,
        {
          assetId: asset.id,
          kind: "MISSING",
          description: note,
        },
        actor,
        request,
      );
      incidentIds.push(result.id);
    }
    return { movementIds, incidentIds, followUp };
  }

  private async get(tx: Tx, id: string) {
    const row = await tx.inventoryCount.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    return row;
  }

  private async counter(tx: Tx, id: string, actor: AccountView) {
    const record = await this.get(tx, id);
    if (record.counterId !== actor.id || !actor.roles.includes("STORE_ADMIN"))
      throw new NotFoundException();
    if (record.state !== "OPEN") throw new ConflictException();
    return record;
  }

  private log(
    tx: Tx,
    request: AuthRequest,
    actorId: string,
    action: string,
    id: string,
    details?: Prisma.InputJsonObject,
  ) {
    return this.audit.append(tx, {
      actorId,
      action: `inventory.count_${action}`,
      entityType: "inventory-count",
      entityId: id,
      requestId: request.requestId ?? randomUUID(),
      details,
    });
  }
}
