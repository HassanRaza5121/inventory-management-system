"use client";

import { useId, useRef, useState } from "react";
import { inputStyle, panelStyle, secondaryStyle } from "../stock/stock-client";
import {
  Action,
  Field,
  RequestItem,
  requestStages,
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
  lines: Pick<
    RequestRow,
    | "id"
    | "itemCode"
    | "quantity"
    | "fulfilled"
    | "locationCode"
    | "needBy"
    | "purpose"
  >[];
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
  const result = useRead<Page<EquipmentRequest>>(
    `/api/purchasing/equipment-requests?${params}`,
    revision,
  );
  return (
    <section
      className={`${panelStyle} space-y-4`}
      aria-labelledby="equipment-requests-heading"
      id="equipment-requests"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="equipment-requests-heading" className="text-lg font-semibold">
          Equipment requests and approvals
        </h2>
        {actor.roles.includes("HR") && (
          <button
            type="button"
            className={secondaryStyle}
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
            setCursor(undefined);
            changed(message);
          }}
        />
      )}
      <label className="block max-w-xs text-sm">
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
      {!result && <p role="status">Loading equipment requests…</p>}
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.data?.items.length === 0 && (
        <p className="text-sm text-stone-600">
          No equipment requests match this view.
        </p>
      )}
      <ul className="space-y-3">
        {result?.data?.items.map((row) => (
          <li
            className="space-y-3 rounded-lg border border-stone-200 p-4"
            key={row.id}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                {row.onboarding ? "Onboarding" : "Equipment request"} ·{" "}
                {row.employee.displayName}
              </h3>
              <span className="text-sm font-medium text-emerald-950">
                {requestStages[row.stage]}
              </span>
            </div>
            <p className="text-sm text-stone-700">
              {row.employeeRef} · {row.departmentCode} · Submitted by{" "}
              {row.submittedBy.displayName}
            </p>
            <p className="text-sm break-words">{row.lines[0]?.purpose}</p>
            <ul className="space-y-1 text-sm">
              {row.lines.map((line) => (
                <li key={line.id}>
                  {line.itemCode} · {line.fulfilled} of {line.quantity} issued ·{" "}
                  {line.locationCode} · Needed by {line.needBy.slice(0, 10)}
                </li>
              ))}
            </ul>
            {actor.roles.includes("STORE_ADMIN") &&
              row.decision === "APPROVED" &&
              row.lines.some((line) => line.quantity !== line.fulfilled) && (
                <a
                  className="text-sm font-semibold underline underline-offset-4"
                  href="#stock-fulfillment"
                  onClick={() => showLines(row.id)}
                >
                  View stock fulfillment
                </a>
              )}
            {row.decidedBy && (
              <p className="text-sm break-words text-stone-700">
                {requestStages[row.decision]} by {row.decidedBy.displayName} ·{" "}
                {row.decidedAt?.slice(0, 10)}
                {row.decisionNote && ` · ${row.decisionNote}`}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {row.canDecide && (
                <>
                  <button
                    type="button"
                    className={secondaryStyle}
                    onClick={() => setAction({ id: row.id, type: "approve" })}
                  >
                    Approve request
                  </button>
                  <button
                    type="button"
                    className={secondaryStyle}
                    onClick={() => setAction({ id: row.id, type: "reject" })}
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
          </li>
        ))}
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
