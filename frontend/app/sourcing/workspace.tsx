"use client";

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
} from "../assets/asset-client";

interface Quote {
  id: string;
  vendorCode: string;
  vendor: { name: string };
  unitPrice: string;
  currency: string;
  nativeTotal: string;
  freight: string;
  duties: string;
  exchangeRate: string;
  exchangeDate: string | null;
  exchangeSource: string | null;
  total: string;
  deliveryDays: number;
  validUntil: string;
  terms: string;
  reference: string;
  sampleState: "NOT_REQUIRED" | "EXPECTED" | "RECEIVED" | "PASSED" | "FAILED";
  sampleDue: string | null;
  sampleReceivedAt: string | null;
  sampleTestedAt: string | null;
  sampleNotes: string | null;
  sampleEvidence: string | null;
  attachments: { id: string; uploadedAt: string }[];
  active: boolean;
  delayed: boolean;
}
interface Comparison {
  request: {
    id: string;
    itemCode: string;
    locationCode: string;
    minimumQuotes: number;
    shortage: string;
    orderState: string | null;
  };
  quotes: Quote[];
  exception: {
    quoteId: string;
    state: "PENDING" | "APPROVED" | "REJECTED";
    rationale: string;
    reviewNote: string | null;
    canDecide: boolean;
  } | null;
  canManageOffers: boolean;
  canTest: boolean;
}

type Submit = (
  action: () => Promise<Response>,
  success: string,
) => Promise<boolean>;
const api = "/api/purchasing/sourcing";

function input(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

function TextField({
  name,
  label,
  max = 300,
  required = true,
  type = "text",
}: {
  name: string;
  label: string;
  max?: number;
  required?: boolean;
  type?: "text" | "date";
}) {
  return (
    <label className="block text-sm">
      {label}
      <input
        className={inputClass}
        name={name}
        type={type}
        maxLength={max}
        required={required}
      />
    </label>
  );
}

export function SourcingPolicy() {
  const [minimum, setMinimum] = useState<number>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${api}/policy`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Policy unavailable");
        const policy = (await response.json()) as { minimumQuotes: number };
        if (!controller.signal.aborted) setMinimum(policy.minimumQuotes);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setMessage(
            "Sign in with a Super Admin account to change the quotation policy.",
          );
      });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const data = input(event);
    setBusy(true);
    setMessage("");
    try {
      const response = await post(`${api}/policy`, {
        minimumQuotes: Number(value(data, "minimum")),
      });
      if (!response.ok) throw new Error("Could not save");
      const policy = (await response.json()) as { minimumQuotes: number };
      setMinimum(policy.minimumQuotes);
      setMessage("Quotation policy updated for new requests.");
    } catch {
      setMessage("The quotation policy could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${panelClass} space-y-3`}>
      <h2 className="text-lg font-semibold">Quotation policy</h2>
      {minimum === undefined && !message && (
        <p role="status" className="text-sm">
          Loading policy…
        </p>
      )}
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {minimum !== undefined && (
        <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <label className="block max-w-52 text-sm">
            Minimum distinct quotations
            <input
              className={inputClass}
              name="minimum"
              type="number"
              min={1}
              max={10}
              step={1}
              defaultValue={minimum}
              required
            />
          </label>
          <button className={buttonClass} disabled={busy}>
            Save policy
          </button>
        </form>
      )}
    </section>
  );
}

export function SourcingWorkspace({ requestId }: { requestId: string }) {
  const [comparison, setComparison] = useState<Comparison>();
  const [revision, setRevision] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const path = `${api}/${encodeURIComponent(requestId)}`;

  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load");
        const view = (await response.json()) as Comparison;
        if (!controller.signal.aborted) {
          setComparison(view);
          setLoadError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoadError("Unable to load supplier sourcing for this request.");
      });
    return () => controller.abort();
  }, [path, revision]);

  async function run(action: () => Promise<Response>, message: string) {
    setBusy(true);
    setActionError("");
    setSuccess("");
    try {
      const response = await action();
      if (!response.ok) {
        setActionError(
          response.status === 409
            ? "The quotations, sample, stock, or review status changed. Refresh and check the request before retrying."
            : "The action could not be saved. Check the fields and your access.",
        );
        return false;
      }
      setSuccess(message);
      setRevision((current) => current + 1);
      return true;
    } catch {
      setActionError(
        "The result is unavailable. Reload the request before trying again.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (loadError)
    return (
      <p role="alert" className="text-sm text-red-900">
        {loadError}
      </p>
    );
  if (!comparison)
    return (
      <p role="status" className="text-sm">
        Loading quotations…
      </p>
    );
  const { request, quotes, exception, canManageOffers, canTest } = comparison;
  const active = quotes.filter((quote) => quote.active);
  const editable =
    request.minimumQuotes > 0 &&
    (!request.orderState ||
      ["PENDING", "REJECTED"].includes(request.orderState));
  const exceptionOpen = active.length < request.minimumQuotes;

  return (
    <>
      <section className={`${panelClass} space-y-2`}>
        <h2 className="text-lg font-semibold">
          {request.itemCode} · {request.locationCode}
        </h2>
        <p className="text-sm">
          Current shortage {request.shortage} · {active.length} eligible
          quotations · {request.minimumQuotes} required
        </p>
        {request.orderState && (
          <p className="text-sm">
            Purchase order {request.orderState.toLowerCase()}
          </p>
        )}
      </section>
      {success && (
        <p role="status" className="text-sm text-emerald-900">
          {success}
        </p>
      )}
      {actionError && (
        <p role="alert" className="text-sm text-red-900">
          {actionError}
        </p>
      )}
      {editable && canManageOffers && (
        <QuoteForm path={path} busy={busy} run={run} />
      )}
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Compare quotations</h2>
        {quotes.length === 0 && (
          <p className="text-sm">No quotations recorded.</p>
        )}
        <ul className="space-y-3">
          {quotes.map((quote) => (
            <QuoteCard
              key={`${quote.id}-${quote.sampleState}`}
              quote={quote}
              path={path}
              requestId={requestId}
              editable={editable}
              canManage={canManageOffers}
              canTest={canTest}
              canPropose={
                editable &&
                canTest &&
                quote.active &&
                ["NOT_REQUIRED", "PASSED"].includes(quote.sampleState) &&
                request.shortage !== "0" &&
                (!exceptionOpen ||
                  (exception?.quoteId === quote.id &&
                    exception.state === "APPROVED"))
              }
              requiresReason={Boolean(
                active[0] && quote.total !== active[0].total,
              )}
              busy={busy}
              run={run}
            />
          ))}
        </ul>
      </section>
      {(exception ||
        (editable &&
          canManageOffers &&
          exceptionOpen &&
          active.length > 0)) && (
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-lg font-semibold">Supplier exception</h2>
          {exception && (
            <>
              <p className="text-sm">
                Status {exception.state.toLowerCase()} ·{" "}
                {
                  quotes.find((quote) => quote.id === exception.quoteId)
                    ?.vendorCode
                }
              </p>
              <p className="break-words text-sm">{exception.rationale}</p>
              {exception.reviewNote && (
                <p className="break-words text-sm">{exception.reviewNote}</p>
              )}
              {exception.canDecide && (
                <form
                  className="space-y-3"
                  onSubmit={(event) => {
                    const data = input(event);
                    void run(
                      () =>
                        post(`${path}/exception/decision`, {
                          decision: value(data, "decision"),
                          notes: value(data, "notes"),
                        }),
                      "Supplier exception decision saved.",
                    );
                  }}
                >
                  <label className="block text-sm">
                    Exception decision
                    <select className={inputClass} name="decision">
                      <option value="approve">Approve</option>
                      <option value="reject">Reject</option>
                    </select>
                  </label>
                  <TextField name="notes" label="Reviewer notes" />
                  <button className={buttonClass} disabled={busy}>
                    Record exception decision
                  </button>
                </form>
              )}
            </>
          )}
          {editable &&
            canManageOffers &&
            exceptionOpen &&
            active.length > 0 &&
            exception?.state !== "PENDING" && (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  const data = input(event);
                  void run(
                    () =>
                      post(`${path}/exception`, {
                        quoteId: value(data, "quoteId"),
                        rationale: value(data, "rationale"),
                      }),
                    "Supplier exception submitted.",
                  );
                }}
              >
                <label className="block text-sm">
                  Supplier for exception
                  <select className={inputClass} name="quoteId">
                    {active.map((quote) => (
                      <option key={quote.id} value={quote.id}>
                        {quote.vendorCode} · {quote.vendor.name}
                      </option>
                    ))}
                  </select>
                </label>
                <TextField
                  name="rationale"
                  label="Reason and sourcing evidence reference"
                />
                <button className={buttonClass} disabled={busy}>
                  Request supplier exception
                </button>
              </form>
            )}
        </section>
      )}
    </>
  );
}

function QuoteForm({
  path,
  run,
  busy,
}: {
  path: string;
  run: Submit;
  busy: boolean;
}) {
  const [currency, setCurrency] = useState("PKR");

  async function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const data = input(event);
    const saved = await run(
      () =>
        post(`${path}/quotes`, {
          vendorCode: value(data, "vendorCode"),
          currency,
          freight: value(data, "freight") || undefined,
          duties: value(data, "duties") || undefined,
          exchangeRate: value(data, "exchangeRate") || undefined,
          exchangeDate: value(data, "exchangeDate") || undefined,
          exchangeSource: value(data, "exchangeSource") || undefined,
          unitPrice: value(data, "unitPrice"),
          deliveryDays: Number(value(data, "deliveryDays")),
          terms: value(data, "terms"),
          reference: value(data, "reference"),
          validUntil: value(data, "validUntil"),
          sampleDue: value(data, "sampleDue") || undefined,
        }),
      "Supplier quotation recorded.",
    );
    if (saved) {
      form.reset();
      setCurrency("PKR");
    }
  }
  return (
    <form
      className={`${panelClass} space-y-3`}
      onSubmit={(event) => void submit(event)}
    >
      <h2 className="text-lg font-semibold">Record or revise a quotation</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField name="vendorCode" label="Vendor code" max={32} />
        <TextField name="unitPrice" label="Supplier unit price" max={11} />
        <label className="block text-sm">
          Delivery lead time in days
          <input
            className={inputClass}
            type="number"
            name="deliveryDays"
            min={0}
            max={365}
            required
          />
        </label>
        <TextField name="reference" label="Quotation reference" max={100} />
        <TextField name="validUntil" label="Valid until" type="date" />
        <TextField
          name="sampleDue"
          label="Required sample due date, optional"
          type="date"
          required={false}
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          Quotation currency
          <select
            className={inputClass}
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {["PKR", "USD", "EUR", "GBP", "AED", "SAR"].map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <TextField
          name="freight"
          label="Freight, optional"
          required={false}
          max={11}
        />
        <TextField
          name="duties"
          label="Duties and fees, optional"
          required={false}
          max={11}
        />
        {currency !== "PKR" && (
          <>
            <TextField
              name="exchangeRate"
              label={`PKR per 1 ${currency}`}
              max={13}
            />
            <TextField
              name="exchangeDate"
              label="Exchange rate date"
              type="date"
            />
            <TextField
              name="exchangeSource"
              label="Exchange rate source"
              max={100}
            />
          </>
        )}
      </div>
      <TextField name="terms" label="Payment and delivery terms" />
      <button className={buttonClass} disabled={busy}>
        Save quotation
      </button>
    </form>
  );
}

function QuoteCard({
  quote,
  path,
  requestId,
  editable,
  canManage,
  canTest,
  canPropose,
  requiresReason,
  busy,
  run,
}: {
  quote: Quote;
  path: string;
  requestId: string;
  editable: boolean;
  canManage: boolean;
  canTest: boolean;
  canPropose: boolean;
  requiresReason: boolean;
  busy: boolean;
  run: Submit;
}) {
  const [sampleAction, setSampleAction] = useState("");
  const quotePath = `${path}/quotes/${quote.id}`;
  return (
    <li className="space-y-3 rounded-md border border-stone-200 p-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold">
          {quote.vendorCode} · {quote.vendor.name}
        </h3>
        <span className="text-sm">
          {quote.active ? "Eligible quotation" : "Unavailable quotation"}
        </span>
      </div>
      <p className="text-sm">
        {quote.currency} {quote.unitPrice} per unit · PKR {quote.total} landed
        for the shortage · {quote.deliveryDays} days
      </p>
      <p className="break-words text-sm">
        {quote.reference} · Valid until {quote.validUntil.slice(0, 10)} ·{" "}
        {quote.terms}
      </p>
      <p className="text-sm">
        {quote.currency} {quote.nativeTotal} landed · Freight {quote.freight} ·
        Duties and fees {quote.duties}
        {quote.exchangeSource &&
          ` · PKR ${quote.exchangeRate} per ${quote.currency} · ${quote.exchangeSource} · ${quote.exchangeDate?.slice(0, 10)}`}
      </p>
      {quote.sampleState !== "NOT_REQUIRED" && (
        <div className="space-y-1 text-sm">
          <p>
            Sample {quote.sampleState.toLowerCase()}
            {quote.delayed && " · overdue"}
            {quote.sampleDue && ` · Due ${quote.sampleDue.slice(0, 10)}`}
          </p>
          {quote.sampleReceivedAt && (
            <p>Received {dateText(quote.sampleReceivedAt)}</p>
          )}
          {quote.sampleTestedAt && (
            <p>Tested {dateText(quote.sampleTestedAt)}</p>
          )}
          {quote.sampleNotes && (
            <p className="break-words">{quote.sampleNotes}</p>
          )}
          {quote.sampleEvidence && (
            <p className="break-words">Evidence {quote.sampleEvidence}</p>
          )}
        </div>
      )}
      {editable &&
        ((canManage && quote.sampleState === "EXPECTED") ||
          (canTest && quote.sampleState === "RECEIVED")) && (
          <form
            className="space-y-3 border-t border-stone-200 pt-3"
            onSubmit={(event) => {
              const data = input(event);
              void run(
                () =>
                  post(`${quotePath}/sample`, {
                    action: sampleAction,
                    notes: value(data, "notes"),
                    due: value(data, "due") || undefined,
                    evidenceRef: value(data, "evidenceRef") || undefined,
                  }),
                "Sample update recorded.",
              );
            }}
          >
            <label className="block text-sm">
              Sample action
              <select
                className={inputClass}
                value={sampleAction}
                onChange={(event) => setSampleAction(event.target.value)}
              >
                <option value="">Choose an action</option>
                {quote.sampleState === "EXPECTED" ? (
                  <>
                    <option value="receive">Record receipt</option>
                    <option value="reschedule">Record delivery delay</option>
                  </>
                ) : (
                  <>
                    <option value="pass">Pass evaluation</option>
                    <option value="fail">Fail evaluation</option>
                  </>
                )}
              </select>
            </label>
            {sampleAction && (
              <>
                {sampleAction === "reschedule" && (
                  <TextField type="date" name="due" label="Revised due date" />
                )}
                {(sampleAction === "pass" || sampleAction === "fail") && (
                  <TextField
                    name="evidenceRef"
                    label="Evidence reference, optional"
                    max={120}
                    required={false}
                  />
                )}
                <TextField name="notes" label="Sample notes" />
                <button className={secondaryClass} disabled={busy}>
                  Save sample update
                </button>
              </>
            )}
          </form>
        )}
      {quote.attachments.length > 0 && (
        <ul className="space-y-1 text-sm">
          {quote.attachments.map((file) => (
            <li key={file.id}>
              <a
                href={`${quotePath}/sample-attachments/${file.id}`}
                className="underline"
              >
                Download sample PDF · {dateText(file.uploadedAt)}
              </a>
            </li>
          ))}
        </ul>
      )}
      {canManage &&
        quote.attachments.length < 3 &&
        ["RECEIVED", "PASSED", "FAILED"].includes(quote.sampleState) && (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              const body = input(event);
              void run(
                () =>
                  fetch(`${quotePath}/sample-attachments`, {
                    method: "POST",
                    body,
                  }),
                "Sample PDF stored.",
              );
            }}
          >
            <label className="block text-sm">
              Sample evidence PDF
              <input
                name="file"
                type="file"
                accept=".pdf,application/pdf"
                className={inputClass}
                required
              />
            </label>
            <button className={secondaryClass} disabled={busy}>
              Attach sample PDF
            </button>
          </form>
        )}
      {canPropose && (
        <form
          className="space-y-2 border-t border-stone-200 pt-3"
          onSubmit={(event) => {
            const data = input(event);
            void run(
              () =>
                post(
                  `/api/purchasing/requests/${encodeURIComponent(requestId)}/order`,
                  {
                    quoteId: quote.id,
                    selectionReason:
                      value(data, "selectionReason") || undefined,
                  },
                ),
              "Purchase proposed from the selected quotation.",
            );
          }}
        >
          <TextField
            name="selectionReason"
            label={
              requiresReason
                ? "Reason for selecting a higher-priced quotation"
                : "Selection reason, optional"
            }
            required={requiresReason}
          />
          <button className={buttonClass} disabled={busy}>
            Propose purchase from quotation
          </button>
        </form>
      )}
    </li>
  );
}
