import { createHash, randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import { AuthRequest } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { canReviewAssets, checkActor, protectReferences } from "./asset-access";
import { ownHandover } from "./asset-read.service";

export const maxEvidenceBytes = 2 * 1024 * 1024;

export type EvidenceUpload = { buffer: Buffer; size: number; mimetype: string };

@Injectable()
export class HandoverEvidenceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async upload(
    assignmentId: string,
    file: EvidenceUpload | undefined,
    request: AuthRequest,
  ) {
    if (
      !file ||
      file.size < 16 ||
      file.size > maxEvidenceBytes ||
      file.mimetype !== "application/pdf" ||
      !/^%PDF-\d\.\d/.test(file.buffer.subarray(0, 8).toString("ascii")) ||
      !file.buffer.subarray(-128).toString("latin1").trimEnd().endsWith("%%EOF")
    ) {
      throw new BadRequestException();
    }
    const digest = createHash("sha256").update(file.buffer).digest("hex");
    return this.db.$transaction(async (tx) => {
      await protectReferences(tx);
      const actor = await checkActor(tx, request);
      await tx.$queryRaw`SELECT id FROM asset_assignments WHERE id = ${assignmentId}::uuid FOR UPDATE`;
      const stores = actor.roles.includes("STORE_ADMIN");
      const assignment = await tx.assetAssignment.findFirst({
        where: {
          id: assignmentId,
          ...(stores
            ? {}
            : {
                ...ownHandover(actor.employeeRef),
                transferredAt: null,
                returnedAt: null,
              }),
        },
        select: { id: true },
      });
      if (!assignment) throw new NotFoundException();
      const evidence = await tx.handoverEvidence.findMany({
        where: { assignmentId },
        select: { id: true, digest: true, createdAt: true },
      });
      const existing = evidence.find((entry) => entry.digest === digest);
      if (existing) return { id: existing.id, createdAt: existing.createdAt };
      if (evidence.length >= 3) throw new ConflictException();
      const uploaded = await tx.handoverEvidence.create({
        data: {
          assignmentId,
          actorId: actor.id,
          digest,
          content: new Uint8Array(file.buffer),
        },
        select: { id: true, createdAt: true },
      });
      await this.audit.append(tx, {
        action: "asset.handover_evidence_uploaded",
        actorId: actor.id,
        entityType: "asset-assignment",
        entityId: assignmentId,
        requestId: request.requestId ?? randomUUID(),
        details: { evidenceId: uploaded.id, bytes: file.size },
      });
      return uploaded;
    });
  }

  async download(assignmentId: string, id: string, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      const result = await tx.handoverEvidence.findFirst({
        where: {
          id,
          assignmentId,
          assignment: canReviewAssets(actor)
            ? {}
            : ownHandover(actor.employeeRef),
        },
        select: { content: true },
      });
      if (!result) throw new NotFoundException();
      await this.audit.append(tx, {
        action: "asset.handover_evidence_downloaded",
        actorId: actor.id,
        entityType: "asset-assignment",
        entityId: assignmentId,
        requestId: request.requestId ?? randomUUID(),
        details: { evidenceId: id },
      });
      return result.content;
    });
  }
}
