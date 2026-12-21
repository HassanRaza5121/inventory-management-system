import { Controller, Get, Header, Req, UseGuards } from "@nestjs/common";
import { canReviewAssets, checkActor } from "../assets/asset-access";
import { openCustody, ownHandover } from "../assets/asset-read.service";
import { AuthRequest, SessionGuard } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { AppRole } from "../generated/prisma/client";
import { maintainableStatuses } from "../maintenance/preventive.service";
import { addDays, daysUntil, officeToday } from "./calendar";

const perGroup = 5;
type ReminderKind =
  | "return"
  | "delivery"
  | "clearance"
  | "license"
  | "count"
  | "expiry"
  | "maintenance"
  | "warranty";
type Reminder = {
  id: string;
  kind: ReminderKind;
  label: string;
  dueOn: string;
  daysLeft: number;
};

@Controller("reminders")
@UseGuards(SessionGuard)
export class RemindersController {
  constructor(private readonly db: DatabaseService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Req() request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const hasRole = (...roles: AppRole[]) =>
        roles.some((role) => actor.roles.includes(role));
      const today = officeToday();
      const upcoming = addDays(today, 7);
      const items: Reminder[] = [];
      function add(
        kind: ReminderKind,
        id: string,
        label: string,
        date: Date | null,
      ) {
        if (date)
          items.push({
            id,
            kind,
            label,
            dueOn: date.toISOString().slice(0, 10),
            daysLeft: daysUntil(date, today),
          });
      }

      if (actor.employeeRef || canReviewAssets(actor)) {
        const rows = await tx.assetAssignment.findMany({
          where: {
            ...openCustody,
            ...(canReviewAssets(actor) ? {} : ownHandover(actor.employeeRef)),
            returnDueOn: { lte: upcoming },
          },
          orderBy: [{ returnDueOn: "asc" }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            returnDueOn: true,
            asset: { select: { tag: true, item: { select: { name: true } } } },
          },
        });
        for (const row of rows)
          add(
            "return",
            row.id,
            row.asset.tag + " · " + row.asset.item.name,
            row.returnDueOn,
          );
      }

      if (hasRole("STORE_ADMIN", "IT_HEAD", "PROCUREMENT", "EXECUTIVE")) {
        const rows = await tx.purchaseOrder.findMany({
          where: {
            state: "ISSUED",
            promisedOn: { lte: upcoming },
            quantity: { gt: tx.purchaseOrder.fields.accepted },
          },
          orderBy: [{ promisedOn: "asc" }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            vendorCode: true,
            promisedOn: true,
            request: { select: { itemCode: true } },
          },
        });
        for (const row of rows)
          add(
            "delivery",
            row.id,
            row.request.itemCode + " · " + row.vendorCode,
            row.promisedOn,
          );
      }

      if (hasRole("HR", "IT_HEAD")) {
        const departments = hasRole("HR")
          ? await tx.hrCoverage.findMany({
              where: {
                accountId: actor.id,
                active: true,
                department: { active: true },
              },
              select: { departmentCode: true },
            })
          : [];
        const rows = await tx.clearanceCase.findMany({
          where: {
            closedAt: null,
            dueOn: { lte: upcoming },
            OR: [
              {
                departmentCode: {
                  in: departments.map(({ departmentCode }) => departmentCode),
                },
              },
              ...(hasRole("IT_HEAD")
                ? [{ accessRequired: true, accessClearedAt: null }]
                : []),
            ],
          },
          orderBy: [{ dueOn: "asc" }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            dueOn: true,
            employee: { select: { displayName: true } },
          },
        });
        for (const row of rows)
          add("clearance", row.id, row.employee.displayName, row.dueOn);
      }

      if (hasRole("IT_HEAD", "EXECUTIVE", "SUPER_ADMIN")) {
        const rows = await tx.softwareLicense.findMany({
          where: { renewsOn: { lte: addDays(today, 30) } },
          orderBy: [{ renewsOn: "asc" }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            renewsOn: true,
            item: { select: { name: true } },
          },
        });
        for (const row of rows)
          add("license", row.id, row.item.name, row.renewsOn);
      }

      if (hasRole("IT_HEAD", "EXECUTIVE", "STORE_ADMIN")) {
        const rows = await tx.inventoryCountSchedule.findMany({
          where: {
            active: true,
            nextDueOn: { lte: upcoming },
            counterId: hasRole("IT_HEAD", "EXECUTIVE") ? undefined : actor.id,
          },
          orderBy: [{ nextDueOn: "asc" }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            nextDueOn: true,
            location: { select: { name: true } },
            category: { select: { name: true } },
          },
        });
        for (const row of rows)
          add(
            "count",
            row.id,
            [row.location.name, row.category?.name].filter(Boolean).join(" · "),
            row.nextDueOn,
          );
      }

      if (hasRole("IT_HEAD", "EXECUTIVE", "STORE_ADMIN")) {
        const balances = await tx.stockLotPosition.findMany({
          where: {
            onHand: { gt: 0 },
            lot: { expiresOn: { lte: addDays(today, 30) } },
          },
          orderBy: [{ lot: { expiresOn: "asc" } }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            locationCode: true,
            lot: { select: { code: true, itemCode: true, expiresOn: true } },
          },
        });
        for (const row of balances)
          add(
            "expiry",
            row.id,
            [row.lot.itemCode, row.lot.code, row.locationCode].join(" · "),
            row.lot.expiresOn,
          );
      }

      if (hasRole("IT_HEAD", "EXECUTIVE")) {
        const plans = await tx.preventivePlan.findMany({
          where: {
            active: true,
            nextDueOn: { lte: upcoming },
            asset: { status: { in: maintainableStatuses } },
          },
          orderBy: [{ nextDueOn: "asc" }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            task: true,
            nextDueOn: true,
            asset: { select: { tag: true } },
          },
        });
        for (const plan of plans)
          add(
            "maintenance",
            plan.id,
            plan.asset.tag + " · " + plan.task,
            plan.nextDueOn,
          );
      }

      if (hasRole("IT_HEAD", "EXECUTIVE", "TECHNICIAN")) {
        const assets = await tx.asset.findMany({
          where: {
            status: { in: maintainableStatuses },
            warrantyExpiresOn: { lte: addDays(today, 30) },
            incidents: hasRole("IT_HEAD", "EXECUTIVE")
              ? undefined
              : { some: { technicianId: actor.id, closedAt: null } },
          },
          orderBy: [{ warrantyExpiresOn: "asc" }, { id: "asc" }],
          take: perGroup,
          select: {
            id: true,
            tag: true,
            warrantyExpiresOn: true,
            item: { select: { name: true } },
          },
        });
        for (const asset of assets)
          add(
            "warranty",
            asset.id,
            asset.tag + " · " + asset.item.name,
            asset.warrantyExpiresOn,
          );
      }

      return {
        items: items.sort(
          (a, b) => a.daysLeft - b.daysLeft || a.kind.localeCompare(b.kind),
        ),
      };
    });
  }
}
