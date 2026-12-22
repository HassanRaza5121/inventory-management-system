"use client";

import { useEffect, useRef, useState } from "react";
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

const api = "/api/counts";
interface Round {
  id: string;
  state: string;
  counter: { displayName: string; employeeRef: string };
  locationCode: string;
  categoryCode: string | null;
  locationCodes: string[];
  spotCheck: boolean;
  createdAt: string;
  scheduledFor: string | null;
  own: boolean;
}
interface Schedule {
  id: string;
  locationCode: string;
  categoryCode: string | null;
  nextDueOn: string;
  intervalDays: number | null;
  counter: { displayName: string };
}
interface Observation {
  id: string;
  kind: string;
  code: string;
  locationCode: string;
  quantity: string | null;
}
interface Detail extends Round {
  observations?: Observation[];
  canApprove?: boolean;
  canRecount?: boolean;
  canCancel?: boolean;
  reviewNote?: string;
  posted?: { movementIds: string[]; incidentIds: string[]; followUp: number };
  findings?: {
    assets: {
      id: string;
      tag: string;
      physicalLocationCode: string;
      observedLocation: string | null;
      result: string;
    }[];
    stock: {
      itemCode: string;
      locationCode: string;
      expected: string;
      counted: string;
      variance: string;
    }[];
    unexpected: Observation[];
  };
}

type Submit = (
  send: () => Promise<Response>,
  message: string,
) => Promise<boolean>;

function useRead<T>(path: string, revision: number) {
  const [state, setState] = useState<{
    path: string;
    data?: T;
    failed?: boolean;
  }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void fetch(path, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Count unavailable");
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) setState({ path, data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ path, failed: true });
      });
    return () => controller.abort();
  }, [path, revision]);
  return state?.path === path ? state : undefined;
}

function Field({
  name,
  children,
  max,
  optional = false,
}: {
  name: string;
  children: ReactNode;
  max: number;
  optional?: boolean;
}) {
  return (
    <label className="block text-sm">
      {children}
      <input
        className={inputClass}
        name={name}
        maxLength={max}
        required={!optional}
      />
    </label>
  );
}

function CountScopeFields() {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field name="counterRef" max={64}>
          Counter employee reference
        </Field>
        <Field name="locationCode" max={32}>
          Floor, room, area or bin code
        </Field>
        <Field name="categoryCode" max={32} optional>
          Category code, optional
        </Field>
      </div>
      <label className="flex gap-2 text-sm">
        <input type="checkbox" name="spotCheck" />
        Spot check for the selected category
      </label>
    </>
  );
}

function countScope(data: FormData) {
  return {
    counterRef: value(data, "counterRef"),
    locationCode: value(data, "locationCode").toUpperCase(),
    categoryCode: value(data, "categoryCode").toUpperCase() || undefined,
    spotCheck: data.has("spotCheck"),
  };
}

export function CountWorkspace() {
  const [selected, setSelected] = useState("");
  const [cursor, setCursor] = useState("");
  const [scheduleCursor, setScheduleCursor] = useState("");
  const scheduleDraft = useRef<
    { payload: string; requestKey: string } | undefined
  >(undefined);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const rounds = useRead<Page<Round> & { canOpen: boolean }>(
    `${api}${cursor ? `?after=${cursor}` : ""}`,
    revision,
  );
  const schedules = useRead<
    Page<Schedule> & { today: string; canManage: boolean }
  >(
    `${api}/schedules${scheduleCursor ? `?after=${scheduleCursor}` : ""}`,
    revision,
  );
  const detail = useRead<Detail>(
    selected ? `${api}/${selected}` : "",
    revision,
  );

  async function run(send: () => Promise<Response>, success: string) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await send();
      if (!response.ok) {
        setError(
          response.status === 409
            ? "An observation already exists or inventory changed since the cutoff. Review the count before retrying."
            : "The action could not be saved. Check the fields and your access.",
        );
        return false;
      }
      setMessage(success);
      setRevision((current) => current + 1);
      return true;
    } catch {
      setError("The result is unavailable. Refresh the count before retrying.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (await run(() => post(api, countScope(data)), "Blind count opened."))
      form.reset();
  }

  async function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const interval = value(data, "intervalDays");
    const input = {
      ...countScope(data),
      dueOn: value(data, "dueOn"),
      intervalDays: interval ? Number(interval) : undefined,
    };
    const payload = JSON.stringify(input);
    if (scheduleDraft.current?.payload !== payload)
      scheduleDraft.current = { payload, requestKey: crypto.randomUUID() };
    const requestKey = scheduleDraft.current.requestKey;
    if (
      await run(
        () => post(api + "/schedules", { ...input, requestKey }),
        "Count scheduled.",
      )
    ) {
      scheduleDraft.current = undefined;
      form.reset();
      setScheduleCursor("");
    }
  }

  return (
    <>
      {message && (
        <p role="status" className="text-sm text-emerald-900">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-900">
          {error}
        </p>
      )}
      {rounds?.data?.canOpen && (
        <details className={panelClass}>
          <summary className="workspace-secondary cursor-pointer">
            Open a blind count
          </summary>
          <form
            className="mt-4 space-y-3"
            onSubmit={(event) => void open(event)}
          >
            <CountScopeFields />
            <button className={buttonClass} disabled={busy}>
              Open count
            </button>
          </form>
        </details>
      )}
      <section id="count-schedules" className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Scheduled counts</h2>
        {schedules?.data?.canManage && (
          <details>
            <summary className="cursor-pointer font-semibold text-sm">
              Schedule a count
            </summary>
            <form
              className="mt-3 space-y-3"
              onSubmit={(event) => void schedule(event)}
            >
              <CountScopeFields />
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  First count date
                  <input
                    className={inputClass}
                    name="dueOn"
                    type="date"
                    required
                  />
                </label>
                <label className="block text-sm">
                  Repeat every number of days, optional
                  <input
                    className={inputClass}
                    name="intervalDays"
                    type="number"
                    min="1"
                    max="366"
                  />
                </label>
              </div>
              <p className="text-sm text-stone-700">
                A reviewer starts the count on or after the due date.
              </p>
              <button className={buttonClass} disabled={busy}>
                Save schedule
              </button>
            </form>
          </details>
        )}
        {!schedules && <p role="status">Loading schedules…</p>}
        {schedules?.failed && (
          <p role="alert">Schedules could not be loaded.</p>
        )}
        {schedules?.data?.items.length === 0 && (
          <p className="text-sm">No upcoming schedules on this page.</p>
        )}
        <ul className="space-y-2">
          {schedules?.data?.items.map((entry) => {
            const dueOn = entry.nextDueOn.slice(0, 10);
            return (
              <li
                key={entry.id}
                className="rounded-md border border-stone-200 p-3"
              >
                <p className="font-semibold">
                  {entry.locationCode} ·{" "}
                  {entry.categoryCode ?? "All categories"}
                </p>
                <p className="text-sm">
                  Due <time dateTime={dueOn}>{dueOn}</time> ·{" "}
                  {entry.counter.displayName} ·{" "}
                  {entry.intervalDays
                    ? `Every ${entry.intervalDays} days`
                    : "One time"}
                </p>
                {schedules.data?.canManage && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={secondaryClass}
                      disabled={busy || dueOn > schedules.data.today}
                      onClick={() =>
                        void run(
                          () =>
                            post(`${api}/schedules/${entry.id}/start`, {
                              dueOn,
                            }),
                          "Scheduled count opened.",
                        )
                      }
                    >
                      Start scheduled count
                    </button>
                    <button
                      type="button"
                      className={secondaryClass}
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () =>
                            fetch(`${api}/schedules/${entry.id}`, {
                              method: "DELETE",
                            }),
                          "Schedule cancelled.",
                        )
                      }
                    >
                      Cancel schedule
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {scheduleCursor && (
          <button
            className={secondaryClass}
            onClick={() => setScheduleCursor("")}
          >
            First schedules page
          </button>
        )}
        {schedules?.data?.nextCursor && (
          <button
            className={secondaryClass}
            onClick={() => setScheduleCursor(schedules.data?.nextCursor ?? "")}
          >
            Next schedules page
          </button>
        )}
      </section>
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Count rounds</h2>
        {!rounds && <p role="status">Loading count rounds…</p>}
        {rounds?.failed && (
          <p role="alert">Count records require an authorized account.</p>
        )}
        {rounds?.data?.items.length === 0 && (
          <p className="text-sm">No counts assigned.</p>
        )}
        <ul className="space-y-2">
          {rounds?.data?.items.map((round) => (
            <li
              className="rounded-md border border-stone-200 p-3"
              key={round.id}
            >
              <p className="font-semibold">
                {round.locationCode} · {round.categoryCode ?? "All categories"}
                {round.spotCheck && " · Spot check"}
              </p>
              <p className="text-sm">
                {round.state.toLowerCase()} · {round.counter.displayName} ·{" "}
                {dateText(round.createdAt)}
                {round.scheduledFor &&
                  ` · Scheduled for ${round.scheduledFor.slice(0, 10)}`}
              </p>
              <button
                className={`mt-2 ${secondaryClass}`}
                onClick={() => setSelected(round.id)}
              >
                Open {round.locationCode} count
              </button>
            </li>
          ))}
        </ul>
        {cursor && (
          <button className={secondaryClass} onClick={() => setCursor("")}>
            First page
          </button>
        )}
        {rounds?.data?.nextCursor && (
          <button
            className={secondaryClass}
            onClick={() => setCursor(rounds.data?.nextCursor ?? "")}
          >
            Next page
          </button>
        )}
      </section>
      {detail?.failed && <p role="alert">Count details could not be loaded.</p>}
      {detail?.data && (
        <RoundDetail
          key={detail.data.id}
          detail={detail.data}
          run={run}
          busy={busy}
        />
      )}
    </>
  );
}

function RoundDetail({
  detail,
  run,
  busy,
}: {
  detail: Detail;
  run: Submit;
  busy: boolean;
}) {
  const [kind, setKind] = useState("ASSET");
  const [decision, setDecision] = useState("");
  const [ready, setReady] = useState(false);
  const ownOpen = detail.own && detail.state === "OPEN";
  const path = `${api}/${detail.id}`;

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await run(
        () =>
          post(`${path}/observations`, {
            kind,
            code: value(data, "code"),
            locationCode: value(data, "locationCode"),
            quantity: kind === "STOCK" ? value(data, "quantity") : undefined,
          }),
        "Observation recorded.",
      )
    ) {
      const field = form.elements.namedItem("code") as HTMLInputElement | null;
      if (field) {
        field.value = "";
        field.focus();
      }
      const amount = form.elements.namedItem(
        "quantity",
      ) as HTMLInputElement | null;
      if (amount) amount.value = "";
    }
  }

  return (
    <section className={`${panelClass} space-y-3`}>
      <h2 className="text-lg font-semibold">
        {detail.locationCode} count details
      </h2>
      <p className="text-sm">
        Cutoff {dateText(detail.createdAt)} · {detail.state.toLowerCase()}
      </p>
      {ownOpen && (
        <form className="space-y-3" onSubmit={(event) => void record(event)}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Observation type
              <select
                className={inputClass}
                value={kind}
                onChange={(event) => setKind(event.target.value)}
              >
                <option value="ASSET">Tagged asset</option>
                <option value="STOCK">Consumable stock</option>
              </select>
            </label>
            <label className="text-sm">
              Observed location
              <select
                className={inputClass}
                name="locationCode"
                defaultValue={detail.locationCode}
              >
                {detail.locationCodes.map((code) => (
                  <option key={code}>{code}</option>
                ))}
              </select>
            </label>
            <Field name="code" max={96}>
              {kind === "ASSET"
                ? "Scanned barcode or printed tag"
                : "Consumable item code"}
            </Field>
            {kind === "STOCK" && (
              <Field name="quantity" max={19}>
                Counted quantity in base units
              </Field>
            )}
          </div>
          <button className={buttonClass} disabled={busy}>
            Record observation
          </button>
        </form>
      )}
      {detail.observations && (
        <>
          <h3 className="font-semibold">Recorded observations</h3>
          {!detail.observations.length && (
            <p className="text-sm">No observations recorded.</p>
          )}
          <ul className="space-y-2">
            {detail.observations.map((row) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-2 text-sm"
              >
                {row.code} · {row.locationCode}
                {row.quantity != null && ` · ${row.quantity}`}
                {ownOpen && (
                  <button
                    className={secondaryClass}
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () =>
                          fetch(`${path}/observations/${row.id}`, {
                            method: "DELETE",
                          }),
                        "Observation removed.",
                      )
                    }
                  >
                    Remove observation
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {ownOpen && (
        <div className="space-y-2 border-t border-stone-200 pt-3">
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={ready}
              onChange={(event) => setReady(event.target.checked)}
            />
            I recorded all inventory I found in this scope.
          </label>
          <button
            className={buttonClass}
            disabled={!ready || busy}
            onClick={() =>
              void run(
                () => post(`${path}/submit`, {}),
                "Count submitted for independent review.",
              )
            }
          >
            Submit blind count
          </button>
        </div>
      )}
      {detail.findings && <Findings findings={detail.findings} />}
      {detail.posted && (
        <p className="text-sm">
          {detail.posted.movementIds.length} adjustment(s) ·{" "}
          {detail.posted.incidentIds.length} missing investigation(s) ·{" "}
          {detail.posted.followUp} variance(s) for follow-up
        </p>
      )}
      {detail.reviewNote && (
        <p className="break-words text-sm">{detail.reviewNote}</p>
      )}
      {(detail.canApprove || detail.canRecount || detail.canCancel) && (
        <form
          className="space-y-3 border-t border-stone-200 pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void run(
              () =>
                post(`${path}/review`, {
                  action: decision,
                  reason: value(data, "reason"),
                  counterRef: value(data, "counterRef") || undefined,
                }),
              "Count review recorded.",
            );
          }}
        >
          <label className="block text-sm">
            Review action
            <select
              className={inputClass}
              value={decision}
              onChange={(event) => setDecision(event.target.value)}
            >
              <option value="">Select an action</option>
              {detail.canApprove && (
                <option value="approve">Approve corrections</option>
              )}
              {detail.canRecount && (
                <option value="recount">Request recount</option>
              )}
              {detail.canCancel && <option value="cancel">Cancel round</option>}
            </select>
          </label>
          {decision === "recount" && (
            <Field name="counterRef" max={64}>
              Recount counter reference
            </Field>
          )}
          {decision && (
            <Field name="reason" max={300}>
              Review reason
            </Field>
          )}
          <button className={buttonClass} disabled={!decision || busy}>
            Record review
          </button>
        </form>
      )}
    </section>
  );
}

function Findings({ findings }: { findings: NonNullable<Detail["findings"]> }) {
  return (
    <div className="space-y-3 border-t border-stone-200 pt-3">
      <h3 className="font-semibold">Review variances</h3>
      <ul className="space-y-1 text-sm">
        {findings.assets.map((row) => (
          <li key={row.id}>
            {row.tag} · {row.result.toLowerCase().replaceAll("_", " ")} ·
            Expected {row.physicalLocationCode}
            {row.observedLocation && ` · Observed ${row.observedLocation}`}
          </li>
        ))}
        {findings.stock.map((row) => (
          <li key={`${row.itemCode}-${row.locationCode}`}>
            {row.itemCode} · {row.locationCode} · Expected {row.expected} ·
            Counted {row.counted} · Variance {row.variance}
          </li>
        ))}
        {findings.unexpected.map((row) => (
          <li key={`${row.kind}-${row.code}-${row.locationCode}`}>
            {row.code} · Unexpected at {row.locationCode}
            {row.quantity != null && ` · ${row.quantity}`}
          </li>
        ))}
      </ul>
      <p className="text-sm text-stone-700">
        Approval posts stock differences and opens missing-asset investigations.
        Wrong-location and unexpected observations stay recorded for follow-up.
      </p>
    </div>
  );
}
