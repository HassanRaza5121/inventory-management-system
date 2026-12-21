"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  inputClass,
  panelClass,
  post,
  secondaryClass,
  value,
  type Asset,
  type Page,
} from "../assets/asset-client";

type Completion = {
  id: string;
  dueOn: string;
  completedAt: string;
  technician: { displayName: string };
  notes: string;
};

type Plan = {
  id: string;
  asset: { id: string; tag: string; item: { name: string } };
  task: string;
  instructions: string | null;
  nextDueOn: string;
  intervalDays: number;
  daysLeft: number;
  active: boolean;
  serviceable: boolean;
  completions: Completion[];
};

const endpoint = "/api/maintenance/plans";

function PlanStatus({ plan }: { plan: Plan }) {
  if (!plan.active) return <span className="text-stone-700">Archived</span>;
  if (!plan.serviceable)
    return <span className="text-stone-700">Equipment unavailable</span>;
  if (plan.daysLeft < 0)
    return <span className="font-semibold text-red-800">Overdue</span>;
  if (plan.daysLeft <= 7)
    return (
      <span className="font-semibold text-amber-900">
        {plan.daysLeft === 0 ? "Due today" : "Due soon"}
      </span>
    );
  return <span className="text-emerald-900">Scheduled</span>;
}

function ServiceHistory({ plan }: { plan: Plan }) {
  const [history, setHistory] = useState<Page<Completion>>();
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  async function load(after?: string) {
    setLoading(true);
    setError(false);
    try {
      const query = after ? `?after=${encodeURIComponent(after)}` : "";
      const response = await fetch(`${endpoint}/${plan.id}/history${query}`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as Page<Completion>;
      setHistory((current) => ({
        items: [...(after ? (current?.items ?? []) : []), ...result.items],
        nextCursor: result.nextCursor,
      }));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  if (!plan.completions.length) return null;
  return (
    <details
      className="border-t border-stone-200 pt-3 text-sm"
      onToggle={(event) => {
        if (event.currentTarget.open && !history && !loading) void load();
      }}
    >
      <summary className="cursor-pointer font-medium">Service history</summary>
      <ul className="mt-2 space-y-2">
        {(history?.items ?? plan.completions).map((item) => (
          <li key={item.id} className="rounded-md bg-stone-50 p-3">
            <p className="font-medium">
              Completed{" "}
              <time dateTime={item.completedAt}>
                {new Date(item.completedAt).toLocaleDateString(undefined, {
                  timeZone: "Asia/Karachi",
                })}
              </time>{" "}
              · {item.technician.displayName}
            </p>
            <p className="text-stone-600">
              Occurrence due {item.dueOn.slice(0, 10)}
            </p>
            <p className="mt-1 break-words">{item.notes}</p>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-red-800">
          Unable to load more service history.
        </p>
      )}
      {(history?.nextCursor || error) && (
        <button
          type="button"
          className={`${secondaryClass} mt-2`}
          disabled={loading}
          onClick={() => void load(history?.nextCursor ?? undefined)}
        >
          {loading ? "Loading…" : "Load service history"}
        </button>
      )}
    </details>
  );
}

export function PreventiveSchedules({
  manage,
  initialTag,
}: {
  manage: boolean;
  initialTag?: string;
}) {
  const [page, setPage] = useState<Page<Plan>>();
  const [after, setAfter] = useState<string>();
  const [archived, setArchived] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [action, setAction] = useState<{
    id: string;
    type: "complete" | "archive";
  }>();
  const creation = useRef<{ payload: string; key: string } | undefined>(
    undefined,
  );

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      status: archived ? "archived" : "active",
    });
    if (after) query.set("after", after);
    void fetch(`${endpoint}?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const list = (await response.json()) as Page<Plan>;
        if (!controller.signal.aborted) {
          setPage(list);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [after, archived, revision]);

  async function run(send: () => Promise<Response>, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await send();
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new Error(
          typeof problem?.message === "string"
            ? problem.message
            : "Check the schedule fields and try again.",
        );
      }
      setMessage(success);
      setAction(undefined);
      setAfter(undefined);
      setRevision((current) => current + 1);
      return true;
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Could not save the schedule.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const tag = value(data, "tag").toUpperCase();
    const saved = await run(async () => {
      const response = await fetch(
        `/api/assets?search=${encodeURIComponent(tag)}`,
        { cache: "no-store" },
      );
      if (!response.ok) return response;
      const assets = (await response.json()) as Page<Asset>;
      const asset = assets.items.find((row) => row.tag === tag);
      if (!asset) throw new Error("Enter the exact tag of a registered asset.");
      const payload = {
        assetId: asset.id,
        task: value(data, "task"),
        instructions: value(data, "instructions") || undefined,
        dueOn: value(data, "dueOn"),
        intervalDays: Number(value(data, "intervalDays")),
      };
      const digest = JSON.stringify(payload);
      if (creation.current?.payload !== digest)
        creation.current = { payload: digest, key: crypto.randomUUID() };
      return post(endpoint, { ...payload, requestKey: creation.current.key });
    }, "Preventive schedule created.");
    if (saved) {
      creation.current = undefined;
      form.reset();
    }
  }

  return (
    <section
      id="preventive"
      className={`${panelClass} scroll-mt-6 space-y-4`}
      aria-labelledby="preventive-heading"
    >
      <div>
        <h2 id="preventive-heading" className="text-lg font-semibold">
          Preventive maintenance schedules
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          Set a recurring service date for equipment and record each completed
          visit.
        </p>
      </div>
      {manage && (
        <details
          className="rounded-md border border-stone-200 p-3"
          open={initialTag ? true : undefined}
        >
          <summary className="cursor-pointer text-sm font-semibold">
            Create a schedule
          </summary>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => void create(event)}
          >
            <label className="text-sm">
              Asset tag
              <input
                className={inputClass}
                name="tag"
                maxLength={80}
                defaultValue={initialTag}
                required
              />
            </label>
            <label className="text-sm">
              Service task
              <input
                className={inputClass}
                name="task"
                maxLength={120}
                required
              />
            </label>
            <label className="text-sm">
              First due date
              <input
                className={inputClass}
                name="dueOn"
                type="date"
                min="2000-01-01"
                max="2099-12-31"
                required
              />
            </label>
            <label className="text-sm">
              Repeat every (days)
              <input
                className={inputClass}
                name="intervalDays"
                type="number"
                min={1}
                max={366}
                defaultValue={90}
                required
              />
            </label>
            <label className="text-sm sm:col-span-2">
              Instructions (optional)
              <input
                className={inputClass}
                name="instructions"
                maxLength={600}
              />
            </label>
            <div>
              <button className={buttonClass} disabled={busy}>
                Save schedule
              </button>
            </div>
          </form>
        </details>
      )}
      {message && (
        <p role="status" className="text-sm text-emerald-900">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-800">
          {error}
        </p>
      )}
      <label className="block max-w-xs text-sm">
        Schedules
        <select
          className={inputClass}
          value={archived ? "archived" : "active"}
          onChange={(event) => {
            setPage(undefined);
            setAfter(undefined);
            setArchived(event.target.value === "archived");
          }}
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
        </select>
      </label>
      {loadError && (
        <p role="alert" className="text-sm text-red-800">
          Could not load preventive schedules.
        </p>
      )}
      {!page && !loadError && (
        <p role="status" className="text-sm">
          Loading schedules…
        </p>
      )}
      {page?.items.length === 0 && (
        <p className="text-sm text-stone-600">
          No {archived ? "archived" : "active"} preventive schedules.
        </p>
      )}
      <ul className="space-y-3">
        {page?.items.map((plan) => (
          <li
            className="space-y-3 rounded-lg border border-stone-200 p-4"
            key={plan.id}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div>
                <h3 className="font-semibold">{plan.task}</h3>
                <p className="text-sm text-stone-600">
                  <span className="font-medium">{plan.asset.tag}</span> ·{" "}
                  {plan.asset.item.name}
                </p>
              </div>
              <p className="text-sm">
                <PlanStatus plan={plan} />
              </p>
            </div>
            <p className="text-sm text-stone-700">
              {plan.active ? "Next due" : "Last scheduled due date"}{" "}
              <time dateTime={plan.nextDueOn.slice(0, 10)}>
                {plan.nextDueOn.slice(0, 10)}
              </time>{" "}
              · Every {plan.intervalDays}{" "}
              {plan.intervalDays === 1 ? "day" : "days"}
            </p>
            {plan.instructions && (
              <p className="break-words text-sm">{plan.instructions}</p>
            )}
            <ServiceHistory
              key={plan.completions[0]?.id ?? plan.id}
              plan={plan}
            />
            {manage && plan.active && (
              <div className="flex flex-wrap gap-2">
                {plan.serviceable && (
                  <button
                    type="button"
                    className={secondaryClass}
                    onClick={() => setAction({ id: plan.id, type: "complete" })}
                  >
                    Record completion
                  </button>
                )}
                <button
                  type="button"
                  className={secondaryClass}
                  onClick={() => setAction({ id: plan.id, type: "archive" })}
                >
                  Archive schedule
                </button>
              </div>
            )}
            {action?.id === plan.id && (
              <form
                className="space-y-3 rounded-md bg-stone-50 p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  if (action.type === "complete") {
                    void run(
                      () =>
                        post(`${endpoint}/${plan.id}/complete`, {
                          dueOn: plan.nextDueOn.slice(0, 10),
                          notes: value(data, "notes"),
                        }),
                      "Service recorded and the next due date updated.",
                    );
                  } else {
                    void run(
                      () => post(`${endpoint}/${plan.id}/archive`, {}),
                      "Schedule archived.",
                    );
                  }
                }}
              >
                {action.type === "complete" ? (
                  <label className="block text-sm">
                    Service notes
                    <input
                      className={inputClass}
                      name="notes"
                      maxLength={600}
                      required
                    />
                  </label>
                ) : (
                  <p className="text-sm">
                    Stop future reminders for this schedule and keep its service
                    history.
                  </p>
                )}
                <div className="flex gap-2">
                  <button className={buttonClass} disabled={busy}>
                    {action.type === "complete"
                      ? "Save completion"
                      : "Confirm archive"}
                  </button>
                  <button
                    type="button"
                    className={secondaryClass}
                    disabled={busy}
                    onClick={() => setAction(undefined)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {after && (
          <button
            type="button"
            className={secondaryClass}
            onClick={() => setAfter(undefined)}
          >
            Back to first page
          </button>
        )}
        {page?.nextCursor && (
          <button
            type="button"
            className={secondaryClass}
            onClick={() => setAfter(page.nextCursor ?? undefined)}
          >
            Next schedules
          </button>
        )}
      </div>
    </section>
  );
}
