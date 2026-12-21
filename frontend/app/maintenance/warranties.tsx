"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  buttonClass,
  inputClass,
  panelClass,
  post,
  secondaryClass,
  value,
  type Asset,
  type Page,
} from "../assets/asset-client";

type Warranty = {
  id: string;
  tag: string;
  item: { name: string };
  warrantyExpiresOn: string | null;
  warrantyProvider: string | null;
  warrantyReference: string | null;
};

export function WarrantyEditor({
  record,
  assetId,
  saved,
}: {
  record?: Warranty;
  assetId?: string;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const expiry = value(data, "expiresOn");
    const clear = data.has("clear");
    setMessage("");
    if (!expiry && !clear) {
      setMessage("Enter an expiry date or select Remove warranty.");
      return;
    }
    setBusy(true);
    try {
      let id = assetId ?? record?.id;
      if (!id) {
        const tag = value(data, "tag").toUpperCase();
        const response = await fetch(
          `/api/assets?search=${encodeURIComponent(tag)}`,
          { cache: "no-store" },
        );
        if (!response.ok) throw new Error();
        const assets = (await response.json()) as Page<Asset>;
        id = assets.items.find((asset) => asset.tag === tag)?.id;
        if (!id) throw new Error();
      }
      const response = await post(`/api/maintenance/warranties/${id}`, {
        expiresOn: clear ? null : expiry,
        provider: clear ? undefined : value(data, "provider") || undefined,
        reference: clear ? undefined : value(data, "reference") || undefined,
      });
      if (!response.ok) throw new Error();
      setMessage("Warranty saved.");
      saved();
    } catch {
      setMessage(
        "Could not save the warranty. Check the asset tag, date and access.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="mt-3 space-y-3" onSubmit={save}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!assetId && !record && (
          <label className="text-sm">
            Asset tag
            <input name="tag" className={inputClass} required maxLength={96} />
          </label>
        )}
        <label className="text-sm">
          Warranty expiry
          <input
            name="expiresOn"
            className={inputClass}
            type="date"
            defaultValue={record?.warrantyExpiresOn?.slice(0, 10)}
          />
        </label>
        <label className="text-sm">
          Provider
          <input
            name="provider"
            className={inputClass}
            maxLength={120}
            defaultValue={record?.warrantyProvider ?? undefined}
          />
        </label>
        <label className="text-sm">
          Warranty reference
          <input
            name="reference"
            className={inputClass}
            maxLength={120}
            defaultValue={record?.warrantyReference ?? undefined}
          />
        </label>
      </div>
      {(assetId || record) && (
        <label className="flex items-center gap-2 text-sm">
          <input name="clear" type="checkbox" /> Remove warranty
        </label>
      )}
      <button className={buttonClass} disabled={busy}>
        Save warranty
      </button>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </form>
  );
}

export function Warranties({ manage }: { manage: boolean }) {
  const [rows, setRows] = useState<Page<Warranty>>();
  const [failure, setFailure] = useState(false);
  const [after, setAfter] = useState<string>();
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((current) => current + 1);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      `/api/maintenance/warranties${after ? `?after=${encodeURIComponent(after)}` : ""}`,
      {
        cache: "no-store",
        signal: controller.signal,
      },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as Page<Warranty>;
        if (!controller.signal.aborted) {
          setRows(result);
          setFailure(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailure(true);
      });
    return () => controller.abort();
  }, [after, revision]);
  return (
    <section
      id="warranties"
      className={`${panelClass} space-y-3`}
      aria-labelledby="warranty-heading"
    >
      <h2 id="warranty-heading" className="text-lg font-semibold">
        Equipment warranties
      </h2>
      {manage && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">
            Add a warranty by asset tag
          </summary>
          <WarrantyEditor saved={refresh} />
        </details>
      )}
      {failure && (
        <p role="alert" className="text-sm text-red-800">
          Could not load warranties.
        </p>
      )}
      {!rows && !failure && (
        <p role="status" className="text-sm">
          Loading warranties…
        </p>
      )}
      {rows?.items.length === 0 && (
        <p className="text-sm">No warranties recorded in this scope.</p>
      )}
      <ul className="space-y-2">
        {rows?.items.map((record) => (
          <li
            key={record.id}
            className="rounded-md border border-stone-200 p-3"
          >
            <p className="font-semibold">
              {record.tag} · {record.item.name}
            </p>
            <p className="break-words text-sm">
              Expires{" "}
              <time dateTime={record.warrantyExpiresOn?.slice(0, 10)}>
                {record.warrantyExpiresOn?.slice(0, 10)}
              </time>
              {record.warrantyProvider && ` · ${record.warrantyProvider}`}
              {record.warrantyReference && ` · ${record.warrantyReference}`}
            </p>
            {manage && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm">
                  Edit warranty
                </summary>
                <WarrantyEditor
                  key={JSON.stringify(record)}
                  record={record}
                  saved={refresh}
                />
              </details>
            )}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        {after && (
          <button
            className={secondaryClass}
            onClick={() => setAfter(undefined)}
          >
            First page
          </button>
        )}
        {rows?.nextCursor && (
          <button
            className={secondaryClass}
            onClick={() => setAfter(rows.nextCursor ?? undefined)}
          >
            Next warranties
          </button>
        )}
      </div>
    </section>
  );
}
