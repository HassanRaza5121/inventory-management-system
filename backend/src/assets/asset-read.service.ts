import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AuthRequest } from "../auth/access";
import { page } from "../catalog/catalog.service";
import { DatabaseService } from "../database/database.service";
import {
  EmploymentStatus,
  ItemKind,
  LocationKind,
  Prisma,
} from "../generated/prisma/client";
import {
  canReviewAssets,
  checkActor,
  requireReviewer,
  requireStore,
} from "./asset-access";
import { AssetQuery, HandoverQuery, RecipientQuery } from "./dto";

export const assetView = {
  id: true,
  tag: true,
  itemCode: true,
  condition: true,
  status: true,
  version: true,
  serial: true,
  legacyIdentifier: true,
  physicalLocationCode: true,
  registeredAt: true,
  item: { select: { name: true } },
  physicalLocation: { select: { name: true } },
} satisfies Prisma.AssetSelect;

export const handoverView = {
  id: true,
  assetId: true,
  employeeRef: true,
  departmentCode: true,
  custodyLocationCode: true,
  custodianName: true,
  issuedByName: true,
  issuedAt: true,
  returnDueOn: true,
  issueCondition: true,
  issueLocationCode: true,
  response: true,
  responseReason: true,
  respondedAt: true,
  returnedByName: true,
  transferredAt: true,
  transferredByName: true,
  transferReason: true,
  delegateRef: true,
  evidence: {
    select: { id: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  },
  dispositionAt: true,
  returnedAt: true,
  returnCondition: true,
  returnRequestedAt: true,
  returnRequestNote: true,
  returnVerifiedSerial: true,
  returnAccessories: true,
  returnAccessoriesNote: true,
  returnLocationCode: true,
  asset: {
    select: {
      tag: true,
      serial: true,
      itemCode: true,
      item: { select: { name: true } },
    },
  },
} satisfies Prisma.AssetAssignmentSelect;

const receiptView = {
  ...handoverView,
  issuedBy: { select: { employeeRef: true, id: true } },
  returnedBy: { select: { employeeRef: true, id: true } },
} satisfies Prisma.AssetAssignmentSelect;
export type Receipt = Prisma.AssetAssignmentGetPayload<{
  select: typeof receiptView;
}>;

export const eligibleEmployee = {
  active: true,
  clearance: null,
  OR: [
    { account: null },
    { account: { enabled: true, employmentStatus: EmploymentStatus.ACTIVE } },
  ],
} satisfies Prisma.EmployeeWhereInput;

export const openCustody = {
  returnedAt: null,
  transferredAt: null,
  dispositionAt: null,
} satisfies Prisma.AssetAssignmentWhereInput;

export function ownHandover(
  employeeRef?: string | null,
): Prisma.AssetAssignmentWhereInput {
  if (!employeeRef) return { employeeRef: "" };
  return { OR: [{ employeeRef }, { delegateRef: employeeRef }] };
}

function assignmentList(query: HandoverQuery) {
  return {
    take: 51,
    orderBy: [{ issuedAt: "desc" as const }, { id: "desc" as const }],
    ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
    select: handoverView,
  };
}

async function validateCursor(
  db: Prisma.TransactionClient,
  after: string | undefined,
  scope: Prisma.AssetAssignmentWhereInput,
) {
  if (
    after &&
    !(await db.assetAssignment.findFirst({
      where: { ...scope, id: after },
      select: { id: true },
    }))
  ) {
    throw new NotFoundException();
  }
}

@Injectable()
export class AssetReadService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(query: AssetQuery, request: AuthRequest) {
    requireReviewer(request.sessionAccount);
    const search = query.search?.trim();
    const contains = search
      ? { contains: search, mode: "insensitive" as const }
      : undefined;
    const rows = await this.database.asset.findMany({
      where: {
        tag: query.after ? { gt: query.after } : undefined,
        status: query.status,
        assignments: query.returns
          ? {
              some: { ...openCustody, returnRequestedAt: { not: null } },
            }
          : undefined,
        OR: contains
          ? [
              { tag: contains },
              { serial: contains },
              { legacyIdentifier: contains },
              { item: { name: contains } },
            ]
          : undefined,
      },
      orderBy: { tag: "asc" },
      take: 51,
      select: assetView,
    });
    return page(rows, (row) => row.tag);
  }

  async recipients(query: RecipientQuery, request: AuthRequest) {
    requireStore(request.sessionAccount);
    const search = query.search?.trim();
    const contains = search
      ? { contains: search, mode: "insensitive" as const }
      : undefined;
    const rows = await this.database.employee.findMany({
      where: {
        AND: [
          eligibleEmployee,
          {
            employeeRef: query.after ? { gt: query.after } : undefined,
            OR: contains
              ? [{ employeeRef: contains }, { displayName: contains }]
              : undefined,
          },
        ],
      },
      orderBy: { employeeRef: "asc" },
      take: 51,
      select: { employeeRef: true, displayName: true, orgUnitCode: true },
    });
    return page(rows, (row) => row.employeeRef);
  }

  async locationOptions(query: RecipientQuery, request: AuthRequest) {
    const actor = requireReviewer(request.sessionAccount);
    if (
      !actor.roles.some((role) => role === "STORE_ADMIN" || role === "IT_HEAD")
    ) {
      throw new ForbiddenException();
    }
    const search = query.search?.trim();
    const contains = search
      ? { contains: search, mode: "insensitive" as const }
      : undefined;
    const rows = await this.database.location.findMany({
      where: {
        active: true,
        kind: { in: [LocationKind.ROOM, LocationKind.AREA, LocationKind.BIN] },
        code: query.after ? { gt: query.after } : undefined,
        OR: contains ? [{ code: contains }, { name: contains }] : undefined,
      },
      orderBy: { code: "asc" },
      take: 51,
      select: { code: true, name: true },
    });
    return page(rows, (row) => row.code);
  }

  async itemOptions(query: RecipientQuery, request: AuthRequest) {
    requireStore(request.sessionAccount);
    const search = query.search?.trim();
    const contains = search
      ? { contains: search, mode: "insensitive" as const }
      : undefined;
    const rows = await this.database.itemDefinition.findMany({
      where: {
        active: true,
        category: {
          active: true,
          kind: ItemKind.ASSET,
          group: { active: true },
        },
        code: query.after ? { gt: query.after } : undefined,
        OR: contains ? [{ code: contains }, { name: contains }] : undefined,
      },
      orderBy: { code: "asc" },
      take: 51,
      select: { code: true, name: true },
    });
    return page(rows, (row) => row.code);
  }

  async detail(id: string, query: HandoverQuery, request: AuthRequest) {
    requireReviewer(request.sessionAccount);
    return this.database.$transaction(
      async (tx) => {
        const asset = await tx.asset.findUnique({
          where: { id },
          select: assetView,
        });
        if (!asset) throw new NotFoundException();
        const where = { assetId: id };
        await validateCursor(tx, query.after, where);
        const assignments = await tx.assetAssignment.findMany({
          where,
          ...assignmentList(query),
        });
        return { asset, history: page(assignments, (row) => row.id) };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async mine(query: HandoverQuery, request: AuthRequest) {
    const employeeRef = request.sessionAccount?.employeeRef;
    if (!employeeRef) return { items: [], nextCursor: null };
    return this.database.$transaction(
      async (tx) => {
        const where = ownHandover(employeeRef);
        await validateCursor(tx, query.after, where);
        const assignments = await tx.assetAssignment.findMany({
          where,
          ...assignmentList(query),
        });
        return page(
          assignments.map((row) => ({ ...row, transferReason: null })),
          (row) => row.id,
        );
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async receipt(
    id: string,
    request: AuthRequest,
    requestId: string,
  ): Promise<Receipt> {
    return this.database.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const scope = canReviewAssets(actor)
        ? {}
        : ownHandover(actor.employeeRef);
      const result = await tx.assetAssignment.findFirst({
        where: { id, ...scope },
        select: receiptView,
      });
      if (!result) throw new NotFoundException();
      await this.audit.append(tx, {
        action: "asset.handover_receipt_requested",
        actorId: actor.id,
        entityType: "asset-assignment",
        entityId: result.id,
        requestId,
      });
      return result;
    });
  }
}
