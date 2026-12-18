"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  Asset,
  Handover,
  buttonClass,
  conditions,
  inputClass,
  panelClass,
  post,
  secondaryClass,
  value,
} from "./asset-client";
import { Lookup } from "./lookup";

function ConditionField({ initial = "GOOD" }: { initial?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm">
        Condition
      </label>
      <select
        id={id}
        name="condition"
        className={inputClass}
        defaultValue={initial}
        required
      >
        {conditions.map((condition) => (
          <option key={condition} value={condition}>
            {condition.toLowerCase()}
          </option>
        ))}
      </select>
    </div>
  );
}

export function RegisterForm({
  onSave,
  onClose,
}: {
  onSave: (asset: Asset) => void;
  onClose: () => void;
}) {
  const formElement = useRef<HTMLFormElement>(null);
  useEffect(() => {
    formElement.current?.focus();
  }, []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const draft = useRef<{ encoded: string; key: string } | undefined>(undefined);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      itemCode: value(form, "itemCode"),
      locationCode: value(form, "locationCode"),
      condition: value(form, "condition"),
      serial: value(form, "serial") || undefined,
      legacyIdentifier: value(form, "legacyIdentifier") || undefined,
    };
    setBusy(true);
    setMessage("");
    try {
      const encoded = JSON.stringify(payload);
      if (!draft.current || draft.current.encoded !== encoded)
        draft.current = { encoded, key: crypto.randomUUID() };
      const result = await post("/api/assets", {
        ...payload,
        requestKey: draft.current.key,
      });
      if (result.status === 409) {
        setMessage(
          "Check the active item and storage codes. If the serial or legacy ID already exists, find that asset before registering again.",
        );
      } else if (!result.ok) {
        setMessage(
          "The asset could not be registered. Check the fields or your access.",
        );
      } else {
        onSave((await result.json()) as Asset);
      }
    } catch {
      setMessage(
        "Registration did not return a result. Retry with the same details to look up the original record.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      ref={formElement}
      tabIndex={-1}
      aria-labelledby="register-asset-heading"
      onSubmit={submit}
      className={`space-y-4 ${panelClass}`}
    >
      <h2 id="register-asset-heading" className="text-lg font-semibold">
        Register an asset
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Lookup label="Item code" name="itemCode" source="item-options" />
        <Lookup
          label="Storage location code"
          name="locationCode"
          source="location-options"
        />
        <label className="text-sm">
          Serial number <span className="text-stone-600">(optional)</span>
          <input className={inputClass} name="serial" maxLength={100} />
        </label>
        <label className="text-sm">
          Legacy ID <span className="text-stone-600">(optional)</span>
          <input
            className={inputClass}
            name="legacyIdentifier"
            maxLength={100}
          />
        </label>
        <ConditionField />
      </div>
      {message && (
        <p role="alert" className="text-sm text-red-900">
          {message}
        </p>
      )}
      <div className="flex gap-3">
        <button className={buttonClass} disabled={busy}>
          Register asset
        </button>
        <button
          type="button"
          className={secondaryClass}
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function CustodyForm({
  asset,
  current,
  onSave,
}: {
  asset: Asset;
  current?: Handover;
  onSave: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const locationCode = value(form, "locationCode");
    const condition = value(form, "condition");
    setBusy(true);
    setMessage("");
    try {
      const result = current
        ? await post(`/api/assets/handovers/${current.id}/return`, {
            locationCode,
            condition,
          })
        : await post(`/api/assets/${asset.id}/issue`, {
            locationCode,
            employeeRef: value(form, "employeeRef"),
            expectedVersion: asset.version,
          });
      if (result.status === 409) {
        setMessage(
          "This asset or a selected record changed or is unavailable. Refresh the asset and check the selected codes.",
        );
      } else if (!result.ok) {
        setMessage(
          "The custody action could not be recorded. Check your access and the fields.",
        );
      } else {
        onSave(
          current
            ? condition === "DAMAGED"
              ? "Return recorded. The asset is pending inspection."
              : "Return recorded. The asset is in stock."
            : "Asset issued. The employee can now acknowledge the handover.",
        );
      }
    } catch {
      setMessage(
        "The request did not return a result. Refresh the asset before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="space-y-3 rounded-md border border-stone-200 p-4"
    >
      <h3 className="font-semibold">
        {current ? "Accept physical return" : "Issue to an employee"}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {current ? (
          <ConditionField initial={asset.condition} />
        ) : (
          <Lookup
            label="Employee reference"
            name="employeeRef"
            source="recipients"
          />
        )}
        <Lookup
          label={current ? "Return location code" : "Handover location code"}
          name="locationCode"
          source="location-options"
          initial={asset.physicalLocationCode}
        />
      </div>
      {message && (
        <p role="alert" className="text-sm text-red-900">
          {message}
        </p>
      )}
      <button className={buttonClass} disabled={busy}>
        {current ? "Accept return" : "Issue asset"}
      </button>
    </form>
  );
}

export function ResponseForm({
  record,
  onSave,
}: {
  record: Handover;
  onSave: (message: string) => void;
}) {
  const [dispute, setDispute] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const result = await post(
        `/api/assets/handovers/${record.id}/response`,
        dispute
          ? { response: "DISPUTED", reason: value(form, "reason") }
          : { response: "ACKNOWLEDGED" },
      );
      if (!result.ok) {
        setMessage(
          "The response could not be recorded. Reload your handovers and check its status.",
        );
      } else {
        onSave(
          dispute
            ? "Dispute recorded for Stores to review."
            : "Handover acknowledged.",
        );
      }
    } catch {
      setMessage(
        "The request did not return a result. Reload your handovers before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      {dispute && (
        <label className="block text-sm">
          Dispute reason
          <textarea
            className={inputClass}
            name="reason"
            maxLength={500}
            rows={3}
            required
          />
        </label>
      )}
      {message && (
        <p role="alert" className="text-sm text-red-900">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} disabled={busy}>
          {dispute ? "Submit dispute" : "Acknowledge handover"}
        </button>
        <button
          type="button"
          className={secondaryClass}
          disabled={busy}
          onClick={() => setDispute(!dispute)}
        >
          {dispute ? "Cancel dispute" : "Dispute handover"}
        </button>
      </div>
    </form>
  );
}
