"use client";

import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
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

const api = "/api/licenses";
const kinds = {
  PER_SEAT: "Seat",
  PER_TEAM: "Team",
  SHARED_ACCOUNT: "Shared account",
};
const warnings = {
  OVERDUE: "Overdue",
  DUE_7: "Due within 7 days",
  DUE_30: "Due within 30 days",
  DUE_60: "Due within 60 days",
  CURRENT: "Current",
};

interface License {
  id: string;
  itemCode: string;
  vendorCode: string;
  reference: string;
  kind: keyof typeof kinds;
  quantity: number;
  allocated: number;
  renewal: keyof typeof warnings;
  cycle: string;
  cost: string;
  currency: string;
  renewsOn: string;
  item: { name: string };
  vendor: { name: string };
  owner: { displayName: string; employeeRef: string };
}

interface Grant {
  id: string;
  employeeRef: string | null;
  teamCode: string | null;
  grantedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
}

interface ExitTask {
  id: string;
  clearance: { employeeRef: string };
  grant: { teamCode: string | null; license: { item: { name: string } } };
}

type Save = (path: string, body: object, message: string) => Promise<boolean>;

function usePage<T>(path: string, revision: number) {
  const [state, setState] = useState<{
    path: string;
    data?: T;
    failed?: boolean;
  }>();
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    void fetch(path, { cache: "no-store", signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Records unavailable");
        const data = (await response.json()) as T;
        if (!abort.signal.aborted) setState({ path, data });
      })
      .catch(() => {
        if (!abort.signal.aborted) setState({ path, failed: true });
      });
    return () => abort.abort();
  }, [path, revision]);
  return state?.path === path ? state : undefined;
}

function Field({
  children,
  name,
  type = "text",
  initial,
  max,
}: {
  children: ReactNode;
  name: string;
  type?: string;
  initial?: string | number;
  max?: number;
}) {
  return (
    <label className="block text-sm">
      {children}
      <input
        className={inputClass}
        name={name}
        type={type}
        defaultValue={initial}
        maxLength={max}
        required
      />
    </label>
  );
}

function Pager({
  cursor,
  next,
  setCursor,
}: {
  cursor: string;
  next?: string | null;
  setCursor: (cursor: string) => void;
}) {
  return (
    <div className="flex gap-2">
      {cursor && (
        <button className={secondaryClass} onClick={() => setCursor("")}>
          First page
        </button>
      )}
      {next && (
        <button className={secondaryClass} onClick={() => setCursor(next)}>
          Next page
        </button>
      )}
    </div>
  );
}

export function LicenseWorkspace() {
  const [cursor, setCursor] = useState("");
  const [taskCursor, setTaskCursor] = useState("");
  const [selected, setSelected] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const state = usePage<Page<License> & { canWrite: boolean }>(
    `${api}${cursor ? `?after=${cursor}` : ""}`,
    revision,
  );
  const canWrite = state?.data?.canWrite ?? false;
  const tasks = usePage<Page<ExitTask>>(
    canWrite
      ? `${api}/exit-tasks${taskCursor ? `?after=${taskCursor}` : ""}`
      : "",
    revision,
  );

  async function save(path: string, data: object, success: string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await post(path, data);
      if (!response.ok) {
        setError(
          response.status === 409
            ? "The license, capacity, recipient or clearance state changed. Review the current records."
            : "The action could not be saved. Check your access and the fields.",
        );
        return false;
      }
      setMessage(success);
      setRevision((value) => value + 1);
      return true;
    } catch {
      setError(
        "The result is unavailable. Refresh the record before retrying.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!state && <p role="status">Loading licenses…</p>}
      {state?.failed && (
        <p role="alert">
          Software licenses require authorized IT, Executive or administrator
          access.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-900">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="text-sm text-emerald-900">
          {message}
        </p>
      )}
      {canWrite && (
        <details className={panelClass}>
          <summary className="workspace-secondary cursor-pointer">
            Register a license
          </summary>
          <LicenseForm save={save} busy={busy} />
        </details>
      )}
      {state?.data && (
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-lg font-semibold">License register</h2>
          {!state.data.items.length && (
            <p className="text-sm">No licenses registered.</p>
          )}
          <ul className="space-y-3">
            {state.data.items.map((row) => (
              <li
                key={row.id}
                className="space-y-2 rounded-md border border-stone-200 p-4"
              >
                <h3 className="font-semibold">
                  {row.item.name} · {row.vendor.name}
                </h3>
                <p className="text-sm">
                  {row.reference} · {kinds[row.kind]} · {row.allocated} of{" "}
                  {row.quantity} allocated
                </p>
                <p className="text-sm">
                  {row.currency} {row.cost} · {row.cycle.toLowerCase()} · Owner{" "}
                  {row.owner.displayName}
                </p>
                <p className="text-sm">
                  Renewal {row.renewsOn.slice(0, 10)} · {warnings[row.renewal]}
                </p>
                <button
                  type="button"
                  aria-expanded={selected === row.id}
                  className={secondaryClass}
                  onClick={() => setSelected(selected === row.id ? "" : row.id)}
                >
                  View access and renewal
                </button>
                {selected === row.id && (
                  <LicenseDetail
                    license={row}
                    busy={busy}
                    canWrite={canWrite}
                    save={save}
                    revision={revision}
                  />
                )}
              </li>
            ))}
          </ul>
          <Pager
            cursor={cursor}
            next={state.data.nextCursor}
            setCursor={setCursor}
          />
        </section>
      )}
      {canWrite && (
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-lg font-semibold">License exit tasks</h2>
          {tasks?.failed && <p role="alert">Exit tasks could not be loaded.</p>}
          {tasks?.data?.items.length === 0 && (
            <p className="text-sm">No pending license exit tasks.</p>
          )}
          {tasks?.data?.items.map((task) => (
            <form
              key={task.id}
              className="space-y-2 border-t border-stone-200 pt-3"
              onSubmit={(event) => {
                event.preventDefault();
                void save(
                  `${api}/exit-tasks/${task.id}/clear`,
                  {
                    reason: value(new FormData(event.currentTarget), "reason"),
                  },
                  "License exit task cleared.",
                );
              }}
            >
              <h3 className="font-semibold">
                {task.clearance.employeeRef} · {task.grant.license.item.name}
              </h3>
              {task.grant.teamCode && (
                <p className="text-sm">
                  Team {task.grant.teamCode} retains its grant.
                </p>
              )}
              <Field name="reason" max={300}>
                Removal evidence or reason
              </Field>
              <button className={buttonClass} disabled={busy}>
                Confirm license access removed
              </button>
            </form>
          ))}
          <Pager
            cursor={taskCursor}
            next={tasks?.data?.nextCursor}
            setCursor={setTaskCursor}
          />
        </section>
      )}
    </>
  );
}

function LicenseForm({
  license,
  busy,
  save,
}: {
  license?: License;
  busy: boolean;
  save: Save;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const terms = {
      quantity: Number(value(data, "quantity")),
      cycle: value(data, "cycle"),
      cost: value(data, "cost"),
      currency: value(data, "currency"),
      renewsOn: value(data, "renewsOn"),
      ownerRef: value(data, "ownerRef"),
    };
    const saved = await save(
      license ? `${api}/${license.id}/renew` : api,
      license
        ? terms
        : {
            ...terms,
            itemCode: value(data, "itemCode").toUpperCase(),
            vendorCode: value(data, "vendorCode").toUpperCase(),
            reference: value(data, "reference"),
            kind: value(data, "kind"),
          },
      license ? "Renewal recorded." : "License registered.",
    );
    if (saved && !license) form.reset();
  }

  return (
    <form
      className={`${license ? "border-t border-stone-200 pt-3" : panelClass} space-y-3`}
      onSubmit={(event) => void submit(event)}
    >
      <h3 className="font-semibold">
        {license ? "Record renewal" : "Register a license"}
      </h3>
      <div className="grid gap-3 sm:grid-cols-3">
        {!license && (
          <>
            <Field name="itemCode" max={32}>
              License product code
            </Field>
            <Field name="vendorCode" max={32}>
              Vendor code
            </Field>
            <Field name="reference" max={100}>
              Contract reference
            </Field>
            <label className="block text-sm">
              Entitlement type
              <select name="kind" className={inputClass}>
                {Object.entries(kinds).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label className="block text-sm">
          Purchased units
          <input
            className={inputClass}
            name="quantity"
            type="number"
            min={1}
            max={100000}
            defaultValue={license?.quantity ?? 1}
            required
          />
        </label>
        <label className="block text-sm">
          Billing cycle
          <select
            name="cycle"
            className={inputClass}
            defaultValue={license?.cycle ?? "YEARLY"}
          >
            <option value="MONTHLY">Monthly</option>
            <option value="YEARLY">Yearly</option>
            <option value="CUSTOM">Custom</option>
          </select>
        </label>
        <Field name="cost" initial={license?.cost}>
          Cost per billing cycle
        </Field>
        <label className="block text-sm">
          Currency
          <select
            name="currency"
            className={inputClass}
            defaultValue={license?.currency ?? "PKR"}
          >
            {["PKR", "USD", "EUR", "GBP", "AED", "SAR"].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <Field
          name="renewsOn"
          type="date"
          initial={license?.renewsOn.slice(0, 10)}
        >
          Renewal date
        </Field>
        <Field name="ownerRef" max={64} initial={license?.owner.employeeRef}>
          IT owner employee reference
        </Field>
      </div>
      <button className={buttonClass} disabled={busy}>
        {license ? "Save renewal" : "Save license"}
      </button>
    </form>
  );
}

function LicenseDetail({
  license,
  busy,
  canWrite,
  save,
  revision,
}: {
  license: License;
  busy: boolean;
  canWrite: boolean;
  save: Save;
  revision: number;
}) {
  const [cursor, setCursor] = useState("");
  const [renewing, setRenewing] = useState(false);
  const path = `${api}/${license.id}/grants`;
  const grants = usePage<Page<Grant>>(
    `${path}${cursor ? `?after=${cursor}` : ""}`,
    revision,
  );
  const isTeam = license.kind === "PER_TEAM";
  return (
    <div className="space-y-3 pt-2">
      <h4 className="font-semibold">Access history</h4>
      {grants?.failed && (
        <p role="alert">Access records could not be loaded.</p>
      )}
      {grants?.data?.items.length === 0 && (
        <p className="text-sm">No access recorded.</p>
      )}
      <ul className="space-y-2">
        {grants?.data?.items.map((grant) => (
          <li
            key={grant.id}
            className="space-y-2 rounded-md bg-stone-100 p-3 text-sm"
          >
            <p>
              {grant.employeeRef ?? grant.teamCode} ·{" "}
              {grant.revokedAt
                ? `Revoked ${dateText(grant.revokedAt)}`
                : `Granted ${dateText(grant.grantedAt)}`}
            </p>
            {grant.revokeReason && <p>{grant.revokeReason}</p>}
            {canWrite && !grant.revokedAt && (
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void save(
                    `${path}/${grant.id}/revoke`,
                    {
                      reason: value(
                        new FormData(event.currentTarget),
                        "reason",
                      ),
                    },
                    "Access revoked.",
                  );
                }}
              >
                <Field name="reason" max={300}>
                  Revocation reason
                </Field>
                <button className={secondaryClass} disabled={busy}>
                  Confirm access revoked
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <Pager
        cursor={cursor}
        next={grants?.data?.nextCursor}
        setCursor={setCursor}
      />
      {canWrite && (
        <>
          {license.allocated < license.quantity &&
            license.renewal !== "OVERDUE" && (
              <form
                className="space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget;
                  const target = value(new FormData(form), "target");
                  void save(
                    path,
                    isTeam
                      ? { teamCode: target.toUpperCase() }
                      : { employeeRef: target },
                    "Access grant recorded.",
                  ).then((saved) => {
                    if (saved) form.reset();
                  });
                }}
              >
                <Field name="target" max={isTeam ? 32 : 64}>
                  {isTeam
                    ? "Team code"
                    : license.kind === "SHARED_ACCOUNT"
                      ? "Accountable employee reference"
                      : "Employee reference"}
                </Field>
                <button className={buttonClass} disabled={busy}>
                  Record access grant
                </button>
              </form>
            )}
          <button
            type="button"
            aria-expanded={renewing}
            className={secondaryClass}
            onClick={() => setRenewing(!renewing)}
          >
            Renew license
          </button>
          {renewing && (
            <LicenseForm license={license} busy={busy} save={save} />
          )}
        </>
      )}
    </div>
  );
}
