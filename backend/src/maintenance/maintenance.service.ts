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
import {
  databaseTime,
  ensureUsableLocation,
  lockAsset,
} from "../assets/asset-custody.service";
import {
  eligibleEmployee,
  openCustody,
  ownHandover,
} from "../assets/asset-read.service";
import { AccountView, AuthRequest, isActive } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { AssetStatus, IncidentState, Prisma } from "../generated/prisma/client";
import { dateOnly } from "../deadlines/calendar";
import { page } from "../catalog/catalog.service";
import {
  AssignTechnician,
  ChangeIncident,
  IncidentQuery,
  ReportIncident,
  SetWarranty,
  WarrantyQuery,
} from "./dto";

const view = {
  id: true,
  asset: {
    select: {
      id: true,
      tag: true,
      status: true,
      physicalLocationCode: true,
      item: { select: { name: true } },
    },
  },
  technician: { select: { id: true, displayName: true } },
  state: true,
  description: true,
  reportedAt: true,
  inspectionAt: true,
  repairStartedAt: true,
  repairFinishedAt: true,
  closedAt: true,
  photo: { select: { mime: true } },
} satisfies Prisma.AssetIncidentSelect;

export const maxPhotoBytes = 2 * 1024 * 1024;
type Photo = { buffer: Buffer; size: number; mimetype: string };
type Tx = Prisma.TransactionClient;

function readsDetails(actor: AccountView) {
  return actor.roles.includes("IT_HEAD") || actor.roles.includes("EXECUTIVE");
}

function scope(actor: AccountView) {
  return readsDetails(actor)
    ? {}
    : {
        OR: [
          { reporterId: actor.id },
          ...(actor.roles.includes("TECHNICIAN")
            ? [{ technicianId: actor.id }]
            : []),
        ],
      };
}

const technicianActions = new Set([
  "inspect",
  "repair",
  "repaired",
  "unrepairable",
]);

const warrantyView = {
  id: true,
  tag: true,
  status: true,
  item: { select: { name: true } },
  warrantyExpiresOn: true,
  warrantyProvider: true,
  warrantyReference: true,
} satisfies Prisma.AssetSelect;

const allowedStates: Record<
  ChangeIncident["action"],
  readonly IncidentState[]
> = {
  inspect: ["REPORTED"],
  repair: ["INSPECTING"],
  repaired: ["REPAIRING"],
  unrepairable: ["INSPECTING", "REPAIRING"],
  missing: ["REPORTED", "INSPECTING", "REPAIRING", "REPAIRED", "UNREPAIRABLE"],
  recover: ["MISSING"],
  release: ["INSPECTING", "REPAIRED"],
  propose: ["MISSING", "UNREPAIRABLE"],
  approve: ["PROPOSED"],
  reject: ["PROPOSED"],
};

const actionFields = [
  "locationCode",
  "vendorCode",
  "repairCost",
  "condition",
  "destination",
  "disposition",
  "evidenceRef",
] as const;
const allowedFields: Record<
  ChangeIncident["action"],
  readonly (typeof actionFields)[number][]
> = {
  inspect: ["locationCode"],
  repair: ["locationCode", "vendorCode"],
  repaired: ["repairCost"],
  unrepairable: ["repairCost"],
  missing: [],
  recover: ["locationCode"],
  release: ["locationCode", "condition", "destination"],
  propose: ["disposition", "evidenceRef"],
  approve: [],
  reject: [],
};

function photoSignature(file: Photo) {
  const bytes = file.buffer;
  if (file.mimetype === "image/jpeg") {
    return (
      bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) &&
      bytes.subarray(-2).equals(Buffer.from([255, 217]))
    );
  }
  if (file.mimetype === "image/png") {
    return (
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      bytes.subarray(-8, -4).toString("ascii") === "IEND"
    );
  }
  return false;
}

@Injectable()
export class MaintenanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(query: IncidentQuery, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const reviewer = readsDetails(actor);
      const rows = await tx.assetIncident.findMany({
        where: {
          ...scope(actor),
          state: query.state,
          id: query.after ? { gt: query.after } : undefined,
        },
        orderBy: { id: "asc" },
        take: 51,
        select: {
          ...view,
          reporterId: true,
          ...(reviewer
            ? {
                vendorCode: true,
                repairCost: true,
                disposition: true,
                proposalReason: true,
                evidenceRef: true,
                proposerId: true,
              }
            : {}),
        },
      });
      const items = rows.slice(0, 50).map(({ reporterId, ...incident }) => ({
        ...incident,
        canAttachPhoto:
          !incident.closedAt &&
          (actor.roles.includes("IT_HEAD") || reporterId === actor.id),
        canService:
          actor.roles.includes("TECHNICIAN") &&
          incident.technician?.id === actor.id &&
          !incident.closedAt,
        canDecide:
          actor.roles.includes("EXECUTIVE") && incident.proposerId !== actor.id,
      }));
      return { items, nextCursor: rows.length > 50 ? items[49].id : null };
    });
  }

  async report(input: ReportIncident, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      await protectReferences(tx);
      await lockAsset(tx, input.assetId);
      const actor = await checkActor(tx, request);
      const it = actor.roles.includes("IT_HEAD");
      if (input.kind === "MISSING" && !it) throw new ForbiddenException();
      const asset = await tx.asset.findFirst({
        where: {
          id: input.assetId,
          ...(it
            ? {}
            : {
                assignments: {
                  some: { ...openCustody, ...ownHandover(actor.employeeRef) },
                },
              }),
        },
        select: { id: true, status: true },
      });
      if (!asset) throw new NotFoundException();
      return this.reportWithinTransaction(tx, asset, input, actor, request);
    });
  }

  async reportWithinTransaction(
    tx: Tx,
    asset: { id: string; status: AssetStatus },
    input: ReportIncident,
    actor: AccountView,
    request: AuthRequest,
  ) {
    const active = await tx.assetIncident.findFirst({
      where: { assetId: asset.id, closedAt: null },
      select: { id: true },
    });
    if (
      active ||
      !(
        [
          AssetStatus.IN_STOCK,
          AssetStatus.ASSIGNED,
          AssetStatus.UNDER_MAINTENANCE,
        ] as AssetStatus[]
      ).includes(asset.status)
    ) {
      throw new ConflictException();
    }
    const state =
      input.kind === "MISSING" ? IncidentState.MISSING : IncidentState.REPORTED;
    await tx.asset.update({
      where: { id: asset.id },
      data: {
        status:
          state === "MISSING"
            ? AssetStatus.MISSING
            : AssetStatus.UNDER_MAINTENANCE,
        version: { increment: 1 },
      },
    });
    const source = await tx.asset.findUniqueOrThrow({
      where: { id: asset.id },
      select: {
        item: { select: { parentCode: true } },
        assignments: {
          where: openCustody,
          take: 1,
          select: {
            departmentCode: true,
            employee: {
              select: { orgUnit: { select: { code: true, parentCode: true } } },
            },
            delegate: {
              select: { orgUnit: { select: { code: true, parentCode: true } } },
            },
          },
        },
      },
    });
    const current = source.assignments[0];
    const unit = current?.employee?.orgUnit ?? current?.delegate?.orgUnit;
    const incident = await tx.assetIncident.create({
      data: {
        assetId: asset.id,
        reportDepartment:
          current?.departmentCode ?? unit?.parentCode ?? unit?.code,
        reportCategory: source.item.parentCode,
        reporterId: actor.id,
        state,
        description: input.description.trim(),
      },
      select: view,
    });
    await this.log(tx, request, actor.id, incident.id, "reported", {
      assetId: asset.id,
      state,
    });
    return incident;
  }

  async technicians(request: AuthRequest) {
    const actor = await checkActor(this.db, request);
    if (!actor.roles.includes("IT_HEAD")) throw new ForbiddenException();
    return this.db.account.findMany({
      where: {
        roles: { has: "TECHNICIAN" },
        enabled: true,
        employmentStatus: "ACTIVE",
        employee: { active: true },
      },
      select: { id: true, displayName: true },
      orderBy: [{ displayName: "asc" }, { id: "asc" }],
    });
  }

  async assign(id: string, input: AssignTechnician, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      await protectReferences(tx);
      const actor = await checkActor(tx, request);
      if (!actor.roles.includes("IT_HEAD")) throw new ForbiddenException();
      const initial = await tx.assetIncident.findUnique({
        where: { id },
        select: { assetId: true },
      });
      if (!initial) throw new NotFoundException();
      await lockAsset(tx, initial.assetId);
      const incident = await tx.assetIncident.findUniqueOrThrow({
        where: { id },
        select: { closedAt: true, technicianId: true },
      });
      if (incident.closedAt) throw new ConflictException();
      if (input.accountId) {
        const target = await tx.account.findUnique({
          where: { id: input.accountId.toLowerCase() },
          select: {
            enabled: true,
            employmentStatus: true,
            roles: true,
            employee: { select: { active: true } },
          },
        });
        if (
          !target ||
          !isActive(target) ||
          !target.employee?.active ||
          !target.roles.includes("TECHNICIAN")
        )
          throw new BadRequestException();
      }
      const technicianId = input.accountId?.toLowerCase() ?? null;
      if (technicianId === incident.technicianId)
        return tx.assetIncident.findUniqueOrThrow({
          where: { id },
          select: view,
        });
      const updated = await tx.assetIncident.update({
        where: { id },
        data: { technicianId },
        select: view,
      });
      await this.log(tx, request, actor.id, id, "technician_assigned", {
        previousTechnicianId: incident.technicianId,
        technicianId,
      });
      return updated;
    });
  }

  async warranties(query: WarrantyQuery, request: AuthRequest) {
    const actor = await checkActor(this.db, request);
    if (!readsDetails(actor) && !actor.roles.includes("TECHNICIAN"))
      throw new ForbiddenException();
    const rows = await this.db.asset.findMany({
      where: {
        ...this.warrantyScope(actor),
        warrantyExpiresOn: { not: null },
        status: { notIn: ["LOST", "RETIRED"] },
      },
      orderBy: [{ warrantyExpiresOn: "asc" }, { id: "asc" }],
      ...(query.after ? { cursor: { id: query.after }, skip: 1 } : {}),
      take: 51,
      select: warrantyView,
    });
    return page(rows, (row) => row.id);
  }

  async setWarranty(id: string, input: SetWarranty, request: AuthRequest) {
    const expiresOn =
      input.expiresOn === null ? null : dateOnly(input.expiresOn);
    if (!expiresOn && (input.provider || input.reference))
      throw new BadRequestException();
    return this.db.$transaction(async (tx) => {
      await protectReferences(tx);
      await lockAsset(tx, id);
      const actor = await checkActor(tx, request);
      if (
        !actor.roles.includes("IT_HEAD") &&
        !actor.roles.includes("TECHNICIAN")
      )
        throw new ForbiddenException();
      const asset = await tx.asset.findFirst({
        where: {
          id,
          ...(actor.roles.includes("IT_HEAD")
            ? {}
            : this.technicianAssets(actor)),
        },
        select: warrantyView,
      });
      if (!asset) throw new NotFoundException();
      if (asset.status === "RETIRED" || asset.status === "LOST")
        throw new ConflictException();
      const updated = await tx.asset.update({
        where: { id },
        data: {
          warrantyExpiresOn: expiresOn,
          warrantyProvider: input.provider?.trim() ?? null,
          warrantyReference: input.reference?.trim() ?? null,
        },
        select: warrantyView,
      });
      await this.audit.append(tx, {
        action: "asset.warranty_updated",
        actorId: actor.id,
        requestId: request.requestId ?? randomUUID(),
        entityType: "asset",
        entityId: id,
        details: {
          before: {
            expiresOn:
              asset.warrantyExpiresOn?.toISOString().slice(0, 10) ?? null,
            provider: asset.warrantyProvider,
            reference: asset.warrantyReference,
          },
          after: {
            expiresOn: input.expiresOn,
            provider: updated.warrantyProvider,
            reference: updated.warrantyReference,
          },
        },
      });
      return updated;
    });
  }

  private warrantyScope(actor: AccountView) {
    return readsDetails(actor) ? {} : this.technicianAssets(actor);
  }

  private technicianAssets(actor: AccountView): Prisma.AssetWhereInput {
    return { incidents: { some: { technicianId: actor.id, closedAt: null } } };
  }

  async change(id: string, input: ChangeIncident, request: AuthRequest) {
    if (
      actionFields.some(
        (field) =>
          input[field] != null && !allowedFields[input.action].includes(field),
      )
    )
      throw new BadRequestException();
    const decision = input.action === "approve" || input.action === "reject";
    return this.db.$transaction(async (tx) => {
      await protectReferences(tx);
      const actor = await checkActor(tx, request);
      const technician =
        !decision &&
        actor.roles.includes("TECHNICIAN") &&
        technicianActions.has(input.action);
      if (
        !actor.roles.includes(decision ? "EXECUTIVE" : "IT_HEAD") &&
        !technician
      )
        throw new ForbiddenException();
      const identity = await tx.assetIncident.findUnique({
        where: { id },
        select: { assetId: true },
      });
      if (!identity) throw new NotFoundException();
      await lockAsset(tx, identity.assetId);
      const incident = await tx.assetIncident.findUniqueOrThrow({
        where: { id },
      });
      if (
        !decision &&
        !actor.roles.includes("IT_HEAD") &&
        incident.technicianId !== actor.id
      )
        throw new NotFoundException();
      if (!allowedStates[input.action].includes(incident.state))
        throw new ConflictException();
      if (decision && incident.proposerId === actor.id)
        throw new ForbiddenException();
      const at = await databaseTime(tx);
      const data = await this.transition(tx, incident, input, actor, at);
      const updated = await tx.assetIncident.update({
        where: { id },
        data,
        select: view,
      });
      await this.log(tx, request, actor.id, id, input.action, {
        assetId: incident.assetId,
        previousState: incident.state,
        state: updated.state,
        notes: input.notes.trim(),
        ...this.actionDetails(input, incident),
      });
      return updated;
    });
  }

  private async transition(
    tx: Tx,
    incident: Prisma.AssetIncidentGetPayload<object>,
    input: ChangeIncident,
    actor: AccountView,
    at: Date,
  ): Promise<Prisma.AssetIncidentUncheckedUpdateInput> {
    const assetId = incident.assetId;
    switch (input.action) {
      case "inspect":
      case "recover":
        await this.move(tx, assetId, input.locationCode);
        return {
          state: "INSPECTING",
          inspectionAt: at,
          repairStartedAt: null,
          repairFinishedAt: null,
          vendorCode: null,
          repairCost: null,
        };
      case "repair":
        if (
          input.vendorCode &&
          !(await tx.vendor.findFirst({
            where: { code: input.vendorCode, active: true },
            select: { code: true },
          }))
        )
          throw new ConflictException();
        await this.move(tx, assetId, input.locationCode);
        return {
          state: "REPAIRING",
          vendorCode: input.vendorCode,
          repairStartedAt: at,
        };
      case "repaired":
      case "unrepairable":
        if (
          (input.repairCost !== undefined && !incident.repairStartedAt) ||
          (incident.vendorCode && input.repairCost === undefined)
        )
          throw new BadRequestException();
        return {
          state: input.action === "repaired" ? "REPAIRED" : "UNREPAIRABLE",
          repairFinishedAt: incident.repairStartedAt ? at : undefined,
          repairCost: input.repairCost,
        };
      case "missing":
        await tx.asset.update({
          where: { id: assetId },
          data: { status: "MISSING", version: { increment: 1 } },
        });
        return { state: "MISSING" };
      case "release":
        await this.release(tx, assetId, input, actor, at);
        return { state: "RELEASED", closedAt: at };
      case "propose": {
        if (
          !input.disposition ||
          !input.evidenceRef ||
          (incident.state === "MISSING") !== (input.disposition === "LOSS")
        )
          throw new BadRequestException();
        return {
          state: "PROPOSED",
          proposerId: actor.id,
          disposition: input.disposition,
          proposalReason: input.notes.trim(),
          evidenceRef: input.evidenceRef,
        };
      }
      case "reject":
        return {
          state: incident.disposition === "LOSS" ? "MISSING" : "UNREPAIRABLE",
          proposerId: null,
          disposition: null,
          proposalReason: null,
          evidenceRef: null,
        };
      case "approve":
        await tx.assetAssignment.updateMany({
          where: { assetId, ...openCustody },
          data: { dispositionAt: at, dispositionId: incident.id },
        });
        await tx.asset.update({
          where: { id: assetId },
          data: {
            status: incident.disposition === "LOSS" ? "LOST" : "RETIRED",
            version: { increment: 1 },
          },
        });
        return { state: "FINALIZED", closedAt: at };
    }
  }

  private async move(tx: Tx, assetId: string, code?: string) {
    if (!code) throw new BadRequestException();
    await ensureUsableLocation(tx, code);
    await tx.asset.update({
      where: { id: assetId },
      data: {
        status: "UNDER_MAINTENANCE",
        physicalLocationCode: code,
        version: { increment: 1 },
      },
    });
  }

  private async release(
    tx: Tx,
    assetId: string,
    input: ChangeIncident,
    actor: AccountView,
    at: Date,
  ) {
    const { locationCode, condition, destination } = input;
    if (!locationCode || !condition || condition === "DAMAGED" || !destination)
      throw new BadRequestException();
    await ensureUsableLocation(tx, locationCode);
    const assignment = await tx.assetAssignment.findFirst({
      where: { assetId, ...openCustody },
      select: { id: true, employeeRef: true, delegateRef: true },
    });
    if (destination === "holder") {
      const employeeRef = assignment?.employeeRef ?? assignment?.delegateRef;
      if (
        !employeeRef ||
        !(await tx.employee.findFirst({
          where: { ...eligibleEmployee, employeeRef },
          select: { employeeRef: true },
        }))
      )
        throw new ConflictException();
    } else if (assignment) {
      await tx.assetAssignment.update({
        where: { id: assignment.id },
        data: {
          returnedAt: at,
          returnedById: actor.id,
          returnedByName: actor.displayName,
          returnCondition: condition,
          returnLocationCode: locationCode,
        },
      });
    }
    await tx.asset.update({
      where: { id: assetId },
      data: {
        status: destination === "holder" ? "ASSIGNED" : "IN_STOCK",
        physicalLocationCode: locationCode,
        condition,
        version: { increment: 1 },
      },
    });
  }

  private actionDetails(
    input: ChangeIncident,
    incident: Prisma.AssetIncidentGetPayload<object>,
  ): Prisma.InputJsonObject {
    return {
      ...(input.locationCode ? { locationCode: input.locationCode } : {}),
      ...(input.vendorCode ? { vendorCode: input.vendorCode } : {}),
      ...(input.repairCost !== undefined
        ? { repairCost: input.repairCost }
        : {}),
      ...(input.condition ? { condition: input.condition } : {}),
      ...(input.destination ? { destination: input.destination } : {}),
      ...(input.disposition || incident.disposition
        ? { disposition: input.disposition ?? incident.disposition }
        : {}),
      ...(input.evidenceRef || incident.evidenceRef
        ? { evidenceRef: input.evidenceRef ?? incident.evidenceRef }
        : {}),
    };
  }

  async history(id: string, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      if (!readsDetails(actor) && !actor.roles.includes("TECHNICIAN"))
        throw new ForbiddenException();
      if (
        !(await tx.assetIncident.findFirst({
          where: {
            id,
            ...(!readsDetails(actor) ? { technicianId: actor.id } : {}),
          },
          select: { id: true },
        }))
      )
        throw new NotFoundException();
      const events = await tx.auditEvent.findMany({
        where: { entityType: "asset-incident", entityId: id },
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        take: 100,
        select: {
          id: true,
          action: true,
          actorId: true,
          occurredAt: true,
          details: true,
        },
      });
      const accounts = await tx.account.findMany({
        where: {
          id: {
            in: events.flatMap((event) =>
              event.actorId ? [event.actorId] : [],
            ),
          },
        },
        select: { id: true, displayName: true },
      });
      const names = new Map(
        accounts.map((account) => [account.id, account.displayName]),
      );
      return events.map(({ actorId, ...event }) => ({
        ...event,
        actor: actorId ? (names.get(actorId) ?? actorId) : null,
      }));
    });
  }

  async uploadPhoto(id: string, file: Photo | undefined, request: AuthRequest) {
    if (
      !file ||
      file.size < 16 ||
      file.size > maxPhotoBytes ||
      !photoSignature(file)
    )
      throw new BadRequestException();
    return this.db.$transaction(async (tx) => {
      await protectReferences(tx);
      const actor = await checkActor(tx, request);
      const incident = await tx.assetIncident.findFirst({
        where: {
          id,
          ...(actor.roles.includes("IT_HEAD") ? {} : { reporterId: actor.id }),
        },
        select: { assetId: true, state: true },
      });
      if (!incident) throw new NotFoundException();
      await lockAsset(tx, incident.assetId);
      const live = await tx.assetIncident.findUniqueOrThrow({
        where: { id },
        select: { closedAt: true },
      });
      if (
        live.closedAt ||
        (await tx.assetFaultPhoto.findUnique({
          where: { incidentId: id },
          select: { incidentId: true },
        }))
      ) {
        throw new ConflictException();
      }
      const uploaded = await tx.assetFaultPhoto.create({
        data: {
          incidentId: id,
          mime: file.mimetype,
          content: new Uint8Array(file.buffer),
        },
        select: { incidentId: true },
      });
      await this.log(tx, request, actor.id, id, "photo_uploaded", {
        bytes: file.size,
      });
      return uploaded;
    });
  }

  async downloadPhoto(id: string, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const photo = await tx.assetFaultPhoto.findFirst({
        where: { incidentId: id, incident: scope(actor) },
        select: { mime: true, content: true },
      });
      if (!photo) throw new NotFoundException();
      await this.log(tx, request, actor.id, id, "photo_downloaded");
      return photo;
    });
  }

  private log(
    tx: Tx,
    request: AuthRequest,
    actorId: string,
    id: string,
    action: string,
    details?: Prisma.InputJsonObject,
  ) {
    return this.audit.append(tx, {
      actorId,
      action: `asset.incident_${action}`,
      entityType: "asset-incident",
      entityId: id,
      requestId: request.requestId ?? randomUUID(),
      details,
    });
  }
}
