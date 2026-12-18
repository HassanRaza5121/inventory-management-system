"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  type ItemSettings,
  type Position,
  buttonStyle,
  inputStyle,
  panelStyle,
  secondaryStyle,
  text,
  write,
} from "./stock-client";

export function StockSettings({
  selected,
  onChange,
}: {
  selected?: Position;
  onChange: () => void;
}) {
  const [itemCode, setItemCode] = useState(selected?.itemCode ?? "");
  const [settings, setSettings] = useState<ItemSettings>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const encoded = encodeURIComponent(itemCode.trim());
  const locationPolicy =
    selected?.itemCode === settings?.itemCode ? selected : undefined;

  async function loadItem(code: string) {
    const response = await fetch(
      `/api/stock/items/${encodeURIComponent(code.trim())}`,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error();
    setSettings((await response.json()) as ItemSettings);
  }

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await loadItem(itemCode);
    } catch {
      setSettings(undefined);
      setMessage("Could not load this consumable item.");
    } finally {
      setBusy(false);
    }
  }

  async function save(
    event: FormEvent<HTMLFormElement>,
    section: "scale" | "conversion" | "reorder",
  ) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const endpoint = `/api/stock/items/${encoded}`;
      const response =
        section === "scale"
          ? await write(`${endpoint}/scale`, "PUT", {
              scale: Number(text(input, "scale")),
            })
          : section === "conversion"
            ? await write(`${endpoint}/conversions`, "PUT", {
                unit: text(input, "unit"),
                factor: text(input, "factor"),
                active: input.has("active"),
              })
            : await write(
                `${endpoint}/locations/${encodeURIComponent(text(input, "locationCode"))}/reorder`,
                "PUT",
                {
                  reorderPoint: text(input, "reorderPoint"),
                  target: text(input, "target"),
                  inbound: text(input, "inbound"),
                  inboundReference:
                    text(input, "inboundReference") || undefined,
                },
              );

      if (!response.ok) {
        setMessage(
          response.status === 409
            ? "The setting conflicts with posted stock or the current item or location."
            : "Could not save. Check quantity precision, the base unit and the planning values.",
        );
        return;
      }
      setMessage("Stock settings saved.");
      if (section !== "reorder") await loadItem(itemCode);
      onChange();
    } catch {
      setMessage(
        "Could not complete the request. Reload the item before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`space-y-5 ${panelStyle}`}
      aria-labelledby="stock-settings-heading"
    >
      <h2 id="stock-settings-heading" className="text-lg font-semibold">
        Stock settings
      </h2>
      <form onSubmit={load} className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          Consumable item code
          <input
            className={inputStyle}
            maxLength={32}
            value={itemCode}
            disabled={busy}
            required
            onChange={(event) => {
              setItemCode(event.target.value);
              setSettings(undefined);
              setMessage("");
            }}
          />
        </label>
        <button className={secondaryStyle} disabled={busy}>
          Load item
        </button>
      </form>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {settings && settings.itemCode === itemCode.trim().toUpperCase() && (
        <>
          <p className="text-sm">
            <strong>{settings.name}</strong> · Base unit {settings.baseUnit} ·
            Precision {settings.scale}
          </p>
          <form
            key={`scale-${settings.itemCode}-${settings.scale}`}
            className="space-y-2 border-t border-stone-200 pt-4"
            onSubmit={(event) => void save(event, "scale")}
          >
            <h3 className="font-semibold">Base-unit precision</h3>
            <p className="text-sm text-stone-700">
              Set this before the first movement or reorder policy.
            </p>
            <label className="block max-w-48 text-sm">
              Decimal places
              <input
                name="scale"
                type="number"
                min={0}
                max={3}
                step={1}
                defaultValue={settings.scale}
                className={inputStyle}
                required
              />
            </label>
            <button className={buttonStyle} disabled={busy}>
              Save precision
            </button>
          </form>
          <form
            className="space-y-2 border-t border-stone-200 pt-4"
            onSubmit={(event) => void save(event, "conversion")}
          >
            <h3 className="font-semibold">Unit conversion</h3>
            {settings.conversions.length > 0 && (
              <ul className="space-y-1 text-sm">
                {settings.conversions.map((conversion) => (
                  <li key={conversion.unit}>
                    1 {conversion.unit} = {conversion.factor}{" "}
                    {settings.baseUnit}
                    {conversion.active ? "" : " (inactive)"}
                  </li>
                ))}
              </ul>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Alternate unit
                <input
                  name="unit"
                  className={inputStyle}
                  maxLength={24}
                  required
                />
              </label>
              <label className="text-sm">
                Base units per alternate unit
                <input
                  name="factor"
                  className={inputStyle}
                  inputMode="decimal"
                  maxLength={19}
                  required
                />
              </label>
            </div>
            <label className="flex gap-2 text-sm">
              <input name="active" type="checkbox" defaultChecked /> Active
            </label>
            <button className={buttonStyle} disabled={busy}>
              Save conversion
            </button>
          </form>
          <form
            className="space-y-2 border-t border-stone-200 pt-4"
            onSubmit={(event) => void save(event, "reorder")}
          >
            <h3 className="font-semibold">Reorder policy by location</h3>
            <p className="text-sm text-stone-700">
              Enter all quantities in {settings.baseUnit}. Record expected
              inbound using a planning reference until purchasing is linked.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Location code
                <input
                  name="locationCode"
                  className={inputStyle}
                  maxLength={32}
                  defaultValue={locationPolicy?.locationCode}
                  required
                />
              </label>
              <label className="text-sm">
                Reorder point
                <input
                  name="reorderPoint"
                  className={inputStyle}
                  inputMode="decimal"
                  defaultValue={locationPolicy?.reorderPoint ?? ""}
                  required
                />
              </label>
              <label className="text-sm">
                Target quantity
                <input
                  name="target"
                  className={inputStyle}
                  inputMode="decimal"
                  defaultValue={locationPolicy?.target ?? ""}
                  required
                />
              </label>
              <label className="text-sm">
                Expected inbound
                <input
                  name="inbound"
                  className={inputStyle}
                  inputMode="decimal"
                  defaultValue={locationPolicy?.manualInbound ?? "0"}
                  required
                />
              </label>
              <label className="text-sm sm:col-span-2">
                Inbound reference when above zero
                <input
                  name="inboundReference"
                  className={inputStyle}
                  maxLength={100}
                  defaultValue={locationPolicy?.manualInboundReference ?? ""}
                />
              </label>
            </div>
            <button className={buttonStyle} disabled={busy}>
              Save reorder policy
            </button>
          </form>
        </>
      )}
    </section>
  );
}
