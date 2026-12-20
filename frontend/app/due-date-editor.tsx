"use client";

import { useState, type FormEvent } from "react";
import { inputClass, post, secondaryClass, value } from "./assets/asset-client";

export function DueDateEditor({
  label,
  endpoint,
  dueOn,
  onSaved,
}: {
  label: string;
  endpoint: string;
  dueOn: string | null;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const date = value(new FormData(event.currentTarget), "dueOn");
    setBusy(true);
    setError("");
    try {
      const response = await post(endpoint, { dueOn: date || null });
      if (!response.ok) throw new Error();
      onSaved();
    } catch {
      setError(
        "The date could not be saved. Check the date and whether the record is still open.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={save}>
      <label className="text-sm">
        {label}
        <input
          type="date"
          name="dueOn"
          className={inputClass}
          defaultValue={dueOn?.slice(0, 10)}
        />
      </label>
      <button className={secondaryClass} disabled={busy}>
        Save date
      </button>
      {error && (
        <p role="alert" className="w-full text-sm text-red-900">
          {error}
        </p>
      )}
    </form>
  );
}
