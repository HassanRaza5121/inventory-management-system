import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { AuthRequest } from "../auth/access";
import { DatabaseService } from "../database/database.service";
import { AppRole, ItemKind, Prisma } from "../generated/prisma/client";
import {
  authorizeStockWrite,
  lockStockItem,
  requireStockReader,
} from "./stock-access";
import { ConversionInput, ReorderInput, ScaleInput } from "./dto";
import {
  asCode,
  checkLocations,
  getScale,
  usableItem,
  validateQuantity,
} from "./stock-rules";

@Injectable()
export class StockSettingsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async itemSettings(rawCode: string, request: AuthRequest) {
    requireStockReader(request.sessionAccount);
    const code = asCode(rawCode);
    const item = await this.database.itemDefinition.findFirst({
      where: { code, category: { kind: ItemKind.CONSUMABLE } },
      select: {
        code: true,
        name: true,
        baseUnit: true,
        stockPolicy: { select: { scale: true } },
      },
    });
    if (!item) throw new NotFoundException();
    // Pilot items have a short controlled unit list. The write path caps new units.
    const conversions = await this.database.stockUnitConversion.findMany({
      where: { itemCode: code },
      select: { unit: true, factor: true, active: true },
      take: 50,
      orderBy: { unit: "asc" },
    });
    return {
      itemCode: item.code,
      name: item.name,
      baseUnit: item.baseUnit,
      scale: item.stockPolicy?.scale ?? 0,
      conversions,
    };
  }

  async setScale(rawCode: string, input: ScaleInput, request: AuthRequest) {
    const itemCode = asCode(rawCode);
    return this.mutate(
      itemCode,
      request,
      "stock.precision_configured",
      null,
      async (tx) => {
        const oldScale = await getScale(tx, itemCode);
        if (input.scale !== oldScale) {
          const move = await tx.stockMovement.findFirst({
            where: { itemCode },
            select: { id: true },
          });
          const reorder = await tx.stockPosition.findFirst({
            where: { itemCode, reorderPoint: { not: null } },
            select: { id: true },
          });
          if (move || reorder) throw new ConflictException();
        }
        await tx.stockItemPolicy.upsert({
          where: { itemCode },
          create: { itemCode, scale: input.scale },
          update: { scale: input.scale },
        });
        return { itemCode, scale: input.scale };
      },
    );
  }

  async setConversion(
    rawCode: string,
    input: ConversionInput,
    request: AuthRequest,
  ) {
    const itemCode = asCode(rawCode);
    const factor = new Prisma.Decimal(input.factor);
    if (factor.lte(0)) throw new BadRequestException();
    return this.mutate(
      itemCode,
      request,
      "stock.conversion_configured",
      null,
      async (tx, baseUnit) => {
        const { unit, active } = input;
        if (unit === baseUnit) throw new BadRequestException();
        const where = { itemCode_unit: { itemCode, unit } };
        if (
          !(await tx.stockUnitConversion.findUnique({
            where,
            select: { unit: true },
          })) &&
          (await tx.stockUnitConversion.count({ where: { itemCode } })) >= 50
        ) {
          throw new ConflictException();
        }
        await tx.stockUnitConversion.upsert({
          where,
          create: { itemCode, unit, factor, active },
          update: { factor, active },
        });
        return { itemCode, unit, factor: factor.toString(), active };
      },
    );
  }

  async setReorder(
    rawItem: string,
    rawLocation: string,
    input: ReorderInput,
    request: AuthRequest,
  ) {
    const itemCode = asCode(rawItem);
    const locationCode = asCode(rawLocation);
    const reorderPoint = new Prisma.Decimal(input.reorderPoint);
    const target = new Prisma.Decimal(input.target);
    const inbound = new Prisma.Decimal(input.inbound);
    const inboundReference = input.inboundReference?.trim() ?? null;
    if (target.lt(reorderPoint) || inbound.gt(0) !== Boolean(inboundReference))
      throw new BadRequestException();
    return this.mutate(
      itemCode,
      request,
      "stock.reorder_configured",
      locationCode,
      async (tx) => {
        await checkLocations(tx, locationCode);
        const scale = await getScale(tx, itemCode);
        for (const value of [reorderPoint, target, inbound])
          validateQuantity(value, scale);
        const settings = { reorderPoint, target, inbound, inboundReference };
        const row = await tx.stockPosition.upsert({
          where: { itemCode_locationCode: { itemCode, locationCode } },
          create: { itemCode, locationCode, ...settings },
          update: settings,
          select: { id: true },
        });
        return {
          id: row.id,
          itemCode,
          locationCode,
          reorderPoint: reorderPoint.toString(),
          target: target.toString(),
          inbound: inbound.toString(),
          inboundReference,
        };
      },
    );
  }

  private async mutate<T extends Prisma.InputJsonObject>(
    itemCode: string,
    request: AuthRequest,
    action: string,
    locationCode: string | null,
    work: (tx: Prisma.TransactionClient, baseUnit: string) => Promise<T>,
  ): Promise<T> {
    return this.database.$transaction(async (tx) => {
      await lockStockItem(tx, itemCode);
      const actor = await authorizeStockWrite(tx, request, AppRole.IT_HEAD);
      const item = await usableItem(tx, itemCode);
      const result = await work(tx, item.baseUnit);
      await this.audit.append(tx, {
        action,
        actorId: actor.id,
        requestId: request.requestId ?? randomUUID(),
        entityType: "stock-settings",
        entityId: locationCode ? `${itemCode}/${locationCode}` : itemCode,
        details: result,
      });
      return result;
    });
  }
}
