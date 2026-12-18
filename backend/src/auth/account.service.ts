import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { bumpDirectory, lockCatalog } from "../catalog/catalog-access";
import { assertReferenceAvailable } from "../catalog/employee.service";
import { API_SETTINGS, ApiSettings } from "../config/environment";
import { DatabaseService } from "../database/database.service";
import { AppRole, EmploymentStatus, Prisma } from "../generated/prisma/client";
import { accountView, findSessionAccount } from "./access";
import { ProvisionAccount, UpdateAccess } from "./dto";

@Injectable()
export class AccountService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    @Inject(API_SETTINGS) private readonly settings: ApiSettings,
  ) {}

  async list(after?: string) {
    const limit = 50;
    const accounts = await this.database.account.findMany({
      take: limit + 1,
      orderBy: { id: "asc" },
      select: accountView,
      where: after ? { id: { gt: after } } : undefined,
    });
    const items = accounts.slice(0, limit);
    return {
      items,
      nextCursor: accounts.length > limit ? items[limit - 1].id : null,
    };
  }

  private async authorizeMutation(
    tx: Prisma.TransactionClient,
    sessionHash: string | undefined,
  ) {
    // Serialize privileged access mutations and recheck the actor inside the transaction.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(867431, 1)`;
    if (!sessionHash) throw new UnauthorizedException();
    const actor = await findSessionAccount(tx, sessionHash);
    if (!actor) throw new UnauthorizedException();
    if (!actor.roles.includes(AppRole.SUPER_ADMIN))
      throw new ForbiddenException();
    return actor;
  }

  async create(
    input: ProvisionAccount,
    hash: string | undefined,
    requestId: string,
  ) {
    const tenantId = this.settings.auth.entra?.tenantId;
    if (!tenantId) throw new ServiceUnavailableException();
    try {
      return await this.database.$transaction(async (tx) => {
        const actor = await this.authorizeMutation(tx, hash);
        await lockCatalog(tx);
        await assertReferenceAvailable(tx, input.employeeRef);
        const employee = await tx.employee.findUnique({
          where: { employeeRef: input.employeeRef },
          include: { clearance: { select: { id: true } } },
        });
        if (employee && (!employee.active || employee.clearance))
          throw new ConflictException();
        if (!employee) {
          await tx.employee.create({
            data: {
              employeeRef: input.employeeRef,
              displayName: input.displayName.trim(),
            },
          });
          await bumpDirectory(tx);
        }
        const account = await tx.account.create({
          data: {
            tenantId,
            objectId: input.objectId.toLowerCase(),
            employeeRef: input.employeeRef,
            displayName: input.displayName.trim(),
          },
          select: accountView,
        });
        await this.audit.append(tx, {
          action: "account.provisioned",
          details: { roles: account.roles },
          actorId: actor.id,
          entityType: "account",
          entityId: account.id,
          requestId,
        });
        return account;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException();
      }
      throw error;
    }
  }

  async update(
    id: string,
    input: UpdateAccess,
    hash: string | undefined,
    requestId: string,
  ) {
    if (
      input.enabled === undefined &&
      input.employmentStatus === undefined &&
      input.roles === undefined
    ) {
      throw new BadRequestException();
    }
    return this.database.$transaction(async (tx) => {
      const actor = await this.authorizeMutation(tx, hash);
      if (actor.id === id) throw new ForbiddenException();
      await lockCatalog(tx);
      const existing = await tx.account.findUnique({
        where: { id },
        select: accountView,
      });
      if (!existing) throw new NotFoundException();
      if (!existing.employeeRef) throw new ForbiddenException();
      const clearance = await tx.clearanceCase.findUnique({
        where: { employeeRef: existing.employeeRef },
        select: { id: true },
      });
      if (
        clearance &&
        (input.enabled === true ||
          (input.employmentStatus !== undefined &&
            input.employmentStatus !== existing.employmentStatus))
      ) {
        throw new ConflictException();
      }
      if (
        (input.enabled ?? existing.enabled) &&
        (input.employmentStatus ?? existing.employmentStatus) ===
          EmploymentStatus.ACTIVE
      ) {
        const employee = await tx.employee.findUnique({
          where: { employeeRef: existing.employeeRef },
        });
        if (!employee?.active) throw new ConflictException();
      }
      const updated = await tx.account.update({
        where: { id },
        data: {
          enabled: input.enabled,
          employmentStatus: input.employmentStatus,
          roles: input.roles,
        },
        select: accountView,
      });
      await tx.appSession.deleteMany({ where: { accountId: id } });
      await this.audit.append(tx, {
        action: "account.access_updated",
        details: {
          before: {
            enabled: existing.enabled,
            roles: existing.roles,
            employmentStatus: existing.employmentStatus,
          },
          after: {
            enabled: updated.enabled,
            roles: updated.roles,
            employmentStatus: updated.employmentStatus,
          },
        },
        actorId: actor.id,
        entityType: "account",
        entityId: id,
        requestId,
      });
      return updated;
    });
  }
}
