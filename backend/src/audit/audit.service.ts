import { Injectable } from "@nestjs/common";
import { Prisma } from "../generated/prisma/client";

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  details?: Prisma.InputJsonObject;
}

@Injectable()
export class AuditService {
  // Call inside the same transaction as the underlying business change.
  async append(
    transaction: Prisma.TransactionClient,
    event: AuditEntry,
  ): Promise<void> {
    await transaction.auditEvent.create({
      data: {
        actorId: event.actorId,
        action: event.action,
        entityType: event.entityType,
        entityId: event.entityId,
        requestId: event.requestId,
        details: event.details,
      },
    });
  }
}
