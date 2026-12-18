import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AuthRequest } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { EmploymentStatus, Prisma } from "../generated/prisma/client";
import { authorizeCatalogWrite, bumpDirectory } from "./catalog-access";
import { activeFilter, page } from "./catalog.service";
import {
  CatalogQuery,
  EmployeeInput,
  EmployeeUpdate,
  referencePattern,
} from "./dto";

export type EmployeeNode = {
  employeeRef: string;
  managerRef: string | null;
  active: boolean;
};

export function hasManagerCycle(
  reference: string,
  records: ReadonlyMap<string, EmployeeNode>,
): boolean {
  const seen = new Set<string>();
  let cursor: string | null = reference;
  while (cursor !== null) {
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    cursor = records.get(cursor)?.managerRef ?? null;
  }
  return false;
}

export async function loadManagementGraph(
  tx: Prisma.TransactionClient,
): Promise<Map<string, EmployeeNode>> {
  const rows = await tx.employee.findMany({
    select: { employeeRef: true, managerRef: true, active: true },
  });
  return new Map(rows.map((row) => [row.employeeRef, row]));
}

export async function assertReferenceAvailable(
  tx: Prisma.TransactionClient,
  employeeRef: string,
): Promise<void> {
  const conflict = await tx.employee.findFirst({
    where: {
      AND: [
        { employeeRef: { equals: employeeRef, mode: "insensitive" } },
        { employeeRef: { not: employeeRef } },
      ],
    },
    select: { employeeRef: true },
  });
  if (conflict) throw new ConflictException();
}

@Injectable()
export class EmployeeService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(query: CatalogQuery) {
    const search = query.search?.trim();
    const rows = await this.database.employee.findMany({
      take: 51,
      orderBy: { employeeRef: "asc" },
      where: {
        active: activeFilter(query.activity),
        employeeRef: query.after ? { gt: query.after } : undefined,
        OR: search
          ? [
              { displayName: { contains: search, mode: "insensitive" } },
              { employeeRef: { contains: search, mode: "insensitive" } },
            ]
          : undefined,
      },
    });
    return page(rows, (row) => row.employeeRef);
  }

  async create(input: EmployeeInput, request: AuthRequest) {
    return this.database.$transaction(async (tx) => {
      const actor = await authorizeCatalogWrite(tx, request.sessionHash);
      const { employeeRef, orgUnitCode, managerRef } = input;
      await assertReferenceAvailable(tx, employeeRef);
      if (await tx.employee.findUnique({ where: { employeeRef } }))
        throw new ConflictException();
      await this.ensureLinks(tx, {
        employeeRef,
        orgUnitCode,
        managerRef,
        active: true,
      });
      const row = await tx.employee.create({
        data: {
          employeeRef,
          orgUnitCode,
          managerRef,
          displayName: input.displayName.trim(),
        },
      });
      await bumpDirectory(tx);
      await this.audit.append(tx, {
        action: "employee.created",
        actorId: actor.id,
        entityType: "employee",
        entityId: employeeRef,
        requestId: request.requestId!,
      });
      return row;
    });
  }

  async update(
    employeeRef: string,
    input: EmployeeUpdate,
    request: AuthRequest,
  ) {
    if (
      !referencePattern.test(employeeRef) ||
      Object.values(input).every((part) => part === undefined)
    ) {
      throw new BadRequestException();
    }
    return this.database.$transaction(async (tx) => {
      const actor = await authorizeCatalogWrite(tx, request.sessionHash);
      const where = { employeeRef };
      const current = await tx.employee.findUnique({
        where,
        include: {
          account: { select: { enabled: true, employmentStatus: true } },
        },
      });
      if (!current) throw new NotFoundException();
      const active = input.active ?? current.active;
      if (current.active && !active) {
        if (
          current.account?.enabled &&
          current.account.employmentStatus === EmploymentStatus.ACTIVE
        ) {
          throw new ConflictException();
        }
        const report = await tx.employee.findFirst({
          where: { managerRef: employeeRef, active: true },
          select: { employeeRef: true },
        });
        if (report) throw new ConflictException();
      }
      if (
        !active &&
        ((input.orgUnitCode != null &&
          input.orgUnitCode !== current.orgUnitCode) ||
          (input.managerRef != null && input.managerRef !== current.managerRef))
      ) {
        throw new ConflictException();
      }
      const orgUnitCode =
        input.orgUnitCode === undefined
          ? current.orgUnitCode
          : input.orgUnitCode;
      const managerRef =
        input.managerRef === undefined ? current.managerRef : input.managerRef;
      await this.ensureLinks(tx, {
        employeeRef,
        orgUnitCode,
        managerRef,
        active,
      });
      const updated = await tx.employee.update({
        where,
        data: {
          displayName: input.displayName?.trim(),
          orgUnitCode,
          managerRef,
          active,
        },
      });
      await bumpDirectory(tx);
      await this.audit.append(tx, {
        action: "employee.updated",
        actorId: actor.id,
        entityType: "employee",
        entityId: employeeRef,
        requestId: request.requestId!,
        details: {
          active,
          changedOrganization: orgUnitCode !== current.orgUnitCode,
          changedManager: managerRef !== current.managerRef,
        },
      });
      return updated;
    });
  }

  private async ensureLinks(
    tx: Prisma.TransactionClient,
    input: Pick<EmployeeInput, "employeeRef" | "orgUnitCode" | "managerRef"> & {
      active: boolean;
    },
  ) {
    if (input.active && input.orgUnitCode) {
      const unit = await tx.orgUnit.findUnique({
        where: { code: input.orgUnitCode },
      });
      if (!unit?.active) throw new ConflictException();
    }
    if (input.managerRef) {
      if (input.managerRef === input.employeeRef) throw new ConflictException();
      const graph = await loadManagementGraph(tx);
      const manager = graph.get(input.managerRef);
      if (!manager || (input.active && !manager.active))
        throw new ConflictException();
      graph.set(input.employeeRef, {
        employeeRef: input.employeeRef,
        managerRef: input.managerRef,
        active: input.active,
      });
      if (hasManagerCycle(input.employeeRef, graph))
        throw new ConflictException();
    }
  }
}
