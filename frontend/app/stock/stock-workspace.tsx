"use client";

import Link from "next/link";
import { WorkspaceStatus } from "../workspace-status";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  type Movement,
  type Page,
  type Position,
  type Reconciliation,
  type ReturnDraft,
  buttonStyle,
  inputStyle,
  itKinds,
  kinds,
  panelStyle,
  secondaryStyle,
  storeKinds,
  text,
  write,
} from "./stock-client";
import type { LotBalance } from "./stock-client";
import { MovementForm } from "./movement-form";
import { StockReceiptImport } from "./stock-receipt-import";
import { StockSettings } from "./stock-settings";

function useRemote<T>(path: string | undefined, revision: number) {
  const [result, setResult] = useState<{
    path: string;
    revision: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          if (!controller.signal.aborted)
            setResult({
              path,
              revision,
              error:
                response.status === 401
                  ? "Sign in to view stock."
                  : "These records are unavailable. Check your access or try again.",
            });
          return;
        }
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) setResult({ path, revision, data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({
            path,
            revision,
            error: "Could not load the records. Try again.",
          });
      });
    return () => controller.abort();
  }, [path, revision]);
  return result?.path === path && result?.revision === revision
    ? result
    : undefined;
}

function pageUrl(
  path: string,
  filters: Record<string, string>,
  cursor?: string,
): string {
  const params = new URLSearchParams();
  for (const [field, value] of Object.entries(filters))
    if (value) params.set(field, value);
  if (cursor) params.set("after", cursor);
  return `${path}?${params}`;
}

function PageButtons({
  cursors,
  next,
  setCursors,
}: {
  cursors: string[];
  next?: string | null;
  setCursors: (value: string[]) => void;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {cursors.length > 0 && (
        <button
          type="button"
          className={secondaryStyle}
          onClick={() => setCursors(cursors.slice(0, -1))}
        >
          Previous page
        </button>
      )}
      {next && (
        <button
          type="button"
          className={secondaryStyle}
          onClick={() => setCursors([...cursors, next])}
        >
          Next page
        </button>
      )}
    </div>
  );
}

function Balances({
  revision,
  mayConfigure,
  onConfigure,
}: {
  revision: number;
  mayConfigure: boolean;
  onConfigure: (position: Position) => void;
}) {
  const [filters, setFilters] = useState({ search: "", low: "" });
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const positions = useRemote<Page<Position>>(
    pageUrl("/api/stock/positions", filters, cursors.at(-1)),
    revision,
  );
  const comparison = useRemote<Reconciliation>(
    selected ? `/api/stock/positions/${selected}/reconciliation` : undefined,
    revision,
  );

  return (
    <div className="space-y-4">
      <section className={panelStyle} aria-labelledby="balances-heading">
        <h2 id="balances-heading" className="text-lg font-semibold">
          Stock balances
        </h2>
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setFilters({
              search: text(form, "search"),
              low: form.has("low") ? "true" : "",
            });
            setCursors([]);
          }}
        >
          <label className="text-sm">
            Search by item or location
            <input
              name="search"
              type="search"
              maxLength={80}
              className={inputStyle}
            />
          </label>
          <label className="flex items-center gap-2 py-2 text-sm">
            <input type="checkbox" name="low" /> Low stock only
          </label>
          <button className={secondaryStyle}>Apply filters</button>
        </form>
        {!positions && (
          <p role="status" className="mt-3 text-sm">
            Loading balances…
          </p>
        )}
        {positions?.error && (
          <p role="alert" className="mt-3 text-sm">
            {positions.error}
          </p>
        )}
        {positions?.data?.items.length === 0 && (
          <p className="mt-3 text-sm text-stone-700">
            No stock balances match these filters.
          </p>
        )}
        {positions?.data && positions.data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Stock balances and reorder alerts
              </caption>
              <thead className="bg-stone-100">
                <tr>
                  {["Item", "Location", "On hand", "Reorder", "Actions"].map(
                    (label) => (
                      <th key={label} scope="col" className="p-2 font-semibold">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {positions.data.items.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-stone-200 align-top"
                  >
                    <td className="p-2">
                      <strong>{row.item.name}</strong>
                      <br />
                      {row.itemCode}
                    </td>
                    <td className="p-2">
                      {row.location.name}
                      <br />
                      {row.locationCode}
                    </td>
                    <td className="whitespace-nowrap p-2 font-semibold tabular-nums">
                      {row.onHand} {row.item.baseUnit}
                    </td>
                    <td className="p-2">
                      {!row.active ? (
                        "Archived reference"
                      ) : row.reorderPoint === null ? (
                        "No policy"
                      ) : (
                        <>
                          <WorkspaceStatus
                            tone={row.low ? "warning" : "success"}
                          >
                            {row.low ? "Low stock" : "Above reorder point"}
                          </WorkspaceStatus>
                          {row.low && (
                            <p className="mt-1 font-semibold">
                              Suggested order {row.suggestedOrder}{" "}
                              {row.item.baseUnit}
                            </p>
                          )}
                          <details className="mt-1">
                            <summary className="w-fit cursor-pointer text-sm font-medium text-office-muted">
                              Reorder details
                            </summary>
                            <p className="mt-1">
                              Point {row.reorderPoint} · Target {row.target}
                            </p>
                            <p className="wrap-anywhere">
                              Expected inbound {row.inbound}
                              {row.inboundReference
                                ? ` · ${row.inboundReference}`
                                : ""}
                            </p>
                          </details>
                        </>
                      )}
                    </td>
                    <td className="space-y-1 p-2">
                      <button
                        type="button"
                        className={secondaryStyle}
                        onClick={() => setSelected(row.id)}
                        aria-label={`Reconcile ${row.itemCode} at ${row.locationCode}`}
                      >
                        Reconcile
                      </button>
                      {mayConfigure && row.active && (
                        <button
                          type="button"
                          className={secondaryStyle}
                          onClick={() => onConfigure(row)}
                        >
                          Reorder settings
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PageButtons
          cursors={cursors}
          next={positions?.data?.nextCursor}
          setCursors={setCursors}
        />
      </section>
      {selected && (
        <section className={panelStyle} aria-labelledby="reconcile-heading">
          <h2 id="reconcile-heading" className="font-semibold">
            Ledger reconciliation
          </h2>
          {!comparison && (
            <p role="status" className="mt-2 text-sm">
              Calculating ledger balance…
            </p>
          )}
          {comparison?.error && (
            <p role="alert" className="mt-2 text-sm">
              {comparison.error}
            </p>
          )}
          {comparison?.data && (
            <div className="mt-2 text-sm">
              <p>
                {comparison.data.position.itemCode} at{" "}
                {comparison.data.position.locationCode}
              </p>
              <p>
                On hand {comparison.data.position.onHand} · Ledger{" "}
                {comparison.data.ledgerOnHand}{" "}
                {comparison.data.position.item.baseUnit}
              </p>
              <p
                role="status"
                className={
                  comparison.data.matches ? "text-emerald-900" : "text-red-900"
                }
              >
                {comparison.data.matches
                  ? "Balances match."
                  : "Balances differ. Ask IT to investigate before making corrections."}
              </p>
            </div>
          )}
          <button
            type="button"
            className={`mt-3 ${secondaryStyle}`}
            onClick={() => setSelected(undefined)}
          >
            Close reconciliation
          </button>
        </section>
      )}
    </div>
  );
}

function MovementCard({
  movement,
  mayReverse,
  mayReturn,
  onReturn,
  onReversed,
}: {
  movement: Movement;
  mayReverse: boolean;
  mayReturn: boolean;
  onReturn: (value: ReturnDraft) => void;
  onReversed: (movement: Movement) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const undo = useRef<{ digest: string; key: string } | undefined>(undefined);

  async function reverse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      reference: text(form, "reference"),
      reason: text(form, "reason"),
    };
    setBusy(true);
    setError("");
    try {
      const digest = JSON.stringify(input);
      if (undo.current?.digest !== digest)
        undo.current = { digest, key: crypto.randomUUID() };
      const response = await write(
        `/api/stock/movements/${movement.id}/reverse`,
        "POST",
        { ...input, requestKey: undo.current.key },
      );
      if (response.status === 409) {
        setError(
          "This movement cannot be reversed. Check available stock, linked returns and previous reversals.",
        );
      } else if (!response.ok) {
        setError(
          "Could not reverse the movement. Check your access and the correction details.",
        );
      } else {
        setExpanded(false);
        onReversed((await response.json()) as Movement);
      }
    } catch {
      setError(
        "The request did not return a result. Retry with the same details to retrieve the original reversal.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="rounded-md border border-stone-200 p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold">
          {kinds[movement.kind]} · {movement.itemCode}
        </h3>
        <span className="text-sm text-stone-700">
          {new Intl.DateTimeFormat(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(movement.postedAt))}
        </span>
      </div>
      <dl className="mt-2 grid gap-2 break-words text-sm sm:grid-cols-2">
        <div>
          <dt className="text-stone-600">Reference</dt>
          <dd>{movement.reference}</dd>
        </div>
        <div>
          <dt className="text-stone-600">Entered quantity</dt>
          <dd>
            {movement.entered} {movement.unit} × {movement.factor} ={" "}
            {movement.baseQuantity} base units
          </dd>
        </div>
        <div>
          <dt className="text-stone-600">Posted quantity by location</dt>
          <dd>
            {movement.entries
              .map((entry) => `${entry.locationCode} ${entry.delta}`)
              .join(" · ")}
          </dd>
        </div>
        <div>
          <dt className="text-stone-600">Posted by</dt>
          <dd>{movement.actorName}</dd>
        </div>
        {movement.lot && (
          <div>
            <dt className="text-stone-600">Lot</dt>
            <dd>
              {movement.lot.code}
              {movement.lot.expiresOn &&
                ` · Expires ${movement.lot.expiresOn.slice(0, 10)}`}
            </dd>
          </div>
        )}
        {movement.reason && (
          <div>
            <dt className="text-stone-600">Reason</dt>
            <dd>{movement.reason}</dd>
          </div>
        )}
        {(movement.reversesId ||
          movement.relatedIssueId ||
          movement.reversal) && (
          <div>
            <dt className="text-stone-600">Related movement</dt>
            <dd>
              {movement.reversal
                ? `Reversed by ${movement.reversal.id}`
                : (movement.reversesId ?? movement.relatedIssueId)}
            </dd>
          </div>
        )}
      </dl>
      <p className="mt-2 break-all text-xs text-stone-700">
        Movement ID {movement.id}
      </p>
      {!movement.reversal && (
        <div className="mt-3 flex flex-wrap gap-2">
          {mayReturn && movement.kind === "ISSUE" && movement.fromCode && (
            <button
              type="button"
              className={secondaryStyle}
              onClick={() =>
                onReturn({
                  itemCode: movement.itemCode,
                  locationCode: movement.fromCode ?? "",
                  relatedIssueId: movement.id,
                  unit: movement.unit,
                })
              }
            >
              Record usable return
            </button>
          )}
          {mayReverse && movement.kind !== "REVERSAL" && (
            <button
              type="button"
              className={secondaryStyle}
              disabled={busy}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Cancel reversal" : "Reverse movement"}
            </button>
          )}
        </div>
      )}
      {expanded && (
        <form onSubmit={reverse} className="mt-3 space-y-2">
          <label className="block text-sm">
            Correction reference
            <input
              name="reference"
              className={inputStyle}
              maxLength={100}
              required
            />
          </label>
          <label className="block text-sm">
            Correction reason
            <textarea
              name="reason"
              className={inputStyle}
              maxLength={300}
              required
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-900">
              {error}
            </p>
          )}
          <button className={buttonStyle} disabled={busy}>
            Post reversal
          </button>
        </form>
      )}
    </li>
  );
}

function History({
  revision,
  store,
  it,
  onReturn,
  onReversed,
}: {
  revision: number;
  store: boolean;
  it: boolean;
  onReturn: (value: ReturnDraft) => void;
  onReversed: (movement: Movement) => void;
}) {
  const [filters, setFilters] = useState({ itemCode: "", locationCode: "" });
  const [cursors, setCursors] = useState<string[]>([]);
  const movements = useRemote<Page<Movement>>(
    pageUrl("/api/stock/movements", filters, cursors.at(-1)),
    revision,
  );
  return (
    <section className={panelStyle} aria-labelledby="stock-history-heading">
      <h2 id="stock-history-heading" className="text-lg font-semibold">
        Stock movement history
      </h2>
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setFilters({
            itemCode: text(form, "itemCode"),
            locationCode: text(form, "locationCode"),
          });
          setCursors([]);
        }}
      >
        <label className="text-sm">
          Filter item code
          <input name="itemCode" className={inputStyle} maxLength={32} />
        </label>
        <label className="text-sm">
          Filter location code
          <input name="locationCode" className={inputStyle} maxLength={32} />
        </label>
        <button className={secondaryStyle}>Apply movement filters</button>
      </form>
      {!movements && (
        <p role="status" className="mt-3 text-sm">
          Loading movements…
        </p>
      )}
      {movements?.error && (
        <p role="alert" className="mt-3 text-sm">
          {movements.error}
        </p>
      )}
      {movements?.data?.items.length === 0 && (
        <p className="mt-3 text-sm text-stone-700">
          No movements match these filters.
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {movements?.data?.items.map((row) => (
          <MovementCard
            key={row.id}
            movement={row}
            mayReverse={it}
            mayReturn={store}
            onReturn={onReturn}
            onReversed={onReversed}
          />
        ))}
      </ul>
      <PageButtons
        cursors={cursors}
        next={movements?.data?.nextCursor}
        setCursors={setCursors}
      />
    </section>
  );
}

function Lots({ revision }: { revision: number }) {
  const [filters, setFilters] = useState({
    itemCode: "",
    locationCode: "",
    expiry: "",
  });
  const [cursors, setCursors] = useState<string[]>([]);
  const result = useRemote<Page<LotBalance>>(
    pageUrl("/api/stock/lots", filters, cursors.at(-1)),
    revision,
  );
  return (
    <section className={panelStyle} aria-labelledby="stock-lots-heading">
      <h2 id="stock-lots-heading" className="text-lg font-semibold">
        Lots and expiry
      </h2>
      <p className="mt-1 text-sm text-stone-600">
        Tracked stock by location. Expired lots are blocked from issue.
      </p>
      <form
        className="my-4 grid gap-3 sm:grid-cols-4 sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setCursors([]);
          setFilters({
            itemCode: text(form, "itemCode"),
            locationCode: text(form, "locationCode"),
            expiry: text(form, "expiry"),
          });
        }}
      >
        <label className="text-sm">
          Item code
          <input name="itemCode" className={inputStyle} maxLength={32} />
        </label>
        <label className="text-sm">
          Location code
          <input name="locationCode" className={inputStyle} maxLength={32} />
        </label>
        <label className="text-sm">
          Expiry status
          <select name="expiry" className={inputStyle}>
            <option value="">All lots</option>
            <option value="expiring">Expiring within 30 days</option>
            <option value="expired">Expired</option>
          </select>
        </label>
        <button className={secondaryStyle}>Apply filters</button>
      </form>
      {!result && (
        <p role="status" className="text-sm">
          Loading stock lots…
        </p>
      )}
      {result?.error && (
        <p role="alert" className="text-sm text-red-800">
          {result.error}
        </p>
      )}
      {result?.data?.items.length === 0 && (
        <p className="text-sm text-stone-600">
          No on-hand lots match these filters.
        </p>
      )}
      {!!result?.data?.items.length && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 text-stone-600">
              <tr>
                {[
                  "Lot and item",
                  "Location",
                  "On hand",
                  "Expiry",
                  "Status",
                ].map((label) => (
                  <th key={label} scope="col" className="px-3 py-2 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {result.data.items.map(
                ({ id, lot, daysLeft, locationCode, onHand }) => (
                  <tr key={id}>
                    <th scope="row" className="px-3 py-3">
                      <span className="block font-semibold">{lot.code}</span>
                      <span className="block font-normal text-stone-600">
                        {lot.item.name} · {lot.itemCode}
                      </span>
                    </th>
                    <td className="px-3 py-3">{locationCode}</td>
                    <td className="px-3 py-3">
                      {onHand} {lot.item.baseUnit}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {lot.expiresOn?.slice(0, 10) ?? "—"}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {daysLeft === null ? (
                        "No expiry recorded"
                      ) : daysLeft < 0 ? (
                        <span className="font-semibold text-red-800">
                          Expired
                        </span>
                      ) : daysLeft === 0 ? (
                        <span className="font-semibold text-amber-900">
                          Expires today
                        </span>
                      ) : daysLeft <= 30 ? (
                        <span className="font-semibold text-amber-900">
                          Expires in {daysLeft} days
                        </span>
                      ) : (
                        "In date"
                      )}
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      <PageButtons
        cursors={cursors}
        next={result?.data?.nextCursor}
        setCursors={setCursors}
      />
    </section>
  );
}

const tabs = {
  balances: "Balances",
  lots: "Lots and expiry",
  history: "Movement history",
  post: "Post movement",
  receipts: "Upload receipts",
  settings: "Settings",
} as const;
type Tab = keyof typeof tabs;

export function StockWorkspace({ initialLots }: { initialLots: boolean }) {
  const session = useRemote<{ roles: string[] }>("/api/auth/session", 0);
  const [tab, setTab] = useState<Tab>(initialLots ? "lots" : "balances");
  const [draft, setDraft] = useState<ReturnDraft>();
  const [selected, setSelected] = useState<Position>();
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");

  if (!session) return <p role="status">Checking access…</p>;
  if (!session.data)
    return (
      <p role="status">
        {session.error}{" "}
        <Link className="underline" href="/">
          Back to workspace
        </Link>
      </p>
    );
  const store = session.data.roles.includes("STORE_ADMIN");
  const it = session.data.roles.includes("IT_HEAD");
  if (!store && !it && !session.data.roles.includes("EXECUTIVE"))
    return <p>This account has no stock ledger access.</p>;
  const allowed = [...(store ? storeKinds : []), ...(it ? itKinds : [])];
  const available = (Object.keys(tabs) as Tab[]).filter((key) =>
    key === "settings"
      ? it
      : key === "receipts"
        ? store
        : key !== "post" || allowed.length > 0,
  );
  function changed() {
    setRevision((current) => current + 1);
  }
  function posted(movement: Movement) {
    changed();
    setTab("history");
    setMessage(
      `${kinds[movement.kind]} posted for ${movement.itemCode}. Reference ${movement.reference}.`,
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <nav aria-label="Stock sections" className="workspace-tabs">
          {available
            .filter((option) => option !== "post" || tab === "post")
            .map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={tab === option}
                className="workspace-tab"
                onClick={() => {
                  setDraft(undefined);
                  setSelected(undefined);
                  setTab(option);
                }}
              >
                {option === "post" ? "New movement" : tabs[option]}
              </button>
            ))}
        </nav>
        {tab !== "post" && available.includes("post") && (
          <button
            type="button"
            className={buttonStyle}
            onClick={() => {
              setDraft(undefined);
              setSelected(undefined);
              setTab("post");
            }}
          >
            Post movement
          </button>
        )}
      </div>
      {message && (
        <p
          role="status"
          className="mb-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-950"
        >
          {message}
        </p>
      )}
      {tab === "balances" && (
        <Balances
          revision={revision}
          mayConfigure={it}
          onConfigure={(row) => {
            setSelected(row);
            setTab("settings");
          }}
        />
      )}
      {tab === "lots" && <Lots revision={revision} />}
      {tab === "history" && (
        <History
          revision={revision}
          store={store}
          it={it}
          onReversed={posted}
          onReturn={(value) => {
            setDraft(value);
            setTab("post");
          }}
        />
      )}
      {tab === "post" && allowed.length > 0 && (
        <MovementForm
          key={draft?.relatedIssueId ?? "new"}
          allowed={allowed}
          returning={draft}
          onPosted={posted}
        />
      )}
      {tab === "receipts" && store && (
        <StockReceiptImport
          onPosted={changed}
          onHistory={() => setTab("history")}
        />
      )}
      {tab === "settings" && it && (
        <StockSettings
          key={selected?.id ?? "settings"}
          selected={selected}
          onChange={changed}
        />
      )}
    </>
  );
}
