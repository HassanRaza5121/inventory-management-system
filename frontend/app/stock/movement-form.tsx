"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  type ItemSettings,
  type Movement,
  type PostingKind,
  type ReturnDraft,
  buttonStyle,
  inputStyle,
  kinds,
  panelStyle,
  secondaryStyle,
  text,
  write,
} from "./stock-client";

export function MovementForm({
  allowed,
  returning,
  onPosted,
}: {
  allowed: PostingKind[];
  returning?: ReturnDraft;
  onPosted: (movement: Movement) => void;
}) {
  const [kind, setKind] = useState<PostingKind>(
    returning ? "RETURN" : allowed[0],
  );
  const [itemCode, setItemCode] = useState(returning?.itemCode ?? "");
  const [settings, setSettings] = useState<ItemSettings>();
  const [hint, setHint] = useState("");
  const [lotCode, setLotCode] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submission = useRef<{ digest: string; key: string } | undefined>(
    undefined,
  );
  const from = [
    "ISSUE",
    "TRANSFER",
    "SUPPLIER_RETURN",
    "ADJUSTMENT_OUT",
  ].includes(kind);
  const to = [
    "OPENING",
    "RECEIPT",
    "RETURN",
    "TRANSFER",
    "ADJUSTMENT_IN",
  ].includes(kind);
  const acceptsExpiry = ["OPENING", "RECEIPT", "ADJUSTMENT_IN"].includes(kind);
  const requiresReason = [
    "SUPPLIER_RETURN",
    "ADJUSTMENT_IN",
    "ADJUSTMENT_OUT",
  ].includes(kind);

  async function showUnits() {
    setHint("");
    try {
      const response = await fetch(
        `/api/stock/items/${encodeURIComponent(itemCode.trim())}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error();
      setSettings((await response.json()) as ItemSettings);
    } catch {
      setHint("Could not load units. Enter a valid consumable item code.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      kind,
      itemCode: text(form, "itemCode"),
      quantity: text(form, "quantity"),
      unit: text(form, "unit"),
      lotCode: text(form, "lotCode") || undefined,
      expiresOn: text(form, "expiresOn") || undefined,
      reference: text(form, "reference"),
      reason: text(form, "reason") || undefined,
      fromCode: from ? text(form, "fromCode") : undefined,
      toCode: to ? text(form, "toCode") : undefined,
      relatedIssueId:
        kind === "RETURN" ? text(form, "relatedIssueId") : undefined,
    };

    setBusy(true);
    setError("");
    try {
      const digest = JSON.stringify(payload);
      if (submission.current?.digest !== digest)
        submission.current = { digest, key: crypto.randomUUID() };
      const response = await write("/api/stock/movements", "POST", {
        ...payload,
        requestKey: submission.current.key,
      });
      if (response.status === 409) {
        const problem = await response.json().catch(() => null);
        setError(
          typeof problem?.code === "string" &&
            typeof problem.message === "string"
            ? problem.message
            : "This movement conflicts with the current stock or linked records. Check the available quantity, location and issue before retrying.",
        );
      } else if (response.status === 401 || response.status === 403) {
        setError(
          "Your account could not post this movement. Check your sign-in and stock permissions.",
        );
      } else if (!response.ok) {
        const problem = await response.json().catch(() => null);
        const messages = Array.isArray(problem?.message)
          ? problem.message.filter(
              (message: unknown): message is string =>
                typeof message === "string",
            )
          : [];
        setError(
          messages[0] ??
            "Could not post the movement. Check the item, unit, quantity and reference.",
        );
      } else {
        onPosted((await response.json()) as Movement);
      }
    } catch {
      setError(
        "The request did not return a result. Retry with the same details to retrieve the original posting.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`space-y-4 ${panelStyle}`} onSubmit={submit}>
      <h2 className="text-lg font-semibold">Post a stock movement</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="movement-kind" className="text-sm">
            Movement type
          </label>
          <select
            id="movement-kind"
            value={kind}
            className={inputStyle}
            disabled={busy}
            onChange={(event) => {
              setKind(event.target.value as PostingKind);
              setExpiresOn("");
              setError("");
            }}
          >
            {allowed.map((option) => (
              <option key={option} value={option}>
                {kinds[option]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="stock-item-code" className="text-sm">
            Item code
          </label>
          <div className="flex items-end gap-2">
            <input
              id="stock-item-code"
              name="itemCode"
              className={inputStyle}
              value={itemCode}
              maxLength={32}
              onChange={(event) => {
                setItemCode(event.target.value);
                setSettings(undefined);
                setHint("");
              }}
              required
            />
            <button
              type="button"
              className={secondaryStyle}
              disabled={busy || !itemCode.trim()}
              onClick={() => void showUnits()}
            >
              Show units
            </button>
          </div>
        </div>
        {hint && (
          <p role="status" className="text-sm sm:col-span-2">
            {hint}
          </p>
        )}
        {settings && settings.itemCode === itemCode.trim().toUpperCase() && (
          <p role="status" className="text-sm sm:col-span-2">
            Base unit {settings.baseUnit}. Up to {settings.scale} decimal places
            in the base unit.
            {settings.conversions
              .filter((conversion) => conversion.active)
              .map(
                (conversion) =>
                  ` 1 ${conversion.unit} = ${conversion.factor} ${settings.baseUnit}.`,
              )
              .join("")}
          </p>
        )}
        {from && (
          <label className="text-sm">
            Source location code
            <input
              name="fromCode"
              className={inputStyle}
              maxLength={32}
              required
            />
          </label>
        )}
        {to && (
          <label className="text-sm">
            Destination location code
            <input
              name="toCode"
              className={inputStyle}
              maxLength={32}
              defaultValue={kind === "RETURN" ? returning?.locationCode : ""}
              required
            />
          </label>
        )}
        {kind === "RETURN" && (
          <label className="text-sm sm:col-span-2">
            Original issue ID
            <input
              name="relatedIssueId"
              className={inputStyle}
              maxLength={36}
              defaultValue={returning?.relatedIssueId}
              required
            />
          </label>
        )}
        <label className="text-sm">
          Quantity
          <input
            name="quantity"
            className={inputStyle}
            inputMode="decimal"
            maxLength={19}
            required
          />
        </label>
        <label className="text-sm">
          Unit
          <input
            name="unit"
            className={inputStyle}
            defaultValue={returning?.unit}
            maxLength={24}
            required
          />
        </label>
        {kind === "RETURN" ? (
          <p className="text-sm text-stone-600 sm:col-span-2">
            A return uses the lot from the original issue.
          </p>
        ) : (
          <label className="text-sm">
            Lot code (optional)
            <input
              name="lotCode"
              className={inputStyle}
              maxLength={32}
              value={lotCode}
              onChange={(event) => {
                setLotCode(event.target.value);
                if (!event.target.value.trim()) setExpiresOn("");
              }}
            />
            <span className="text-xs text-stone-600">
              Enter the code for tracked stock. Leave blank for untracked stock.
            </span>
          </label>
        )}
        {acceptsExpiry && (
          <label className="text-sm">
            Expiry date (optional)
            <input
              name="expiresOn"
              type="date"
              className={inputStyle}
              disabled={!lotCode.trim()}
              value={expiresOn}
              onChange={(event) => setExpiresOn(event.target.value)}
              min="2000-01-01"
              max="2099-12-31"
            />
            {!lotCode.trim() && (
              <span className="text-xs text-stone-600">
                Enter a lot code to add an expiry date.
              </span>
            )}
          </label>
        )}
        <label className="text-sm sm:col-span-2">
          Reference
          <input
            name="reference"
            className={inputStyle}
            maxLength={100}
            required
          />
        </label>
        <label className="text-sm sm:col-span-2">
          {requiresReason ? "Reason" : "Reason (optional)"}
          <textarea
            name="reason"
            className={inputStyle}
            maxLength={300}
            rows={2}
            required={requiresReason}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-900">
          {error}
        </p>
      )}
      <button className={buttonStyle} disabled={busy}>
        Post movement
      </button>
    </form>
  );
}
