import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { checkActor } from "../assets/asset-access";
import { eligibleEmployee } from "../assets/asset-read.service";
import { AuditService } from "../audit/audit.service";
import { AccountView, AuthRequest } from "../auth/access";
import { lockCatalog } from "../catalog/catalog-access";
import { DatabaseService } from "../database/database.service";
import { Prisma } from "../generated/prisma/client";
import { supportedCurrencies } from "../finance/finance-rules";
import { officeToday } from "../deadlines/calendar";
import { CreateLicense, GrantInput, RenewalInput } from "./dto";

type Tx = Prisma.TransactionClient;

const grantView = {
  id: true,
  employeeRef: true,
  teamCode: true,
  grantedAt: true,
  revokedAt: true,
  revokeReason: true,
  employee: { select: { displayName: true } },
  team: { select: { name: true } },
} satisfies Prisma.LicenseGrantSelect;

const licenseView = {
  id: true,
  itemCode: true,
  vendorCode: true,
  reference: true,
  kind: true,
  quantity: true,
  cycle: true,
  cost: true,
  currency: true,
  renewsOn: true,
  item: { select: { name: true } },
  vendor: { select: { name: true } },
  owner: { select: { displayName: true, employeeRef: true } },
  _count: { select: { grants: { where: { revokedAt: null } } } },
} satisfies Prisma.SoftwareLicenseSelect;

function reader(actor: AccountView) {
  if (
    !actor.roles.some((role) =>
      ["IT_HEAD", "EXECUTIVE", "SUPER_ADMIN"].includes(role),
    )
  )
    throw new ForbiddenException();
  return actor.roles.includes("IT_HEAD");
}

@Injectable()
export class LicenseService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private write<T>(
    request: AuthRequest,
    operation: (tx: Tx, actor: AccountView) => Promise<T>,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockCatalog(tx);
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes("IT_HEAD")) throw new ForbiddenException();
      return operation(tx, actor);
    });
  }

  async list(after: string | undefined, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const canWrite = reader(await checkActor(tx, request));
      const rows = await tx.softwareLicense.findMany({
        where: { id: after ? { gt: after } : undefined },
        orderBy: { id: "asc" },
        take: 51,
        select: licenseView,
      });
      const today = officeToday();
      const items = rows.slice(0, 50).map(({ _count, ...row }) => {
        const days = Math.round(
          (row.renewsOn.getTime() - today.getTime()) / 86_400_000,
        );
        const renewal =
          days < 0
            ? "OVERDUE"
            : days <= 7
              ? "DUE_7"
              : days <= 30
                ? "DUE_30"
                : days <= 60
                  ? "DUE_60"
                  : "CURRENT";
        return { ...row, allocated: _count.grants, days, renewal };
      });
      return {
        items,
        nextCursor: rows.length > 50 ? items[49].id : null,
        canWrite,
      };
    });
  }

  async grants(id: string, after: string | undefined, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      reader(await checkActor(tx, request));
      await this.license(tx, id);
      const rows = await tx.licenseGrant.findMany({
        where: { licenseId: id, id: after ? { gt: after } : undefined },
        orderBy: { id: "asc" },
        take: 51,
        select: grantView,
      });
      return {
        items: rows.slice(0, 50),
        nextCursor: rows.length > 50 ? rows[49].id : null,
      };
    });
  }

  create(input: CreateLicense, request: AuthRequest) {
    return this.write(request, async (tx, actor) => {
      const item = await tx.itemDefinition.findFirst({
        where: {
          code: input.itemCode,
          active: true,
          category: { kind: "LICENSE", active: true, group: { active: true } },
        },
        select: { code: true },
      });
      const vendor = await tx.vendor.findFirst({
        where: { code: input.vendorCode, active: true },
        select: { code: true },
      });
      if (!item || !vendor) throw new ConflictException();
      const reference = input.reference.trim().toUpperCase();
      if (
        await tx.softwareLicense.findUnique({
          where: {
            vendorCode_reference: { vendorCode: vendor.code, reference },
          },
          select: { id: true },
        })
      )
        throw new ConflictException();
      const row = await tx.softwareLicense.create({
        data: {
          ...(await this.terms(tx, input)),
          reference,
          itemCode: item.code,
          vendorCode: vendor.code,
          kind: input.kind,
        },
        select: licenseView,
      });
      await this.log(tx, request, actor.id, "registered", row.id, {
        kind: row.kind,
        quantity: row.quantity,
      });
      return row;
    });
  }

  renew(id: string, input: RenewalInput, request: AuthRequest) {
    return this.write(request, async (tx, actor) => {
      const before = await this.license(tx, id);
      const data = await this.terms(tx, input);
      const allocated = await tx.licenseGrant.count({
        where: { licenseId: id, revokedAt: null },
      });
      if (allocated > data.quantity || data.renewsOn <= before.renewsOn)
        throw new ConflictException();
      const row = await tx.softwareLicense.update({
        where: { id },
        data,
        select: licenseView,
      });
      const terms = (value: {
        quantity: number;
        cost: Prisma.Decimal;
        currency: string;
        renewsOn: Date;
        cycle: string;
      }) => ({
        quantity: value.quantity,
        cost: value.cost.toString(),
        currency: value.currency,
        renewsOn: value.renewsOn.toISOString().slice(0, 10),
        cycle: value.cycle,
      });
      await this.log(tx, request, actor.id, "renewed", id, {
        before: terms(before),
        after: terms(data),
      });
      return row;
    });
  }

  grant(id: string, input: GrantInput, request: AuthRequest) {
    return this.write(request, async (tx, actor) => {
      const license = await this.license(tx, id);
      if (license.renewsOn < officeToday()) throw new ConflictException();
      const isTeam = license.kind === "PER_TEAM";
      if (
        isTeam
          ? !input.teamCode || input.employeeRef
          : !input.employeeRef || input.teamCode
      )
        throw new BadRequestException();
      const employeeRef = isTeam ? null : input.employeeRef!;
      const teamCode = isTeam ? input.teamCode! : null;
      if (
        employeeRef &&
        !(await tx.employee.findFirst({
          where: { employeeRef, ...eligibleEmployee },
          select: { employeeRef: true },
        }))
      )
        throw new ConflictException();
      if (
        teamCode &&
        !(await tx.orgUnit.findFirst({
          where: {
            code: teamCode,
            kind: "TEAM",
            active: true,
            parent: { active: true },
          },
          select: { code: true },
        }))
      )
        throw new ConflictException();
      const active = { licenseId: id, revokedAt: null };
      if (
        (await tx.licenseGrant.count({ where: active })) >= license.quantity ||
        (await tx.licenseGrant.findFirst({
          where: { ...active, employeeRef, teamCode },
          select: { id: true },
        }))
      )
        throw new ConflictException();
      const grant = await tx.licenseGrant.create({
        data: { licenseId: id, employeeRef, teamCode, grantedBy: actor.id },
        select: grantView,
      });
      if (teamCode) {
        const cases = await tx.clearanceCase.findMany({
          where: { closedAt: null, employee: { orgUnitCode: teamCode } },
          select: { id: true },
        });
        if (cases.length)
          await tx.licenseExitTask.createMany({
            data: cases.map(({ id: caseId }) => ({
              caseId,
              grantId: grant.id,
            })),
          });
      }
      await this.log(tx, request, actor.id, "granted", id, {
        grantId: grant.id,
      });
      return grant;
    });
  }

  revoke(id: string, grantId: string, reason: string, request: AuthRequest) {
    return this.write(request, async (tx, actor) => {
      const grant = await tx.licenseGrant.findFirst({
        where: { id: grantId, licenseId: id },
        select: { revokedAt: true },
      });
      if (!grant) throw new NotFoundException();
      if (grant.revokedAt) throw new ConflictException();
      return this.closeGrant(tx, grantId, id, reason, actor, request);
    });
  }

  async tasks(after: string | undefined, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes("IT_HEAD")) throw new ForbiddenException();
      const rows = await tx.licenseExitTask.findMany({
        where: { clearedAt: null, id: after ? { gt: after } : undefined },
        orderBy: { id: "asc" },
        take: 51,
        select: {
          id: true,
          clearance: { select: { employeeRef: true } },
          grant: {
            select: {
              teamCode: true,
              license: {
                select: { id: true, item: { select: { name: true } } },
              },
            },
          },
        },
      });
      return {
        items: rows.slice(0, 50),
        nextCursor: rows.length > 50 ? rows[49].id : null,
      };
    });
  }

  clearTask(id: string, reason: string, request: AuthRequest) {
    return this.write(request, async (tx, actor) => {
      const task = await tx.licenseExitTask.findUnique({
        where: { id },
        include: { grant: true },
      });
      if (!task) throw new NotFoundException();
      if (task.clearedAt) throw new ConflictException();
      if (!task.grant.teamCode && !task.grant.revokedAt) {
        await this.closeGrant(
          tx,
          task.grantId,
          task.grant.licenseId,
          reason,
          actor,
          request,
        );
      } else {
        await tx.licenseExitTask.update({
          where: { id },
          data: { clearedAt: new Date(), clearedBy: actor.id },
        });
      }
      await this.log(
        tx,
        request,
        actor.id,
        "exit_access_cleared",
        task.grant.licenseId,
        { taskId: id, reason },
      );
      return { id };
    });
  }

  private async closeGrant(
    tx: Tx,
    grantId: string,
    licenseId: string,
    reason: string,
    actor: AccountView,
    request: AuthRequest,
  ) {
    const at = new Date();
    const row = await tx.licenseGrant.update({
      where: { id: grantId },
      data: { revokedAt: at, revokedBy: actor.id, revokeReason: reason },
      select: grantView,
    });
    await tx.licenseExitTask.updateMany({
      where: { grantId, clearedAt: null },
      data: { clearedAt: at, clearedBy: actor.id },
    });
    await this.log(tx, request, actor.id, "revoked", licenseId, {
      grantId,
      reason,
    });
    return row;
  }

  private async terms(tx: Tx, input: RenewalInput) {
    const renewsOn = new Date(input.renewsOn + "T00:00:00.000Z");
    if (
      !Number.isFinite(renewsOn.getTime()) ||
      renewsOn.toISOString().slice(0, 10) !== input.renewsOn ||
      !supportedCurrencies.some((currency) => currency === input.currency)
    )
      throw new BadRequestException();
    const owner = await tx.account.findFirst({
      where: {
        employeeRef: input.ownerRef,
        enabled: true,
        employmentStatus: "ACTIVE",
        roles: { has: "IT_HEAD" },
        employee: { active: true },
      },
      select: { id: true },
    });
    if (!owner) throw new ConflictException();
    return {
      quantity: input.quantity,
      cycle: input.cycle,
      cost: new Prisma.Decimal(input.cost),
      currency: input.currency,
      renewsOn,
      ownerId: owner.id,
    };
  }

  private async license(tx: Tx, id: string) {
    const row = await tx.softwareLicense.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    return row;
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
      action: `license.${action}`,
      entityType: "software-license",
      entityId: id,
      requestId: request.requestId ?? randomUUID(),
      details,
    });
  }
}
