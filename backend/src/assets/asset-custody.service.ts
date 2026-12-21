import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AccountView, AuthRequest } from "../auth/access";
import { tokenHash } from "../auth/tokens";
import { dateOnly, DueDateInput } from "../deadlines/calendar";
import { DatabaseService } from "../database/database.service";
import {
  AssetCondition,
  AssetStatus,
  HandoverResponse,
  ItemKind,
  LocationKind,
  Prisma,
} from "../generated/prisma/client";
import { checkActor, protectReferences, requireStore } from "./asset-access";
import {
  assetView,
  eligibleEmployee,
  handoverView,
  ownHandover,
  openCustody,
} from "./asset-read.service";
import {
  IssueAsset,
  RegisterAsset,
  RespondToHandover,
  ReturnAsset,
  RequestAssetReturn,
  TransferAsset,
} from "./dto";

const usableLocationKinds = [
  LocationKind.ROOM,
  LocationKind.AREA,
  LocationKind.BIN,
];

function storageStatus(condition: AssetCondition): AssetStatus {
  return condition === AssetCondition.DAMAGED
    ? AssetStatus.UNDER_MAINTENANCE
    : AssetStatus.IN_STOCK;
}

export async function ensureUsableLocation(
  tx: Prisma.TransactionClient,
  code: string,
): Promise<void> {
  const location = await tx.location.findFirst({
    where: { code, active: true, kind: { in: usableLocationKinds } },
    select: { code: true },
  });
  if (!location) throw new ConflictException();
}

export async function lockAsset(
  tx: Prisma.TransactionClient,
  id: string,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "assets" WHERE id = ${id}::uuid FOR UPDATE`;
}

async function nextTag(
  tx: Prisma.TransactionClient,
  groupCode: string,
  categoryCode: string,
): Promise<string> {
  const [counter] = await tx.$queryRaw<{ last_value: bigint }[]>`
    INSERT INTO "asset_tag_counters" ("group_code", "category_code", "last_value")
    VALUES (${groupCode}, ${categoryCode}, 1)
    ON CONFLICT ("group_code", "category_code") DO UPDATE
      SET "last_value" = "asset_tag_counters"."last_value" + 1
    RETURNING "last_value"
  `;
  return `${groupCode}.${categoryCode}.${counter.last_value.toString().padStart(6, "0")}`;
}

async function existingRegistration(
  tx: Prisma.TransactionClient,
  requestKey: string,
  registrationHash: string,
  actorId: string,
) {
  const existing = await tx.asset.findUnique({
    where: { registrationKey: requestKey },
    select: { id: true, registrationHash: true, registeredById: true },
  });
  if (!existing) return null;
  if (
    existing.registrationHash !== registrationHash ||
    existing.registeredById !== actorId
  ) {
    throw new ConflictException();
  }
  return tx.asset.findUniqueOrThrow({
    where: { id: existing.id },
    select: assetView,
  });
}

export async function databaseTime(
  tx: Prisma.TransactionClient,
): Promise<Date> {
  const [row] = await tx.$queryRaw<
    { at: Date }[]
  >`SELECT clock_timestamp()::timestamptz(3) AS at`;
  return row.at;
}

@Injectable()
export class AssetCustodyService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async register(input: RegisterAsset, request: AuthRequest) {
    requireStore(request.sessionAccount);
    const serial = input.serial?.trim() ?? null;
    const legacyIdentifier = input.legacyIdentifier?.trim() ?? null;
    const requestKey = input.requestKey.toLowerCase();
    const registrationHash = tokenHash(
      JSON.stringify([
        input.itemCode,
        input.locationCode,
        input.condition,
        serial,
        legacyIdentifier,
      ]),
    );
    try {
      return await this.database.$transaction(async (tx) => {
        const actor = requireStore(await checkActor(tx, request));
        await protectReferences(tx);
        const earlier = await existingRegistration(
          tx,
          requestKey,
          registrationHash,
          actor.id,
        );
        if (earlier) return earlier;
        return this.registerWithinTransaction(
          tx,
          input,
          actor,
          request.requestId ?? randomUUID(),
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const actor = requireStore(await checkActor(this.database, request));
        const known = await existingRegistration(
          this.database,
          requestKey,
          registrationHash,
          actor.id,
        );
        if (known) return known;
        throw new ConflictException();
      }
      throw error;
    }
  }

  async registerWithinTransaction(
    tx: Prisma.TransactionClient,
    input: RegisterAsset,
    actor: AccountView,
    requestId: string,
  ) {
    const serial = input.serial?.trim() ?? null;
    const legacyIdentifier = input.legacyIdentifier?.trim() ?? null;
    const requestKey = input.requestKey.toLowerCase();
    const registrationHash = tokenHash(
      JSON.stringify([
        input.itemCode,
        input.locationCode,
        input.condition,
        serial,
        legacyIdentifier,
      ]),
    );
    const item = await tx.itemDefinition.findFirst({
      where: {
        code: input.itemCode,
        active: true,
        category: {
          active: true,
          kind: ItemKind.ASSET,
          group: { active: true },
        },
      },
      include: { category: { select: { code: true, parentCode: true } } },
    });
    if (!item) throw new ConflictException();
    await ensureUsableLocation(tx, input.locationCode);
    const tag = await nextTag(tx, item.category.parentCode, item.category.code);
    const asset = await tx.asset.create({
      data: {
        tag,
        itemCode: item.code,
        serial,
        legacyIdentifier,
        condition: input.condition,
        status: storageStatus(input.condition),
        physicalLocationCode: input.locationCode,
        registrationKey: requestKey,
        registrationHash,
        registeredById: actor.id,
      },
      select: assetView,
    });
    await this.audit.append(tx, {
      action: "asset.registered",
      actorId: actor.id,
      entityType: "asset",
      entityId: asset.id,
      requestId: requestId,
      details: { status: asset.status, location: input.locationCode },
    });
    return asset;
  }

  async issue(assetId: string, input: IssueAsset, request: AuthRequest) {
    requireStore(request.sessionAccount);
    return this.database
      .$transaction(async (tx) => {
        await protectReferences(tx);
        const actor = requireStore(await checkActor(tx, request));
        return this.issueWithinTransaction(
          tx,
          assetId,
          input,
          actor,
          request.requestId ?? randomUUID(),
        );
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        )
          throw new ConflictException();
        throw error;
      });
  }

  async issueWithinTransaction(
    tx: Prisma.TransactionClient,
    assetId: string,
    input: IssueAsset,
    actor: AccountView,
    requestId: string,
  ) {
    await lockAsset(tx, assetId);
    const asset = await tx.asset.findUnique({
      where: { id: assetId },
      include: {
        item: { include: { category: { include: { group: true } } } },
      },
    });
    if (!asset) throw new NotFoundException();
    if (
      asset.status !== AssetStatus.IN_STOCK ||
      asset.version !== input.expectedVersion ||
      !asset.item.active ||
      !asset.item.category.active ||
      !asset.item.category.group.active
    )
      throw new ConflictException();
    await ensureUsableLocation(tx, asset.physicalLocationCode);
    if (asset.physicalLocationCode !== input.locationCode)
      await ensureUsableLocation(tx, input.locationCode);
    const employee = await tx.employee.findFirst({
      where: { employeeRef: input.employeeRef, ...eligibleEmployee },
      select: { employeeRef: true, displayName: true },
    });
    if (!employee) throw new ConflictException();

    const assignment = await tx.assetAssignment.create({
      data: {
        assetId,
        employeeRef: employee.employeeRef,
        custodianName: employee.displayName,
        issuedById: actor.id,
        issuedByName: actor.displayName,
        issueCondition: asset.condition,
        issueLocationCode: input.locationCode,
        returnDueOn: input.returnDueOn ? dateOnly(input.returnDueOn) : null,
      },
      select: handoverView,
    });
    await tx.asset.update({
      where: { id: assetId },
      data: {
        status: AssetStatus.ASSIGNED,
        version: { increment: 1 },
        physicalLocationCode: input.locationCode,
      },
    });
    await this.audit.append(tx, {
      action: "asset.issued",
      actorId: actor.id,
      entityType: "asset",
      entityId: assetId,
      requestId: requestId,
      details: {
        assignmentId: assignment.id,
        location: input.locationCode,
        returnDueOn: input.returnDueOn ?? null,
      },
    });
    return assignment;
  }

  async transfer(assetId: string, input: TransferAsset, request: AuthRequest) {
    requireStore(request.sessionAccount);
    const targets = [
      input.employeeRef,
      input.departmentCode,
      input.custodyLocationCode,
    ].filter(Boolean);
    if (
      targets.length !== 1 ||
      Boolean(input.employeeRef) === Boolean(input.delegateRef)
    )
      throw new BadRequestException();
    return this.database.$transaction(async (tx) => {
      await protectReferences(tx);
      await lockAsset(tx, assetId);
      const actor = requireStore(await checkActor(tx, request));
      const current = await tx.assetAssignment.findFirst({
        where: { id: input.assignmentId, assetId },
        include: { asset: true },
      });
      if (!current) throw new NotFoundException();
      if (
        current.returnedAt ||
        current.transferredAt ||
        current.dispositionAt ||
        current.asset.status !== "ASSIGNED" ||
        current.asset.version !== input.expectedVersion
      ) {
        throw new ConflictException();
      }
      if (
        (current.employeeRef && current.employeeRef === input.employeeRef) ||
        (current.departmentCode &&
          current.departmentCode === input.departmentCode &&
          current.delegateRef === input.delegateRef) ||
        (current.custodyLocationCode &&
          current.custodyLocationCode === input.custodyLocationCode &&
          current.delegateRef === input.delegateRef)
      ) {
        throw new ConflictException();
      }
      await ensureUsableLocation(tx, input.locationCode);
      const recipient = await this.transferRecipient(tx, input);
      const at = await databaseTime(tx);
      await tx.assetAssignment.update({
        where: { id: current.id },
        data: {
          transferredAt: at,
          transferredById: actor.id,
          transferredByName: actor.displayName,
          transferReason: input.reason.trim(),
        },
      });
      const next = await tx.assetAssignment.create({
        data: {
          assetId,
          transferFromId: current.id,
          employeeRef: input.employeeRef,
          departmentCode: input.departmentCode,
          custodyLocationCode: input.custodyLocationCode,
          delegateRef: input.delegateRef,
          custodianName: recipient,
          issuedAt: at,
          returnDueOn: current.returnDueOn,
          issuedById: actor.id,
          issuedByName: actor.displayName,
          issueCondition: current.asset.condition,
          issueLocationCode: input.locationCode,
        },
        select: handoverView,
      });
      await tx.asset.update({
        where: { id: assetId },
        data: {
          physicalLocationCode: input.locationCode,
          version: { increment: 1 },
        },
      });
      await this.audit.append(tx, {
        action: "asset.transferred",
        actorId: actor.id,
        entityType: "asset",
        entityId: assetId,
        requestId: request.requestId ?? randomUUID(),
        details: { previousAssignmentId: current.id, newAssignmentId: next.id },
      });
      return next;
    });
  }

  private async transferRecipient(
    tx: Prisma.TransactionClient,
    input: TransferAsset,
  ): Promise<string> {
    const employee = await tx.employee.findFirst({
      where: {
        employeeRef: input.employeeRef ?? input.delegateRef,
        ...eligibleEmployee,
      },
      select: {
        displayName: true,
        orgUnit: { select: { code: true, parentCode: true, active: true } },
      },
    });
    if (!employee) throw new ConflictException();
    if (input.employeeRef) return employee.displayName;
    if (input.departmentCode) {
      const unit = await tx.orgUnit.findFirst({
        where: { code: input.departmentCode, active: true, kind: "DEPARTMENT" },
      });
      if (
        !unit ||
        !employee.orgUnit?.active ||
        (employee.orgUnit.code !== unit.code &&
          employee.orgUnit.parentCode !== unit.code)
      )
        throw new ConflictException();
      return unit.name;
    }
    if (!input.custodyLocationCode) throw new BadRequestException();
    await ensureUsableLocation(tx, input.custodyLocationCode);
    return (
      await tx.location.findUniqueOrThrow({
        where: { code: input.custodyLocationCode },
        select: { name: true },
      })
    ).name;
  }

  async setReturnDue(
    assignmentId: string,
    input: DueDateInput,
    request: AuthRequest,
  ) {
    requireStore(request.sessionAccount);
    if (input.dueOn === undefined) throw new BadRequestException();
    const returnDueOn = input.dueOn ? dateOnly(input.dueOn) : null;
    return this.database.$transaction(async (tx) => {
      await protectReferences(tx);
      const actor = requireStore(await checkActor(tx, request));
      const assignment = await tx.assetAssignment.findUnique({
        where: { id: assignmentId },
        select: { assetId: true },
      });
      if (!assignment) throw new NotFoundException();
      await lockAsset(tx, assignment.assetId);
      const current = await tx.assetAssignment.findFirst({
        where: { id: assignmentId, ...openCustody },
        select: handoverView,
      });
      if (!current) throw new ConflictException();
      if (current.returnDueOn?.getTime() === returnDueOn?.getTime())
        return current;
      const updated = await tx.assetAssignment.update({
        where: { id: assignmentId },
        data: { returnDueOn },
        select: handoverView,
      });
      await this.audit.append(tx, {
        action: "asset.return_due_updated",
        actorId: actor.id,
        entityType: "asset",
        entityId: assignment.assetId,
        requestId: request.requestId ?? randomUUID(),
        details: {
          assignmentId,
          previous: current.returnDueOn?.toISOString().slice(0, 10) ?? null,
          dueOn: input.dueOn ?? null,
        },
      });
      return updated;
    });
  }

  async respond(
    assignmentId: string,
    input: RespondToHandover,
    request: AuthRequest,
  ) {
    const employeeRef = request.sessionAccount?.employeeRef;
    if (!employeeRef) throw new NotFoundException();
    const reason = input.reason?.trim() ?? null;
    if ((input.response === HandoverResponse.DISPUTED) !== Boolean(reason))
      throw new BadRequestException();
    return this.database.$transaction(async (tx) => {
      const scope = { id: assignmentId, ...ownHandover(employeeRef) };
      const assignment = await tx.assetAssignment.findFirst({
        where: scope,
        select: { assetId: true },
      });
      if (!assignment) throw new NotFoundException();
      await lockAsset(tx, assignment.assetId);
      const actor = await checkActor(tx, request);
      if (actor.employeeRef !== employeeRef) throw new NotFoundException();
      const current = await tx.assetAssignment.findFirst({ where: scope });
      if (!current) throw new NotFoundException();
      if (
        current.returnedAt ||
        current.transferredAt ||
        current.dispositionAt ||
        current.response
      )
        throw new ConflictException();
      const result = await tx.assetAssignment.update({
        where: { id: assignmentId },
        data: {
          response: input.response,
          responseReason: reason,
          respondedAt: await databaseTime(tx),
          respondedById: actor.id,
        },
        select: handoverView,
      });
      await this.audit.append(tx, {
        action:
          input.response === HandoverResponse.ACKNOWLEDGED
            ? "asset.handover_acknowledged"
            : "asset.handover_disputed",
        actorId: actor.id,
        entityType: "asset-assignment",
        entityId: assignmentId,
        requestId: request.requestId ?? randomUUID(),
      });
      return result;
    });
  }

  async requestReturn(
    id: string,
    input: RequestAssetReturn,
    request: AuthRequest,
  ) {
    const ref = request.sessionAccount?.employeeRef;
    if (!ref) throw new NotFoundException();
    const note = input.note.trim();
    return this.database.$transaction(async (tx) => {
      const where = { id, ...ownHandover(ref) };
      const row = await tx.assetAssignment.findFirst({
        where,
        select: { assetId: true },
      });
      if (!row) throw new NotFoundException();
      await lockAsset(tx, row.assetId);
      const actor = await checkActor(tx, request);
      if (actor.employeeRef !== ref) throw new NotFoundException();
      const current = await tx.assetAssignment.findFirst({
        where,
        select: {
          returnedAt: true,
          transferredAt: true,
          dispositionAt: true,
          returnRequestedAt: true,
          returnRequestedById: true,
          returnRequestNote: true,
        },
      });
      if (!current) throw new NotFoundException();
      if (
        current.returnRequestedById === actor.id &&
        current.returnRequestNote === note
      )
        return tx.assetAssignment.findUniqueOrThrow({
          where: { id },
          select: handoverView,
        });
      if (
        current.returnedAt ||
        current.transferredAt ||
        current.dispositionAt ||
        current.returnRequestedAt
      )
        throw new ConflictException();
      const updated = await tx.assetAssignment.update({
        where: { id },
        data: {
          returnRequestedAt: await databaseTime(tx),
          returnRequestedById: actor.id,
          returnRequestNote: note,
        },
        select: handoverView,
      });
      await this.audit.append(tx, {
        action: "asset.return_requested",
        actorId: actor.id,
        entityType: "asset-assignment",
        entityId: id,
        requestId: request.requestId ?? randomUUID(),
        details: { assetId: row.assetId, note },
      });
      return updated;
    });
  }

  async acceptReturn(
    assignmentId: string,
    input: ReturnAsset,
    request: AuthRequest,
  ) {
    requireStore(request.sessionAccount);
    return this.database.$transaction(async (tx) => {
      await protectReferences(tx);
      const assignment = await tx.assetAssignment.findUnique({
        where: { id: assignmentId },
        select: { assetId: true },
      });
      if (!assignment) throw new NotFoundException();
      await lockAsset(tx, assignment.assetId);
      const actor = requireStore(await checkActor(tx, request));
      const current = await tx.assetAssignment.findUnique({
        where: { id: assignmentId },
        include: { asset: true },
      });
      if (!current) throw new NotFoundException();
      if (
        current.returnedAt ||
        current.transferredAt ||
        current.dispositionAt ||
        current.asset.status !== AssetStatus.ASSIGNED
      )
        throw new ConflictException();
      const requiresVerification =
        current.returnRequestedAt ||
        (await tx.clearanceCase.findFirst({
          where: {
            closedAt: null,
            employeeRef: {
              in: [current.employeeRef, current.delegateRef].filter(
                (ref): ref is string => Boolean(ref),
              ),
            },
          },
          select: { id: true },
        }));
      const serial = input.verifiedSerial?.trim() ?? null;
      const accessoriesNote = input.accessoriesNote?.trim() ?? null;
      if (
        requiresVerification ||
        input.verifiedTag ||
        serial ||
        input.accessories ||
        accessoriesNote
      ) {
        if (
          input.verifiedTag !== current.asset.tag ||
          (current.asset.serial ?? null) !== serial ||
          !input.accessories ||
          (input.accessories === "MISSING" && !accessoriesNote)
        )
          throw new BadRequestException();
      }
      await ensureUsableLocation(tx, input.locationCode);
      const status = storageStatus(input.condition);
      const result = await tx.assetAssignment.update({
        where: { id: assignmentId },
        data: {
          returnedAt: await databaseTime(tx),
          returnedById: actor.id,
          returnedByName: actor.displayName,
          returnCondition: input.condition,
          returnLocationCode: input.locationCode,
          returnVerifiedSerial: serial,
          returnAccessories: input.accessories,
          returnAccessoriesNote: accessoriesNote,
        },
        select: handoverView,
      });
      await tx.asset.update({
        where: { id: current.assetId },
        data: {
          status,
          condition: input.condition,
          physicalLocationCode: input.locationCode,
          version: { increment: 1 },
        },
      });
      await this.audit.append(tx, {
        action: "asset.return_accepted",
        actorId: actor.id,
        entityType: "asset",
        entityId: current.assetId,
        requestId: request.requestId ?? randomUUID(),
        details: {
          assignmentId,
          condition: input.condition,
          status,
          location: input.locationCode,
          verifiedTag: input.verifiedTag ?? null,
          accessories: input.accessories ?? null,
        },
      });
      return result;
    });
  }
}
