import { randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { canReviewAssets, checkActor } from "../assets/asset-access";
import { openCustody, ownHandover } from "../assets/asset-read.service";
import { AuditService } from "../audit/audit.service";
import { AccountView, AuthRequest } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import {
  departmentUnit,
  requestDepartment,
} from "../purchasing/equipment-request-rules";
import { AppRole, Prisma } from "../generated/prisma/client";
import {
  orderInbound,
  positionView,
  withReorder,
} from "../stock/stock-read.service";
import { daysUntil, officeToday } from "../deadlines/calendar";
import { ExportReport, ReadReport, ReportFilters, ReportKind } from "./dto";
import {
  consumption,
  repairs,
  spending,
  reportingMonth,
} from "./period-reports";
import { definitions, ReportRow } from "./report-definitions";
import { writeCsv, writeXlsx } from "./report-export";

type Tx = Prisma.TransactionClient;
const exportLimit = 500;

function has(actor: AccountView, roles: AppRole[]) {
  return roles.some((role) => actor.roles.includes(role));
}

function availableReports(actor: AccountView): ReportKind[] {
  const kinds: ReportKind[] = [];
  if (
    has(actor, [
      "IT_HEAD",
      "EXECUTIVE",
      "PROCUREMENT",
      "SUPER_ADMIN",
      "FINANCE_MANAGER",
    ])
  )
    kinds.push("spending");
  if (has(actor, ["IT_HEAD", "EXECUTIVE", "STORE_ADMIN", "HR"]))
    kinds.push("holdings", "returns");
  if (canReviewAssets(actor)) kinds.push("shortages", "stock", "consumption");
  if (has(actor, ["IT_HEAD", "EXECUTIVE"])) kinds.push("repairs", "warranties");
  if (has(actor, ["IT_HEAD", "EXECUTIVE", "SUPER_ADMIN"]))
    kinds.push("licenses");
  return kinds;
}

const activeStock = {
  reorderPoint: { not: null },
  item: { active: true, category: { active: true, group: { active: true } } },
  location: { active: true },
} satisfies Prisma.StockPositionWhereInput;

@Injectable()
export class ReportService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async dashboard(request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        const reports = availableReports(actor);
        if (!reports.length) throw new ForbiddenException();
        const metrics: { key: string; label: string; count: number }[] = [];
        if (reports.includes("spending"))
          metrics.push({
            key: "spending",
            label: "Orders awaiting approval",
            count: await tx.purchaseOrder.count({
              where: { state: "PENDING" },
            }),
          });
        if (reports.includes("shortages"))
          metrics.push({
            key: "shortages",
            label: "Low-stock positions",
            count: await tx.stockPosition.count({
              where: {
                ...activeStock,
                onHand: { lte: tx.stockPosition.fields.reorderPoint },
              },
            }),
          });
        if (reports.includes("repairs"))
          metrics.push({
            key: "repairs",
            label: "Open maintenance incidents",
            count: await tx.assetIncident.count({ where: { closedAt: null } }),
          });
        if (reports.includes("licenses"))
          metrics.push({
            key: "licenses",
            label: "License renewals due within 60 days or overdue",
            count: await tx.softwareLicense.count({
              where: {
                renewsOn: {
                  lte: new Date(officeToday().getTime() + 60 * 86400000),
                },
              },
            }),
          });
        return {
          reports: reports.map((kind) => ({
            kind,
            title: definitions[kind].title,
          })),
          metrics,
          month: reportingMonth(),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async workspace(request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        const tiles: {
          label: string;
          count: number;
          href: string;
          action?: true;
          focus?: AppRole[];
        }[] = [];
        if (actor.employeeRef) {
          tiles.push({
            label: "My open handovers",
            focus: ["EMPLOYEE"],
            action: true,
            count: await tx.assetAssignment.count({
              where: { ...openCustody, ...ownHandover(actor.employeeRef) },
            }),
            href: "/assets",
          });
          tiles.push({
            label: "My requests awaiting approval",
            focus: ["EMPLOYEE"],
            action: true,
            count: await tx.equipmentRequest.count({
              where: { employeeRef: actor.employeeRef, decision: "PENDING" },
            }),
            href: "/purchasing#equipment-requests",
          });
        }
        if (actor.roles.includes("DEPARTMENT_HEAD") && actor.employeeRef) {
          const person = await tx.employee.findUnique({
            where: { employeeRef: actor.employeeRef },
            select: { orgUnit: { select: departmentUnit } },
          });
          const department = requestDepartment(person?.orgUnit);
          if (department)
            tiles.push({
              label: "Department requests awaiting my review",
              focus: ["DEPARTMENT_HEAD"],
              action: true,
              count: await tx.equipmentRequest.count({
                where: {
                  departmentCode: department,
                  decision: "PENDING",
                  employeeRef: { not: actor.employeeRef },
                  submittedById: { not: actor.id },
                },
              }),
              href: "/purchasing#equipment-requests",
            });
        }
        if (actor.roles.includes("HR")) {
          const covered = (
            await tx.hrCoverage.findMany({
              where: {
                accountId: actor.id,
                active: true,
                department: { active: true },
              },
              select: { departmentCode: true },
            })
          ).map(({ departmentCode }) => departmentCode);
          tiles.push({
            label: "Pending onboarding requests",
            focus: ["HR"],
            action: true,
            count: await tx.equipmentRequest.count({
              where: {
                onboarding: true,
                decision: "PENDING",
                departmentCode: { in: covered },
              },
            }),
            href: "/purchasing#equipment-requests",
          });
          tiles.push({
            label: "Open employee clearances",
            focus: ["HR"],
            action: true,
            count: await tx.clearanceCase.count({
              where: { closedAt: null, departmentCode: { in: covered } },
            }),
            href: "/clearance?queue=open",
          });
        }
        if (actor.roles.includes("SUPER_ADMIN")) {
          tiles.push({
            label: "Active employees",
            focus: ["SUPER_ADMIN"],
            count: await tx.employee.count({ where: { active: true } }),
            href: "/catalog",
          });
          tiles.push({
            label: "Active products",
            focus: ["SUPER_ADMIN"],
            count: await tx.itemDefinition.count({ where: { active: true } }),
            href: "/catalog",
          });
        }
        if (canReviewAssets(actor)) {
          tiles.push({
            label: "Available tagged assets",
            focus: ["STORE_ADMIN"],
            count: await tx.asset.count({ where: { status: "IN_STOCK" } }),
            href: "/assets",
          });
          tiles.push({
            label: "Low-stock positions",
            focus: ["STORE_ADMIN", "EXECUTIVE"],
            action: true,
            count: await tx.stockPosition.count({
              where: {
                ...activeStock,
                onHand: { lte: tx.stockPosition.fields.reorderPoint },
              },
            }),
            href: "/reports?kind=shortages",
          });
          tiles.push({
            label: "Open return requests",
            focus: ["STORE_ADMIN"],
            action: true,
            count: await tx.assetAssignment.count({
              where: { ...openCustody, returnRequestedAt: { not: null } },
            }),
            href: "/reports?kind=returns",
          });
        }
        if (
          actor.roles.includes("IT_HEAD") ||
          actor.roles.includes("TECHNICIAN")
        ) {
          tiles.push({
            label: actor.roles.includes("IT_HEAD")
              ? "Open repairs"
              : "My assigned repairs",
            focus: ["IT_HEAD", "TECHNICIAN"],
            action: true,
            count: await tx.assetIncident.count({
              where: {
                closedAt: null,
                technicianId: actor.roles.includes("IT_HEAD")
                  ? undefined
                  : actor.id,
              },
            }),
            href: "/maintenance",
          });
        }
        if (actor.roles.includes("FINANCE_MANAGER")) {
          tiles.push({
            label: "Orders awaiting Finance",
            focus: ["FINANCE_MANAGER"],
            action: true,
            count: await tx.purchaseOrder.count({
              where: {
                financeSignoffRequired: true,
                financeApprovedAt: null,
                state: "PENDING",
              },
            }),
            href: "/purchasing?queue=finance",
          });
        }
        if (has(actor, ["PROCUREMENT", "STORE_ADMIN"])) {
          const incoming = {
            state: "ISSUED",
            quantity: { gt: tx.purchaseOrder.fields.accepted },
          } satisfies Prisma.PurchaseOrderWhereInput;
          tiles.push({
            label: "Overdue supplier deliveries",
            action: true,
            focus: ["PROCUREMENT"],
            count: await tx.purchaseOrder.count({
              where: { ...incoming, promisedOn: { lt: officeToday() } },
            }),
            href: "/purchasing?queue=overdue",
          });
          tiles.push({
            label: "Orders with stock still due",
            focus: ["PROCUREMENT", "STORE_ADMIN"],
            count: await tx.purchaseOrder.count({ where: incoming }),
            href: "/purchasing?queue=receiving",
          });
        }
        if (actor.roles.includes("EXECUTIVE")) {
          tiles.push({
            label: "Orders awaiting Executive approval",
            action: true,
            focus: ["EXECUTIVE"],
            count: await tx.purchaseOrder.count({
              where: {
                state: "PENDING",
                OR: [
                  { financeSignoffRequired: false },
                  { financeApprovedAt: { not: null } },
                ],
              },
            }),
            href: "/purchasing?queue=approval",
          });
        }
        return { tiles };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async read(input: ReadReport, request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        const page = input.page ?? 1;
        const rows = await this.rows(
          tx,
          actor,
          input.kind,
          input,
          (page - 1) * 50,
          51,
        );
        return {
          ...definitions[input.kind],
          rows: rows.slice(0, 50),
          page,
          next: rows.length > 50 && page < 200,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async export(input: ExportReport, request: AuthRequest) {
    const table = await this.db.$transaction(
      async (tx) => {
        const actor = await checkActor(tx, request);
        const rows = await this.rows(
          tx,
          actor,
          input.kind,
          input,
          0,
          exportLimit + 1,
        );
        if (rows.length > exportLimit) throw new ConflictException();
        const { kind, format } = input;
        const files =
          kind === "spending" || kind === "repairs" || kind === "consumption"
            ? { month: input.month ?? reportingMonth() }
            : {};
        await this.audit.append(tx, {
          actorId: actor.id,
          action: "report.exported",
          entityType: "inventory-report",
          entityId: kind,
          requestId: request.requestId ?? randomUUID(),
          details: { format, rows: rows.length, ...files },
        });
        return { rows, columns: definitions[kind].columns };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return input.format === "csv"
      ? writeCsv(table.columns, table.rows)
      : writeXlsx(table.columns, table.rows);
  }

  private async rows(
    tx: Tx,
    actor: AccountView,
    kind: ReportKind,
    filter: ReportFilters,
    offset: number,
    limit: number,
  ): Promise<ReportRow[]> {
    if (!availableReports(actor).includes(kind)) throw new ForbiddenException();
    switch (kind) {
      case "spending":
        return spending(tx, filter, offset, limit);
      case "repairs":
        return repairs(tx, filter, offset, limit);
      case "holdings":
        return this.holdings(tx, actor, filter, offset, limit);
      case "shortages":
      case "stock":
        return this.shortages(tx, filter, offset, limit, kind === "shortages");
      case "returns":
        return this.holdings(tx, actor, filter, offset, limit, true);
      case "consumption":
        return consumption(tx, filter, offset, limit);
      case "warranties": {
        const records = await tx.asset.findMany({
          where: {
            warrantyExpiresOn: { not: null },
            physicalLocationCode: filter.locationCode,
            item: { parentCode: filter.categoryCode },
            status: { notIn: ["LOST", "RETIRED"] },
          },
          orderBy: [{ warrantyExpiresOn: "asc" }, { tag: "asc" }],
          take: limit,
          skip: offset,
          select: {
            tag: true,
            item: { select: { name: true } },
            physicalLocationCode: true,
            warrantyProvider: true,
            warrantyReference: true,
            warrantyExpiresOn: true,
          },
        });
        const today = officeToday();
        return records.map((row) => ({
          tag: row.tag,
          item: row.item.name,
          location: row.physicalLocationCode,
          expiresOn: row.warrantyExpiresOn?.toISOString().slice(0, 10) ?? null,
          days: row.warrantyExpiresOn
            ? daysUntil(row.warrantyExpiresOn, today)
            : null,
          provider: row.warrantyProvider,
          reference: row.warrantyReference,
        }));
      }
      case "licenses":
        return this.licenses(tx, filter, offset, limit);
    }
  }

  private async holdings(
    tx: Tx,
    actor: AccountView,
    filter: ReportFilters,
    offset: number,
    limit: number,
    returnsOnly = false,
  ): Promise<ReportRow[]> {
    const limited = !canReviewAssets(actor);
    const department = filter.departmentCode;
    const coverage = limited
      ? await tx.hrCoverage.findMany({
          where: {
            accountId: actor.id,
            active: true,
            department: { active: true },
            departmentCode: department,
          },
          select: { departmentCode: true },
        })
      : [];
    const covered = limited
      ? coverage.map(({ departmentCode }) => departmentCode)
      : department
        ? [department]
        : undefined;
    const unit = covered
      ? { OR: [{ code: { in: covered } }, { parentCode: { in: covered } }] }
      : undefined;
    const rows = await tx.assetAssignment.findMany({
      where: {
        ...openCustody,
        ...(returnsOnly
          ? {
              OR: [
                { returnDueOn: { not: null } },
                { returnRequestedAt: { not: null } },
              ],
            }
          : {}),
        asset: {
          physicalLocationCode: filter.locationCode,
          item: { parentCode: filter.categoryCode },
        },
        AND: [
          ...(filter.employeeRef
            ? [
                {
                  OR: [
                    { employeeRef: filter.employeeRef },
                    { delegateRef: filter.employeeRef },
                  ],
                },
              ]
            : []),
          ...(covered
            ? [
                {
                  OR: [
                    { departmentCode: { in: covered } },
                    { employee: { orgUnit: unit } },
                    { delegate: { orgUnit: unit } },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: [{ asset: { tag: "asc" } }, { id: "asc" }],
      skip: offset,
      take: limit,
      select: {
        employeeRef: true,
        delegateRef: true,
        custodianName: true,
        returnDueOn: true,
        returnRequestedAt: true,
        departmentCode: true,
        asset: {
          select: {
            tag: true,
            condition: true,
            status: true,
            physicalLocationCode: true,
            item: { select: { name: true } },
          },
        },
        employee: {
          select: { orgUnit: { select: { code: true, parentCode: true } } },
        },
        delegate: {
          select: { orgUnit: { select: { code: true, parentCode: true } } },
        },
      },
    });
    return rows.map((row) => {
      const org = row.employee?.orgUnit ?? row.delegate?.orgUnit;
      return {
        tag: row.asset.tag,
        item: row.asset.item.name,
        condition: row.asset.condition,
        status: row.asset.status,
        employeeRef: row.employeeRef ?? row.delegateRef,
        holder: row.custodianName,
        department: row.departmentCode ?? org?.parentCode ?? org?.code ?? null,
        location: row.asset.physicalLocationCode,
        ...(returnsOnly
          ? {
              requestedOn:
                row.returnRequestedAt?.toISOString().slice(0, 10) ?? null,
              dueOn: row.returnDueOn?.toISOString().slice(0, 10) ?? null,
            }
          : {}),
      };
    });
  }

  private async shortages(
    tx: Tx,
    filter: ReportFilters,
    offset: number,
    limit: number,
    lowOnly: boolean,
  ): Promise<ReportRow[]> {
    const rows = await tx.stockPosition.findMany({
      where: {
        ...(lowOnly
          ? {
              ...activeStock,
              onHand: { lte: tx.stockPosition.fields.reorderPoint },
            }
          : { location: { active: true } }),
        locationCode: filter.locationCode,
        item: {
          active: true,
          parentCode: filter.categoryCode,
          category: { active: true, group: { active: true } },
        },
      },
      orderBy: [{ itemCode: "asc" }, { locationCode: "asc" }],
      skip: offset,
      take: limit,
      select: positionView,
    });
    const due = await orderInbound(
      tx,
      rows.map(({ id }) => id),
    );
    return rows.map((row) => {
      const position = withReorder(row, due.get(row.id));
      return {
        itemCode: row.itemCode,
        item: row.item.name,
        location: row.locationCode,
        unit: row.item.baseUnit,
        onHand: row.onHand.toString(),
        reorder: row.reorderPoint?.toString() ?? null,
        inbound: position.inbound.toString(),
        suggested: position.suggestedOrder.toString(),
      };
    });
  }

  private async licenses(
    tx: Tx,
    filter: ReportFilters,
    offset: number,
    limit: number,
  ): Promise<ReportRow[]> {
    const rows = await tx.softwareLicense.findMany({
      where: { item: { parentCode: filter.categoryCode } },
      orderBy: [{ renewsOn: "asc" }, { id: "asc" }],
      skip: offset,
      take: limit,
      select: {
        kind: true,
        quantity: true,
        cycle: true,
        currency: true,
        cost: true,
        renewsOn: true,
        item: { select: { name: true } },
        vendor: { select: { name: true } },
        _count: { select: { grants: { where: { revokedAt: null } } } },
      },
    });
    const today = officeToday().getTime();
    return rows.map((row) => ({
      item: row.item.name,
      vendor: row.vendor.name,
      entitlement:
        row.kind === "PER_TEAM"
          ? "Team"
          : row.kind === "PER_SEAT"
            ? "Seat"
            : "Shared account",
      allocated: row._count.grants,
      quantity: row.quantity,
      currency: row.currency,
      cost: row.cost.toFixed(2),
      cycle: row.cycle,
      renewsOn: row.renewsOn.toISOString().slice(0, 10),
      days: Math.round((row.renewsOn.getTime() - today) / 86400000),
    }));
  }
}
