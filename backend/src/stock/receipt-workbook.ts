import { randomUUID } from "node:crypto";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { SaxesParser } from "saxes";
import { fromBufferPromise } from "yauzl";
import { dateOnly } from "../deadlines/calendar";
import { Prisma } from "../generated/prisma/client";
import { writeXlsx } from "../reports/report-export";
import { PostMovement } from "./dto";
import type { ReceiptLine } from "./stock-ledger.service";

export const maxReceiptFileBytes = 512 * 1024;
const maxReceiptRows = 100;
const maxExpandedBytes = 4 * 1024 * 1024;
const columns = [
  {
    key: "itemCode",
    label: "Item code",
    help: "Use an active stock item code.",
  },
  {
    key: "toCode",
    label: "Location code",
    help: "Use an active storage location code.",
  },
  {
    key: "quantity",
    label: "Quantity",
    help: "Enter a positive quantity with up to three decimal places.",
  },
  { key: "unit", label: "Unit", help: "Enter the stock unit code." },
  {
    key: "reference",
    label: "Delivery reference",
    help: "Enter a delivery reference of up to 100 characters.",
  },
  {
    key: "lotCode",
    label: "Lot code",
    help: "Enter a valid lot code or leave it blank.",
  },
  {
    key: "expiresOn",
    label: "Expiry date",
    help: "Use a valid Excel date or YYYY-MM-DD and include a lot code.",
  },
  {
    key: "reason",
    label: "Notes",
    help: "Enter up to 300 characters or leave it blank.",
  },
] as const;

export type RowIssue = { row?: number; column?: string; message: string };
export type WorkbookLine = { row: number; input: ReceiptLine };

class WorkbookError extends Error {}

export function receiptTemplate() {
  return writeXlsx([...columns], [], "Stock receipts");
}

function checkXml(xml: Buffer) {
  const parser = new SaxesParser({ xmlns: true });
  let worksheet = false;
  let depth = 0;
  let rows = 0;
  let cells = 0;
  parser.on("doctype", () => {
    throw new WorkbookError("Use an Excel workbook saved as .xlsx.");
  });
  parser.on("opentag", ({ local, attributes }) => {
    if (depth++ === 0) worksheet = local === "worksheet";
    if (!worksheet) return;
    const address = attributes.r?.value;
    if (local === "row") {
      cells = 0;
      if (
        ++rows > 200 ||
        (address && (!/^\d{1,3}$/.test(address) || Number(address) > 200))
      )
        throw new WorkbookError(
          "Keep receipt data within the first 100 rows below the header.",
        );
    }
    if (local === "c") {
      if (
        ++cells > 16 ||
        (address &&
          (!/^[A-P][1-9]\d{0,2}$/.test(address) ||
            Number(address.slice(1)) > 200))
      )
        throw new WorkbookError(
          "Keep receipt data within the template columns and rows.",
        );
    }
    if (local === "f")
      throw new WorkbookError(
        "The sheet contains formulas. Paste the results as values and upload again.",
      );
  });
  parser.on("closetag", () => depth--);
  parser.write(xml.toString("utf8")).close();
}

async function checkArchive(buffer: Buffer) {
  const zip = await fromBufferPromise(buffer, { strictFileNames: true });
  const names = new Set<string>();
  let bytes = 0;
  try {
    if (zip.entryCount > 128)
      throw new WorkbookError("Use a single receipt sheet.");
    for await (const entry of zip.eachEntry()) {
      if (names.has(entry.fileName))
        throw new WorkbookError(
          "Save a new copy of the workbook and try again.",
        );
      names.add(entry.fileName);
      if (bytes + entry.uncompressedSize > maxExpandedBytes)
        throw new WorkbookError(
          "The workbook is too large. Use the template and split the delivery into smaller files.",
        );
      const chunks: Buffer[] = [];
      const stream = await zip.openReadStreamPromise(entry);
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        bytes += chunk.length;
        if (bytes > maxExpandedBytes)
          throw new WorkbookError(
            "The workbook is too large. Use the template and split the delivery into smaller files.",
          );
        if (/\.(xml|rels)$/i.test(entry.fileName)) chunks.push(chunk);
      }
      if (chunks.length) checkXml(Buffer.concat(chunks));
    }
  } finally {
    zip.close();
  }
}

type Cell = string | number | Date | boolean | null | undefined;

function text(value: Cell) {
  return value == null ? undefined : String(value).trim() || undefined;
}

function readLine(
  cells: Cell[],
  row: number,
  issues: RowIssue[],
): WorkbookLine | undefined {
  const [itemCode, toCode, quantity, unit, reference, lotCode, date, reason] =
    cells;
  const expiresOn =
    date instanceof Date && Number.isFinite(date.getTime())
      ? date.toISOString().slice(0, 10)
      : text(date);
  const movement = plainToInstance(PostMovement, {
    kind: "RECEIPT",
    requestKey: randomUUID(),
    itemCode: text(itemCode),
    toCode: text(toCode),
    quantity: text(quantity),
    unit: text(unit),
    reference: text(reference),
    lotCode: text(lotCode),
    expiresOn,
    reason: text(reason),
  });
  const errors = new Set(validateSync(movement).map((error) => error.property));
  if (!movement.toCode) errors.add("toCode");
  if (!errors.has("quantity") && new Prisma.Decimal(movement.quantity).lte(0))
    errors.add("quantity");
  if (expiresOn) {
    try {
      if (!movement.lotCode) errors.add("expiresOn");
      dateOnly(expiresOn);
    } catch {
      errors.add("expiresOn");
    }
  }
  for (const { key, label, help } of columns)
    if (errors.has(key)) issues.push({ row, column: label, message: help });
  if (cells.slice(columns.length).some((cell) => text(cell))) {
    issues.push({ row, message: "Remove data outside the template columns." });
    return;
  }
  if (errors.size || !movement.toCode) return;
  return {
    row,
    input: {
      itemCode: movement.itemCode,
      toCode: movement.toCode,
      quantity: new Prisma.Decimal(movement.quantity).toFixed(),
      unit: movement.unit,
      reference: movement.reference,
      ...(movement.lotCode ? { lotCode: movement.lotCode } : {}),
      ...(expiresOn ? { expiresOn } : {}),
      ...(movement.reason ? { reason: movement.reason } : {}),
    },
  };
}

export async function readReceiptWorkbook(file?: {
  originalname: string;
  buffer: Buffer;
}) {
  const issues: RowIssue[] = [];
  const lines: WorkbookLine[] = [];
  if (
    !file ||
    !/\.xlsx$/i.test(file.originalname) ||
    file.buffer.length > maxReceiptFileBytes
  ) {
    return {
      lines,
      issues: [{ message: "Choose an Excel .xlsx file under 512 KB." }],
    };
  }
  try {
    await checkArchive(file.buffer);
    const { default: readXlsxFile } = await import("read-excel-file/node");
    const sheets = await readXlsxFile(file.buffer, {
      parseNumber: (raw) => raw,
    });
    if (sheets.length !== 1)
      throw new WorkbookError("Upload a workbook with exactly one worksheet.");
    const [header, ...rows] = sheets[0].data;
    if (
      !header ||
      columns.some(({ label }, index) => {
        const value = text(header[index]);
        return index < 5 || value !== undefined ? value !== label : false;
      }) ||
      header.slice(columns.length).some((cell) => text(cell))
    ) {
      throw new WorkbookError(
        "Use the column headings from the receipt template in the same order.",
      );
    }
    for (const [index, cells] of rows.entries()) {
      if (!cells.some((cell) => text(cell))) continue;
      if (index >= maxReceiptRows)
        throw new WorkbookError("Use at most 100 receipt rows per upload.");
      if (
        cells.some((cell, cellIndex) => text(cell) && !text(header[cellIndex]))
      ) {
        issues.push({
          row: index + 2,
          message:
            "Add the matching template headings above every column with data.",
        });
        continue;
      }
      const line = readLine(cells, index + 2, issues);
      if (line) lines.push(line);
    }
    if (!lines.length && !issues.length)
      throw new WorkbookError("Add at least one receipt row.");
  } catch (error) {
    return {
      lines: [],
      issues: [
        {
          message:
            error instanceof WorkbookError
              ? error.message
              : "We couldn’t read this workbook. Save a fresh .xlsx copy using the receipt template.",
        },
      ],
    };
  }
  return { lines, issues };
}
