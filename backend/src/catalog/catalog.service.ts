import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AuthRequest } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import {
  ItemKind,
  LocationKind,
  OrgUnitKind,
  Prisma,
} from "../generated/prisma/client";
import {
  authorizeCatalogWrite,
  bumpDirectory,
  CatalogResource,
  readCatalog,
} from "./catalog-access";
import { CatalogCreate, CatalogQuery, CatalogUpdate, codePattern } from "./dto";

const pageSize = 50;
const byCode = { code: "asc" } as const;
const locParents: Record<LocationKind, readonly LocationKind[]> = {
  BUILDING: [],
  FLOOR: [LocationKind.BUILDING],
  ROOM: [LocationKind.FLOOR],
  AREA: [LocationKind.FLOOR],
  BIN: [LocationKind.ROOM, LocationKind.AREA],
};

export function page<Row>(rows: Row[], getKey: (row: Row) => string) {
  return {
    items: rows.slice(0, pageSize),
    nextCursor: rows.length > pageSize ? getKey(rows[pageSize - 1]) : null,
  };
}

export function activeFilter(
  activity: CatalogQuery["activity"],
): boolean | undefined {
  return activity === "all" ? undefined : activity !== "archived";
}

function requireCode(code: string): string {
  const normalized = code.toUpperCase();
  if (!codePattern.test(normalized)) throw new BadRequestException();
  return normalized;
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(
    resource: CatalogResource,
    query: CatalogQuery,
    request: AuthRequest,
  ) {
    const { showLicenses } = readCatalog(request.sessionAccount, resource);
    const search = query.search?.trim();
    const where = {
      code: query.after ? { gt: requireCode(query.after) } : undefined,
      active: activeFilter(query.activity),
      OR: search
        ? [
            { name: { contains: search, mode: "insensitive" as const } },
            { code: { contains: search.toUpperCase() } },
          ]
        : undefined,
    };
    const options = { where, take: pageSize + 1, orderBy: byCode };
    const license = showLicenses ? undefined : { not: ItemKind.LICENSE };
    const key = (row: { code: string }) => row.code;
    switch (resource) {
      case CatalogResource.Organization:
        return page(await this.database.orgUnit.findMany(options), key);
      case CatalogResource.Locations:
        return page(await this.database.location.findMany(options), key);
      case CatalogResource.Vendors:
        return page(await this.database.vendor.findMany(options), key);
      case CatalogResource.Groups:
        return page(await this.database.itemGroup.findMany(options), key);
      case CatalogResource.Categories:
        return page(
          await this.database.itemCategory.findMany({
            ...options,
            where: { ...where, kind: license },
          }),
          key,
        );
      case CatalogResource.Items:
        return page(
          await this.database.itemDefinition.findMany({
            ...options,
            where: { ...where, category: { kind: license } },
            include: { category: { select: { kind: true } } },
          }),
          key,
        );
    }
  }

  async create(
    resource: CatalogResource,
    input: CatalogCreate,
    request: AuthRequest,
  ) {
    return this.mutate(resource, request, "catalog.created", (tx) =>
      this.insert(tx, resource, input),
    );
  }

  async update(
    resource: CatalogResource,
    rawCode: string,
    input: CatalogUpdate,
    request: AuthRequest,
  ) {
    const code = requireCode(rawCode);
    return this.mutate(resource, request, "catalog.updated", (tx) =>
      this.change(tx, resource, code, input),
    );
  }

  private async mutate<Row extends { code: string; active: boolean }>(
    resource: CatalogResource,
    request: AuthRequest,
    action: string,
    operation: (tx: Prisma.TransactionClient) => Promise<Row>,
  ): Promise<Row> {
    try {
      return await this.database.$transaction(async (tx) => {
        const actor = await authorizeCatalogWrite(tx, request.sessionHash);
        const result = await operation(tx);
        if (resource === CatalogResource.Organization) await bumpDirectory(tx);
        await this.audit.append(tx, {
          action,
          actorId: actor.id,
          entityType: resource,
          entityId: result.code,
          requestId: request.requestId!,
          details: { active: result.active },
        });
        return result;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") throw new ConflictException();
        if (error.code === "P2025") throw new NotFoundException();
      }
      throw error;
    }
  }

  private async insert(
    tx: Prisma.TransactionClient,
    resource: CatalogResource,
    input: CatalogCreate,
  ) {
    const { code, parentCode, kind, baseUnit, countryCode } = input;
    const core = { code, name: input.name.trim() };
    if (
      (countryCode && resource !== CatalogResource.Vendors) ||
      (baseUnit && resource !== CatalogResource.Items)
    )
      throw new BadRequestException();
    switch (resource) {
      case CatalogResource.Organization: {
        if (kind !== OrgUnitKind.DEPARTMENT && kind !== OrgUnitKind.TEAM)
          throw new BadRequestException();
        if (kind === OrgUnitKind.DEPARTMENT && parentCode)
          throw new BadRequestException();
        if (kind === OrgUnitKind.TEAM) {
          const parent =
            parentCode &&
            (await tx.orgUnit.findUnique({ where: { code: parentCode } }));
          if (
            !parent ||
            !parent.active ||
            parent.kind !== OrgUnitKind.DEPARTMENT
          )
            throw new ConflictException();
        }
        return tx.orgUnit.create({ data: { ...core, kind, parentCode } });
      }
      case CatalogResource.Locations: {
        if (!kind || !(kind in locParents)) throw new BadRequestException();
        const locationKind = kind as LocationKind;
        if (locationKind === LocationKind.BUILDING) {
          if (parentCode) throw new BadRequestException();
        } else {
          const parent =
            parentCode &&
            (await tx.location.findUnique({ where: { code: parentCode } }));
          if (
            !parent ||
            !parent.active ||
            !locParents[locationKind].includes(parent.kind)
          )
            throw new ConflictException();
        }
        return tx.location.create({
          data: { ...core, kind: locationKind, parentCode },
        });
      }
      case CatalogResource.Groups:
        if (kind || parentCode) throw new BadRequestException();
        return tx.itemGroup.create({ data: core });
      case CatalogResource.Vendors:
        if (kind || parentCode) throw new BadRequestException();
        return tx.vendor.create({ data: { ...core, countryCode } });
      case CatalogResource.Categories: {
        if (
          !kind ||
          !Object.values(ItemKind).includes(kind as ItemKind) ||
          !parentCode
        )
          throw new BadRequestException();
        const parent = await tx.itemGroup.findUnique({
          where: { code: parentCode },
        });
        if (!parent?.active) throw new ConflictException();
        return tx.itemCategory.create({
          data: { ...core, kind: kind as ItemKind, parentCode },
        });
      }
      case CatalogResource.Items: {
        if (kind || !parentCode || !baseUnit) throw new BadRequestException();
        const parent = await tx.itemCategory.findUnique({
          where: { code: parentCode },
        });
        if (!parent?.active) throw new ConflictException();
        return tx.itemDefinition.create({
          data: {
            ...core,
            parentCode,
            baseUnit: baseUnit.trim().toLowerCase(),
          },
        });
      }
    }
  }

  private async change(
    tx: Prisma.TransactionClient,
    resource: CatalogResource,
    code: string,
    input: CatalogUpdate,
  ) {
    const where = { code };
    const { active, countryCode } = input;
    const data = { active, name: input.name?.trim() };
    if (countryCode !== undefined && resource !== CatalogResource.Vendors)
      throw new BadRequestException();
    if (
      active === undefined &&
      data.name === undefined &&
      countryCode === undefined
    )
      throw new BadRequestException();
    if (
      active === false &&
      (resource === CatalogResource.Locations ||
        resource === CatalogResource.Items)
    ) {
      const stock = await tx.stockPosition.findFirst({
        where: {
          ...(resource === CatalogResource.Locations
            ? { locationCode: code }
            : { itemCode: code }),
          onHand: { gt: 0 },
        },
        select: { id: true },
      });
      if (stock) throw new ConflictException();
    }
    const activeChildren = {
      where: { active: true },
      select: { active: true },
      take: 1,
    } as const;
    switch (resource) {
      case CatalogResource.Organization: {
        if (active !== undefined) {
          const row = await tx.orgUnit.findUnique({
            where,
            include: {
              parent: true,
              children: activeChildren,
              employees: activeChildren,
            },
          });
          if (!row) throw new NotFoundException();
          if (
            (active && row.parent && !row.parent.active) ||
            (!active &&
              (row.children.length ||
                row.employees.length ||
                (await tx.clearanceCase.findFirst({
                  where: { departmentCode: code, closedAt: null },
                  select: { id: true },
                }))))
          ) {
            throw new ConflictException();
          }
        }
        return tx.orgUnit.update({ where, data });
      }
      case CatalogResource.Locations: {
        if (active !== undefined) {
          const row = await tx.location.findUnique({
            where,
            include: { parent: true, children: activeChildren },
          });
          if (!row) throw new NotFoundException();
          if (
            (active && row.parent && !row.parent.active) ||
            (!active && row.children.length)
          )
            throw new ConflictException();
        }
        return tx.location.update({ where, data });
      }
      case CatalogResource.Groups:
        if (
          active === false &&
          (await tx.itemCategory.findFirst({
            where: { parentCode: code, active: true },
            select: { code: true },
          }))
        ) {
          throw new ConflictException();
        }
        return tx.itemGroup.update({ where, data });
      case CatalogResource.Vendors:
        return tx.vendor.update({ where, data: { ...data, countryCode } });
      case CatalogResource.Categories: {
        if (active !== undefined) {
          const row = await tx.itemCategory.findUnique({
            where,
            include: { group: true, items: activeChildren },
          });
          if (!row) throw new NotFoundException();
          if ((active && !row.group.active) || (!active && row.items.length))
            throw new ConflictException();
        }
        return tx.itemCategory.update({ where, data });
      }
      case CatalogResource.Items: {
        if (active) {
          const row = await tx.itemDefinition.findUnique({
            where,
            include: { category: true },
          });
          if (!row) throw new NotFoundException();
          if (!row.category.active) throw new ConflictException();
        }
        return tx.itemDefinition.update({ where, data });
      }
    }
  }
}
