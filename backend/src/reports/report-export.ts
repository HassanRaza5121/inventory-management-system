import { strToU8, zipSync } from "fflate";
import type { Cell, Column, ReportRow } from "./report-definitions";

function csv(value: Cell) {
  const text = String(value ?? "");
  const unsafe =
    typeof value === "string" && /^[\s\p{Cf}\p{Cc}]*[=+@-]/u.test(text);
  return `"${(unsafe ? "'" + text : text).replaceAll('"', '""')}"`;
}

export function writeCsv(columns: Column[], rows: ReportRow[]) {
  return Buffer.from(
    "\uFEFF" +
      [
        columns.map(({ label }) => csv(label)).join(","),
        ...rows.map((row) =>
          columns
            .map(({ key, number }) => {
              const value = row[key];
              return number &&
                typeof value === "string" &&
                /^-?\d+(?:\.\d+)?$/.test(value)
                ? `"${value}"`
                : csv(value);
            })
            .join(","),
        ),
      ].join("\r\n") +
      "\r\n",
  );
}

function xml(raw: string) {
  return raw
    .replace(
      /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/gu,
      "",
    )
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function markup(value: Cell, numeric: boolean) {
  const raw = value == null ? "" : String(value);
  if (
    numeric &&
    /^-?\d+(?:\.\d+)?$/.test(raw) &&
    raw.replace(/\D/g, "").length <= 15
  ) {
    return `<c><v>${raw}</v></c>`;
  }
  return `<c t="inlineStr"><is><t xml:space="preserve">${xml(raw)}</t></is></c>`;
}

export function writeXlsx(
  columns: Column[],
  rows: ReportRow[],
  sheetName = "Inventory report",
) {
  const data = [
    "<row>" +
      columns.map(({ label }) => markup(label, false)).join("") +
      "</row>",
    ...rows.map(
      (row) =>
        "<row>" +
        columns
          .map(({ key, number }) => markup(row[key], Boolean(number)))
          .join("") +
        "</row>",
    ),
  ].join("");
  const namespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const packageRelationships =
    "http://schemas.openxmlformats.org/package/2006/relationships";
  const relationships =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return Buffer.from(
    zipSync(
      {
        "[Content_Types].xml": strToU8(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        ),
        "_rels/.rels": strToU8(
          `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        ),
        "xl/workbook.xml": strToU8(
          `<workbook xmlns="${namespace}" xmlns:r="${relationships}"><sheets><sheet name="${xml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        ),
        "xl/_rels/workbook.xml.rels": strToU8(
          `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
        ),
        "xl/worksheets/sheet1.xml": strToU8(
          `<worksheet xmlns="${namespace}"><sheetData>${data}</sheetData></worksheet>`,
        ),
      },
      { level: 6 },
    ),
  );
}
