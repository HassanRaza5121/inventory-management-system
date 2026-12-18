"use client";

import { useEffect, useId, useState } from "react";
import { inputClass, type Page } from "./asset-client";

type Source = "item-options" | "location-options" | "recipients";
type Option =
  { code: string; name: string } | { employeeRef: string; displayName: string };

export function Lookup({
  label,
  name,
  source,
  initial = "",
}: {
  label: string;
  name: string;
  source: Source;
  initial?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(initial);
  const [options, setOptions] = useState<Option[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ search: value.trim().slice(0, 80) });
      void fetch(`/api/assets/${source}?${params}`, {
        signal: controller.signal,
        cache: "no-store",
      })
        .then(async (result) => {
          if (!result.ok) return;
          const data = (await result.json()) as Page<Option>;
          if (!controller.signal.aborted) setOptions(data.items);
        })
        .catch(() => {
          if (!controller.signal.aborted) setOptions([]);
        });
    }, 240);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [source, value]);

  return (
    <div>
      <label htmlFor={id} className="text-sm">
        {label}
      </label>
      <input
        id={id}
        name={name}
        className={inputClass}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        list={`${id}-options`}
        maxLength={source === "recipients" ? 64 : 32}
        autoComplete="off"
        required
      />
      <datalist id={`${id}-options`}>
        {options.map((option) => {
          const key = "code" in option ? option.code : option.employeeRef;
          return (
            <option
              key={key}
              value={key}
              label={"name" in option ? option.name : option.displayName}
            />
          );
        })}
      </datalist>
    </div>
  );
}
