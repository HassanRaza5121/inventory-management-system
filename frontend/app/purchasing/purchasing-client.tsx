"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { buttonStyle, inputStyle } from "../stock/stock-client";

export interface Session {
  id: string;
  employeeRef: string | null;
  roles: string[];
}
export interface RequestRow {
  id: string;
  employeeRef: string;
  requesterId: string;
  department: string;
  itemCode: string;
  kind: "ASSET" | "CONSUMABLE";
  locationCode: string;
  quantity: string;
  minimumQuotes: number;
  fulfilled: string;
  purpose: string;
  needBy: string;
  equipmentRequestId: string | null;
  equipmentRequest: { onboarding: boolean; decision: EquipmentDecision } | null;
}
export type EquipmentDecision =
  "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export const requestStages = {
  PENDING: "Awaiting department approval",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  PARTIALLY_FULFILLED: "Partially fulfilled",
  AWAITING_ACKNOWLEDGMENT: "Awaiting asset acknowledgment",
  FULFILLED: "Fulfilled",
} as const;

export const queueRefreshMilliseconds = 5_000;

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export function useRead<T>(
  path: string | undefined,
  revision: number,
  refreshEvery?: number,
) {
  const [state, setState] = useState<{
    path: string;
    revision: number;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh(background = false) {
      if (
        !path ||
        pending ||
        (background && document.visibilityState !== "visible")
      )
        return;
      pending = true;
      let status: number | undefined;
      try {
        const response = await fetch(path, {
          cache: "no-store",
          signal: controller.signal,
        });
        status = response.status;
        if (!response.ok) throw new Error();
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) setState({ path, revision, data });
      } catch {
        if (!controller.signal.aborted) {
          setState((previous) => {
            if (
              background &&
              status !== 401 &&
              status !== 403 &&
              previous?.path === path &&
              previous.revision === revision &&
              previous.data
            )
              return previous;
            return {
              path,
              revision,
              error:
                "Could not load these records. Check your sign-in and access.",
            };
          });
        }
      } finally {
        pending = false;
      }
    }
    void refresh();
    if (!refreshEvery) return () => controller.abort();
    function updateVisible() {
      void refresh(true);
    }
    const interval = window.setInterval(updateVisible, refreshEvery);
    window.addEventListener("focus", updateVisible);
    document.addEventListener("visibilitychange", updateVisible);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", updateVisible);
      document.removeEventListener("visibilitychange", updateVisible);
    };
  }, [path, revision, refreshEvery]);
  return state?.path === path && state?.revision === revision
    ? state
    : undefined;
}

export function Field({
  name,
  label,
  type = "text",
  optional = false,
  initial,
  length = 100,
}: {
  name: string;
  label: string;
  type?: string;
  optional?: boolean;
  initial?: string;
  length?: number;
}) {
  return (
    <label className="block text-sm">
      {label}
      <input
        name={name}
        className={inputStyle}
        type={type}
        required={!optional}
        maxLength={length}
        defaultValue={initial}
        inputMode={
          name === "quantity" ||
          name === "unitPrice" ||
          name === "accepted" ||
          name === "rejected"
            ? "decimal"
            : undefined
        }
      />
    </label>
  );
}

export function RequestItem({
  initial = "",
  name = "itemCode",
}: {
  initial?: string;
  name?: string;
}) {
  const listId = useId();
  const [item, setItem] = useState(initial);
  const choices = useRead<{ code: string; name: string; baseUnit: string }[]>(
    `/api/purchasing/request-items?search=${encodeURIComponent(item)}`,
    0,
  );
  return (
    <label className="block text-sm">
      Item code
      <input
        name={name}
        className={inputStyle}
        list={listId}
        maxLength={32}
        value={item}
        onChange={(event) => setItem(event.target.value)}
        autoComplete="off"
        required
      />
      <datalist id={listId}>
        {choices?.data?.map((choice) => (
          <option
            key={choice.code}
            value={choice.code}
            label={`${choice.name} · ${choice.baseUnit}`}
          />
        ))}
      </datalist>
    </label>
  );
}

function record(form: FormData) {
  return Object.fromEntries(
    [...form]
      .filter(([, value]) => typeof value === "string" && value.trim())
      .map(([key, value]) => [key, String(value).trim()]),
  );
}

export function Action({
  path,
  label,
  keyed = false,
  shape,
  changed,
  children,
}: {
  path: string;
  label: string;
  keyed?: boolean;
  shape?: (data: Record<string, string>) => Record<string, unknown>;
  changed: (data: unknown) => void;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const draft = useRef<{ payload: string; key: string } | undefined>(undefined);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const data = record(new FormData(event.currentTarget));
    const payload = shape ? shape(data) : data;
    const encoded = JSON.stringify(payload);
    try {
      if (keyed && draft.current?.payload !== encoded)
        draft.current = { payload: encoded, key: crypto.randomUUID() };
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          keyed ? { ...payload, requestKey: draft.current?.key } : payload,
        ),
      });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        setError(
          typeof problem?.code === "string" &&
            typeof problem.message === "string"
            ? problem.message
            : response.status === 409
              ? "The stock, remaining quantity or workflow state changed. Refresh and review before retrying."
              : response.status === 403
                ? "Your role or involvement in this purchase prevents this action."
                : "The action could not be recorded. Check the fields and your access.",
        );
        return;
      }
      changed(await response.json());
    } catch {
      setError(
        "The request did not return a result. Reload the record or retry with the same details.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={send}
      className="space-y-2 rounded-md border border-stone-200 p-3"
    >
      {children}
      {error && (
        <p role="alert" className="text-sm text-red-900">
          {error}
        </p>
      )}
      <button type="submit" className={buttonStyle} disabled={busy}>
        {label}
      </button>
    </form>
  );
}
