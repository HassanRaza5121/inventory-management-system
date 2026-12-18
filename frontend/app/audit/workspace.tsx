"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  inputClass,
  panelClass,
  secondaryClass,
  value,
  type Page,
} from "../assets/asset-client";

interface AuditRecord {
  id: string;
  occurredAt: string;
  actorId: string | null;
  actor?: { displayName: string; employeeRef: string | null } | null;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  details?: unknown;
}

const fields = [
  { name: "from", label: "From date (UTC)", type: "date", max: 10 },
  { name: "through", label: "Through date (UTC)", type: "date", max: 10 },
  { name: "action", label: "Action prefix", type: "text", max: 100 },
  { name: "entityType", label: "Entity type", type: "text", max: 100 },
  {
    name: "employeeRef",
    label: "Actor employee reference",
    type: "text",
    max: 64,
  },
  { name: "requestId", label: "Request ID", type: "text", max: 36 },
];

function utc(raw: string) {
  return (
    new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "medium",
      timeZone: "UTC",
    }).format(new Date(raw)) + " UTC"
  );
}

export function AuditWorkspace() {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [cursor, setCursor] = useState("");
  const [list, setList] = useState<{
    key: string;
    page?: Page<AuditRecord>;
    failure?: string;
  }>();
  const [detail, setDetail] = useState<{
    record?: AuditRecord;
    failure?: string;
  }>();
  const [selected, setSelected] = useState("");
  const focus = useRef<HTMLElement>(null);
  const query = new URLSearchParams({
    ...filters,
    ...(cursor ? { after: cursor } : {}),
  }).toString();

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/audit?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          if (!controller.signal.aborted)
            setList({
              key: query,
              failure:
                response.status === 403 || response.status === 401
                  ? "Audit review requires an Executive or Super Admin account."
                  : "The filters are invalid or audit events are unavailable.",
            });
          return;
        }
        const page = (await response.json()) as Page<AuditRecord>;
        if (!controller.signal.aborted) setList({ key: query, page });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setList({ key: query, failure: "Audit events could not be loaded." });
      });
    return () => controller.abort();
  }, [query]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    void fetch(`/api/audit/${selected}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Event unavailable");
        const record = (await response.json()) as AuditRecord;
        if (!controller.signal.aborted) setDetail({ record });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setDetail({ failure: "That audit event could not be loaded." });
      });
    return () => controller.abort();
  }, [selected]);
  useEffect(() => {
    if (detail?.record) focus.current?.focus();
  }, [detail]);

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setFilters(
      Object.fromEntries(
        fields
          .map(({ name }) => [name, value(data, name)])
          .filter(([, entry]) => entry),
      ),
    );
    setCursor("");
    setSelected("");
    setDetail(undefined);
  }

  const current = list?.key === query ? list : undefined;
  return (
    <>
      <form className={`${panelClass} space-y-3`} onSubmit={apply}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(({ name, label, type, max }) => (
            <label className="text-sm" key={name}>
              {label}
              <input
                className={inputClass}
                name={name}
                type={type}
                maxLength={max}
              />
            </label>
          ))}
        </div>
        <p className="text-sm text-stone-700">
          The default view covers the last 30 days.
        </p>
        <button className={buttonClass}>Filter audit events</button>
      </form>
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Audit events</h2>
        {!current && <p role="status">Loading audit events…</p>}
        {current?.failure && <p role="alert">{current.failure}</p>}
        {current?.page?.items.length === 0 && (
          <p role="status">No events match these filters.</p>
        )}
        {Boolean(current?.page?.items.length) && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {["Time", "Action", "Actor", "Entity", "Details"].map(
                    (label) => (
                      <th scope="col" className="p-2" key={label}>
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {current?.page?.items.map((row) => (
                  <tr key={row.id} className="border-t border-stone-200">
                    <td className="px-2 py-3">
                      <time dateTime={row.occurredAt}>
                        {utc(row.occurredAt)}
                      </time>
                    </td>
                    <td className="p-2">{row.action}</td>
                    <td className="p-2">
                      {row.actor?.displayName ?? row.actorId ?? "System"}
                    </td>
                    <td className="p-2">{row.entityType}</td>
                    <td className="p-2">
                      <button
                        className={secondaryClass}
                        aria-label={`View event ${row.action} at ${utc(row.occurredAt)}`}
                        onClick={() => {
                          setSelected(row.id);
                          setDetail(undefined);
                        }}
                      >
                        View event
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex gap-2">
          {cursor && (
            <button
              type="button"
              className={secondaryClass}
              onClick={() => setCursor("")}
            >
              First page
            </button>
          )}
          {current?.page?.nextCursor && (
            <button
              type="button"
              className={secondaryClass}
              onClick={() => setCursor(current.page?.nextCursor ?? "")}
            >
              Next page
            </button>
          )}
        </div>
      </section>
      {selected && (
        <section
          ref={focus}
          tabIndex={-1}
          className={`${panelClass} space-y-3`}
          aria-label="Selected audit event"
        >
          {!detail && <p role="status">Loading event details…</p>}
          {detail?.failure && <p role="alert">{detail.failure}</p>}
          {detail?.record && (
            <>
              <h2 className="text-lg font-semibold">{detail.record.action}</h2>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt>Event ID</dt>
                  <dd className="break-all">{detail.record.id}</dd>
                </div>
                <div>
                  <dt>Request ID</dt>
                  <dd className="break-all">{detail.record.requestId}</dd>
                </div>
                <div>
                  <dt>Entity ID</dt>
                  <dd className="break-all">{detail.record.entityId}</dd>
                </div>
                <div>
                  <dt>Timestamp</dt>
                  <dd>{utc(detail.record.occurredAt)}</dd>
                </div>
              </dl>
              {detail.record.details != null && (
                <pre className="whitespace-pre-wrap break-words rounded-md bg-stone-100 p-3 text-sm">
                  {JSON.stringify(detail.record.details, null, 2)}
                </pre>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}
