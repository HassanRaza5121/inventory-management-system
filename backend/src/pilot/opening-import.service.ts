import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { parse } from "csv-parse/sync";
import { checkActor } from "../assets/asset-access";
import { AssetCustodyService } from "../assets/asset-custody.service";
import { eligibleEmployee } from "../assets/asset-read.service";
import { AuditService } from "../audit/audit.service";
import { AuthRequest } from "../auth/access";
import { newToken, tokenHash } from "../auth/tokens";
import { lockCatalog } from "../catalog/catalog-access";
import { codePattern, namePattern, referencePattern } from "../catalog/dto";
import { DatabaseService } from "../database/database.service";
import { AssetCondition, Prisma } from "../generated/prisma/client";
import { StockLedgerService } from "../stock/stock-ledger.service";

const header = [
  "kind",
  "itemCode",
  "locationCode",
  "legacyIdentifier",
  "serial",
  "condition",
  "employeeRef",
  "quantity",
];
const maximumRows = 100;
const previewDuration = 15 * 60 * 1000;
const quantityPattern = /^\d{1,15}(?:\.\d{1,3})?$/;
const locations = ["ROOM", "AREA", "BIN"] as const;
type Tx = Prisma.TransactionClient;
interface Issue {
  row: number;
  field: string;
  message: string;
}
interface OpeningRow {
  row: number;
  kind: "ASSET" | "STOCK";
  itemCode: string;
  locationCode: string;
  legacyIdentifier: string;
  serial: string;
  condition: AssetCondition;
  employeeRef: string;
  quantity: string;
}

function parseOpening(csv: string) {
  const issues: Issue[] = [];
  let matrix: string[][];
  try {
    matrix = parse(csv, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      max_record_size: 2048,
      relax_column_count: true,
    }) as string[][];
  } catch {
    return {
      rows: [],
      issues: [
        {
          row: 1,
          field: "file",
          message: "Read the CSV format from the opening inventory template.",
        },
      ],
    };
  }
  if (
    JSON.stringify(matrix[0]) !== JSON.stringify(header) ||
    matrix.length < 2 ||
    matrix.length > maximumRows + 1
  ) {
    return {
      rows: [],
      issues: [
        {
          row: 1,
          field: "file",
          message: "Use the template header and include 1 to 100 data records.",
        },
      ],
    };
  }
  const rows: OpeningRow[] = [];
  const seen = new Set<string>();
  for (const [index, cells] of matrix.slice(1).entries()) {
    const row = index + 2;
    function reject(field: string, message: string) {
      issues.push({ row, field, message });
    }
    if (cells.length !== header.length) {
      reject("row", "Enter eight columns, including empty columns.");
      continue;
    }
    const [
      kind,
      itemRaw,
      locationRaw,
      legacyIdentifier,
      serial,
      conditionRaw,
      employeeRef,
      quantity,
    ] = cells.map((cell) => cell.trim());
    const itemCode = itemRaw.toUpperCase();
    const locationCode = locationRaw.toUpperCase();
    const condition = conditionRaw.toUpperCase() as AssetCondition;
    if (kind !== "ASSET" && kind !== "STOCK") {
      reject("kind", "Choose ASSET or STOCK.");
      continue;
    }
    if (!codePattern.test(itemCode)) reject("itemCode", "Enter an item code.");
    if (!codePattern.test(locationCode))
      reject("locationCode", "Enter a storage location code.");
    if (kind === "ASSET") {
      if (
        !legacyIdentifier ||
        legacyIdentifier.length > 100 ||
        !namePattern.test(legacyIdentifier)
      )
        reject(
          "legacyIdentifier",
          "Enter a unique legacy identifier of up to 100 characters.",
        );
      if (serial && (serial.length > 100 || !/^[ -~]*\S[ -~]*$/.test(serial)))
        reject("serial", "Use up to 100 printable characters.");
      if (!Object.values(AssetCondition).includes(condition))
        reject("condition", "Choose NEW, GOOD, FAIR or DAMAGED.");
      if (
        employeeRef &&
        (!referencePattern.test(employeeRef) || condition === "DAMAGED")
      )
        reject(
          "employeeRef",
          "Use an active employee reference for a usable asset.",
        );
      if (quantity)
        reject("quantity", "Leave quantity blank for tagged assets.");
    } else {
      if (legacyIdentifier || serial || condition || employeeRef)
        reject("row", "For stock, provide item, location and quantity.");
      if (
        !quantityPattern.test(quantity) ||
        new Prisma.Decimal(quantity).lte(0)
      )
        reject("quantity", "Enter a positive quantity in base units.");
    }
    const keys =
      kind === "ASSET"
        ? [
            ["legacyIdentifier", legacyIdentifier],
            ["serial", serial],
          ]
        : [["position", `${itemCode}/${locationCode}`]];
    for (const [field, raw] of keys) {
      if (!raw) continue;
      const key = `${field}/${raw.toUpperCase()}`;
      if (seen.has(key)) reject(field, "This value is duplicated in the file.");
      seen.add(key);
    }
    rows.push({
      row,
      kind,
      itemCode,
      locationCode,
      legacyIdentifier,
      serial,
      condition,
      employeeRef,
      quantity,
    });
  }
  return { rows, issues };
}

@Injectable()
export class OpeningImportService {
  constructor(
    private readonly db: DatabaseService,
    private readonly assets: AssetCustodyService,
    private readonly ledger: StockLedgerService,
    private readonly audit: AuditService,
  ) {}

  private async authorize(tx: Tx, request: AuthRequest) {
    await lockCatalog(tx);
    const actor = await checkActor(tx, request);
    if (!actor.roles.includes("IT_HEAD")) throw new ForbiddenException();
    return actor;
  }

  private async validate(tx: Tx, csv: string) {
    if (Buffer.byteLength(csv) > 48 * 1024) throw new BadRequestException();
    const { rows, issues } = parseOpening(csv);
    if (issues.length) return { rows, issues, fingerprint: "" };
    const items = await tx.itemDefinition.findMany({
      where: {
        code: { in: rows.map((row) => row.itemCode) },
        active: true,
        category: { active: true, group: { active: true } },
      },
      select: {
        code: true,
        baseUnit: true,
        category: { select: { kind: true, code: true, parentCode: true } },
      },
    });
    const eligible = await tx.employee.findMany({
      where: {
        ...eligibleEmployee,
        employeeRef: {
          in: rows.flatMap((row) => (row.employeeRef ? [row.employeeRef] : [])),
        },
      },
      select: { employeeRef: true, orgUnitCode: true, displayName: true },
    });
    const places = await tx.location.findMany({
      where: {
        code: { in: rows.map((row) => row.locationCode) },
        active: true,
        kind: { in: [...locations] },
      },
      select: { code: true, kind: true, parentCode: true },
    });
    const scales = await tx.stockItemPolicy.findMany({
      where: {
        itemCode: {
          in: rows
            .filter((row) => row.kind === "STOCK")
            .map((row) => row.itemCode),
        },
      },
      select: { itemCode: true, scale: true },
    });
    const snapshot = [];
    for (const row of rows) {
      const item = items.find((entry) => entry.code === row.itemCode);
      const targetKind = row.kind === "ASSET" ? "ASSET" : "CONSUMABLE";
      const place = places.find((entry) => entry.code === row.locationCode);
      const employee = eligible.find(
        (entry) => entry.employeeRef === row.employeeRef,
      );
      const scale =
        scales.find((entry) => entry.itemCode === row.itemCode)?.scale ?? 0;
      const record = (field: string, message: string) =>
        issues.push({ row: row.row, field, message });
      if (!item || item.category.kind !== targetKind)
        record("itemCode", "Use an active item of the selected kind.");
      if (!place) record("locationCode", "Use an active room, area or bin.");
      if (row.employeeRef && !employee)
        record("employeeRef", "This employee cannot receive equipment.");
      if (row.kind === "STOCK") {
        if (new Prisma.Decimal(row.quantity).decimalPlaces() > scale)
          record(
            "quantity",
            "Quantity exceeds the item’s configured precision.",
          );
        const exists = await tx.stockEntry.findFirst({
          where: {
            locationCode: row.locationCode,
            movement: { itemCode: row.itemCode },
          },
          select: { movementId: true },
        });
        if (exists)
          record(
            "position",
            "The stock position already has a ledger history.",
          );
      } else {
        const matching = await tx.$queryRaw<
          { legacy: boolean; serial: boolean }[]
        >`
          SELECT EXISTS (SELECT 1 FROM assets WHERE upper(legacy_identifier) = upper(${row.legacyIdentifier})
            OR tag = upper(${row.legacyIdentifier})) AS legacy,
            EXISTS (SELECT 1 FROM assets WHERE upper(serial) = upper(${row.serial})) AS serial`;
        if (matching[0]?.legacy)
          record(
            "legacyIdentifier",
            "This identifier already belongs to an asset.",
          );
        if (matching[0]?.serial)
          record("serial", "This serial already belongs to an asset.");
      }
      snapshot.push([item, place, employee, scale]);
    }
    return { rows, issues, fingerprint: tokenHash(JSON.stringify(snapshot)) };
  }

  async preview(csv: string, request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await this.authorize(tx, request);
        const content = await this.validate(tx, csv);
        if (content.issues.length)
          return { valid: false, issues: content.issues };
        const token = newToken();
        const now = new Date();
        await tx.openingImport.deleteMany({
          where: { committedAt: null, expiresAt: { lte: now } },
        });
        await tx.openingImport.create({
          data: {
            actorId: actor.id,
            tokenHash: tokenHash(token),
            fileHash: tokenHash(csv),
            stateHash: content.fingerprint,
            expiresAt: new Date(now.getTime() + previewDuration),
          },
        });
        return { valid: true, previewToken: token, rows: content.rows };
      },
      { timeout: 25_000 },
    );
  }

  async commit(csv: string, token: string, request: AuthRequest) {
    return this.db.$transaction(
      async (tx) => {
        const actor = await this.authorize(tx, request);
        const batch = await tx.openingImport.findUnique({
          where: { tokenHash: tokenHash(token) },
        });
        if (
          !batch ||
          actor.id !== batch.actorId ||
          batch.fileHash !== tokenHash(csv)
        )
          throw new ConflictException();
        if (batch.committedAt) return batch.result;
        if (batch.expiresAt <= new Date()) throw new ConflictException();
        const content = await this.validate(tx, csv);
        if (content.issues.length || content.fingerprint !== batch.stateHash)
          throw new ConflictException();
        const requestId = request.requestId ?? randomUUID();
        const assets = [];
        const stock = [];
        for (const row of content.rows) {
          if (row.kind === "ASSET") {
            const asset = await this.assets.registerWithinTransaction(
              tx,
              {
                requestKey: randomUUID(),
                itemCode: row.itemCode,
                locationCode: row.locationCode,
                condition: row.condition,
                serial: row.serial || undefined,
                legacyIdentifier: row.legacyIdentifier,
              },
              actor,
              requestId,
            );
            const assignment = row.employeeRef
              ? await this.assets.issueWithinTransaction(
                  tx,
                  asset.id,
                  {
                    employeeRef: row.employeeRef,
                    locationCode: row.locationCode,
                    expectedVersion: asset.version,
                  },
                  actor,
                  requestId,
                )
              : null;
            assets.push({
              row: row.row,
              tag: asset.tag,
              legacyIdentifier: row.legacyIdentifier,
              assetId: asset.id,
              assignmentId: assignment?.id ?? null,
            });
          } else {
            const entry = await this.ledger.postBaseUnits(
              tx,
              actor,
              requestId,
              row.itemCode,
              row.locationCode,
              new Prisma.Decimal(row.quantity),
              "OPENING",
              `Opening ${batch.id} row ${row.row}`,
            );
            stock.push({
              row: row.row,
              itemCode: row.itemCode,
              locationCode: row.locationCode,
              quantity: entry.baseQuantity.toString(),
              movementId: entry.id,
            });
          }
        }
        const result = { batchId: batch.id, assets, stock };
        await tx.openingImport.update({
          where: { id: batch.id },
          data: { committedAt: new Date(), result },
        });
        await this.audit.append(tx, {
          actorId: actor.id,
          action: "inventory.opening_imported",
          entityType: "opening-import",
          entityId: batch.id,
          requestId,
          details: { assets: assets.length, stock: stock.length },
        });
        return result;
      },
      { timeout: 30_000 },
    );
  }
}
