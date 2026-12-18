import { ConflictException, Injectable } from "@nestjs/common";
import { CsvError, parse } from "csv-parse/sync";
import { AuditService } from "../audit/audit.service";
import type { AuthRequest } from "../auth/access";
import { newToken, tokenHash } from "../auth/tokens";
import { DatabaseService } from "../database/database.service";
import { OrgUnitKind, Prisma } from "../generated/prisma/client";
import { authorizeCatalogWrite, bumpDirectory } from "./catalog-access";
import { codePattern, namePattern, referencePattern } from "./dto";
import { hasManagerCycle, loadManagementGraph } from "./employee.service";

const header = [
  "employee_ref",
  "display_name",
  "department_code",
  "team_code",
  "manager_ref",
];
const maxRecords = 500;
const formatError = "Use the employee CSV template with five columns per row.";
const previewDurationMs = 15 * 60 * 1_000;

interface ImportIssue {
  row: number;
  message: string;
}
interface EmployeeRow {
  row: number;
  employeeRef: string;
  displayName: string;
  departmentCode: string;
  teamCode: string;
  managerRef: string | null;
}
interface ValidatedEmployee extends EmployeeRow {
  orgUnitCode: string;
  existing: boolean;
}

function readRows(file: string): {
  rows: EmployeeRow[];
  issues: ImportIssue[];
} {
  if (Buffer.byteLength(file, "utf8") > 56_000)
    return {
      rows: [],
      issues: [{ row: 0, message: "The CSV exceeds 56,000 bytes." }],
    };
  let records: string[][];
  try {
    records = parse(file, {
      bom: true,
      trim: true,
      skip_empty_lines: true,
      max_record_size: 1_024,
      to: maxRecords + 2,
    });
  } catch (error) {
    const row =
      error instanceof CsvError && typeof error.records === "number"
        ? error.records + 1
        : 0;
    return { rows: [], issues: [{ row, message: formatError }] };
  }
  const [columns, ...entries] = records;
  if (
    columns?.length !== header.length ||
    header.some((name, i) => name !== columns[i])
  ) {
    return {
      rows: [],
      issues: [
        {
          row: 1,
          message: "The CSV header does not match the employee template.",
        },
      ],
    };
  }
  if (entries.length === 0 || entries.length > maxRecords) {
    return {
      rows: [],
      issues: [{ row: 0, message: "Include between 1 and 500 employees." }],
    };
  }
  const seen = new Set<string>();
  const rows: EmployeeRow[] = [];
  const issues: ImportIssue[] = [];
  for (const [index, entry] of entries.entries()) {
    const row = index + 2;
    const [employeeRef, displayName, rawDepartment, rawTeam, manager] =
      entry.map((cell) => cell.trim());
    const departmentCode = rawDepartment.toUpperCase();
    const teamCode = rawTeam.toUpperCase();
    if (
      !referencePattern.test(employeeRef) ||
      !namePattern.test(displayName) ||
      displayName.length > 120 ||
      !codePattern.test(departmentCode) ||
      (teamCode && !codePattern.test(teamCode)) ||
      (manager && !referencePattern.test(manager))
    ) {
      issues.push({
        row,
        message:
          "Check employee reference, display name, organization codes and manager reference.",
      });
      continue;
    }
    const key = employeeRef.toLowerCase();
    if (seen.has(key)) {
      issues.push({
        row,
        message: "This employee reference appears more than once.",
      });
      continue;
    }
    seen.add(key);
    rows.push({
      row,
      employeeRef,
      displayName,
      departmentCode,
      teamCode,
      managerRef: manager || null,
    });
  }
  return { rows, issues };
}

async function validateRows(tx: Prisma.TransactionClient, file: string) {
  const { rows, issues } = readRows(file);
  const validated: ValidatedEmployee[] = [];
  if (!rows.length) return { validated, issues };
  const unitCodes = [
    ...new Set(
      rows.flatMap((row) => [row.departmentCode, row.teamCode].filter(Boolean)),
    ),
  ];
  const units = new Map(
    (await tx.orgUnit.findMany({ where: { code: { in: unitCodes } } })).map(
      (unit) => [unit.code, unit],
    ),
  );
  const graph = await loadManagementGraph(tx);
  const referencesByCase = new Map<string, string[]>();
  for (const reference of graph.keys()) {
    const key = reference.toLowerCase();
    referencesByCase.set(key, [
      ...(referencesByCase.get(key) ?? []),
      reference,
    ]);
  }
  for (const row of rows) {
    const department = units.get(row.departmentCode);
    const team = units.get(row.teamCode);
    const employee = graph.get(row.employeeRef);
    if (
      referencesByCase
        .get(row.employeeRef.toLowerCase())
        ?.some((ref) => ref !== row.employeeRef)
    ) {
      issues.push({
        row: row.row,
        message:
          "The employee reference differs only by case from an existing record.",
      });
    } else if (employee && !employee.active) {
      issues.push({
        row: row.row,
        message:
          "The employee is archived. Restore the record explicitly before importing it.",
      });
    } else if (
      !department?.active ||
      department.kind !== OrgUnitKind.DEPARTMENT
    ) {
      issues.push({
        row: row.row,
        message: "The department code must identify an active department.",
      });
    } else if (
      row.teamCode &&
      (!team?.active ||
        team.kind !== OrgUnitKind.TEAM ||
        team.parentCode !== department.code)
    ) {
      issues.push({
        row: row.row,
        message:
          "The team code must identify an active team in the selected department.",
      });
    } else {
      validated.push({
        ...row,
        orgUnitCode: team?.code ?? department.code,
        existing: Boolean(employee),
      });
      graph.set(row.employeeRef, {
        employeeRef: row.employeeRef,
        managerRef: row.managerRef,
        active: true,
      });
    }
  }
  for (const row of validated) {
    if (row.managerRef && !graph.get(row.managerRef)?.active) {
      issues.push({
        row: row.row,
        message:
          "The manager must be an active employee in the directory or this file.",
      });
    } else if (hasManagerCycle(row.employeeRef, graph)) {
      issues.push({
        row: row.row,
        message: "This manager assignment creates a reporting cycle.",
      });
    }
  }
  return {
    validated,
    issues: issues.sort((left, right) => left.row - right.row),
  };
}

@Injectable()
export class EmployeeImportService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async preview(csv: string, request: AuthRequest) {
    return this.database.$transaction(async (tx) => {
      const actor = await authorizeCatalogWrite(tx, request.sessionHash);
      const { validated, issues } = await validateRows(tx, csv);
      if (issues.length) return { valid: false, issues };
      const { version } = await tx.directoryRevision.findUniqueOrThrow({
        where: { id: 1 },
      });
      const created = validated.filter((entry) => !entry.existing).length;
      const previewToken = newToken();
      await tx.employeeImport.deleteMany({
        where: { committedAt: null, expiresAt: { lte: new Date() } },
      });
      await tx.employeeImport.create({
        data: {
          tokenHash: tokenHash(previewToken),
          actorId: actor.id,
          fileHash: tokenHash(csv),
          revision: version,
          rowCount: validated.length,
          expiresAt: new Date(Date.now() + previewDurationMs),
        },
      });
      return {
        valid: true,
        previewToken,
        created,
        existing: validated.length - created,
        rows: validated.map((row) => ({
          row: row.row,
          employeeRef: row.employeeRef,
          displayName: row.displayName,
          orgUnitCode: row.orgUnitCode,
          managerRef: row.managerRef,
          existing: row.existing,
        })),
      };
    });
  }

  async commit(csv: string, previewToken: string, request: AuthRequest) {
    return this.database.$transaction(
      async (tx) => {
        const actor = await authorizeCatalogWrite(tx, request.sessionHash);
        const batch = await tx.employeeImport.findUnique({
          where: { tokenHash: tokenHash(previewToken) },
        });
        if (
          !batch ||
          batch.actorId !== actor.id ||
          batch.fileHash !== tokenHash(csv)
        )
          throw new ConflictException();
        if (batch.committedAt)
          return {
            batchId: batch.id,
            created: batch.createdCount,
            updated: batch.updatedCount,
          };
        if (batch.expiresAt <= new Date()) throw new ConflictException();
        const { version } = await tx.directoryRevision.findUniqueOrThrow({
          where: { id: 1 },
        });
        if (version !== batch.revision) throw new ConflictException();
        const { validated, issues } = await validateRows(tx, csv);
        if (issues.length || validated.length !== batch.rowCount)
          throw new ConflictException();

        const newEmployees = validated.filter((row) => !row.existing);
        if (newEmployees.length) {
          await tx.employee.createMany({
            data: newEmployees.map(
              ({ employeeRef, displayName, orgUnitCode }) => ({
                employeeRef,
                displayName,
                orgUnitCode,
              }),
            ),
          });
        }
        for (const row of validated) {
          if (!row.existing && !row.managerRef) continue;
          await tx.employee.update({
            where: { employeeRef: row.employeeRef },
            data: {
              displayName: row.displayName,
              orgUnitCode: row.orgUnitCode,
              managerRef: row.managerRef,
            },
          });
        }
        await bumpDirectory(tx);
        const created = newEmployees.length;
        const updated = validated.length - created;
        await tx.employeeImport.update({
          where: { id: batch.id },
          data: {
            committedAt: new Date(),
            createdCount: created,
            updatedCount: updated,
          },
        });
        await this.audit.append(tx, {
          action: "employee.import_committed",
          actorId: actor.id,
          entityType: "employee-import",
          entityId: batch.id,
          requestId: request.requestId!,
          details: { created, updated },
        });
        return { batchId: batch.id, created, updated };
      },
      { timeout: 25_000 },
    );
  }
}
