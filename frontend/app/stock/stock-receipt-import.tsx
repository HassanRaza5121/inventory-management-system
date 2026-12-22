"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { WorkspaceStatus } from "../workspace-status";
import { buttonStyle, panelStyle, secondaryStyle } from "./stock-client";

const endpoint = "/api/stock/receipts/import";

type Issue = { row?: number; column?: string; message: string };
type ReceiptReview = {
  id: string;
  lines: {
    row: number;
    input: {
      itemCode: string;
      toCode: string;
      quantity: string;
      unit: string;
      reference: string;
      lotCode?: string;
      reason?: string;
    };
    baseQuantity: string;
    baseUnit: string;
    effectiveExpiry: string | null;
  }[];
};
type Posted = { id: string; movementIds: string[]; replayed: boolean };
type Preview = ReceiptReview | { issues: Issue[] } | { posted: Posted };

export function StockReceiptImport({
  onPosted,
  onHistory,
}: {
  onPosted: () => void;
  onHistory: () => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File>();
  const [review, setReview] = useState<ReceiptReview>();
  const [posted, setPosted] = useState<Posted>();
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"review" | "post">();

  function clearReview() {
    setIssues([]);
    setError("");
    setReview(undefined);
    setPosted(undefined);
  }

  function showPosted(result: Posted) {
    setReview(undefined);
    setPosted(result);
    onPosted();
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || pending) return;
    clearReview();
    if (!/\.xlsx$/i.test(file.name) || file.size > 512 * 1024) {
      setError("Choose an Excel .xlsx file under 512 KB.");
      return;
    }
    setPending("review");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch(`${endpoint}/preview`, {
        method: "POST",
        body,
      });
      if (!response.ok) {
        setError(
          response.status === 403 || response.status === 401
            ? "Sign in as Stores to review a delivery."
            : "Could not review the file. Check the file type and size, then try again.",
        );
        return;
      }
      const result = (await response.json()) as Preview;
      if ("issues" in result) setIssues(result.issues);
      else if ("posted" in result) showPosted(result.posted);
      else setReview(result);
    } catch {
      setError("The connection dropped. Try reviewing the file again.");
    } finally {
      setPending(undefined);
    }
  }

  async function post() {
    if (!review || pending) return;
    setPending("post");
    setError("");
    try {
      const response = await fetch(`${endpoint}/${review.id}/commit`, {
        method: "POST",
      });
      if (response.ok) {
        showPosted((await response.json()) as Posted);
        return;
      }
      if (response.status === 409 || response.status === 404) {
        setReview(undefined);
        setError(
          "This review is no longer current. Review the file again before posting.",
        );
      } else if (response.status === 401 || response.status === 403) {
        setError("Sign in as Stores to post a delivery.");
      } else {
        setError(
          "Could not confirm the posting. Retry to check the batch safely.",
        );
      }
    } catch {
      setError(
        "Could not confirm the posting. Retry to check the batch safely.",
      );
    } finally {
      setPending(undefined);
    }
  }

  return (
    <div className="space-y-4">
      <section className={panelStyle} aria-labelledby="receipt-upload-heading">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="receipt-upload-heading" className="text-lg font-semibold">
              Upload stock receipts
            </h2>
            <p className="mt-1 text-sm text-stone-700">
              Receive existing stock items into one or more storage locations.
            </p>
          </div>
          <a className={secondaryStyle} href={`${endpoint}/template`} download>
            Download Excel template
          </a>
        </div>
        <form
          ref={form}
          onSubmit={preview}
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <div className="min-w-0">
            <label
              htmlFor="stock-receipt-file"
              className="block text-sm font-medium"
            >
              Delivery spreadsheet
            </label>
            <p
              id="stock-receipt-file-help"
              className="mt-1 text-sm text-stone-600"
            >
              One .xlsx sheet, up to 100 lines and 512 KB. Paste values into the
              template.
            </p>
            <input
              id="stock-receipt-file"
              className="mt-2 max-w-full rounded-md border border-stone-300 p-2 text-sm"
              aria-describedby="stock-receipt-file-help"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={Boolean(pending)}
              onChange={(event) => {
                clearReview();
                setFile(event.currentTarget.files?.[0]);
              }}
            />
          </div>
          <button
            className={secondaryStyle}
            disabled={!file || Boolean(pending)}
          >
            {pending === "review" ? "Reviewing…" : "Review spreadsheet"}
          </button>
        </form>
        {error && (
          <p
            className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-900"
            role="alert"
          >
            {error}
          </p>
        )}
      </section>
      {issues.length > 0 && (
        <section
          className={panelStyle}
          aria-labelledby="receipt-issues-heading"
        >
          <div role="alert">
            <h2 id="receipt-issues-heading" className="font-semibold">
              Fix the spreadsheet before posting
            </h2>
          </div>
          <ul className="mt-3 list-disc space-y-2 ps-5 text-sm">
            {issues.map(({ row, column, message }, index) => (
              <li key={index}>
                {row && (
                  <strong>
                    Row {row}
                    {column && ` · ${column}`}.{" "}
                  </strong>
                )}
                {message}
              </li>
            ))}
          </ul>
        </section>
      )}
      {review && (
        <section
          className={panelStyle}
          aria-labelledby="receipt-review-heading"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="receipt-review-heading" className="text-lg font-semibold">
                Review delivery
              </h2>
              <p className="mt-1 text-sm text-stone-700">
                Confirm the quantities and destinations. Posting updates stock
                and records every receipt.
              </p>
            </div>
            <WorkspaceStatus tone="success">
              {review.lines.length} ready to post
            </WorkspaceStatus>
          </div>
          <div
            className="my-4 overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"
            role="region"
            aria-label="Receipt lines to post"
            tabIndex={0}
          >
            <table className="w-full min-w-[38rem] text-left text-sm">
              <caption className="sr-only">Receipt lines to post</caption>
              <thead className="bg-stone-100">
                <tr>
                  {[
                    "Row",
                    "Item",
                    "Location",
                    "Quantity",
                    "Delivery reference",
                    "Lot and expiry",
                  ].map((label) => (
                    <th key={label} scope="col" className="p-2 font-semibold">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {review.lines.map(
                  ({ row, input, baseQuantity, baseUnit, effectiveExpiry }) => (
                    <tr
                      key={row}
                      className="border-b border-stone-200 align-top"
                    >
                      <td className="p-2 tabular-nums">{row}</td>
                      <th scope="row" className="p-2 font-semibold">
                        {input.itemCode}
                      </th>
                      <td className="p-2">{input.toCode}</td>
                      <td className="whitespace-nowrap p-2 tabular-nums">
                        {input.quantity} {input.unit}
                        {input.unit !== baseUnit && (
                          <span className="block text-stone-600">
                            {baseQuantity} {baseUnit} added
                          </span>
                        )}
                      </td>
                      <td className="max-w-60 break-words p-2">
                        {input.reference}
                        {input.reason && (
                          <span className="block text-stone-600">
                            {input.reason}
                          </span>
                        )}
                      </td>
                      <td className="p-2">
                        {input.lotCode ?? "—"}
                        {effectiveExpiry && (
                          <span className="block text-stone-600">
                            {effectiveExpiry}
                          </span>
                        )}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className={buttonStyle}
            disabled={Boolean(pending)}
            onClick={post}
          >
            {pending === "post"
              ? "Posting…"
              : `Post ${review.lines.length} receipt ${review.lines.length === 1 ? "line" : "lines"}`}
          </button>
        </section>
      )}
      {posted && (
        <section
          className={panelStyle}
          aria-labelledby="receipt-posted-heading"
        >
          <div role="status">
            <h2 id="receipt-posted-heading" className="text-lg font-semibold">
              {posted.replayed
                ? "This delivery was already posted"
                : "Stock receipts posted"}
            </h2>
            <p className="mt-1 text-sm text-stone-700">
              {posted.movementIds.length} receipt{" "}
              {posted.movementIds.length === 1 ? "line" : "lines"} recorded in
              the stock ledger.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button className={buttonStyle} type="button" onClick={onHistory}>
              View movement history
            </button>
            <button
              className={secondaryStyle}
              type="button"
              onClick={() => {
                clearReview();
                setFile(undefined);
                form.current?.reset();
                form.current?.querySelector("input")?.focus();
              }}
            >
              Upload another delivery
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
