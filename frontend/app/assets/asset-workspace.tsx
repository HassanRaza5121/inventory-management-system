"use client";

import Link from "next/link";
import { WorkspaceStatus } from "../workspace-status";
import { DueDateEditor } from "../due-date-editor";
import { useEffect, useRef, useState } from "react";
import {
  Asset,
  AssetDetail,
  Handover,
  Page,
  buttonClass,
  dateText,
  inputClass,
  panelClass,
  post,
  secondaryClass,
  statusLabel,
  statuses,
} from "./asset-client";
import {
  CustodyForm,
  RegisterForm,
  ResponseForm,
  TransferForm,
  EvidenceForm,
} from "./asset-forms";

function useResource<T>(path: string, revision = 0) {
  const [state, setState] = useState<{
    path: string;
    revision: number;
    data?: T;
    failure?: string;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          if (!controller.signal.aborted)
            setState({
              path,
              revision,
              failure:
                response.status === 401
                  ? "Sign in to continue."
                  : "This information is unavailable. Check your access and try again.",
            });
          return;
        }
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) setState({ path, revision, data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({
            path,
            revision,
            failure: "Could not load the records. Try again.",
          });
      });
    return () => controller.abort();
  }, [path, revision]);
  return state?.path === path && state.revision === revision
    ? state
    : undefined;
}

function cursorParams(cursor: string | undefined): string {
  return cursor ? `?after=${encodeURIComponent(cursor)}` : "";
}

function Paging({
  cursor,
  next,
  onNext,
  onBack,
}: {
  cursor?: string;
  next?: string | null;
  onNext: (value: string) => void;
  onBack: () => void;
}) {
  if (!cursor && !next) return null;
  return (
    <div className="mt-4 flex gap-2" aria-label="Pages">
      {cursor && (
        <button type="button" className={secondaryClass} onClick={onBack}>
          Previous page
        </button>
      )}
      {next && (
        <button
          type="button"
          className={secondaryClass}
          onClick={() => onNext(next)}
        >
          Next page
        </button>
      )}
    </div>
  );
}

function ReturnRequest({
  id,
  changed,
}: {
  id: string;
  changed: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(false);
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold">
        Request a return
      </summary>
      <form
        className="mt-2 space-y-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setBusy(true);
          setFailure(false);
          try {
            const result = await post(
              `/api/assets/handovers/${id}/return-request`,
              { note: String(data.get("note") ?? "").trim() },
            );
            if (!result.ok) throw new Error();
            changed(
              "Return requested. Stores will accept the asset after physical verification.",
            );
          } catch {
            setFailure(true);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="block">
          Reason for return
          <input name="note" maxLength={300} className={inputClass} required />
        </label>
        {failure && (
          <p role="alert" className="text-red-800">
            Could not request the return. Refresh the handover before retrying.
          </p>
        )}
        <button className={secondaryClass} disabled={busy}>
          Submit return request
        </button>
      </form>
    </details>
  );
}

function HandoverCard({
  record,
  own = false,
  canWrite = false,
  onResponse = () => {},
}: {
  record: Handover;
  own?: boolean;
  canWrite?: boolean;
  onResponse?: (message: string) => void;
}) {
  const closed = Boolean(
    record.returnedAt || record.transferredAt || record.dispositionAt,
  );
  const label =
    record.response === "ACKNOWLEDGED"
      ? "Acknowledged"
      : record.response === "DISPUTED"
        ? "Disputed"
        : "Awaiting acknowledgment";
  const reference =
    record.employeeRef ?? record.departmentCode ?? record.custodyLocationCode;
  return (
    <li className="rounded-md border border-stone-200 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">
          {own
            ? `${record.asset.tag} · ${record.asset.item.name}`
            : record.custodianName}
        </h3>
        <span className="text-sm text-emerald-900">
          {record.returnedAt
            ? "Returned"
            : record.transferredAt
              ? "Transferred"
              : record.dispositionAt
                ? "Discharged"
                : "Open"}
        </span>
      </div>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {!own && (
          <div>
            <dt className="text-stone-600">Custodian reference</dt>
            <dd>{reference}</dd>
          </div>
        )}
        {own && record.asset.serial && (
          <div>
            <dt className="text-stone-600">Serial number</dt>
            <dd>{record.asset.serial}</dd>
          </div>
        )}
        <div>
          <dt className="text-stone-600">Issued</dt>
          <dd>
            {dateText(record.issuedAt)} · {record.issuedByName}
          </dd>
        </div>
        <div>
          <dt className="text-stone-600">Condition and handover location</dt>
          <dd>
            {record.issueCondition.toLowerCase()} · {record.issueLocationCode}
          </dd>
        </div>
        <div>
          <dt className="text-stone-600">Recipient response</dt>
          <dd>
            {label}
            {record.respondedAt ? ` · ${dateText(record.respondedAt)}` : ""}
          </dd>
        </div>
        {record.returnDueOn && (
          <div>
            <dt className="text-stone-600">Expected return</dt>
            <dd>
              <time dateTime={record.returnDueOn.slice(0, 10)}>
                {record.returnDueOn.slice(0, 10)}
              </time>
            </dd>
          </div>
        )}
        {record.delegateRef && (
          <div>
            <dt className="text-stone-600">Accountable delegate</dt>
            <dd>{record.delegateRef}</dd>
          </div>
        )}
        {record.transferredAt && (
          <div>
            <dt className="text-stone-600">Transfer recorded</dt>
            <dd>
              {dateText(record.transferredAt)} · {record.transferredByName}
            </dd>
            {!own && <dd className="break-words">{record.transferReason}</dd>}
          </div>
        )}
        {record.returnedAt && (
          <>
            <div>
              <dt className="text-stone-600">Return accepted</dt>
              <dd>
                {dateText(record.returnedAt)} · {record.returnedByName}
              </dd>
            </div>
            <div>
              <dt className="text-stone-600">Return condition and location</dt>
              <dd>
                {record.returnCondition?.toLowerCase()} ·{" "}
                {record.returnLocationCode}
              </dd>
            </div>
          </>
        )}
      </dl>
      {canWrite && !closed && (
        <DueDateEditor
          key={record.returnDueOn ?? ""}
          label="Expected return date"
          endpoint={`/api/assets/handovers/${record.id}/return-due`}
          dueOn={record.returnDueOn}
          onSaved={() => onResponse("Expected return date updated.")}
        />
      )}
      {record.returnRequestedAt && (
        <p className="mt-3 break-words text-sm">
          Return requested {dateText(record.returnRequestedAt)} ·{" "}
          {record.returnRequestNote}
        </p>
      )}
      {record.returnAccessories && (
        <p className="mt-3 break-words text-sm">
          Accessories{" "}
          {record.returnAccessories.toLowerCase().replaceAll("_", " ")}
          {record.returnAccessoriesNote && ` · ${record.returnAccessoriesNote}`}
        </p>
      )}
      {own && !closed && !record.returnRequestedAt && (
        <ReturnRequest id={record.id} changed={onResponse} />
      )}
      {record.responseReason && (
        <p className="mt-3 break-words rounded-md bg-stone-100 p-3 text-sm">
          {record.responseReason}
        </p>
      )}
      {own && !record.response && !closed && (
        <ResponseForm record={record} onSave={onResponse} />
      )}
      <a
        href={`/api/assets/handovers/${record.id}/receipt`}
        className="mt-3 inline-block text-sm font-semibold underline underline-offset-4"
        aria-label={`Download handover PDF for ${record.asset.tag} issued ${dateText(record.issuedAt)}`}
      >
        Download handover PDF
      </a>
      {own && !closed && (
        <Link
          className="ml-4 text-sm font-semibold underline underline-offset-4"
          href={`/maintenance?report=own&asset=${encodeURIComponent(record.assetId)}&tag=${encodeURIComponent(record.asset.tag)}`}
        >
          Report a fault
        </Link>
      )}
      {record.evidence.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {record.evidence.map((entry) => (
            <li key={entry.id}>
              <a
                className="underline underline-offset-4"
                href={`/api/assets/handovers/${record.id}/evidence/${entry.id}`}
              >
                Download signed PDF · {dateText(entry.createdAt)}
              </a>
            </li>
          ))}
        </ul>
      )}
      {record.evidence.length < 3 && (canWrite || (own && !closed)) && (
        <EvidenceForm record={record} onSave={onResponse} />
      )}
    </li>
  );
}

function MyHandovers() {
  const [cursors, setCursors] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const cursor = cursors.at(-1);
  const state = useResource<Page<Handover>>(
    `/api/assets/mine${cursorParams(cursor)}`,
    revision,
  );

  function onResponse(text: string) {
    setMessage(text);
    setRevision((current) => current + 1);
  }

  return (
    <section className={panelClass} aria-labelledby="my-handovers-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="my-handovers-heading" className="text-lg font-semibold">
          My handovers
        </h2>
        <button
          type="button"
          className={secondaryClass}
          onClick={() => setRevision((current) => current + 1)}
        >
          Refresh handovers
        </button>
      </div>
      {message && (
        <p className="mt-3 text-sm" role="status">
          {message}
        </p>
      )}
      {!state && (
        <p className="mt-3 text-sm" role="status">
          Loading handovers…
        </p>
      )}
      {state?.failure && (
        <p className="mt-3 text-sm" role="alert">
          {state.failure}
        </p>
      )}
      {state?.data?.items.length === 0 && (
        <p className="mt-3 text-sm text-stone-700">
          You have no recorded handovers.
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {state?.data?.items.map((record) => (
          <HandoverCard
            key={record.id}
            record={record}
            own
            onResponse={onResponse}
          />
        ))}
      </ul>
      <Paging
        cursor={cursor}
        next={state?.data?.nextCursor}
        onNext={(next) => setCursors([...cursors, next])}
        onBack={() => setCursors(cursors.slice(0, -1))}
      />
    </section>
  );
}

function AssetDetails({
  id,
  canWrite,
  onChanged,
}: {
  id: string;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    section.current?.focus();
  }, []);
  const [cursors, setCursors] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const cursor = cursors.at(-1);
  const state = useResource<AssetDetail>(
    `/api/assets/${encodeURIComponent(id)}${cursorParams(cursor)}`,
    revision,
  );
  const asset = state?.data?.asset;
  const history = state?.data?.history;
  const current = !cursor
    ? history?.items.find(
        (record) =>
          !record.returnedAt && !record.transferredAt && !record.dispositionAt,
      )
    : undefined;

  function onSave(text: string) {
    setMessage(text);
    setRevision((current) => current + 1);
    onChanged();
  }

  return (
    <section
      className={`space-y-4 ${panelClass}`}
      ref={section}
      tabIndex={-1}
      aria-labelledby="asset-detail-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="asset-detail-heading" className="text-lg font-semibold">
            {asset?.tag ?? "Asset details"}
          </h2>
          {asset && (
            <p className="text-sm text-stone-700">
              {asset.item.name} · {statusLabel(asset.status)}
            </p>
          )}
        </div>
        <button
          type="button"
          className={secondaryClass}
          onClick={() => setRevision((current) => current + 1)}
        >
          Refresh asset
        </button>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {asset && (
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-stone-600">Condition</dt>
            <dd>{asset.condition.toLowerCase()}</dd>
          </div>
          <div>
            <dt className="text-stone-600">Physical location</dt>
            <dd>
              {asset.physicalLocation.name} · {asset.physicalLocationCode}
            </dd>
          </div>
          <div>
            <dt className="text-stone-600">Serial number</dt>
            <dd>{asset.serial ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-stone-600">Legacy ID</dt>
            <dd>{asset.legacyIdentifier ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-stone-600">Registered</dt>
            <dd>{dateText(asset.registeredAt)}</dd>
          </div>
        </dl>
      )}
      {!state && (
        <p className="text-sm" role="status">
          Loading asset…
        </p>
      )}
      {state?.failure && (
        <p className="text-sm" role="alert">
          {state.failure}
        </p>
      )}
      {asset &&
        canWrite &&
        !cursor &&
        (asset.status === "IN_STOCK" ||
          (asset.status === "ASSIGNED" && current)) && (
          <CustodyForm
            key={`${asset.id}-${asset.version}`}
            asset={asset}
            current={current}
            onSave={onSave}
          />
        )}
      {asset?.status === "ASSIGNED" && canWrite && current && (
        <TransferForm
          key={`${asset.id}-transfer-${asset.version}`}
          asset={asset}
          current={current}
          onSave={onSave}
        />
      )}
      {asset?.status === "UNDER_MAINTENANCE" && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          This asset is unavailable for issue while it is under maintenance.
        </p>
      )}
      {asset && canWrite && (
        <Link
          className="mr-4 text-sm font-semibold underline underline-offset-4"
          href={`/labels?code=${encodeURIComponent(asset.tag)}`}
        >
          Print asset label
        </Link>
      )}
      {asset && (
        <Link
          className="text-sm font-semibold underline underline-offset-4"
          href={`/maintenance?asset=${encodeURIComponent(asset.id)}&tag=${encodeURIComponent(asset.tag)}`}
        >
          View asset maintenance
        </Link>
      )}
      {history && (
        <>
          <h3 className="font-semibold">Custody history</h3>
          {history.items.length === 0 && (
            <p className="text-sm text-stone-700">No handovers recorded.</p>
          )}
          <ul className="space-y-3">
            {history.items.map((record) => (
              <HandoverCard
                key={record.id}
                record={record}
                canWrite={canWrite}
                onResponse={onSave}
              />
            ))}
          </ul>
          <Paging
            cursor={cursor}
            next={history.nextCursor}
            onNext={(next) => setCursors([...cursors, next])}
            onBack={() => setCursors(cursors.slice(0, -1))}
          />
        </>
      )}
    </section>
  );
}

function Register({ canWrite }: { canWrite: boolean }) {
  const [filters, setFilters] = useState({
    search: "",
    status: "",
    returns: false,
  });
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const [registering, setRegistering] = useState(false);
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const cursor = cursors.at(-1);
  const params = new URLSearchParams();
  if (cursor) params.set("after", cursor);
  if (filters.search) params.set("search", filters.search);
  if (filters.status) params.set("status", filters.status);
  if (filters.returns) params.set("returns", "requested");
  const state = useResource<Page<Asset>>(`/api/assets?${params}`, revision);
  const statusId = "asset-status-filter";

  function refresh() {
    setRevision((current) => current + 1);
  }

  function onRegistered(asset: Asset) {
    setRegistering(false);
    setSelected(asset.id);
    refresh();
    setMessage(`Registered ${asset.tag}.`);
  }

  return (
    <div className="space-y-5">
      {registering && (
        <RegisterForm
          onSave={onRegistered}
          onClose={() => setRegistering(false)}
        />
      )}
      <section className={panelClass} aria-labelledby="asset-register-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="asset-register-heading" className="text-lg font-semibold">
            Asset register
          </h2>
          {canWrite && !registering && (
            <button
              type="button"
              className={buttonClass}
              onClick={() => setRegistering(true)}
            >
              Register an asset
            </button>
          )}
        </div>
        {message && (
          <p role="status" className="mt-3 text-sm">
            {message}
          </p>
        )}
        <form
          className="mt-3 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            setFilters({
              search: String(input.get("search") ?? "").trim(),
              status: String(input.get("status") ?? ""),
              returns: input.has("returns"),
            });
            setCursors([]);
          }}
        >
          <label className="text-sm">
            Search by tag, serial, legacy ID or item
            <input
              className={inputClass}
              name="search"
              type="search"
              maxLength={100}
            />
          </label>
          <div>
            <label htmlFor={statusId} className="text-sm">
              Asset status
            </label>
            <select id={statusId} className={inputClass} name="status">
              <option value="">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status)}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input name="returns" type="checkbox" /> Return requests only
          </label>
          <button className={secondaryClass}>Search assets</button>
        </form>
        {!state && (
          <p role="status" className="mt-3 text-sm">
            Loading assets…
          </p>
        )}
        {state?.failure && (
          <p role="alert" className="mt-3 text-sm">
            {state.failure}
          </p>
        )}
        {state?.data?.items.length === 0 && (
          <p className="mt-3 text-sm text-stone-700">
            No assets match this search.
          </p>
        )}
        {state?.data && state.data.items.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Registered assets</caption>
              <thead className="bg-stone-100">
                <tr>
                  {["Equipment", "Physical location", "Status"].map((label) => (
                    <th key={label} scope="col" className="p-2">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {state.data.items.map((asset) => (
                  <tr key={asset.id} className="border-b border-stone-200">
                    <td className="p-2">
                      <p className="font-semibold text-office-ink">
                        {asset.item.name}
                      </p>
                      <button
                        type="button"
                        className="rounded-sm text-left font-mono text-xs text-office-muted underline underline-offset-4 wrap-anywhere"
                        onClick={() => {
                          setSelected(asset.id);
                          setMessage("");
                        }}
                      >
                        {asset.tag}
                      </button>
                    </td>
                    <td className="p-2">{asset.physicalLocation.name}</td>
                    <td className="p-2">
                      <WorkspaceStatus
                        tone={
                          asset.status === "IN_STOCK"
                            ? "success"
                            : asset.status === "ASSIGNED"
                              ? "info"
                              : asset.status === "UNDER_MAINTENANCE"
                                ? "warning"
                                : asset.status === "MISSING" ||
                                    asset.status === "LOST"
                                  ? "danger"
                                  : "neutral"
                        }
                      >
                        {statusLabel(asset.status)}
                      </WorkspaceStatus>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paging
          cursor={cursor}
          next={state?.data?.nextCursor}
          onNext={(next) => setCursors([...cursors, next])}
          onBack={() => setCursors(cursors.slice(0, -1))}
        />
      </section>
      {selected && (
        <AssetDetails
          key={selected}
          id={selected}
          canWrite={canWrite}
          onChanged={refresh}
        />
      )}
    </div>
  );
}

export function AssetWorkspace() {
  const session = useResource<{ roles: string[]; employeeRef: string | null }>(
    "/api/auth/session",
  );
  const [tab, setTab] = useState<"register" | "mine">();
  if (!session) return <p role="status">Checking access…</p>;
  if (!session.data)
    return (
      <p role="status">
        {session.failure}{" "}
        <Link href="/" className="underline">
          Back to workspace
        </Link>
      </p>
    );
  const canWrite = session.data.roles.includes("STORE_ADMIN");
  const canReview =
    canWrite ||
    session.data.roles.some(
      (role) => role === "IT_HEAD" || role === "EXECUTIVE",
    );
  const hasEmployee = Boolean(session.data.employeeRef);
  if (!canReview && !hasEmployee)
    return <p>Your account has no asset custody access.</p>;
  const active = tab ?? (canReview ? "register" : "mine");
  return (
    <>
      {canReview && hasEmployee && (
        <nav className="workspace-tabs" aria-label="Asset sections">
          <button
            type="button"
            aria-pressed={active === "register"}
            className="workspace-tab"
            onClick={() => setTab("register")}
          >
            Asset register
          </button>
          <button
            type="button"
            aria-pressed={active === "mine"}
            className="workspace-tab"
            onClick={() => setTab("mine")}
          >
            My handovers
          </button>
        </nav>
      )}
      {active === "register" ? (
        <Register canWrite={canWrite} />
      ) : (
        <MyHandovers />
      )}
    </>
  );
}
