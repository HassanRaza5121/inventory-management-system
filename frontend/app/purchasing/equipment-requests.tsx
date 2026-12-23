"use client";

import { useId, useRef, useState } from "react";
import Link from "next/link";
import {
  buttonStyle,
  inputStyle,
  panelStyle,
  secondaryStyle,
} from "../stock/stock-client";
import { WorkspaceStatus } from "../workspace-status";
import {
  Action,
  Field,
  RequestItem,
  requestStages,
  queueRefreshMilliseconds,
  useRead,
  type EquipmentDecision,
  type Page,
  type RequestRow,
  type Session,
} from "./purchasing-client";

interface EquipmentRequest {
  id: string;
  decision: EquipmentDecision;
  stage: keyof typeof requestStages;
  employeeRef: string;
  employee: { displayName: string };
  submittedBy: { displayName: string };
  decidedBy: { displayName: string } | null;
  decidedAt: string | null;
  decisionNote: string | null;
  departmentCode: string;
  onboarding: boolean;
  canDecide: boolean;
  canCancel: boolean;
  lines: (Pick<
    RequestRow,
    | "id"
    | "itemCode"
    | "quantity"
    | "fulfilled"
    | "locationCode"
    | "needBy"
    | "purpose"
  > & { itemName: string })[];
}

function OnboardingForm({ changed }: { changed: (next: string) => void }) {
  const [recipient, setRecipient] = useState("");
  const [lineIds, setLineIds] = useState([0]);
  const nextLine = useRef(1);
  const listId = useId();
  const choices = useRead<{ employeeRef: string; displayName: string }[]>(
    `/api/purchasing/onboarding-recipients?search=${encodeURIComponent(recipient)}`,
    0,
  );
  return (
    <Action
      path="/api/purchasing/onboarding"
      label="Submit onboarding request"
      keyed
      shape={(data) => ({
        employeeRef: data.employeeRef,
        locationCode: data.locationCode,
        needBy: data.needBy,
        purpose: data.purpose,
        lines: lineIds.map((id) => ({
          itemCode: data[`item-${id}`],
          quantity: data[`quantity-${id}`],
        })),
      })}
      changed={() =>
        changed("Onboarding request submitted for department approval.")
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Employee reference
          <input
            name="employeeRef"
            className={inputStyle}
            list={listId}
            maxLength={64}
            required
            value={recipient}
            onChange={(event) => setRecipient(event.target.value)}
            autoComplete="off"
          />
          <datalist id={listId}>
            {choices?.data?.map((person) => (
              <option
                key={person.employeeRef}
                value={person.employeeRef}
                label={person.displayName}
              />
            ))}
          </datalist>
        </label>
        <Field
          name="locationCode"
          label="Receiving location code"
          length={32}
        />
        <Field name="needBy" label="Needed by" type="date" />
        <Field name="purpose" label="Equipment purpose" length={300} />
      </div>
      <fieldset className="space-y-3">
        <legend className="py-2 text-sm font-semibold">
          Equipment and supplies
        </legend>
        {lineIds.map((id, index) => (
          <div
            key={id}
            className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]"
          >
            <RequestItem name={`item-${id}`} />
            <Field
              name={`quantity-${id}`}
              label="Quantity in base units"
              length={12}
            />
            {lineIds.length > 1 && (
              <button
                type="button"
                className={secondaryStyle}
                aria-label={`Remove line ${index + 1}`}
                onClick={() =>
                  setLineIds((current) =>
                    current.filter((value) => value !== id),
                  )
                }
              >
                Remove
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className={secondaryStyle}
          disabled={lineIds.length >= 10}
          onClick={() => {
            const id = nextLine.current++;
            setLineIds((current) => [...current, id]);
          }}
        >
          Add equipment line
        </button>
      </fieldset>
    </Action>
  );
}

const stageTone = {
  PENDING: "warning",
  APPROVED: "info",
  REJECTED: "danger",
  CANCELLED: "neutral",
  PARTIALLY_FULFILLED: "info",
  AWAITING_ACKNOWLEDGMENT: "warning",
  FULFILLED: "success",
} as const;

const nextSteps: Partial<Record<EquipmentRequest["stage"], string>> = {
  PENDING: "Department Manager reviews the request.",
  APPROVED: "Stores checks stock and issues available items.",
  PARTIALLY_FULFILLED: "Stores follows up on the remaining items.",
  AWAITING_ACKNOWLEDGMENT: "The employee acknowledges the equipment handover.",
};

const dateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function RequestSummary({ row }: { row: EquipmentRequest }) {
  const stage = row.stage;
  const nextStep = nextSteps[stage];
  const [first] = row.lines;
  const issued = row.lines.filter(
    (line) => line.quantity === line.fulfilled,
  ).length;
  const due = row.lines.map((line) => line.needBy).sort()[0];
  const names = row.lines.slice(0, 3).map((line) => line.itemName);
  const more = row.lines.length - names.length;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <h3 className="text-base font-semibold text-office-ink wrap-anywhere">
          {row.onboarding ? "Onboarding" : "Equipment request"} ·{" "}
          {row.employee.displayName}
        </h3>
        <WorkspaceStatus tone={stageTone[stage]}>
          {requestStages[stage]}
        </WorkspaceStatus>
      </div>
      <div className="mt-2 space-y-1 text-sm leading-6 text-office-muted">
        {first && (
          <p className="wrap-anywhere">
            {names.join(" · ")}
            {more > 0 ? ` · +${more} more` : ""}
          </p>
        )}
        {first && (
          <p className="text-office-muted wrap-anywhere">{first.purpose}</p>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-office-muted">
        {due && (
          <p>
            <span className="font-semibold">Due</span>{" "}
            <time dateTime={due.slice(0, 10)}>
              {dateLabel.format(new Date(due))}
            </time>
          </p>
        )}
        {first && (
          <p>
            <span className="font-semibold">Fulfillment</span>{" "}
            {row.lines.length === 1
              ? `${first.fulfilled} of ${first.quantity} issued`
              : `${issued} of ${row.lines.length} lines fully issued`}
          </p>
        )}
      </div>
      {nextStep && (
        <p className="mt-3 rounded-lg bg-office-subtle px-3 py-2 text-sm leading-5 text-office-muted">
          <span className="font-semibold">Next step</span>
          {" · "}
          {nextStep}
        </p>
      )}
    </>
  );
}

function RequestDetails({ row }: { row: EquipmentRequest }) {
  return (
    <details className="mt-3 border-t border-office-border pt-2">
      <summary className="w-fit cursor-pointer rounded-sm py-1 text-sm font-semibold text-office-muted underline-offset-4 hover:underline">
        View details
      </summary>
      <div className="mt-2 space-y-2 text-sm leading-6 text-office-muted wrap-anywhere">
        <p>
          {row.employeeRef} · {row.departmentCode} · Submitted by{" "}
          {row.submittedBy.displayName}
        </p>
        <ul className="space-y-1">
          {row.lines.map((line) => (
            <li key={line.id}>
              <span className="font-semibold">{line.itemCode}</span> ·{" "}
              {line.fulfilled} of {line.quantity} issued · {line.locationCode} ·
              Due {dateLabel.format(new Date(line.needBy))}
            </li>
          ))}
        </ul>
        {row.decidedBy && (
          <p>
            {requestStages[row.decision]} by {row.decidedBy.displayName}
            {row.decidedAt && ` · ${dateLabel.format(new Date(row.decidedAt))}`}
            {row.decisionNote && ` · ${row.decisionNote}`}
          </p>
        )}
      </div>
    </details>
  );
}

export function EquipmentRequests({
  actor,
  revision,
  changed,
  showLines,
}: {
  actor: Session;
  revision: number;
  changed: (next: string) => void;
  showLines: (id: string) => void;
}) {
  const [cursor, setCursor] = useState<string>();
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [decision, setDecision] = useState<EquipmentDecision | "">(
    actor.roles.includes("DEPARTMENT_HEAD") ? "PENDING" : "",
  );
  const [onboarding, setOnboarding] = useState(false);
  const [action, setAction] = useState<{
    id: string;
    type: "approve" | "reject" | "cancel";
  }>();
  const params = new URLSearchParams();
  if (cursor) params.set("after", cursor);
  if (decision) params.set("decision", decision);
  if (search) params.set("search", search);
  const result = useRead<Page<EquipmentRequest>>(
    `/api/purchasing/equipment-requests?${params}`,
    revision,
    queueRefreshMilliseconds,
  );
  const isStores = actor.roles.includes("STORE_ADMIN");

  return (
    <section
      className={panelStyle + " space-y-4"}
      aria-labelledby="equipment-requests-heading"
      id="equipment-requests"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          id="equipment-requests-heading"
          className="text-xl font-semibold tracking-tight"
        >
          Equipment requests and approvals
        </h2>
        {actor.roles.includes("HR") && (
          <button
            type="button"
            className={onboarding ? secondaryStyle : buttonStyle}
            aria-expanded={onboarding}
            onClick={() => setOnboarding(!onboarding)}
          >
            {onboarding ? "Close onboarding form" : "New onboarding request"}
          </button>
        )}
      </div>
      {onboarding && (
        <OnboardingForm
          changed={(message) => {
            setOnboarding(false);
            setDecision("");
            setSearch("");
            setDraft("");
            setCursor(undefined);
            changed(message);
          }}
        />
      )}
      <form
        className="flex flex-wrap items-end gap-3 rounded-xl bg-office-subtle p-3"
        role="search"
        aria-label="Find equipment requests"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(draft.trim());
          setCursor(undefined);
        }}
      >
        <label className="block min-w-0 flex-[1_1_12rem] text-sm font-medium">
          Search requests
          <input
            type="search"
            className={inputStyle}
            placeholder="Employee, item code or purpose"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={100}
          />
        </label>
        <label className="block min-w-0 flex-[1_1_12rem] text-sm font-medium sm:max-w-56">
          Department decision
          <select
            className={inputStyle}
            value={decision}
            onChange={(event) => {
              setCursor(undefined);
              setDecision(event.target.value as EquipmentDecision | "");
            }}
          >
            <option value="">All requests</option>
            <option value="PENDING">{requestStages.PENDING}</option>
            <option value="APPROVED">{requestStages.APPROVED}</option>
            <option value="REJECTED">{requestStages.REJECTED}</option>
            <option value="CANCELLED">{requestStages.CANCELLED}</option>
          </select>
        </label>
        <button className={secondaryStyle}>Search</button>
        {(search || decision) && (
          <button
            type="button"
            className={secondaryStyle}
            onClick={() => {
              setSearch("");
              setDraft("");
              setDecision("");
              setCursor(undefined);
            }}
          >
            Clear filters
          </button>
        )}
      </form>
      {!result && <p role="status">Loading equipment requests…</p>}
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.data?.items.length === 0 && (
        <p
          role="status"
          className="rounded-lg border border-dashed border-office-border p-5 text-sm text-office-muted"
        >
          No requests match these filters.
        </p>
      )}
      <ul className="space-y-3">
        {result?.data?.items.map((row) => {
          const canFulfill =
            isStores &&
            row.decision === "APPROVED" &&
            row.lines.some((line) => line.quantity !== line.fulfilled);
          const canAcknowledge =
            row.stage === "AWAITING_ACKNOWLEDGMENT" &&
            row.employeeRef === actor.employeeRef;
          return (
            <li
              key={row.id}
              className="min-w-0 rounded-xl border border-office-border p-4"
            >
              <RequestSummary row={row} />
              {(canFulfill ||
                canAcknowledge ||
                row.canDecide ||
                row.canCancel) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {canFulfill && (
                    <a
                      className={buttonStyle}
                      href="#stock-fulfillment"
                      onClick={(event) => {
                        event.preventDefault();
                        showLines(row.id);
                      }}
                    >
                      View stock fulfillment
                    </a>
                  )}
                  {canAcknowledge && (
                    <Link className={buttonStyle} href="/assets">
                      View my handovers
                    </Link>
                  )}
                  {row.canDecide && (
                    <>
                      <button
                        type="button"
                        className={buttonStyle}
                        onClick={() =>
                          setAction({ id: row.id, type: "approve" })
                        }
                      >
                        Approve request
                      </button>
                      <button
                        type="button"
                        className={secondaryStyle}
                        onClick={() =>
                          setAction({ id: row.id, type: "reject" })
                        }
                      >
                        Reject request
                      </button>
                    </>
                  )}
                  {row.canCancel && (
                    <button
                      type="button"
                      className={secondaryStyle}
                      onClick={() => setAction({ id: row.id, type: "cancel" })}
                    >
                      Withdraw request
                    </button>
                  )}
                </div>
              )}
              {action?.id === row.id && (
                <Action
                  key={action.type}
                  path={`/api/purchasing/equipment-requests/${row.id}/decision`}
                  label={
                    action.type === "approve"
                      ? "Confirm approval"
                      : action.type === "reject"
                        ? "Confirm rejection"
                        : "Confirm withdrawal"
                  }
                  shape={(data) => ({ ...data, action: action.type })}
                  changed={() => {
                    setAction(undefined);
                    setCursor(undefined);
                    changed("Request decision recorded.");
                  }}
                >
                  <Field
                    name="note"
                    label={
                      action.type === "reject"
                        ? "Reason for rejection"
                        : "Decision note (optional)"
                    }
                    optional={action.type !== "reject"}
                    length={300}
                  />
                  <button
                    type="button"
                    className={secondaryStyle}
                    onClick={() => setAction(undefined)}
                  >
                    Back
                  </button>
                </Action>
              )}
              <RequestDetails row={row} />
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {cursor && (
          <button
            type="button"
            className={secondaryStyle}
            onClick={() => setCursor(undefined)}
          >
            Back to first page
          </button>
        )}
        {result?.data?.nextCursor && (
          <button
            type="button"
            className={secondaryStyle}
            onClick={() => setCursor(result.data?.nextCursor ?? undefined)}
          >
            Next requests
          </button>
        )}
      </div>
    </section>
  );
}
