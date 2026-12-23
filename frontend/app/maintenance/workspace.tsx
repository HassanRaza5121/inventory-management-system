"use client";

import Link from "next/link";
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
  type Asset,
  type Page,
  value,
} from "../assets/asset-client";
import { Lookup } from "../assets/lookup";
import { Warranties, WarrantyEditor } from "./warranties";
import { PreventiveSchedules } from "./preventive-schedules";

interface Incident {
  id: string;
  state: keyof typeof statuses;
  description: string;
  asset: {
    id: string;
    tag: string;
    physicalLocationCode: string;
    item: { name: string };
  };
  photo: { mime: string } | null;
  canAttachPhoto: boolean;
  canDecide: boolean;
  canService: boolean;
  technician: { id: string; displayName: string } | null;
  reportedAt: string;
  inspectionAt: string | null;
  repairStartedAt: string | null;
  repairFinishedAt: string | null;
  closedAt: string | null;
  vendorCode?: string | null;
  repairCost?: string | null;
  disposition?: string | null;
  evidenceRef?: string | null;
  proposalReason?: string | null;
}

interface Event {
  id: string;
  action: string;
  actor: string | null;
  occurredAt: string;
  details: {
    notes?: string;
    locationCode?: string;
    repairCost?: string;
    vendorCode?: string;
    evidenceRef?: string;
  };
}

const statuses = {
  REPORTED: "Reported",
  INSPECTING: "Under inspection",
  REPAIRING: "Under repair",
  REPAIRED: "Repaired",
  UNREPAIRABLE: "Unrepairable",
  MISSING: "Missing",
  PROPOSED: "Disposition proposed",
  RELEASED: "Released",
  FINALIZED: "Finalized",
};

const technicalActions: Record<keyof typeof statuses, string[]> = {
  REPORTED: ["inspect", "missing"],
  INSPECTING: ["repair", "unrepairable", "release", "missing"],
  REPAIRING: ["repaired", "unrepairable", "missing"],
  REPAIRED: ["release", "missing"],
  UNREPAIRABLE: ["propose", "missing"],
  MISSING: ["recover", "propose"],
  PROPOSED: [],
  RELEASED: [],
  FINALIZED: [],
};

const actionNames: Record<string, string> = {
  inspect: "Start inspection",
  repair: "Send to repair",
  repaired: "Record repair complete",
  unrepairable: "Record unrepairable finding",
  missing: "Record missing",
  recover: "Record recovery for inspection",
  release: "Release inspected asset",
  propose: "Propose disposition",
  approve: "Approve disposition",
  reject: "Reject disposition",
};

export function MaintenanceWorkspace({
  assetId,
  tag,
  reportOwn,
  initialStatus,
}: {
  reportOwn: boolean;
  initialStatus: string;
  assetId?: string;
  tag?: string;
}) {
  const [roles, setRoles] = useState<string[]>();
  const [cursor, setCursor] = useState<string>();
  const [status, setStatus] = useState(initialStatus);
  const [page, setPage] = useState<Page<Incident>>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [listFailure, setListFailure] = useState("");
  const it = roles?.includes("IT_HEAD") ?? false;
  const executive = roles?.includes("EXECUTIVE") ?? false;
  const technician = roles?.includes("TECHNICIAN") ?? false;
  const [technicians, setTechnicians] = useState<
    { id: string; displayName: string }[]
  >([]);
  useEffect(() => {
    if (!it) return;
    const controller = new AbortController();
    void fetch("/api/maintenance/technicians", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.ok) {
          const options = (await response.json()) as {
            id: string;
            displayName: string;
          }[];
          if (!controller.signal.aborted) setTechnicians(options);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [it]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/auth/session", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Please sign in");
        const account = (await response.json()) as { roles: string[] };
        if (!controller.signal.aborted) setRoles(account.roles);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setListFailure("Sign in to view asset maintenance.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!roles) return;
    const controller = new AbortController();
    const query = new URLSearchParams();
    if (cursor) query.set("after", cursor);
    if (status) query.set("state", status);
    void fetch(`/api/maintenance?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load incidents");
        const result = (await response.json()) as Page<Incident>;
        if (!controller.signal.aborted) {
          setPage(result);
          setListFailure("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setListFailure("Maintenance records could not be loaded.");
      });
    return () => controller.abort();
  }, [roles, cursor, revision, status]);

  async function run(action: () => Promise<Response>, success: string) {
    setBusy(true);
    setMessage("");
    setFailure("");
    try {
      const response = await action();
      if (!response.ok) {
        setFailure(
          response.status === 409
            ? "The asset or incident changed or is unavailable. Refresh the record and check its current state."
            : "The action could not be recorded. Check your access and the fields.",
        );
        return false;
      }
      setMessage(success);
      setRevision((count) => count + 1);
      setCursor(undefined);
      return true;
    } catch {
      setFailure(
        "The result is unavailable. Refresh the record before trying again.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function report(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const recorded = await run(async () => {
      let selected = assetId;
      if (!selected) {
        const tag = value(data, "tag").toUpperCase();
        const result = await fetch(
          `/api/assets?search=${encodeURIComponent(tag)}`,
          { cache: "no-store" },
        );
        if (!result.ok) return result;
        const list = (await result.json()) as Page<Asset>;
        selected = list.items.find((entry) => entry.tag === tag)?.id;
        if (!selected) return new Response(null, { status: 404 });
      }
      return post("/api/maintenance", {
        assetId: selected,
        kind: value(data, "kind") || "FAULT",
        description: value(data, "description"),
      });
    }, "Incident recorded.");
    if (recorded) form.reset();
  }

  return (
    <div className="space-y-4">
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
      {roles && ((reportOwn && assetId) || it) && (
        <details
          className={panelClass}
          open={Boolean(reportOwn && assetId) || Boolean(tag)}
        >
          <summary className="workspace-secondary cursor-pointer">
            Report an incident
          </summary>
          <form
            onSubmit={(event) => void report(event)}
            className="mt-4 space-y-3"
          >
            <h2 className="text-lg font-semibold">
              Report an incident{tag && ` for ${tag}`}
            </h2>
            {!assetId && (
              <label className="block text-sm">
                Asset tag
                <input
                  name="tag"
                  className={inputClass}
                  required
                  maxLength={96}
                />
              </label>
            )}
            {it && (
              <label className="block text-sm">
                Incident type
                <select name="kind" className={inputClass}>
                  <option value="FAULT">Fault</option>
                  <option value="MISSING">Missing asset</option>
                </select>
              </label>
            )}
            <label className="block text-sm">
              Description
              <textarea
                name="description"
                className={inputClass}
                required
                maxLength={600}
              />
            </label>
            <button className={buttonClass} disabled={busy}>
              Record incident
            </button>
          </form>
        </details>
      )}
      {roles && !reportOwn && !it && !executive && !technician && (
        <p className="text-sm">
          To report a fault, select the asset in{" "}
          <Link className="underline" href="/assets">
            Assets and handovers
          </Link>
          .
        </p>
      )}
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Maintenance records</h2>
        <label className="block w-fit text-sm font-medium">
          Incident status
          <select
            className={inputClass}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setCursor(undefined);
              setPage(undefined);
              setListFailure("");
            }}
          >
            <option value="">All statuses</option>
            {Object.entries(statuses).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {listFailure && (
          <p role="alert" className="text-sm text-red-900">
            {listFailure}
          </p>
        )}
        {!listFailure && !page && (
          <p role="status" className="text-sm">
            Loading records…
          </p>
        )}
        {page?.items.length === 0 && (
          <p className="text-sm">No maintenance records match this status.</p>
        )}
        <ul className="space-y-3">
          {page?.items.map((incident) => (
            <IncidentCard
              key={`${incident.id}-${incident.state}`}
              incident={incident}
              it={it}
              technicians={technicians}
              executive={executive}
              busy={busy}
              run={run}
            />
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
        {page?.nextCursor && (
          <button
            className={secondaryClass}
            onClick={() => setCursor(page.nextCursor ?? undefined)}
          >
            Next page
          </button>
        )}
      </section>
      {(it || executive) && (
        <PreventiveSchedules manage={it} initialTag={tag} />
      )}
      {(it || executive || technician) && <Warranties manage={it} />}
    </div>
  );
}

function IncidentCard({
  incident,
  it,
  executive,
  technicians,
  busy,
  run,
}: {
  incident: Incident;
  it: boolean;
  executive: boolean;
  technicians: { id: string; displayName: string }[];
  busy: boolean;
  run: (action: () => Promise<Response>, success: string) => Promise<boolean>;
}) {
  const [action, setAction] = useState("");
  const [history, setHistory] = useState<Event[]>();
  const [historyError, setHistoryError] = useState("");
  const actions = [
    ...(it
      ? technicalActions[incident.state]
      : incident.canService
        ? technicalActions[incident.state].filter((action) =>
            ["inspect", "repair", "repaired", "unrepairable"].includes(action),
          )
        : []),
    ...(executive && incident.state === "PROPOSED" && incident.canDecide
      ? ["approve", "reject"]
      : []),
  ];
  const path = `/api/maintenance/${incident.id}`;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input: Record<string, string> = { action };
    for (const key of [
      "notes",
      "locationCode",
      "vendorCode",
      "repairCost",
      "condition",
      "destination",
      "disposition",
      "evidenceRef",
    ]) {
      const field = value(data, key);
      if (field) input[key] = field;
    }
    void run(
      () => post(`${path}/action`, input),
      "Maintenance action recorded.",
    );
  }

  async function loadHistory() {
    setHistoryError("");
    try {
      const response = await fetch(`${path}/history`, { cache: "no-store" });
      if (!response.ok) throw new Error("History unavailable");
      setHistory((await response.json()) as Event[]);
    } catch {
      setHistoryError("History could not be loaded.");
    }
  }

  return (
    <li className="space-y-3 rounded-md border border-stone-200 p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <div className="min-w-0 wrap-anywhere">
          <h3 className="font-semibold text-office-ink">
            {incident.asset.item.name}
          </h3>
          <p className="font-mono text-xs text-office-muted">
            {incident.asset.tag}
          </p>
        </div>
        <WorkspaceStatus
          tone={
            incident.closedAt
              ? "success"
              : incident.state === "MISSING"
                ? "danger"
                : "info"
          }
        >
          {statuses[incident.state]}
        </WorkspaceStatus>
      </div>
      <p className="break-words text-sm">{incident.description}</p>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt>Reported</dt>
          <dd>{dateText(incident.reportedAt)}</dd>
        </div>
        <div>
          <dt>Physical location</dt>
          <dd>{incident.asset.physicalLocationCode}</dd>
        </div>
        {incident.inspectionAt && (
          <div>
            <dt>Inspection opened</dt>
            <dd>{dateText(incident.inspectionAt)}</dd>
          </div>
        )}
        {incident.repairStartedAt && (
          <div>
            <dt>Repair started</dt>
            <dd>{dateText(incident.repairStartedAt)}</dd>
          </div>
        )}
        {incident.repairFinishedAt && (
          <div>
            <dt>Repair finding recorded</dt>
            <dd>{dateText(incident.repairFinishedAt)}</dd>
          </div>
        )}
        {incident.vendorCode && (
          <div>
            <dt>Repair vendor</dt>
            <dd>{incident.vendorCode}</dd>
          </div>
        )}
        {incident.repairCost != null && (
          <div>
            <dt>Repair cost</dt>
            <dd>PKR {incident.repairCost}</dd>
          </div>
        )}
        {incident.disposition && (
          <div>
            <dt>Disposition</dt>
            <dd>{incident.disposition.toLowerCase().replaceAll("_", " ")}</dd>
          </div>
        )}
        {incident.evidenceRef && (
          <div>
            <dt>Evidence reference</dt>
            <dd className="break-words">{incident.evidenceRef}</dd>
          </div>
        )}
        {incident.closedAt && (
          <div>
            <dt>Closed</dt>
            <dd>{dateText(incident.closedAt)}</dd>
          </div>
        )}
      </dl>
      {incident.proposalReason && (
        <p className="break-words text-sm">{incident.proposalReason}</p>
      )}
      {incident.photo ? (
        <a
          className="inline-block text-sm font-semibold underline"
          href={`${path}/photo`}
        >
          Download fault photo
        </a>
      ) : (
        incident.canAttachPhoto && (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const body = new FormData(form);
              void run(
                () => fetch(`${path}/photo`, { method: "POST", body }),
                "Fault photo attached.",
              );
            }}
          >
            <label className="block text-sm">
              Fault photo, JPEG or PNG up to 2 MiB
              <input
                name="file"
                type="file"
                className={inputClass}
                accept="image/jpeg,image/png"
                required
              />
            </label>
            <button className={secondaryClass} disabled={busy}>
              Attach photo
            </button>
          </form>
        )
      )}
      {(it || executive || incident.canService) && (
        <p className="text-sm">
          Technician · {incident.technician?.displayName ?? "Unassigned"}
        </p>
      )}
      {it && !incident.closedAt && (
        <form
          className="flex flex-wrap items-end gap-2"
          key={incident.technician?.id ?? "unassigned"}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void run(
              () =>
                post(`${path}/technician`, {
                  accountId: value(data, "accountId") || null,
                }),
              "Technician assignment saved.",
            );
          }}
        >
          <label className="text-sm">
            Assign technician
            <select
              name="accountId"
              className={inputClass}
              defaultValue={incident.technician?.id ?? ""}
            >
              <option value="">Unassigned</option>
              {incident.technician &&
                !technicians.some(
                  (person) => person.id === incident.technician?.id,
                ) && (
                  <option value={incident.technician.id} disabled>
                    {incident.technician.displayName}
                  </option>
                )}
              {technicians.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.displayName}
                </option>
              ))}
            </select>
          </label>
          <button className={secondaryClass} disabled={busy}>
            Save assignment
          </button>
        </form>
      )}
      {incident.canService && !it && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Record warranty
          </summary>
          <WarrantyEditor assetId={incident.asset.id} saved={() => {}} />
        </details>
      )}
      {actions.length > 0 && (
        <form
          onSubmit={submit}
          className="space-y-3 border-t border-stone-200 pt-3"
        >
          <label className="block text-sm">
            Maintenance action
            <select
              className={inputClass}
              value={action}
              onChange={(event) => setAction(event.target.value)}
            >
              <option value="">Select action</option>
              {actions.map((option) => (
                <option key={option} value={option}>
                  {actionNames[option]}
                </option>
              ))}
            </select>
          </label>
          {action && (
            <div key={action} className="space-y-3">
              {["inspect", "repair", "recover", "release"].includes(action) && (
                <Lookup
                  label="Physical location code"
                  name="locationCode"
                  source="location-options"
                  initial={incident.asset.physicalLocationCode}
                />
              )}
              {action === "repair" && (
                <label className="block text-sm">
                  Repair vendor code, if external
                  <input
                    name="vendorCode"
                    className={inputClass}
                    maxLength={32}
                  />
                </label>
              )}
              {["repaired", "unrepairable"].includes(action) &&
                incident.repairStartedAt && (
                  <label className="block text-sm">
                    Actual repair cost in PKR
                    <input
                      name="repairCost"
                      className={inputClass}
                      inputMode="decimal"
                      required={Boolean(incident.vendorCode)}
                    />
                  </label>
                )}
              {action === "release" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">
                    Release to
                    <select className={inputClass} name="destination">
                      <option value="stores">Stores</option>
                      <option value="holder">Existing holder</option>
                    </select>
                  </label>
                  <label className="text-sm">
                    Inspected condition
                    <select className={inputClass} name="condition">
                      <option value="GOOD">Good</option>
                      <option value="FAIR">Fair</option>
                      <option value="NEW">New</option>
                    </select>
                  </label>
                </div>
              )}
              {action === "propose" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm">
                    Disposition
                    <select className={inputClass} name="disposition">
                      {incident.state === "MISSING" ? (
                        <option value="LOSS">Loss</option>
                      ) : (
                        <>
                          <option value="WRITE_OFF">Write-off</option>
                          <option value="RETIREMENT">Retirement</option>
                        </>
                      )}
                    </select>
                  </label>
                  <label className="text-sm">
                    Evidence reference
                    <input
                      name="evidenceRef"
                      className={inputClass}
                      maxLength={120}
                      required
                    />
                  </label>
                </div>
              )}
              <label className="block text-sm">
                Action notes
                <textarea
                  name="notes"
                  className={inputClass}
                  maxLength={600}
                  required
                />
              </label>
              <button className={buttonClass} disabled={busy}>
                {actionNames[action]}
              </button>
            </div>
          )}
        </form>
      )}
      {(it || executive) && (
        <div className="space-y-2">
          <button
            className={secondaryClass}
            type="button"
            onClick={() => void loadHistory()}
          >
            {history ? "Refresh history" : "View incident history"}
          </button>
          {historyError && (
            <p role="alert" className="text-sm text-red-900">
              {historyError}
            </p>
          )}
          {history && (
            <ol className="space-y-2 text-sm">
              {history.map((event) => (
                <li
                  key={event.id}
                  className="break-words border-t border-stone-200 pt-2"
                >
                  <p>
                    {event.action
                      .replace("asset.incident_", "")
                      .replaceAll("_", " ")}{" "}
                    · {dateText(event.occurredAt)}
                    {event.actor && ` · ${event.actor}`}
                  </p>
                  {event.details?.notes && <p>{event.details.notes}</p>}
                  {event.details?.locationCode && (
                    <p>Location {event.details.locationCode}</p>
                  )}
                  {event.details?.vendorCode && (
                    <p>Vendor {event.details.vendorCode}</p>
                  )}
                  {event.details?.repairCost && (
                    <p>PKR {event.details.repairCost}</p>
                  )}
                  {event.details?.evidenceRef && (
                    <p>Evidence {event.details.evidenceRef}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </li>
  );
}
