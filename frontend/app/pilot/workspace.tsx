"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  dateText,
  inputClass,
  panelClass,
  post,
  secondaryClass,
  statusLabel,
  value,
  type Page,
  type Status,
} from "../assets/asset-client";
import { OpeningImport } from "./opening";

interface Report {
  locationCode: string | null;
  assets: { status: Status; count: number }[];
  stock: { positions: number; mismatches: number; low: number };
  repairs: number;
}
interface Reconciliation {
  id: string;
  kind: "ASSET_MISSING" | "STOCK_COUNT";
  status: "PENDING" | "APPLIED" | "REJECTED";
  snapshot: {
    tag?: string;
    locationCode: string;
    itemCode?: string;
    expected?: string;
    counted?: string;
    unit?: string;
  };
  proposer: { displayName: string };
  reviewer: { displayName: string } | null;
  reason: string;
  decisionNote: string | null;
  canDecide: boolean;
  createdAt: string;
}

export function PilotWorkspace() {
  const [roles, setRoles] = useState<string[]>();
  const [report, setReport] = useState<Report>();
  const [records, setRecords] = useState<Page<Reconciliation>>();
  const [cursor, setCursor] = useState<string>();
  const [location, setLocation] = useState("");
  const [version, setVersion] = useState(0);
  const [readError, setReadError] = useState("");
  const [reportError, setReportError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [kind, setKind] = useState("STOCK_COUNT");
  const it = roles?.includes("IT_HEAD") ?? false;
  const stores = roles?.includes("STORE_ADMIN") ?? false;
  const executive = roles?.includes("EXECUTIVE") ?? false;
  const canRead = it || stores || executive;

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/session", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Session unavailable");
        const account = (await response.json()) as { roles: string[] };
        if (!controller.signal.aborted) setRoles(account.roles);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRoles([]);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    const query = new URLSearchParams(
      location ? { locationCode: location } : {},
    );
    void fetch(`/api/pilot/reports?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Report unavailable");
        const result = (await response.json()) as Report;
        if (!controller.signal.aborted) {
          setReport(result);
          setReportError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setReport(undefined);
          setReportError(
            "The report could not be loaded. Check the location code.",
          );
        }
      });
    return () => controller.abort();
  }, [canRead, location, version]);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    const query = cursor ? `?after=${encodeURIComponent(cursor)}` : "";
    void fetch(`/api/pilot/reconciliation${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Records unavailable");
        const page = (await response.json()) as Page<Reconciliation>;
        if (!controller.signal.aborted) {
          setRecords(page);
          setReadError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setReadError("Reconciliation records could not be loaded.");
      });
    return () => controller.abort();
  }, [canRead, cursor, version]);

  function refresh() {
    setCursor(undefined);
    setVersion((value) => value + 1);
  }

  async function submit(path: string, data: object, message: string) {
    setBusy(true);
    setActionError("");
    setSuccess("");
    try {
      const response = await post(`/api/pilot/reconciliation${path}`, data);
      if (response.status === 409) {
        setActionError(
          "Inventory changed, the count matches, or this case already has a decision. Check the current records.",
        );
        return false;
      }
      if (!response.ok) throw new Error("Request failed");
      setSuccess(message);
      refresh();
      return true;
    } catch {
      setActionError(
        "The result could not be recorded. Check your access and the fields.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const reason = value(data, "reason");
    const input =
      kind === "ASSET_MISSING"
        ? { kind, reason, tag: value(data, "tag") }
        : {
            kind,
            reason,
            locationCode: value(data, "locationCode"),
            itemCode: value(data, "itemCode"),
            counted: value(data, "counted"),
          };
    if (await submit("", input, "Discrepancy submitted for review."))
      form.reset();
  }

  if (!roles) return <p role="status">Loading access…</p>;
  if (!canRead)
    return <p>Sign in with an authorized Stores, IT, or Executive account.</p>;
  return (
    <div className="space-y-4">
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Inventory summary</h2>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const code = value(
              new FormData(event.currentTarget),
              "locationCode",
            );
            setLocation(code.toUpperCase());
          }}
        >
          <label className="text-sm">
            Location code, optional
            <input name="locationCode" className={inputClass} maxLength={32} />
          </label>
          <button className={secondaryClass}>Apply location filter</button>
        </form>
        {reportError && (
          <p role="alert" className="text-sm text-red-900">
            {reportError}
          </p>
        )}
        {!report && !reportError && (
          <p role="status" className="text-sm">
            Loading report…
          </p>
        )}
        {report && (
          <>
            <p className="text-sm text-stone-700">
              Scope {report.locationCode ?? "All locations"}
            </p>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              {report.assets.map((row) => (
                <div key={row.status}>
                  <dt>{statusLabel(row.status)} assets</dt>
                  <dd>{row.count}</dd>
                </div>
              ))}
              <div>
                <dt>Stock positions</dt>
                <dd>{report.stock.positions}</dd>
              </div>
              <div>
                <dt>Ledger mismatches</dt>
                <dd>{report.stock.mismatches}</dd>
              </div>
              <div>
                <dt>Low-stock positions</dt>
                <dd>{report.stock.low}</dd>
              </div>
              <div>
                <dt>Open maintenance incidents</dt>
                <dd>{report.repairs}</dd>
              </div>
            </dl>
            <nav
              aria-label="Inventory details"
              className="flex flex-wrap gap-4 text-sm font-semibold underline"
            >
              <Link href="/assets">Asset register</Link>
              <Link href="/stock">Stock ledger and reorder</Link>
              <Link href="/maintenance">Asset maintenance</Link>
            </nav>
          </>
        )}
      </section>
      {it && <OpeningImport onCommit={refresh} />}
      {success && (
        <p role="status" className="text-sm text-emerald-900">
          {success}
        </p>
      )}
      {actionError && (
        <p role="alert" className="text-sm text-red-900">
          {actionError}
        </p>
      )}
      {(it || stores) && (
        <form
          onSubmit={(event) => void propose(event)}
          className={`${panelClass} space-y-3`}
        >
          <h2 className="text-lg font-semibold">
            Record a reconciliation discrepancy
          </h2>
          <label className="block text-sm">
            Discrepancy type
            <select
              className={inputClass}
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              <option value="STOCK_COUNT">Stock count difference</option>
              <option value="ASSET_MISSING">Missing tagged asset</option>
            </select>
          </label>
          {kind === "ASSET_MISSING" ? (
            <label className="block text-sm">
              Asset tag
              <input
                name="tag"
                className={inputClass}
                required
                maxLength={96}
              />
            </label>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                Stock item code
                <input
                  name="itemCode"
                  className={inputClass}
                  required
                  maxLength={32}
                />
              </label>
              <label className="text-sm">
                Count location code
                <input
                  name="locationCode"
                  className={inputClass}
                  required
                  maxLength={32}
                />
              </label>
              <label className="text-sm">
                Counted quantity in base units
                <input
                  name="counted"
                  inputMode="decimal"
                  className={inputClass}
                  required
                  maxLength={19}
                />
              </label>
            </div>
          )}
          <label className="block text-sm">
            Reason and evidence reference
            <textarea
              name="reason"
              className={inputClass}
              required
              maxLength={300}
            />
          </label>
          <button className={buttonClass} disabled={busy}>
            Submit discrepancy
          </button>
        </form>
      )}
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Reconciliation review</h2>
        {readError && (
          <p role="alert" className="text-sm text-red-900">
            {readError}
          </p>
        )}
        {!records && !readError && (
          <p role="status" className="text-sm">
            Loading records…
          </p>
        )}
        {records?.items.length === 0 && (
          <p className="text-sm">No reconciliation proposals.</p>
        )}
        <ul className="space-y-3">
          {records?.items.map((record) => (
            <li
              key={record.id}
              className="space-y-2 rounded-md border border-stone-200 p-4"
            >
              <h3 className="font-semibold">
                {record.snapshot.tag ?? record.snapshot.itemCode} ·{" "}
                {record.snapshot.locationCode}
              </h3>
              <p className="text-sm">
                {record.status.toLowerCase()} · {record.proposer.displayName} ·{" "}
                {dateText(record.createdAt)}
              </p>
              {record.kind === "STOCK_COUNT" && (
                <p className="text-sm">
                  Expected {record.snapshot.expected} · Counted{" "}
                  {record.snapshot.counted} {record.snapshot.unit}
                </p>
              )}
              <p className="break-words text-sm">{record.reason}</p>
              {record.decisionNote && (
                <p className="break-words text-sm">
                  {record.reviewer?.displayName} · {record.decisionNote}
                </p>
              )}
              {record.canDecide && (
                <form
                  className="space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    void submit(
                      `/${record.id}/decision`,
                      {
                        decision: value(data, "decision"),
                        reason: value(data, "note"),
                      },
                      "Reconciliation decision recorded.",
                    );
                  }}
                >
                  <label className="block text-sm">
                    Decision
                    <select className={inputClass} name="decision">
                      <option value="approve">Approve correction</option>
                      <option value="reject">Reject discrepancy</option>
                    </select>
                  </label>
                  <label className="block text-sm">
                    Decision notes
                    <input
                      name="note"
                      className={inputClass}
                      required
                      maxLength={300}
                    />
                  </label>
                  <button className={buttonClass} disabled={busy}>
                    Record decision
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {cursor && (
          <button
            className={secondaryClass}
            onClick={() => setCursor(undefined)}
          >
            First page
          </button>
        )}
        {records?.nextCursor && (
          <button
            className={secondaryClass}
            onClick={() => setCursor(records.nextCursor ?? undefined)}
          >
            Next page
          </button>
        )}
      </section>
    </div>
  );
}
