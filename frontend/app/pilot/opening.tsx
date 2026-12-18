"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  inputClass,
  panelClass,
  post,
} from "../assets/asset-client";

interface OpeningIssue {
  row: number;
  field: string;
  message: string;
}
interface Preview {
  valid: boolean;
  previewToken?: string;
  issues?: OpeningIssue[];
  rows?: {
    row: number;
    kind: string;
    itemCode: string;
    locationCode: string;
    legacyIdentifier: string;
    employeeRef: string;
    serial: string;
    condition: string;
    quantity: string;
  }[];
}
interface Result {
  batchId: string;
  assets: { row: number; tag: string; legacyIdentifier: string }[];
  stock: {
    row: number;
    itemCode: string;
    locationCode: string;
    quantity: string;
  }[];
}

export function OpeningImport({ onCommit }: { onCommit: () => void }) {
  const [file, setFile] = useState<File>();
  const [selection, setSelection] = useState<{
    csv: string;
    preview: Preview;
  }>();
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setSelection(undefined);
    setResult(undefined);
    setError("");
    if (file.size > 48 * 1024 || !file.name.toLowerCase().endsWith(".csv")) {
      setError("Choose a CSV file up to 48 KiB.");
      return;
    }
    setBusy(true);
    try {
      const csv = await file.text();
      const response = await post("/api/pilot/opening/preview", { csv });
      if (!response.ok) throw new Error("Preview failed");
      setSelection({ csv, preview: (await response.json()) as Preview });
    } catch {
      setError(
        "The preview could not be created. Check the file and your access.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!selection?.preview.previewToken) return;
    setBusy(true);
    setError("");
    try {
      const response = await post("/api/pilot/opening/commit", {
        csv: selection.csv,
        previewToken: selection.preview.previewToken,
      });
      if (response.status === 409) {
        setSelection(undefined);
        setError(
          "The preview expired or inventory changed. Validate the file again.",
        );
        return;
      }
      if (!response.ok) throw new Error("Commit failed");
      setResult((await response.json()) as Result);
      setSelection(undefined);
      onCommit();
    } catch {
      setError(
        "The commit result is unavailable. Retry the same preview to check its result.",
      );
    } finally {
      setBusy(false);
    }
  }

  function downloadIssues(issues: OpeningIssue[]) {
    const data = [
      "row,field,message",
      ...issues.map(
        ({ row, field, message }) =>
          `${row},"${field.replaceAll('"', '""')}","${message.replaceAll('"', '""')}"`,
      ),
    ].join("\r\n");
    const url = URL.createObjectURL(
      new Blob([data], { type: "text/csv;charset=utf-8" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "opening-validation.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className={`${panelClass} space-y-3`}>
      <h2 className="text-lg font-semibold">Opening inventory import</h2>
      <a
        href="/api/pilot/template"
        className="text-sm font-semibold underline underline-offset-4"
      >
        Download CSV template
      </a>
      <form className="space-y-3" onSubmit={(event) => void preview(event)}>
        <label className="block text-sm">
          Opening inventory CSV
          <input
            type="file"
            accept=".csv,text/csv"
            required
            className={inputClass}
            disabled={busy}
            onChange={(event) => {
              setFile(event.target.files?.[0]);
              setSelection(undefined);
              setResult(undefined);
              setError("");
            }}
          />
        </label>
        <button className={buttonClass} disabled={busy}>
          Validate opening file
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-900">
          {error}
        </p>
      )}
      {selection?.preview.issues && (
        <>
          <ul className="space-y-1 text-sm" aria-label="Validation issues">
            {selection.preview.issues.map((issue, index) => (
              <li key={`${issue.row}-${index}`}>
                Row {issue.row} · {issue.field} · {issue.message}
              </li>
            ))}
          </ul>
          <button
            className="text-sm font-semibold underline"
            onClick={() => downloadIssues(selection.preview.issues ?? [])}
          >
            Download validation issues
          </button>
        </>
      )}
      {selection?.preview.valid && selection.preview.rows && (
        <div className="space-y-3">
          <h3 className="font-semibold">Validated rows</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Kind</th>
                  <th>Item</th>
                  <th>Location</th>
                  <th>Opening detail</th>
                </tr>
              </thead>
              <tbody>
                {selection.preview.rows.map((row) => (
                  <tr key={row.row} className="border-t border-stone-200">
                    <td className="py-2">{row.row}</td>
                    <td>{row.kind === "ASSET" ? "Asset" : "Stock"}</td>
                    <td>{row.itemCode}</td>
                    <td>{row.locationCode}</td>
                    <td>
                      {row.kind === "ASSET"
                        ? [
                            row.legacyIdentifier,
                            row.serial,
                            row.condition,
                            row.employeeRef,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : row.quantity}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            className={buttonClass}
            disabled={busy}
            onClick={() => void commit()}
          >
            Commit opening inventory
          </button>
        </div>
      )}
      {result && (
        <div role="status" className="space-y-3 text-sm">
          <p>
            Opening inventory committed. {result.assets.length} asset records
            and {result.stock.length} stock positions.
          </p>
          <p>Batch {result.batchId}</p>
          <ul className="ml-5 list-disc">
            {result.assets.map((asset) => (
              <li key={asset.row}>
                {asset.legacyIdentifier} · {asset.tag}
              </li>
            ))}
            {result.stock.map((position) => (
              <li key={position.row}>
                {position.itemCode} · {position.locationCode} ·{" "}
                {position.quantity}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
