"use client";

import { DueDateEditor } from "../due-date-editor";

import { WorkspaceStatus } from "../workspace-status";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  dateText,
  inputClass,
  panelClass,
  post,
  secondaryClass,
  value,
  type Page,
} from "../assets/asset-client";

interface Clearance {
  id: string;
  employeeRef: string;
  employee: { displayName: string };
  departmentCode: string;
  startedAt: string;
  dueOn: string | null;
  accessRequired: boolean;
  accessClearedAt: string | null;
  closedAt: string | null;
  canConfirm: boolean;
  licenseClearance: "NOT_REQUIRED" | "PENDING" | "CLEARED";
  returnInstructions: string | null;
  verifiedReturns:
    | {
        id: string;
        asset: { tag: string; item: { name: string } };
        returnedAt: string;
        returnCondition: string | null;
        returnAccessories: string | null;
        returnAccessoriesNote: string | null;
      }[]
    | null;
  outstandingAssets:
    | {
        id: string;
        returnRequestedAt: string | null;
        asset: { tag: string; item: { name: string } };
      }[]
    | null;
}

export function ClearanceWorkspace({ initialView }: { initialView: string }) {
  const [roles, setRoles] = useState<string[]>();
  const [state, setState] = useState<Page<Clearance>>();
  const [cursor, setCursor] = useState<string>();
  const [view, setView] = useState(initialView);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [listError, setListError] = useState("");
  const hr = roles?.includes("HR") ?? false;
  const it = roles?.includes("IT_HEAD") ?? false;
  const admin = roles?.includes("SUPER_ADMIN") ?? false;

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/session", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!controller.signal.aborted) {
          if (!response.ok) setRoles([]);
          else {
            const data = (await response.json()) as { roles: string[] };
            if (!controller.signal.aborted) setRoles(data.roles);
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRoles([]);
          setFailure("The current session could not be loaded.");
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!hr && !it) return;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (cursor) params.set("after", cursor);
    if (view) params.set("view", view);
    void fetch(`/api/clearance?${params}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load clearance cases");
        const page = (await response.json()) as Page<Clearance>;
        if (!controller.signal.aborted) {
          setState(page);
          setListError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState(undefined);
          setListError("Clearance cases could not be loaded.");
        }
      });
    return () => controller.abort();
  }, [cursor, hr, it, revision, view]);

  async function save(
    path: string,
    input: object,
    success: string,
    form?: HTMLFormElement,
  ) {
    setBusy(true);
    setFailure("");
    setMessage("");
    try {
      const response = await post(`/api/clearance${path}`, input);
      if (!response.ok) {
        setFailure(
          response.status === 409
            ? "This action conflicts with the current case or account status. Check the remaining obligations."
            : "This action could not be saved. Check the references and your access.",
        );
        return;
      }
      form?.reset();
      setCursor(undefined);
      setRevision((current) => current + 1);
      setMessage(success);
    } catch {
      setFailure(
        "The result is unavailable. Refresh the case before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, coverage: boolean) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const employeeRef = value(data, "employeeRef");
    if (coverage) {
      void save(
        "/coverage",
        {
          employeeRef,
          departmentCode: value(data, "departmentCode").toUpperCase(),
          active: value(data, "coverage") === "grant",
        },
        "Department coverage updated.",
        form,
      );
    } else {
      void save(
        "",
        {
          employeeRef,
          returnInstructions: value(data, "returnInstructions") || undefined,
          accessRequired: data.has("accessRequired"),
          dueOn: value(data, "dueOn") || undefined,
        },
        "Clearance started and application sign-in disabled.",
        form,
      );
    }
  }

  return (
    <div className="space-y-4">
      {!roles && <p role="status">Loading access…</p>}
      {roles && !hr && !it && !admin && (
        <p>Sign in with an authorized HR, IT, or administrator account.</p>
      )}
      {message && (
        <p role="status" className="text-sm text-emerald-900">
          {message}
        </p>
      )}
      {failure && (
        <p role="alert" className="text-sm text-red-900">
          {failure}
        </p>
      )}
      {admin && (
        <details className={panelClass}>
          <summary className="workspace-secondary cursor-pointer">
            Manage HR department coverage
          </summary>
          <form
            onSubmit={(event) => submit(event, true)}
            className="mt-4 space-y-3"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                HR employee reference
                <input
                  name="employeeRef"
                  className={inputClass}
                  maxLength={64}
                  required
                />
              </label>
              <label className="text-sm">
                Department code
                <input
                  name="departmentCode"
                  className={inputClass}
                  maxLength={32}
                  required
                />
              </label>
              <label className="text-sm">
                Coverage
                <select name="coverage" className={inputClass}>
                  <option value="grant">Grant</option>
                  <option value="revoke">Revoke</option>
                </select>
              </label>
            </div>
            <button className={buttonClass} disabled={busy}>
              Save coverage
            </button>
          </form>
        </details>
      )}
      {hr && (
        <details className={panelClass}>
          <summary className="workspace-secondary cursor-pointer">
            Start employee clearance
          </summary>
          <form
            onSubmit={(event) => submit(event, false)}
            className="mt-4 space-y-3"
          >
            <label className="block text-sm">
              Departing employee reference
              <input
                name="employeeRef"
                className={inputClass}
                maxLength={64}
                required
              />
            </label>
            <label className="block text-sm">
              Clearance due date, optional
              <input type="date" name="dueOn" className={inputClass} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="accessRequired" />
              Require IT access removal confirmation
            </label>
            <p className="text-sm text-stone-700">
              Share return instructions before starting clearance. Starting the
              case disables the employee’s sign-in and ends their active
              sessions.
            </p>
            <label className="block text-sm">
              Return instructions (optional)
              <input
                name="returnInstructions"
                className={inputClass}
                maxLength={500}
              />
            </label>
            <button className={buttonClass} disabled={busy}>
              Start clearance
            </button>
          </form>
        </details>
      )}
      {(hr || it) && (
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-lg font-semibold">Clearance cases</h2>
          <label className="block w-fit text-sm font-medium">
            Clearance queue
            <select
              className={inputClass}
              value={view}
              onChange={(event) => {
                setView(event.target.value);
                setCursor(undefined);
                setState(undefined);
                setListError("");
              }}
            >
              <option value="">All cases</option>
              <option value="open">Open cases</option>
              <option value="it-pending">Waiting for IT access removal</option>
              {hr && <option value="closed">Cleared cases</option>}
            </select>
          </label>
          {listError && (
            <p role="alert" className="text-sm text-red-900">
              {listError}
            </p>
          )}
          {!listError && !state && (
            <p role="status" className="text-sm">
              Loading cases…
            </p>
          )}
          {state?.items.length === 0 && (
            <p className="text-sm">No clearance cases in this queue.</p>
          )}
          <ul className="space-y-3">
            {state?.items.map((record) => {
              const waitingForIt =
                record.accessRequired && !record.accessClearedAt;
              return (
                <li
                  key={record.id}
                  className="space-y-2 rounded-md border border-stone-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 wrap-anywhere">
                      <h3 className="font-semibold text-office-ink">
                        {record.employee.displayName}
                      </h3>
                      <p className="font-mono text-xs text-office-muted">
                        {record.employeeRef}
                      </p>
                    </div>
                    <WorkspaceStatus
                      tone={
                        record.closedAt
                          ? "success"
                          : waitingForIt
                            ? "warning"
                            : "info"
                      }
                    >
                      {record.closedAt
                        ? "Cleared"
                        : waitingForIt
                          ? "Waiting for IT"
                          : "Open"}
                    </WorkspaceStatus>
                  </div>
                  <p className="text-sm">
                    {record.departmentCode} ·{" "}
                    {record.closedAt
                      ? `Cleared ${dateText(record.closedAt)}`
                      : `Started ${dateText(record.startedAt)}`}
                  </p>
                  {record.dueOn && (
                    <p className="text-sm">
                      Due{" "}
                      <time dateTime={record.dueOn.slice(0, 10)}>
                        {record.dueOn.slice(0, 10)}
                      </time>
                    </p>
                  )}
                  {!record.closedAt && record.canConfirm && (
                    <DueDateEditor
                      key={record.dueOn ?? ""}
                      label="Clearance due date"
                      endpoint={`/api/clearance/${record.id}/due`}
                      dueOn={record.dueOn}
                      onSaved={() => {
                        setMessage("Clearance due date updated.");
                        setRevision((current) => current + 1);
                      }}
                    />
                  )}
                  {record.licenseClearance !== "NOT_REQUIRED" && (
                    <p className="text-sm">
                      License access removal{" "}
                      {record.licenseClearance === "PENDING"
                        ? "pending"
                        : "confirmed"}
                    </p>
                  )}
                  {record.accessRequired && (
                    <p className="text-sm">
                      IT access removal {waitingForIt ? "pending" : "confirmed"}
                    </p>
                  )}
                  {record.returnInstructions && (
                    <p className="break-words text-sm">
                      Return instructions · {record.returnInstructions}
                    </p>
                  )}
                  {record.outstandingAssets && (
                    <div className="text-sm">
                      <p>
                        Outstanding assets ({record.outstandingAssets.length})
                      </p>
                      <ul className="ml-5 list-disc">
                        {record.outstandingAssets.map(
                          ({ id, asset, returnRequestedAt }) => (
                            <li key={id}>
                              {asset.tag} · {asset.item.name} ·{" "}
                              {returnRequestedAt
                                ? "Return requested"
                                : "Awaiting physical return"}
                            </li>
                          ),
                        )}
                      </ul>
                    </div>
                  )}
                  {!!record.verifiedReturns?.length && (
                    <div className="text-sm">
                      <p>Recorded returns ({record.verifiedReturns.length})</p>
                      <ul className="ml-5 list-disc">
                        {record.verifiedReturns.map((entry) => (
                          <li key={entry.id} className="break-words">
                            {entry.asset.tag} · {entry.asset.item.name} ·{" "}
                            {entry.returnCondition?.toLowerCase()} ·{" "}
                            {dateText(entry.returnedAt)}
                            {entry.returnAccessories &&
                              ` · Accessories ${entry.returnAccessories.toLowerCase().replaceAll("_", " ")}`}
                            {entry.returnAccessoriesNote &&
                              ` · ${entry.returnAccessoriesNote}`}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {!record.closedAt && it && waitingForIt && (
                    <button
                      className={secondaryClass}
                      disabled={busy}
                      onClick={() =>
                        void save(
                          `/${record.id}/access`,
                          {},
                          "IT access removal confirmed.",
                        )
                      }
                    >
                      Confirm IT access removed
                    </button>
                  )}
                  {!record.closedAt &&
                    record.canConfirm &&
                    record.licenseClearance !== "PENDING" &&
                    !waitingForIt &&
                    record.outstandingAssets?.length === 0 && (
                      <button
                        className={buttonClass}
                        disabled={busy}
                        onClick={() =>
                          void save(
                            `/${record.id}/close`,
                            {},
                            "Employee clearance confirmed.",
                          )
                        }
                      >
                        Confirm clearance
                      </button>
                    )}
                </li>
              );
            })}
          </ul>
          {cursor && (
            <button
              className={secondaryClass}
              onClick={() => setCursor(undefined)}
            >
              First page
            </button>
          )}
          {state?.nextCursor && (
            <button
              className={secondaryClass}
              onClick={() => setCursor(state.nextCursor ?? undefined)}
            >
              Next page
            </button>
          )}
        </section>
      )}
    </div>
  );
}
