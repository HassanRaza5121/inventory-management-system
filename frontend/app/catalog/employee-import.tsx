"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  actionClass,
  downloadCsv,
  fieldClass,
  secondaryClass,
  send,
} from "./catalog-client";

interface ImportIssue {
  row: number;
  message: string;
}
interface PreviewRow {
  row: number;
  employeeRef: string;
  displayName: string;
  orgUnitCode: string;
  managerRef: string | null;
  existing: boolean;
}
type Preview =
  | { valid: false; issues: ImportIssue[] }
  | {
      valid: true;
      previewToken: string;
      created: number;
      existing: number;
      rows: PreviewRow[];
    };
interface Committed {
  batchId: string;
  created: number;
  updated: number;
}

export function EmployeeImport({ onCommitted }: { onCommitted: () => void }) {
  const [file, setFile] = useState<File>();
  const [content, setContent] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function previewFile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setMessage("");
    setPreview(undefined);
    if (file.size > 56_000) {
      setMessage("Choose a UTF-8 CSV no larger than 56,000 bytes.");
      return;
    }
    setBusy(true);
    try {
      const csv = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      const response = await send(
        "/api/directory/employees/import/preview",
        "POST",
        { csv },
      );
      if (!response.ok) throw new Error();
      setContent(csv);
      setPreview((await response.json()) as Preview);
    } catch {
      setMessage(
        "Preview failed. Check your session and confirm the file is a UTF-8 CSV.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview?.valid) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await send(
        "/api/directory/employees/import/commit",
        "POST",
        {
          csv: content,
          previewToken: preview.previewToken,
        },
      );
      if (response.status === 409) {
        setMessage(
          "The preview is stale or expired. Preview the current file again before importing.",
        );
        return;
      }
      if (!response.ok) throw new Error();
      const result = (await response.json()) as Committed;
      setMessage(
        `Import complete. New records ${result.created}. Existing records updated ${result.updated}. Batch ${result.batchId}.`,
      );
      setPreview(undefined);
      setContent("");
      onCommitted();
    } catch {
      setMessage(
        "Import did not return a result. Retry this preview to check the same batch.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="rounded-xl border border-stone-200 bg-white p-5"
      aria-labelledby="import-heading"
    >
      <h2 id="import-heading" className="font-semibold">
        Employee CSV import
      </h2>
      <p className="mt-2 text-sm text-stone-700">
        Preview up to 500 staff records using existing department and team
        codes. A blank manager or team clears that field.
      </p>
      <button
        type="button"
        className={`mt-3 ${secondaryClass}`}
        onClick={() =>
          downloadCsv(
            "employee-import-template.csv",
            "employee_ref,display_name,department_code,team_code,manager_ref\nEXAMPLE-01,Synthetic Employee,DEPT-EXAMPLE,,\n",
          )
        }
      >
        Download CSV template
      </button>
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={previewFile}
      >
        <label className="text-sm">
          Employee CSV
          <input
            type="file"
            accept=".csv,text/csv"
            className={fieldClass}
            disabled={busy}
            required
            onChange={(event) => {
              setFile(event.target.files?.[0]);
              setContent("");
              setPreview(undefined);
              setMessage("");
            }}
          />
        </label>
        <button className={actionClass} disabled={busy || !file}>
          Preview CSV
        </button>
      </form>
      {message && (
        <p role="status" className="mt-3 break-words text-sm">
          {message}
        </p>
      )}
      {preview && !preview.valid && (
        <div className="mt-4 space-y-2 text-sm">
          <p role="status" className="font-semibold text-red-900">
            Fix these errors before importing.
          </p>
          <ul className="max-h-48 list-disc space-y-1 overflow-auto pl-5">
            {preview.issues.map((issue, index) => (
              <li key={index}>
                {issue.row ? `Row ${issue.row}: ` : ""}
                {issue.message}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={secondaryClass}
            onClick={() =>
              downloadCsv(
                "employee-import-errors.csv",
                "row,message\n" +
                  preview.issues
                    .map(
                      ({ row, message }) =>
                        `${row},"${message.replaceAll('"', '""')}"`,
                    )
                    .join("\n") +
                  "\n",
              )
            }
          >
            Download errors
          </button>
        </div>
      )}
      {preview?.valid && (
        <div className="mt-4 space-y-3">
          <p role="status" className="text-sm">
            {preview.created} new · {preview.existing} existing
          </p>
          <div className="max-h-64 overflow-auto rounded-md border border-stone-200">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Employee import preview</caption>
              <thead className="sticky top-0 bg-stone-100">
                <tr>
                  {["Reference", "Name", "Unit", "Manager", "Action"].map(
                    (name) => (
                      <th key={name} scope="col" className="p-2">
                        {name}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.row} className="border-t border-stone-200">
                    <td className="p-2">{row.employeeRef}</td>
                    <td className="p-2">{row.displayName}</td>
                    <td className="p-2">{row.orgUnitCode}</td>
                    <td className="p-2">{row.managerRef ?? "—"}</td>
                    <td className="p-2">
                      {row.existing ? "Update" : "Create"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className={actionClass}
            disabled={busy}
            onClick={() => void commit()}
          >
            Commit employee import
          </button>
        </div>
      )}
    </section>
  );
}
