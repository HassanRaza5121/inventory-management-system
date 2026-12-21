import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { checkActor } from "../assets/asset-access";
import { openCustody, ownHandover } from "../assets/asset-read.service";
import { AuthRequest } from "../auth/access";
import { lockCatalog } from "../catalog/catalog-access";
import { dateOnly, DueDateInput } from "../deadlines/calendar";
import { DatabaseService } from "../database/database.service";
import { AppRole, EmploymentStatus, Prisma } from "../generated/prisma/client";
import { captureLicenseTasks } from "../licenses/license-rules";
import { ClearanceQuery, CoverageInput, StartClearance } from "./dto";

const caseView = {
  id: true,
  employeeRef: true,
  departmentCode: true,
  startedAt: true,
  dueOn: true,
  accessRequired: true,
  accessClearedAt: true,
  closedAt: true,
  employee: { select: { displayName: true } },
} satisfies Prisma.ClearanceCaseSelect;

@Injectable()
export class ClearanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async scope(tx: Prisma.TransactionClient, accountId: string) {
    const rows = await tx.hrCoverage.findMany({
      where: { accountId, active: true, department: { active: true } },
      select: { departmentCode: true },
    });
    return rows.map(({ departmentCode }) => departmentCode);
  }

  async list(request: AuthRequest, { after, view }: ClearanceQuery) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        const hr = actor.roles.includes(AppRole.HR);
        const it = actor.roles.includes(AppRole.IT_HEAD);
        if (!hr && !it) throw new ForbiddenException();
        const departments = hr ? await this.scope(tx, actor.id) : [];
        const rows = await tx.clearanceCase.findMany({
          where: {
            id: after ? { gt: after } : undefined,
            ...(view === "open" ? { closedAt: null } : {}),
            ...(view === "closed" ? { closedAt: { not: null } } : {}),
            ...(view === "it-pending"
              ? { closedAt: null, accessRequired: true, accessClearedAt: null }
              : {}),
            OR: [
              { departmentCode: { in: departments } },
              ...(it ? [{ accessRequired: true, closedAt: null }] : []),
            ],
          },
          orderBy: { id: "asc" },
          take: 51,
          select: { ...caseView, returnInstructions: true },
        });
        const records = rows.slice(0, 50);
        const covered = records.filter((record) =>
          departments.includes(record.departmentCode),
        );
        const employeeRefs = covered.map((record) => record.employeeRef);
        const assets = employeeRefs.length
          ? await this.outstanding(tx, employeeRefs)
          : [];
        const returns = covered.length
          ? await tx.assetAssignment.findMany({
              where: {
                returnedAt: {
                  gte: new Date(
                    Math.min(
                      ...covered.map((record) => record.startedAt.getTime()),
                    ),
                  ),
                },
                OR: [
                  { employeeRef: { in: employeeRefs } },
                  { delegateRef: { in: employeeRefs } },
                ],
              },
              orderBy: [{ returnedAt: "desc" }, { id: "asc" }],
              select: {
                id: true,
                employeeRef: true,
                delegateRef: true,
                returnedAt: true,
                returnCondition: true,
                returnAccessories: true,
                returnAccessoriesNote: true,
                asset: {
                  select: { tag: true, item: { select: { name: true } } },
                },
              },
            })
          : [];
        const caseIds = records.map(({ id }) => id);
        const taskScope = { caseId: { in: caseIds } };
        const taskCases = new Set(
          (
            await tx.licenseExitTask.groupBy({
              by: ["caseId"],
              where: taskScope,
            })
          ).map(({ caseId }) => caseId),
        );
        const pendingCases = new Set(
          (
            await tx.licenseExitTask.groupBy({
              by: ["caseId"],
              where: { ...taskScope, clearedAt: null },
            })
          ).map(({ caseId }) => caseId),
        );
        const items = records.map(({ returnInstructions, ...record }) => {
          const canConfirm = departments.includes(record.departmentCode);
          return {
            ...record,
            returnInstructions: canConfirm ? returnInstructions : null,
            canConfirm,
            verifiedReturns: canConfirm
              ? returns
                  .filter(
                    (entry) =>
                      (entry.employeeRef === record.employeeRef ||
                        entry.delegateRef === record.employeeRef) &&
                      entry.returnedAt &&
                      entry.returnedAt >= record.startedAt &&
                      (!record.closedAt || entry.returnedAt <= record.closedAt),
                  )
                  .map(
                    ({
                      id,
                      asset,
                      returnedAt,
                      returnCondition,
                      returnAccessories,
                      returnAccessoriesNote,
                    }) => ({
                      id,
                      asset,
                      returnedAt,
                      returnCondition,
                      returnAccessories,
                      returnAccessoriesNote,
                    }),
                  )
              : null,
            licenseClearance: pendingCases.has(record.id)
              ? "PENDING"
              : taskCases.has(record.id)
                ? "CLEARED"
                : "NOT_REQUIRED",
            outstandingAssets: canConfirm
              ? assets
                  .filter(
                    (entry) =>
                      entry.employeeRef === record.employeeRef ||
                      entry.delegateRef === record.employeeRef,
                  )
                  .map(({ id, asset, returnRequestedAt }) => ({
                    id,
                    asset,
                    returnRequestedAt,
                  }))
              : null,
          };
        });
        return { items, nextCursor: rows.length > 50 ? items[49].id : null };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private outstanding(tx: Prisma.TransactionClient, employeeRefs: string[]) {
    return tx.assetAssignment.findMany({
      where: {
        ...openCustody,
        OR: [
          { employeeRef: { in: employeeRefs } },
          { delegateRef: { in: employeeRefs } },
        ],
      },
      orderBy: { asset: { tag: "asc" } },
      select: {
        id: true,
        returnRequestedAt: true,
        employeeRef: true,
        delegateRef: true,
        asset: { select: { tag: true, item: { select: { name: true } } } },
      },
    });
  }

  async setCoverage(input: CoverageInput, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes(AppRole.SUPER_ADMIN))
        throw new ForbiddenException();
      const account = await tx.account.findUnique({
        where: { employeeRef: input.employeeRef },
      });
      const department = await tx.orgUnit.findUnique({
        where: { code: input.departmentCode },
      });
      if (!account || department?.kind !== "DEPARTMENT")
        throw new NotFoundException();
      if (
        input.active &&
        (!department.active ||
          !account.enabled ||
          account.employmentStatus !== "ACTIVE" ||
          !account.roles.includes(AppRole.HR))
      ) {
        throw new ConflictException();
      }
      const key = { accountId: account.id, departmentCode: department.code };
      const coverage = await tx.hrCoverage.upsert({
        where: { accountId_departmentCode: key },
        create: { ...key, active: input.active },
        update: { active: input.active },
      });
      await this.audit.append(tx, {
        actorId: actor.id,
        action: "clearance.coverage_updated",
        entityType: "account",
        entityId: account.id,
        requestId: request.requestId ?? randomUUID(),
        details: { departmentCode: department.code, active: input.active },
      });
      return coverage;
    });
  }

  async start(input: StartClearance, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes(AppRole.HR)) throw new ForbiddenException();
      const employee = await tx.employee.findUnique({
        where: { employeeRef: input.employeeRef },
        select: {
          clearance: { select: { id: true } },
          active: true,
          orgUnit: {
            select: { code: true, kind: true, active: true, parentCode: true },
          },
        },
      });
      const unit = employee?.orgUnit;
      const department =
        unit?.kind === "DEPARTMENT" ? unit.code : unit?.parentCode;
      if (
        !employee ||
        !unit?.active ||
        !department ||
        !(await this.scope(tx, actor.id)).includes(department)
      ) {
        throw new NotFoundException();
      }
      if (
        !employee.active ||
        employee.clearance ||
        actor.employeeRef === input.employeeRef
      )
        throw new ConflictException();
      const record = await tx.clearanceCase.create({
        data: {
          employeeRef: input.employeeRef,
          departmentCode: department,
          accessRequired: input.accessRequired,
          returnInstructions: input.returnInstructions?.trim(),
          dueOn: input.dueOn ? dateOnly(input.dueOn) : null,
          startedBy: actor.id,
        },
        select: caseView,
      });
      const licenseClearance = await captureLicenseTasks(
        tx,
        record.id,
        record.employeeRef,
        unit.kind === "TEAM" ? unit.code : undefined,
      );
      await this.updateAccess(tx, record.employeeRef, EmploymentStatus.LEAVING);
      await this.log(tx, request, actor.id, record.id, "clearance.started", {
        dueOn: input.dueOn ?? null,
      });
      return {
        ...record,
        returnInstructions: input.returnInstructions?.trim() ?? null,
        licenseClearance,
      };
    });
  }

  async setDue(id: string, input: DueDateInput, request: AuthRequest) {
    if (input.dueOn === undefined) throw new BadRequestException();
    const dueOn = input.dueOn ? dateOnly(input.dueOn) : null;
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes(AppRole.HR)) throw new ForbiddenException();
      const record = await tx.clearanceCase.findFirst({
        where: { id, departmentCode: { in: await this.scope(tx, actor.id) } },
        select: caseView,
      });
      if (!record) throw new NotFoundException();
      if (record.closedAt) throw new ConflictException();
      if (record.dueOn?.getTime() === dueOn?.getTime()) return record;
      const updated = await tx.clearanceCase.update({
        where: { id },
        data: { dueOn },
        select: caseView,
      });
      await this.log(tx, request, actor.id, id, "clearance.due_updated", {
        previous: record.dueOn?.toISOString().slice(0, 10) ?? null,
        dueOn: input.dueOn ?? null,
      });
      return updated;
    });
  }

  async finish(id: string, step: "access" | "close", request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const actor = await checkActor(tx, request);
      if (
        !actor.roles.includes(step === "access" ? AppRole.IT_HEAD : AppRole.HR)
      ) {
        throw new ForbiddenException();
      }
      const where =
        step === "access"
          ? { id, accessRequired: true }
          : { id, departmentCode: { in: await this.scope(tx, actor.id) } };
      const record = await tx.clearanceCase.findFirst({
        where,
        select: caseView,
      });
      if (!record) throw new NotFoundException();
      if (record.closedAt || (step === "access" && record.accessClearedAt))
        throw new ConflictException();
      if (
        step === "close" &&
        ((record.accessRequired && !record.accessClearedAt) ||
          (await tx.licenseExitTask.findFirst({
            where: { caseId: id, clearedAt: null },
            select: { id: true },
          })) ||
          (await tx.assetAssignment.findFirst({
            where: { ...openCustody, ...ownHandover(record.employeeRef) },
            select: { id: true },
          })))
      )
        throw new ConflictException();

      const at = new Date();
      const updated = await tx.clearanceCase.update({
        where: { id },
        data:
          step === "access"
            ? { accessClearedAt: at, accessClearedBy: actor.id }
            : { closedAt: at, closedBy: actor.id },
        select: caseView,
      });
      if (step === "close")
        await this.updateAccess(tx, record.employeeRef, EmploymentStatus.LEFT);
      await this.log(
        tx,
        request,
        actor.id,
        id,
        step === "access" ? "clearance.access_cleared" : "clearance.closed",
      );
      return updated;
    });
  }

  private async updateAccess(
    tx: Prisma.TransactionClient,
    employeeRef: string,
    employmentStatus: EmploymentStatus,
  ) {
    const account = await tx.account.findUnique({
      where: { employeeRef },
      select: { id: true },
    });
    if (!account) return;
    await tx.account.update({
      where: { id: account.id },
      data: { employmentStatus, enabled: false },
    });
    await tx.appSession.deleteMany({ where: { accountId: account.id } });
  }

  private log(
    tx: Prisma.TransactionClient,
    request: AuthRequest,
    actorId: string,
    id: string,
    action: string,
    details?: Prisma.InputJsonObject,
  ) {
    return this.audit.append(tx, {
      actorId,
      action,
      entityType: "clearance-case",
      details,
      entityId: id,
      requestId: request.requestId ?? randomUUID(),
    });
  }
}
