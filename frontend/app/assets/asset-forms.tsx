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
            verifiedTag: value(form, "verifiedTag").toUpperCase(),
            verifiedSerial: value(form, "verifiedSerial") || undefined,
            accessories: value(form, "accessories"),
            accessoriesNote: value(form, "accessoriesNote") || undefined,
          })
        : await post(`/api/assets/${asset.id}/issue`, {
            locationCode,
            employeeRef: value(form, "employeeRef"),
            expectedVersion: asset.version,
            returnDueOn: value(form, "returnDueOn") || undefined,
          });
      if (result.status === 409) {
        setMessage(
          "This asset or a selected record changed or is unavailable. Refresh the asset and check the selected codes.",
        );
      } else if (!result.ok) {
        setMessage(
          current
            ? "Check the physical tag and serial against the record. Include notes when accessories are missing."
            : "The custody action could not be recorded. Check your access and the fields.",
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
        {current && (
          <>
            <label className="block text-sm">
              Verified asset tag
              <input
                name="verifiedTag"
                className={inputClass}
                required
                maxLength={96}
              />
            </label>
            {asset.serial && (
              <label className="block text-sm">
                Verified serial number
                <input
                  name="verifiedSerial"
                  className={inputClass}
                  required
                  maxLength={100}
                />
              </label>
            )}
            <label className="block text-sm">
              Accessories
              <select
                name="accessories"
                className={inputClass}
                required
                defaultValue=""
              >
                <option value="" disabled>
                  Select status
                </option>
                <option value="COMPLETE">Complete</option>
                <option value="MISSING">Missing items</option>
                <option value="NOT_APPLICABLE">No accessories issued</option>
              </select>
            </label>
            <label className="block text-sm">
              Return notes (required for missing accessories)
              <input
                name="accessoriesNote"
                className={inputClass}
                maxLength={300}
              />
            </label>
          </>
        )}
        {!current && (
          <label className="block text-sm">
            Expected return date, optional
            <input type="date" name="returnDueOn" className={inputClass} />
          </label>
        )}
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

export function TransferForm({
  asset,
  current,
  onSave,
}: {
  asset: Asset;
  current: Handover;
  onSave: (message: string) => void;
}) {
  const [kind, setKind] = useState("employee");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const response = await post(`/api/assets/${asset.id}/transfer`, {
        assignmentId: current.id,
        expectedVersion: asset.version,
        locationCode: value(form, "locationCode"),
        reason: value(form, "reason"),
        employeeRef: value(form, "employeeRef") || undefined,
        departmentCode: value(form, "departmentCode") || undefined,
        custodyLocationCode: value(form, "custodyLocationCode") || undefined,
        delegateRef: value(form, "delegateRef") || undefined,
      });
      if (!response.ok) {
        setMessage(
          "Transfer could not be recorded. Refresh the asset and check that the new custodian and location are eligible.",
        );
        return;
      }
      onSave("Custody transferred.");
    } catch {
      setMessage(
        "The transfer result is unavailable. Refresh the asset before trying again.",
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
      <h3 className="font-semibold">Transfer custody</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">
          Custodian type
          <select
            className={inputClass}
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="employee">Employee</option>
            <option value="department">Department</option>
            <option value="location">Location</option>
          </select>
        </label>
        {kind === "employee" && (
          <Lookup
            label="New custodian employee reference"
            name="employeeRef"
            source="recipients"
          />
        )}
        {kind === "department" && (
          <label className="text-sm">
            Department code
            <input
              className={inputClass}
              name="departmentCode"
              maxLength={32}
              required
            />
          </label>
        )}
        {kind === "location" && (
          <Lookup
            label="Accountable location code"
            name="custodyLocationCode"
            source="location-options"
          />
        )}
        {kind !== "employee" && (
          <Lookup
            label="Accountable delegate reference"
            name="delegateRef"
            source="recipients"
          />
        )}
        <Lookup
          label="Physical location after transfer"
          name="locationCode"
          source="location-options"
          initial={asset.physicalLocationCode}
        />
      </div>
      <label className="block text-sm">
        Transfer reason
        <input className={inputClass} name="reason" maxLength={300} required />
      </label>
      {message && (
        <p role="alert" className="text-sm text-red-900">
          {message}
        </p>
      )}
      <button className={buttonClass} disabled={busy}>
        Transfer asset
      </button>
    </form>
  );
}

export function EvidenceForm({
  record,
  onSave,
}: {
  record: Handover;
  onSave: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/assets/handovers/${record.id}/evidence`,
        { method: "POST", body },
      );
      if (!response.ok) {
        setMessage(
          "Upload failed. Select a signed PDF up to 2 MiB and check your access.",
        );
        return;
      }
      form.reset();
      onSave("Signed handover PDF attached.");
    } catch {
      setMessage(
        "The upload result is unavailable. Refresh the handover before trying again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-4 space-y-2" onSubmit={submit}>
      <label className="block text-sm">
        Signed handover PDF, up to 2 MiB
        <input
          type="file"
          className={inputClass}
          name="file"
          accept="application/pdf,.pdf"
          required
        />
      </label>
      <button className={secondaryClass} disabled={busy}>
        Attach signed PDF
      </button>
      {message && (
        <p className="text-sm text-red-900" role="alert">
          {message}
        </p>
      )}
    </form>
  );
}
