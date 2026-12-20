import { ConflictException, NotFoundException } from "@nestjs/common";
import { tokenHash } from "../auth/tokens";
import { Prisma } from "../generated/prisma/client";

export interface AssetExpected {
  id: string;
  tag: string;
  version: number;
  status: "IN_STOCK" | "ASSIGNED" | "UNDER_MAINTENANCE";
  physicalLocationCode: string;
}

export interface QuantityExpected {
  itemCode: string;
  locationCode: string;
  expected: string;
  entries: number;
}

export interface CountSnapshot {
  locations: string[];
  assets: AssetExpected[];
  stock: QuantityExpected[];
}

export const countLimit = 500;
export const assetCountStatuses = [
  "IN_STOCK",
  "ASSIGNED",
  "UNDER_MAINTENANCE",
] as const;

export function snapshotHash(snapshot: CountSnapshot) {
  return tokenHash(JSON.stringify(snapshot));
}

export async function countScope(
  tx: Prisma.TransactionClient,
  locationCode: string,
  categoryCode: string | null,
): Promise<string[]> {
  const rows = await tx.$queryRaw<{ code: string }[]>`
    WITH RECURSIVE area AS (
      SELECT code FROM locations WHERE code = ${locationCode} AND active AND kind <> 'BUILDING'
      UNION ALL
      SELECT l.code FROM locations l JOIN area a ON a.code = l.parent_code WHERE l.active
    )
    SELECT code FROM area ORDER BY code LIMIT ${countLimit + 1}
  `;
  if (!rows.length) throw new NotFoundException();
  if (rows.length > countLimit) throw new ConflictException();
  if (
    categoryCode &&
    !(await tx.itemCategory.findFirst({
      where: {
        code: categoryCode,
        active: true,
        kind: { not: "LICENSE" },
        group: { active: true },
      },
      select: { code: true },
    }))
  )
    throw new NotFoundException();

  return rows.map(({ code }) => code);
}

export async function captureCountSnapshot(
  tx: Prisma.TransactionClient,
  locationCode: string,
  categoryCode: string | null,
): Promise<CountSnapshot> {
  const locations = await countScope(tx, locationCode, categoryCode);
  const assets = (await tx.asset.findMany({
    where: {
      physicalLocationCode: { in: locations },
      status: { in: [...assetCountStatuses] },
      item: { parentCode: categoryCode ?? undefined },
    },
    select: {
      id: true,
      tag: true,
      version: true,
      status: true,
      physicalLocationCode: true,
    },
    orderBy: { id: "asc" },
    take: countLimit + 1,
  })) as AssetExpected[];
  const stock = await tx.$queryRaw<QuantityExpected[]>`
    SELECT p.item_code AS "itemCode", p.location_code AS "locationCode", p.on_hand::text AS expected,
      (SELECT count(*)::int FROM stock_entries e JOIN stock_movements m ON m.id = e.movement_id
       WHERE e.location_code = p.location_code AND m.item_code = p.item_code) AS entries
    FROM stock_positions p JOIN item_definitions i ON i.code = p.item_code
    JOIN item_categories c ON c.code = i.category_code JOIN item_groups g ON g.code = c.group_code
    WHERE p.location_code IN (${Prisma.join(locations)}) AND c.kind = 'CONSUMABLE'
      AND i.active AND c.active AND g.active AND (${categoryCode}::varchar IS NULL OR i.category_code = ${categoryCode}::varchar)
    ORDER BY p.item_code, p.location_code LIMIT ${countLimit + 1}
  `;
  if (assets.length + stock.length > countLimit) throw new ConflictException();
  return { locations, assets, stock };
}
