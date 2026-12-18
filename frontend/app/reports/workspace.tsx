"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  inputClass,
  panelClass,
  secondaryClass,
  value,
} from "../assets/asset-client";

interface Dashboard {
  reports: { kind: string; title: string }[];
  metrics: { key: string; label: string; count: number }[];
  month: string;
}
interface Table {
  title: string;
  columns: { key: string; label: string; number?: boolean }[];
  rows: Record<string, string | number | null>[];
  page: number;
  next: boolean;
}

function useFetch<T>(path: string) {
  const [state, setState] = useState<{
    path: string;
    data?: T;
    error?: boolean;
  }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Report unavailable");
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) setState({ path, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ path, error: true });
      });
    return () => controller.abort();
  }, [path]);
  return state?.path === path ? state : undefined;
}

export function ReportWorkspace() {
  const dashboard = useFetch<Dashboard>("/api/reports/dashboard");
  const session = useFetch<{ employeeRef: string | null }>("/api/auth/session");
  const [selected, setSelected] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [exportError, setExportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const kind = selected || dashboard?.data?.reports[0]?.kind || "";
  const query = new URLSearchParams({ kind, ...filters });
  const report = useFetch<Table>(
    kind ? `/api/reports?${query}&page=${page}` : "",
  );
  const month = dashboard?.data?.month;

  function change(kind: string) {
    setSelected(kind);
    setFilters({});
    setPage(1);
    setExportError("");
  }

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const pairs = [
      "month",
      "departmentCode",
      "categoryCode",
      "locationCode",
      "employeeRef",
    ].map((field) => [field, value(data, field)]);
    setFilters(Object.fromEntries(pairs.filter(([, data]) => Boolean(data))));
    setPage(1);
    setExportError("");
  }

  async function download(format: "csv" | "xlsx") {
    setExporting(true);
    setExportError("");
    try {
      const response = await fetch(
        `/api/reports/export?${query}&format=${format}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        setExportError(
          response.status === 409
            ? "This export exceeds 500 rows. Narrow the report filters."
            : "The export could not be downloaded.",
        );
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${kind}.${format}`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError("The export could not be downloaded.");
    } finally {
      setExporting(false);
    }
  }

  if (!dashboard) return <p role="status">Loading reporting access…</p>;
  if (!dashboard.data)
    return <p role="alert">Inventory reports require an authorized account.</p>;
  return (
    <>
      {dashboard.data.metrics.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {dashboard.data.metrics.map((metric) => (
            <button
              key={metric.key}
              type="button"
              onClick={() => change(metric.key)}
              className={`${panelClass} text-left focus-visible:outline-2 focus-visible:outline-emerald-800`}
            >
              <span className="block text-sm">{metric.label}</span>
              <span className="block pt-1 text-2xl font-semibold">
                {metric.count}
              </span>
            </button>
          ))}
        </div>
      )}
      <section className={`${panelClass} space-y-4`}>
        <nav aria-label="Report selection" className="flex flex-wrap gap-2">
          {dashboard.data.reports.map((report) => (
            <button
              key={report.kind}
              type="button"
              onClick={() => change(report.kind)}
              aria-pressed={kind === report.kind}
              className={kind === report.kind ? buttonClass : secondaryClass}
            >
              {report.title}
            </button>
          ))}
        </nav>
        <form
          key={kind}
          className="flex flex-wrap items-end gap-3"
          onSubmit={apply}
        >
          {(kind === "spending" || kind === "repairs") && (
            <label className="text-sm">
              Reporting month
              <input
                name="month"
                type="month"
                className={inputClass}
                defaultValue={month}
              />
            </label>
          )}
          {["holdings", "spending", "repairs"].includes(kind) && (
            <label className="text-sm">
              Department code
              <input
                name="departmentCode"
                className={inputClass}
                maxLength={32}
              />
            </label>
          )}
          {kind !== "spending" && (
            <label className="text-sm">
              Category code
              <input
                name="categoryCode"
                className={inputClass}
                maxLength={32}
              />
            </label>
          )}
          {["holdings", "shortages"].includes(kind) && (
            <label className="text-sm">
              Location code
              <input
                name="locationCode"
                className={inputClass}
                maxLength={32}
              />
            </label>
          )}
          {kind === "holdings" && (
            <label className="text-sm">
              Employee reference
              <input name="employeeRef" className={inputClass} maxLength={64} />
            </label>
          )}
          <button className={secondaryClass}>Apply filters</button>
        </form>
        <p className="text-sm text-stone-700">
          {kind === "spending" || kind === "repairs"
            ? "Reporting periods use Asia/Karachi time."
            : "Report reflects the current records."}
        </p>
        {!report && <p role="status">Loading report…</p>}
        {report?.error && (
          <p role="alert">
            The report could not be loaded. Check your filters and access.
          </p>
        )}
        {report?.data && (
          <>
            <h2 className="text-lg font-semibold">{report.data.title}</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={exporting}
                className={secondaryClass}
                onClick={() => void download("csv")}
              >
                Export CSV
              </button>
              <button
                type="button"
                disabled={exporting}
                className={secondaryClass}
                onClick={() => void download("xlsx")}
              >
                Export Excel
              </button>
            </div>
            {exportError && (
              <p role="alert" className="text-sm text-red-900">
                {exportError}
              </p>
            )}
            {report.data.rows.length === 0 ? (
              <p className="text-sm">No rows match these filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      {report.data.columns.map((column) => (
                        <th key={column.key} scope="col" className="p-2">
                          {column.label}
                        </th>
                      ))}
                      {kind === "shortages" && session?.data?.employeeRef && (
                        <th scope="col" className="p-2">
                          Requests
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.rows.map((row, index) => (
                      <tr key={index} className="border-t border-stone-200">
                        {report.data?.columns.map(({ key, number }) => (
                          <td
                            key={key}
                            className={`p-2 ${number ? "tabular-nums" : ""}`}
                          >
                            {row[key] ?? "—"}
                          </td>
                        ))}
                        {kind === "shortages" && session?.data?.employeeRef && (
                          <td className="p-2">
                            <Link
                              className="font-semibold underline underline-offset-4"
                              href={`/purchasing?${new URLSearchParams({ item: String(row.itemCode), location: String(row.location) })}`}
                            >
                              Start request
                            </Link>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(page > 1 || report.data.next) && (
              <div className="flex items-center gap-2 text-sm">
                <button
                  className={secondaryClass}
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                <span>Page {page}</span>
                <button
                  className={secondaryClass}
                  disabled={!report.data.next}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
