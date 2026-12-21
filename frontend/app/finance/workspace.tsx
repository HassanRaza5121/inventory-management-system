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

const base = "/api/purchasing/finance";

function useFinance<T>(url: string) {
  const [revision, setRevision] = useState(0);
  const [record, setRecord] = useState<T>();
  const [readError, setReadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    error: boolean;
    message: string;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to read finance records");
        const result = (await response.json()) as T;
        if (!controller.signal.aborted) {
          setRecord(result);
          setReadError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRecord(undefined);
          setReadError(
            "The finance records could not be loaded. Check your access and filters.",
          );
        }
      });
    return () => controller.abort();
  }, [url, revision]);

  async function save(path: string, data: object, message: string) {
    setBusy(true);
    setFeedback(undefined);
    try {
      const response = await post(path, data);
      if (!response.ok) {
        setFeedback({
          error: true,
          message:
            response.status === 409
              ? "The budget, order or permitted credit amount changed. Check the current balances and status."
              : "The action could not be saved. Check the fields and your access.",
        });
        return false;
      }
      setFeedback({ error: false, message });
      setRevision((current) => current + 1);
      return true;
    } catch {
      setFeedback({
        error: true,
        message:
          "The result is unavailable. Reload the record before retrying.",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { record, readError, busy, feedback, save };
}

function Feedback({
  readError,
  feedback,
}: {
  readError: string;
  feedback?: { error: boolean; message: string };
}) {
  return (
    <>
      {readError && (
        <p role="alert" className="text-sm text-red-900">
          {readError}
        </p>
      )}
      {feedback && (
        <p
          role={feedback.error ? "alert" : "status"}
          className={
            feedback.error ? "text-sm text-red-900" : "text-sm text-emerald-900"
          }
        >
          {feedback.message}
        </p>
      )}
    </>
  );
}

interface BudgetReport {
  year: number;
  policy: {
    version: number;
    secondApprovalFrom: string;
    financeSignoffRequired: boolean;
  };
  canConfigure: boolean;
  items: {
    departmentCode: string;
    department: { name: string };
    allocation: string;
    committed: string;
    actual: string;
    available: string;
  }[];
  nextCursor: string | null;
}

export function Budgets() {
  const [scope, setScope] = useState({
    year: "",
    departmentCode: "",
    after: "",
  });
  const params = new URLSearchParams(
    Object.entries(scope).filter(([, value]) => value),
  );
  const result = useFinance<BudgetReport>(`${base}/budgets?${params}`);
  const { record, readError, busy, save } = result;

  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setScope({
      year: value(data, "year"),
      departmentCode: value(data, "departmentCode"),
      after: "",
    });
  }

  return (
    <>
      <Feedback {...result} />
      <section className={`${panelClass} space-y-3`}>
        <h2 className="text-lg font-semibold">Department balances in PKR</h2>
        <form className="flex flex-wrap items-end gap-2" onSubmit={filter}>
          <label className="text-sm">
            Year, optional
            <input
              className={inputClass}
              name="year"
              type="number"
              min={2000}
              max={2100}
            />
          </label>
          <label className="text-sm">
            Department code, optional
            <input
              className={inputClass}
              name="departmentCode"
              maxLength={32}
            />
          </label>
          <button className={secondaryClass}>Apply filters</button>
        </form>
        {!record && !readError && (
          <p role="status" className="text-sm">
            Loading budgets…
          </p>
        )}
        {record && (
          <>
            <p className="text-sm">
              Calendar year {record.year} · Asia/Karachi
            </p>
            {record.items.length === 0 ? (
              <p className="text-sm">No department budgets in this scope.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>Allocation</th>
                      <th>Committed</th>
                      <th>Actual</th>
                      <th>Available</th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.items.map((row) => (
                      <tr
                        className="border-t border-stone-200"
                        key={row.departmentCode}
                      >
                        <th scope="row" className="py-2 font-medium">
                          {row.departmentCode} · {row.department.name}
                        </th>
                        <td>{row.allocation}</td>
                        <td>{row.committed}</td>
                        <td>{row.actual}</td>
                        <td>{row.available}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {scope.after && (
              <button
                className={secondaryClass}
                onClick={() => setScope({ ...scope, after: "" })}
              >
                First page
              </button>
            )}
            {record.nextCursor && (
              <button
                className={secondaryClass}
                onClick={() =>
                  setScope({ ...scope, after: record.nextCursor ?? "" })
                }
              >
                Next page
              </button>
            )}
          </>
        )}
      </section>
      {record?.canConfigure && (
        <>
          <form
            className={`${panelClass} space-y-3`}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void save(
                `${base}/budgets`,
                {
                  departmentCode: value(data, "departmentCode"),
                  year: Number(value(data, "year")),
                  allocation: value(data, "allocation"),
                },
                "Department budget saved.",
              );
            }}
          >
            <h2 className="text-lg font-semibold">Set a department budget</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">
                Budget department code
                <input
                  className={inputClass}
                  name="departmentCode"
                  maxLength={32}
                  required
                />
              </label>
              <label className="text-sm">
                Budget year
                <input
                  className={inputClass}
                  name="year"
                  type="number"
                  min={2000}
                  max={2100}
                  defaultValue={record.year}
                  required
                />
              </label>
              <label className="text-sm">
                Allocation in PKR
                <input
                  className={inputClass}
                  name="allocation"
                  inputMode="decimal"
                  required
                />
              </label>
            </div>
            <button className={buttonClass} disabled={busy}>
              Save department budget
            </button>
          </form>
          <form
            className={`${panelClass} space-y-3`}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void save(
                `${base}/policy`,
                {
                  secondApprovalFrom: value(data, "threshold"),
                  financeSignoffRequired: data.has("financeSignoffRequired"),
                },
                "Approval policy published.",
              );
            }}
          >
            <h2 className="text-lg font-semibold">Purchase approval policy</h2>
            <p className="text-sm">
              Current version {record.policy.version} · Two Executive approvals
              from PKR {record.policy.secondApprovalFrom}
            </p>
            <label className="block text-sm">
              New threshold in PKR
              <input
                className={inputClass}
                name="threshold"
                inputMode="decimal"
                required
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="financeSignoffRequired"
                defaultChecked={record.policy.financeSignoffRequired}
              />
              Require an independent Finance sign-off before Executive approval
            </label>
            <button className={buttonClass} disabled={busy}>
              Publish approval policy
            </button>
          </form>
        </>
      )}
    </>
  );
}

interface CreditView {
  currency: string;
  amountReceivedPkr: string;
  canPropose: boolean;
  items: {
    id: string;
    reference: string;
    state: string;
    amount: string;
    reportingPkr: string;
    reason: string;
    reviewNote: string | null;
    createdAt: string;
    canDecide: boolean;
  }[];
}

export function SupplierCredits({ orderId }: { orderId: string }) {
  const path = `${base}/orders/${encodeURIComponent(orderId)}/credits`;
  const result = useFinance<CreditView>(path);
  const { record, readError, busy, save } = result;

  async function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (
      await save(
        path,
        {
          reference: value(data, "reference"),
          amount: value(data, "amount"),
          reason: value(data, "reason"),
        },
        "Supplier credit submitted.",
      )
    )
      form.reset();
  }

  return (
    <>
      <Feedback {...result} />
      {!record && !readError && (
        <p role="status" className="text-sm">
          Loading credits…
        </p>
      )}
      {record && (
        <section className={`${panelClass} space-y-3`}>
          <h2 className="text-lg font-semibold">
            Credits against received goods
          </h2>
          <p className="text-sm">
            Received value after approved credits · PKR{" "}
            {record.amountReceivedPkr}
          </p>
          {record.items.length === 0 && (
            <p className="text-sm">No supplier credits recorded.</p>
          )}
          <ul className="space-y-3">
            {record.items.map((credit) => (
              <li
                className="space-y-2 rounded-md border border-stone-200 p-4"
                key={credit.id}
              >
                <h3 className="font-semibold">
                  {credit.reference} · {record.currency} {credit.amount}
                </h3>
                <p className="text-sm">
                  {credit.state.toLowerCase()} · PKR {credit.reportingPkr} ·{" "}
                  {dateText(credit.createdAt)}
                </p>
                <p className="break-words text-sm">{credit.reason}</p>
                {credit.reviewNote && (
                  <p className="break-words text-sm">{credit.reviewNote}</p>
                )}
                {credit.canDecide && (
                  <form
                    className="space-y-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const data = new FormData(event.currentTarget);
                      void save(
                        `${path}/${credit.id}/decision`,
                        {
                          decision: value(data, "decision"),
                          reason: value(data, "reason"),
                        },
                        "Supplier credit decision saved.",
                      );
                    }}
                  >
                    <label className="block text-sm">
                      Credit decision
                      <select name="decision" className={inputClass}>
                        <option value="approve">Approve</option>
                        <option value="reject">Reject</option>
                      </select>
                    </label>
                    <label className="block text-sm">
                      Review notes
                      <input
                        name="reason"
                        className={inputClass}
                        maxLength={300}
                        required
                      />
                    </label>
                    <button className={buttonClass} disabled={busy}>
                      Record credit decision
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {record?.canPropose && (
        <form
          className={`${panelClass} space-y-3`}
          onSubmit={(event) => void propose(event)}
        >
          <h2 className="text-lg font-semibold">Propose a supplier credit</h2>
          <label className="block text-sm">
            Supplier credit reference
            <input
              name="reference"
              className={inputClass}
              maxLength={100}
              required
            />
          </label>
          <label className="block text-sm">
            Credit in {record.currency}
            <input
              name="amount"
              inputMode="decimal"
              className={inputClass}
              required
            />
          </label>
          <label className="block text-sm">
            Reason and supporting reference
            <textarea
              name="reason"
              className={inputClass}
              maxLength={300}
              required
            />
          </label>
          <button className={buttonClass} disabled={busy}>
            Submit credit
          </button>
        </form>
      )}
    </>
  );
}
