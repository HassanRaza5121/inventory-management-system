import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  canReviewAssets,
  checkActor,
  requireStore,
} from "../assets/asset-access";
import {
  assetView,
  openCustody,
  ownHandover,
} from "../assets/asset-read.service";
import { AuditService } from "../audit/audit.service";
import { AccountView, AuthRequest } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { Prisma } from "../generated/prisma/client";
import { LabelBatch } from "./dto";
import { PrintedLabel } from "./label-pdf";

type Tx = Prisma.TransactionClient;

function expand(raw: string) {
  return [
    raw.slice(0, 8),
    raw.slice(8, 12),
    raw.slice(12, 16),
    raw.slice(16, 20),
    raw.slice(20),
  ]
    .join("-")
    .toLowerCase();
}

@Injectable()
export class LabelService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  lookup(code: string, request: AuthRequest) {
    return this.db.$transaction(async (tx) => {
      const actor = await checkActor(tx, request);
      return this.find(tx, code.toUpperCase(), actor);
    });
  }

  async print(
    input: LabelBatch,
    request: AuthRequest,
  ): Promise<PrintedLabel[]> {
    if (input.layout === "single" && input.codes.length !== 1)
      throw new BadRequestException();
    const codes = input.codes.map((code) => code.toUpperCase());
    if (new Set(codes).size !== codes.length) throw new BadRequestException();
    return this.db.$transaction(
      async (tx) => {
        const actor = requireStore(await checkActor(tx, request));
        const labels: PrintedLabel[] = [];
        for (const code of codes) {
          const result = await this.find(tx, code, actor);
          labels.push({
            barcode: result.barcode,
            text: result.code,
            caption:
              result.kind === "asset"
                ? "Asset"
                : result.kind === "item"
                  ? "Consumable item"
                  : "Storage bin",
          });
        }
        if (
          new Set(labels.map(({ barcode }) => barcode)).size !== labels.length
        )
          throw new BadRequestException();
        await this.audit.append(tx, {
          actorId: actor.id,
          action: "inventory.labels_requested",
          entityType: "inventory-labels",
          entityId: randomUUID(),
          requestId: request.requestId ?? randomUUID(),
          details: {
            layout: input.layout,
            labels: labels.map(({ barcode }) => barcode),
          },
        });
        return labels;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 20_000,
      },
    );
  }

  private async find(tx: Tx, code: string, actor: AccountView) {
    if (code.startsWith("I:") || code.startsWith("L:")) {
      if (!canReviewAssets(actor)) throw new NotFoundException();
      const ref = code.slice(2);
      if (code.startsWith("I:")) {
        const item = await tx.itemDefinition.findFirst({
          where: {
            code: ref,
            active: true,
            category: {
              kind: "CONSUMABLE",
              active: true,
              group: { active: true },
            },
          },
          select: { name: true, baseUnit: true },
        });
        if (!item) throw new NotFoundException();
        return { kind: "item" as const, code: ref, barcode: code, ...item };
      }
      const location = await tx.location.findFirst({
        where: { code: ref, active: true, kind: "BIN" },
        select: { name: true },
      });
      if (!location) throw new NotFoundException();
      return {
        kind: "bin" as const,
        code: ref,
        barcode: code,
        name: location.name,
      };
    }

    const key = code.startsWith("A:")
      ? { id: expand(code.slice(2)) }
      : { tag: code };
    const asset = await tx.asset.findFirst({
      where: {
        ...key,
        ...(canReviewAssets(actor)
          ? {}
          : {
              assignments: {
                some: { ...openCustody, ...ownHandover(actor.employeeRef) },
              },
            }),
      },
      select: assetView,
    });
    if (!asset) throw new NotFoundException();
    return {
      kind: "asset" as const,
      code: asset.tag,
      barcode: "A:" + asset.id.replaceAll("-", "").toUpperCase(),
      name: asset.item.name,
      status: asset.status,
      location: asset.physicalLocation.name,
    };
  }
}
