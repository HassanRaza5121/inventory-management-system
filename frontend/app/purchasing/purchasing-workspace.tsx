"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { WorkspaceStatus } from "../workspace-status";
import {
  buttonStyle,
  inputStyle,
  panelStyle,
  secondaryStyle,
} from "../stock/stock-client";
import { EquipmentRequests } from "./equipment-requests";
import {
  Action,
  Field,
  RequestItem,
  requestStages,
  queueRefreshMilliseconds,
  useRead,
  type Page,
  type RequestRow,
  type Session,
} from "./purchasing-client";

interface Order {
  id: string;
  requestId: string;
  proposedBy: string;
  issuedBy: string | null;
  vendorCode: string;
  state: string;
  quantity: string;
  accepted: string;
  outstanding: string;
  promisedOn: string | null;
  trackingReference: string | null;
  unitPrice?: string;
  total?: string;
  currency?: string;
  selectionReason?: string | null;
  quoteId?: string | null;
  reportingTotal?: string;
  requiresSecond?: boolean;
  financeSignoffRequired?: boolean;
  financeApprovedAt?: string | null;
  financeApprovedBy?: string | null;
  firstApprover?: string | null;
  request: { itemCode: string; locationCode: string; kind: string };
}
interface Receipt {
  id: string;
  reference: string;
  accepted: string;
  rejected: string;
  rejectionReason: string | null;
  receivedBy: string;
  correction?: { reason: string } | null;
  assets?: { tag: string }[];
}
interface Availability {
  onHand: string;
  shortage: string;
  remaining: string;
}

type RequestDefaults = { item: string; location: string };

function Requests({
  actor,
  revision,
  changed,
  defaults,
  equipmentRequestId,
  resetLines,
}: {
  defaults?: RequestDefaults;
  equipmentRequestId?: string;
  resetLines: () => void;
  actor: Session;
  revision: number;
  changed: (next: string) => void;
}) {
  const [cursor, setCursor] = useState<string>();
  const [creating, setCreating] = useState(
    Boolean(defaults && actor.employeeRef),
  );
  const [checking, setChecking] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (equipmentRequestId) heading.current?.focus();
  }, [equipmentRequestId]);
  const params = new URLSearchParams();
  if (cursor) params.set("after", cursor);
  if (equipmentRequestId) params.set("equipmentRequestId", equipmentRequestId);
  const result = useRead<Page<RequestRow>>(
    `/api/purchasing/requests?${params}`,
    revision,
    queueRefreshMilliseconds,
  );
  const availability = useRead<Availability>(
    checking ? `/api/purchasing/requests/${checking}/availability` : undefined,
    revision,
  );
  const it = actor.roles.includes("IT_HEAD");
  const store = actor.roles.includes("STORE_ADMIN");
  const staff = actor.roles.some((role) =>
    ["IT_HEAD", "STORE_ADMIN", "PROCUREMENT", "EXECUTIVE"].includes(role),
  );
  return (
    <section
      className={`space-y-4 ${panelStyle}`}
      aria-labelledby="requests-heading"
      id="stock-fulfillment"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          ref={heading}
          id="requests-heading"
          tabIndex={-1}
          className="text-lg font-semibold"
        >
          {equipmentRequestId
            ? "Stock fulfillment"
            : staff
              ? "Supply request lines"
              : "My supply request lines"}
        </h2>
        {equipmentRequestId && (
          <button className={secondaryStyle} type="button" onClick={resetLines}>
            Show all request lines
          </button>
        )}
        {!equipmentRequestId && actor.employeeRef && (
          <button
            className={creating ? secondaryStyle : buttonStyle}
            type="button"
            aria-expanded={creating}
            onClick={() => setCreating(!creating)}
          >
            {creating ? "Close request form" : "New request"}
          </button>
        )}
      </div>
      {creating && (
        <Action
          path="/api/purchasing/requests"
          label="Submit request"
          keyed
          changed={() => {
            setCreating(false);
            changed("Supply request submitted for department approval.");
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <RequestItem initial={defaults?.item} />
            <Field
              name="locationCode"
              label="Receiving location code"
              initial={defaults?.location}
              length={32}
            />
            <Field name="quantity" label="Quantity in base units" />
            <Field name="needBy" label="Needed by" type="date" />
          </div>
          <Field name="purpose" label="Purpose" length={300} />
        </Action>
      )}
      {!result && <p role="status">Loading requests…</p>}
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.data?.items.length === 0 && (
        <p className="text-sm text-stone-700">No requests recorded.</p>
      )}
      <ul className="space-y-3">
        {result?.data?.items.map((row) => (
          <li
            key={row.id}
            className="space-y-2 rounded-md border border-stone-200 p-4"
          >
            <h3 className="font-semibold">
              {row.itemCode} · {row.quantity} requested
            </h3>
            <p className="text-sm">
              {row.fulfilled} fulfilled · {row.locationCode} · Needed by{" "}
              {row.needBy.slice(0, 10)}
            </p>
            <p className="text-sm break-words">{row.purpose}</p>
            <p className="text-sm text-stone-700">
              {row.employeeRef} · {row.department}
            </p>
            {row.equipmentRequest && (
              <p className="text-sm font-medium text-stone-700">
                {requestStages[row.equipmentRequest.decision]}
              </p>
            )}
            {staff &&
              (!row.equipmentRequest ||
                row.equipmentRequest.decision === "APPROVED") && (
                <button
                  type="button"
                  className={secondaryStyle}
                  onClick={() =>
                    setChecking(checking === row.id ? undefined : row.id)
                  }
                >
                  Check stock
                </button>
              )}
            {(!row.equipmentRequest ||
              row.equipmentRequest.decision === "APPROVED") &&
              row.minimumQuotes > 0 &&
              actor.roles.some((role) =>
                ["IT_HEAD", "PROCUREMENT", "EXECUTIVE"].includes(role),
              ) && (
                <Link
                  className="ml-3 text-sm font-semibold underline underline-offset-4"
                  href={`/sourcing?request=${encodeURIComponent(row.id)}`}
                >
                  Compare supplier quotations
                </Link>
              )}
            {checking === row.id && (
              <>
                {!availability && <p role="status">Checking stock…</p>}
                {availability?.error && (
                  <p role="alert">{availability.error}</p>
                )}
                {availability?.data && (
                  <>
                    <p className="text-sm">
                      Remaining {availability.data.remaining} · On hand{" "}
                      {availability.data.onHand} · Shortfall{" "}
                      {availability.data.shortage}
                    </p>
                    {it &&
                      row.minimumQuotes === 0 &&
                      availability.data.shortage !== "0" && (
                        <Action
                          path={`/api/purchasing/requests/${row.id}/order`}
                          label="Propose purchase"
                          changed={() =>
                            changed(
                              "Purchase proposed for the current shortfall.",
                            )
                          }
                        >
                          <Field
                            name="vendorCode"
                            label="Vendor code"
                            length={32}
                          />
                          <Field name="unitPrice" label="Unit price (PKR)" />
                        </Action>
                      )}
                    {store &&
                      availability.data.remaining !== "0" &&
                      availability.data.onHand !== "0" && (
                        <Action
                          path={`/api/purchasing/requests/${row.id}/fulfill`}
                          label="Fulfill from stock"
                          keyed
                          changed={() => changed("Stock fulfillment posted.")}
                        >
                          <Field name="quantity" label="Quantity to issue" />
                          {row.kind === "CONSUMABLE" && (
                            <Field
                              name="lotCode"
                              label="Lot code (for tracked stock)"
                              optional
                              length={32}
                            />
                          )}
                        </Action>
                      )}
                  </>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {cursor && (
        <button
          type="button"
          className={secondaryStyle}
          onClick={() => setCursor(undefined)}
        >
          Back to latest requests
        </button>
      )}
      {result?.data?.nextCursor && (
        <button
          type="button"
          className={secondaryStyle}
          onClick={() => setCursor(result.data!.nextCursor ?? undefined)}
        >
          Next requests
        </button>
      )}
    </section>
  );
}

function Orders({
  actor,
  revision,
  changed,
  initialView,
}: {
  actor: Session;
  revision: number;
  changed: (next: string) => void;
  initialView: string;
}) {
  const [cursor, setCursor] = useState<string>();
  const [view, setView] = useState(initialView);
  const [selected, setSelected] = useState<string>();
  const [receiptCursor, setReceiptCursor] = useState<string>();
  const [receiving, setReceiving] = useState<string>();
  const [lastTags, setLastTags] = useState<string[]>([]);
  const params = new URLSearchParams();
  if (cursor) params.set("after", cursor);
  if (view) params.set("view", view);
  const result = useRead<Page<Order>>(
    `/api/purchasing/orders?${params}`,
    revision,
    queueRefreshMilliseconds,
  );
  const receipts = useRead<Page<Receipt>>(
    selected
      ? `/api/purchasing/orders/${selected}/receipts${receiptCursor ? `?after=${receiptCursor}` : ""}`
      : undefined,
    revision,
  );
  const exec = actor.roles.includes("EXECUTIVE");
  const finance = actor.roles.includes("FINANCE_MANAGER");
  const buyer = actor.roles.includes("PROCUREMENT");
  const store = actor.roles.includes("STORE_ADMIN");
  const it = actor.roles.includes("IT_HEAD");

  return (
    <section
      className={`space-y-4 ${panelStyle}`}
      aria-labelledby="orders-heading"
    >
      <h2 id="orders-heading" className="text-lg font-semibold">
        Purchase orders
      </h2>
      <label className="block w-fit text-sm font-medium">
        Order queue
        <select
          className={inputStyle}
          value={view}
          onChange={(event) => {
            setView(event.target.value);
            setCursor(undefined);
            setSelected(undefined);
            setReceiving(undefined);
            setLastTags([]);
          }}
        >
          <option value="">All orders</option>
          <option value="PENDING">Awaiting approval</option>
          <option value="finance">Awaiting Finance sign-off</option>
          <option value="APPROVED">Ready to issue</option>
          <option value="receiving">Outstanding deliveries</option>
          <option value="overdue">Overdue deliveries</option>
          <option value="ISSUED">All issued</option>
          <option value="REJECTED">Rejected</option>
          <option value="CANCELLED">Cancelled</option>
        </select>
      </label>
      {!result && <p role="status">Loading purchase orders…</p>}
      {result?.error && <p role="alert">{result.error}</p>}
      {result?.data?.items.length === 0 && (
        <p className="text-sm text-stone-700">
          No purchase orders in this queue.
        </p>
      )}
      {lastTags.length > 0 && (
        <p role="status" className="break-words text-sm">
          New asset tags {lastTags.join(", ")}
        </p>
      )}
      <ul className="space-y-3">
        {result?.data?.items.map((row) => (
          <li
            key={row.id}
            className="space-y-2 rounded-md border border-stone-200 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="font-semibold text-office-ink wrap-anywhere">
                {row.request.itemCode} · {row.vendorCode}
              </h3>
              <WorkspaceStatus
                tone={
                  row.state === "APPROVED" ||
                  (row.state === "ISSUED" && Number(row.outstanding) === 0)
                    ? "success"
                    : row.state === "REJECTED"
                      ? "danger"
                      : row.state === "PENDING"
                        ? "warning"
                        : row.state === "ISSUED"
                          ? "info"
                          : "neutral"
                }
              >
                {row.state === "ISSUED"
                  ? Number(row.outstanding) === 0
                    ? "Fully received"
                    : Number(row.accepted) > 0
                      ? "Partially received"
                      : "Awaiting delivery"
                  : row.state === "PENDING" &&
                      row.financeSignoffRequired &&
                      !row.financeApprovedAt
                    ? "Awaiting Finance sign-off"
                    : row.state.slice(0, 1) + row.state.slice(1).toLowerCase()}
              </WorkspaceStatus>
            </div>
            <p className="text-sm leading-6 text-office-muted">
              <span className="font-semibold">
                {row.accepted} of {row.quantity} accepted
              </span>{" "}
              · {row.state === "CANCELLED" ? "Cancelled" : "Due"}{" "}
              {row.outstanding} · Destination {row.request.locationCode}
            </p>
            {row.promisedOn && (
              <p className="text-sm">
                Promised{" "}
                <time dateTime={row.promisedOn.slice(0, 10)}>
                  {row.promisedOn.slice(0, 10)}
                </time>
              </p>
            )}
            {row.trackingReference && (
              <p className="break-words text-sm">
                Tracking reference {row.trackingReference}
              </p>
            )}
            {buyer &&
              ["APPROVED", "ISSUED"].includes(row.state) &&
              Number(row.outstanding) > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer">
                    Update supplier delivery
                  </summary>
                  <Action
                    key={`${row.promisedOn}-${row.trackingReference}`}
                    path={`/api/purchasing/orders/${row.id}/delivery`}
                    label="Save delivery tracking"
                    shape={(data) => ({
                      promisedOn: data.promisedOn || null,
                      trackingReference: data.trackingReference || null,
                    })}
                    changed={() => changed("Delivery tracking updated.")}
                  >
                    <Field
                      name="promisedOn"
                      label="Promised delivery date"
                      type="date"
                      initial={row.promisedOn?.slice(0, 10)}
                      optional
                    />
                    <Field
                      name="trackingReference"
                      label="Supplier or carrier tracking reference"
                      initial={row.trackingReference ?? undefined}
                      optional
                    />
                  </Action>
                </details>
              )}
            {row.total && (
              <p className="text-sm">
                {row.currency} {row.total} landed · {row.unitPrice} per base
                unit
                {row.currency !== "PKR" &&
                  ` · PKR ${row.reportingTotal} reporting total`}
              </p>
            )}
            {(exec || buyer || it) &&
              ["ISSUED", "CANCELLED"].includes(row.state) && (
                <Link
                  className="inline-block text-sm font-semibold underline underline-offset-4"
                  href={`/finance?order=${encodeURIComponent(row.id)}`}
                >
                  Supplier credits
                </Link>
              )}
            {row.selectionReason && (
              <p className="break-words text-sm">{row.selectionReason}</p>
            )}
            {row.quoteId && (
              <Link
                className="inline-block text-sm font-semibold underline underline-offset-4"
                href={`/sourcing?request=${encodeURIComponent(row.requestId)}`}
              >
                View sourcing evidence
              </Link>
            )}
            {row.state === "PENDING" &&
              row.financeSignoffRequired &&
              !row.financeApprovedAt && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold">
                    Awaiting Finance sign-off
                  </p>
                  {finance && row.proposedBy !== actor.id && (
                    <>
                      <Action
                        path={`/api/purchasing/orders/${row.id}/transition`}
                        label="Record Finance sign-off"
                        shape={(data) => ({
                          ...data,
                          action: "finance-approve",
                        })}
                        changed={() => changed("Finance sign-off recorded.")}
                      >
                        <Field
                          name="note"
                          label="Finance note (optional)"
                          optional
                          length={300}
                        />
                      </Action>
                      <Action
                        path={`/api/purchasing/orders/${row.id}/transition`}
                        label="Reject on behalf of Finance"
                        shape={(data) => ({
                          ...data,
                          action: "finance-reject",
                        })}
                        changed={() => changed("Finance rejection recorded.")}
                      >
                        <Field
                          name="note"
                          label="Reason for Finance rejection"
                          length={300}
                        />
                      </Action>
                    </>
                  )}
                </div>
              )}
            {row.financeApprovedAt && (
              <p className="text-sm">
                Finance signed off · {row.financeApprovedAt.slice(0, 10)}
              </p>
            )}
            {row.state === "PENDING" &&
              exec &&
              row.proposedBy !== actor.id &&
              row.financeApprovedBy !== actor.id &&
              (!row.financeSignoffRequired || row.financeApprovedAt) && (
                <>
                  {row.requiresSecond && row.firstApprover && (
                    <p className="text-sm">
                      First approval recorded. A different Executive must
                      approve.
                    </p>
                  )}
                  {row.firstApprover !== actor.id && (
                    <Action
                      path={`/api/purchasing/orders/${row.id}/transition`}
                      shape={() => ({ action: "approve" })}
                      label={
                        row.requiresSecond
                          ? row.firstApprover
                            ? "Record final approval"
                            : "Record first approval"
                          : "Approve order"
                      }
                      changed={() =>
                        changed(
                          row.requiresSecond && !row.firstApprover
                            ? "First approval recorded."
                            : "Purchase terms approved.",
                        )
                      }
                    />
                  )}
                  <Action
                    path={`/api/purchasing/orders/${row.id}/transition`}
                    shape={(data) => ({ ...data, action: "reject" })}
                    label="Reject order"
                    changed={() => changed("Purchase proposal rejected.")}
                  >
                    <Field name="note" label="Rejection reason" length={300} />
                  </Action>
                </>
              )}
            {row.state === "APPROVED" && buyer && (
              <Action
                path={`/api/purchasing/orders/${row.id}/transition`}
                shape={() => ({ action: "issue" })}
                label="Issue purchase order"
                changed={() => changed("Purchase order issued.")}
              />
            )}
            {row.state !== "CANCELLED" &&
              row.outstanding !== "0" &&
              (buyer || it) && (
                <details className="text-sm">
                  <summary className="cursor-pointer">
                    Cancel outstanding order
                  </summary>
                  <Action
                    path={`/api/purchasing/orders/${row.id}/transition`}
                    shape={(data) => ({ ...data, action: "cancel" })}
                    label="Cancel order"
                    changed={() => changed("Outstanding order cancelled.")}
                  >
                    <Field
                      name="note"
                      label="Cancellation reason"
                      length={300}
                    />
                  </Action>
                </details>
              )}
            {row.state === "ISSUED" &&
              row.outstanding !== "0" &&
              store &&
              row.issuedBy !== actor.id && (
                <button
                  type="button"
                  className={secondaryStyle}
                  onClick={() =>
                    setReceiving(receiving === row.id ? undefined : row.id)
                  }
                >
                  Record delivery
                </button>
              )}
            {receiving === row.id && (
              <Action
                path={`/api/purchasing/orders/${row.id}/receipts`}
                label="Post receipt"
                keyed
                shape={({ serials, ...data }) => ({
                  ...data,
                  serials: serials
                    ?.split("\n")
                    .map((value) => value.trim())
                    .filter(Boolean),
                })}
                changed={(data) => {
                  setReceiving(undefined);
                  setLastTags(
                    (data as Receipt).assets?.map((asset) => asset.tag) ?? [],
                  );
                  changed("Receipt posted.");
                }}
              >
                <Field name="reference" label="Delivery reference" />
                <Field name="accepted" label="Accepted quantity" initial="0" />
                <Field
                  name="rejected"
                  label="Rejected for replacement"
                  initial="0"
                />
                <Field
                  name="reason"
                  label="Rejection reason (if applicable)"
                  optional
                  length={300}
                />
                {row.request.kind === "CONSUMABLE" && (
                  <>
                    <Field
                      name="lotCode"
                      label="Lot code (optional)"
                      optional
                      length={32}
                    />
                    <Field
                      name="expiresOn"
                      label="Lot expiry date (optional)"
                      optional
                      type="date"
                    />
                  </>
                )}
                {row.request.kind === "ASSET" && (
                  <label className="block text-sm">
                    Accepted serial numbers (optional, one per line)
                    <textarea
                      name="serials"
                      className={inputStyle}
                      rows={3}
                      maxLength={10000}
                    />
                  </label>
                )}
              </Action>
            )}
            {row.issuedBy && (
              <button
                type="button"
                className={secondaryStyle}
                onClick={() => {
                  setSelected(selected === row.id ? undefined : row.id);
                  setReceiptCursor(undefined);
                }}
              >
                View receipts
              </button>
            )}
            {selected === row.id && (
              <div className="space-y-2">
                {receipts?.error && <p role="alert">{receipts.error}</p>}
                {!receipts && <p role="status">Loading receipts…</p>}
                {receipts?.data?.items.length === 0 && (
                  <p className="text-sm">No deliveries recorded.</p>
                )}
                {receipts?.data?.items.map((receipt) => (
                  <div
                    className="space-y-2 border-t border-stone-200 pt-2 text-sm"
                    key={receipt.id}
                  >
                    <p className="font-medium">
                      {receipt.reference} · Accepted {receipt.accepted} ·
                      Rejected {receipt.rejected}
                    </p>
                    {receipt.rejectionReason && (
                      <p>{receipt.rejectionReason}</p>
                    )}
                    {receipt.correction ? (
                      <p>Corrected · {receipt.correction.reason}</p>
                    ) : (
                      exec &&
                      receipt.receivedBy !== actor.id &&
                      row.state === "ISSUED" && (
                        <details>
                          <summary className="cursor-pointer">
                            Correct receipt
                          </summary>
                          <Action
                            path={`/api/purchasing/receipts/${receipt.id}/correction`}
                            label="Post correction"
                            changed={() =>
                              changed("Receipt correction recorded.")
                            }
                          >
                            <Field
                              name="reason"
                              label="Correction reason"
                              length={300}
                            />
                          </Action>
                        </details>
                      )
                    )}
                  </div>
                ))}
                {receiptCursor && (
                  <button
                    type="button"
                    className={secondaryStyle}
                    onClick={() => setReceiptCursor(undefined)}
                  >
                    Back to latest receipts
                  </button>
                )}
                {receipts?.data?.nextCursor && (
                  <button
                    type="button"
                    className={secondaryStyle}
                    onClick={() =>
                      setReceiptCursor(receipts.data!.nextCursor ?? undefined)
                    }
                  >
                    Next receipts
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {cursor && (
        <button
          type="button"
          className={secondaryStyle}
          onClick={() => setCursor(undefined)}
        >
          Back to latest orders
        </button>
      )}
      {result?.data?.nextCursor && (
        <button
          type="button"
          className={secondaryStyle}
          onClick={() => setCursor(result.data!.nextCursor ?? undefined)}
        >
          Next orders
        </button>
      )}
    </section>
  );
}

export function PurchasingWorkspace({
  defaults,
  initialOrderView,
}: {
  defaults?: RequestDefaults;
  initialOrderView: string;
}) {
  const session = useRead<Session>("/api/auth/session", 0);
  const [tab, setTab] = useState<"requests" | "orders">(
    initialOrderView ? "orders" : "requests",
  );
  const [revision, setRevision] = useState(0);
  const [equipmentRequestId, setEquipmentRequestId] = useState<string>();
  const [message, setMessage] = useState("");
  if (!session) return <p role="status">Checking access…</p>;
  if (!session.data) return <p role="alert">{session.error}</p>;
  const actor = session.data;
  const canSeeOrders = actor.roles.some((role) =>
    [
      "IT_HEAD",
      "STORE_ADMIN",
      "PROCUREMENT",
      "EXECUTIVE",
      "FINANCE_MANAGER",
    ].includes(role),
  );
  function changed(next: string) {
    setMessage(next);
    setRevision((value) => value + 1);
  }
  return (
    <>
      {canSeeOrders && (
        <nav aria-label="Purchasing sections" className="workspace-tabs">
          <button
            type="button"
            aria-pressed={tab === "requests"}
            className="workspace-tab"
            onClick={() => {
              setTab("requests");
              setMessage("");
            }}
          >
            Requests
          </button>
          <button
            type="button"
            aria-pressed={tab === "orders"}
            className="workspace-tab"
            onClick={() => {
              setTab("orders");
              setMessage("");
            }}
          >
            Orders
          </button>
        </nav>
      )}
      {message && (
        <p
          role="status"
          className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-950"
        >
          {message}
        </p>
      )}
      {tab === "requests" || !canSeeOrders ? (
        <>
          <EquipmentRequests
            actor={actor}
            revision={revision}
            changed={changed}
            showLines={(id) => {
              if (equipmentRequestId === id) {
                document.getElementById("requests-heading")?.focus();
              } else {
                setEquipmentRequestId(id);
              }
            }}
          />
          <Requests
            actor={actor}
            revision={revision}
            changed={changed}
            defaults={equipmentRequestId ? undefined : defaults}
            key={equipmentRequestId ?? "all"}
            equipmentRequestId={equipmentRequestId}
            resetLines={() => setEquipmentRequestId(undefined)}
          />
        </>
      ) : (
        <Orders
          actor={actor}
          revision={revision}
          changed={changed}
          initialView={initialOrderView}
        />
      )}
    </>
  );
}
