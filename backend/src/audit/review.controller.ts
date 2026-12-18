import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import {
  IsISO8601,
  IsOptional,
  IsUUID,
  Matches,
  MaxLength,
} from "class-validator";
import { checkActor } from "../assets/asset-access";
import { AuthRequest, SessionGuard } from "../auth/access";
import { referencePattern } from "../catalog/dto";
import { DatabaseService } from "../database/database.service";
import { Prisma } from "../generated/prisma/client";
import { AuditService } from "./audit.service";
import { randomUUID } from "node:crypto";

class AuditQuery {
  @IsOptional()
  @IsUUID()
  after?: string;

  @IsOptional()
  @IsUUID()
  requestId?: string;

  @IsOptional()
  @Matches(/^[a-z0-9_.-]+$/)
  @MaxLength(100)
  action?: string;

  @IsOptional()
  @Matches(/^[a-z0-9_.-]+$/)
  @MaxLength(100)
  entityType?: string;

  @IsOptional()
  @Matches(referencePattern)
  employeeRef?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/^20\d\d-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  @Matches(/^20\d\d-\d{2}-\d{2}$/)
  through?: string;
}

const header = {
  id: true,
  actorId: true,
  action: true,
  entityType: true,
  entityId: true,
  requestId: true,
  occurredAt: true,
} satisfies Prisma.AuditEventSelect;
const sensitiveKey =
  /password|secret|token|verifier|credential|authorization|cookie|privatekey/i;
function redact(value: Prisma.JsonValue): Prisma.JsonValue {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [
        key,
        sensitiveKey.test(key.replace(/[^a-z]/gi, ""))
          ? "[redacted]"
          : redact(field ?? null),
      ]),
    );
  }
  return value;
}

@Controller("audit")
@UseGuards(SessionGuard)
export class AuditReviewController {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private async reader(tx: Prisma.TransactionClient, request: AuthRequest) {
    const actor = await checkActor(tx, request);
    if (
      !actor.roles.includes("EXECUTIVE") &&
      !actor.roles.includes("SUPER_ADMIN")
    )
      throw new ForbiddenException();
    return actor;
  }

  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Query() query: AuditQuery, @Req() request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        await this.reader(tx, request);
        const end = query.through
          ? new Date(Date.parse(query.through) + 86400000)
          : new Date(Date.now() + 1000);
        const start = query.from
          ? new Date(query.from)
          : new Date(end.getTime() - 30 * 86400000);
        if (start >= end || end.getTime() - start.getTime() > 366 * 86400000)
          throw new BadRequestException();
        const actor = query.employeeRef
          ? await tx.account.findUnique({
              where: { employeeRef: query.employeeRef },
              select: { id: true },
            })
          : undefined;
        if (query.employeeRef && !actor) return { items: [], nextCursor: null };
        const cutoff = query.after
          ? await tx.auditEvent.findUnique({
              where: { id: query.after },
              select: { occurredAt: true, id: true },
            })
          : undefined;
        if (query.after && !cutoff) throw new NotFoundException();
        const rows = await tx.auditEvent.findMany({
          where: {
            occurredAt: { gte: start, lt: end },
            requestId: query.requestId,
            action: query.action ? { startsWith: query.action } : undefined,
            entityType: query.entityType,
            actorId: actor?.id,
            ...(cutoff
              ? {
                  OR: [
                    { occurredAt: { lt: cutoff.occurredAt } },
                    { occurredAt: cutoff.occurredAt, id: { lt: cutoff.id } },
                  ],
                }
              : {}),
          },
          select: header,
          orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
          take: 51,
        });
        const ids = rows.flatMap(({ actorId }) =>
          actorId &&
          /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(actorId)
            ? [actorId]
            : [],
        );
        const accounts = ids.length
          ? await tx.account.findMany({
              where: { id: { in: ids } },
              select: { id: true, displayName: true, employeeRef: true },
            })
          : [];
        const people = new Map(accounts.map(({ id, ...name }) => [id, name]));
        return {
          items: rows.slice(0, 50).map((row) => ({
            ...row,
            actor: row.actorId ? (people.get(row.actorId) ?? null) : null,
          })),
          nextCursor: rows.length > 50 ? rows[49].id : null,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  detail(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await this.reader(tx, request);
      const row = await tx.auditEvent.findUnique({
        where: { id },
        select: { ...header, details: true },
      });
      if (!row) throw new NotFoundException();
      await this.audit.append(tx, {
        actorId: actor.id,
        action: "audit.event_reviewed",
        entityType: "audit-event",
        entityId: id,
        requestId: request.requestId ?? randomUUID(),
      });
      return { ...row, details: redact(row.details) };
    });
  }
}
