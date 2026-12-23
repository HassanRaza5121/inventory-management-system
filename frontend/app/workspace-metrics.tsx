"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { WorkspaceTile as Tile } from "./workspace-alerts";

export function WorkspaceMetrics() {
  const [tiles, setTiles] = useState<Tile[]>();
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/reports/workspace", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.ok) {
          const data = (await response.json()) as { tiles: Tile[] };
          if (!controller.signal.aborted) setTiles(data.tiles);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  if (!tiles?.length) return null;
  return (
    <section
      className="workspace-panel"
      aria-labelledby="workspace-metrics-heading"
    >
      <h2 id="workspace-metrics-heading" className="mb-2 text-lg font-semibold">
        Workspace at a glance
      </h2>
      <ul className="workspace-metrics-grid grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map(({ label, count, href }) => (
          <li key={label}>
            <Link
              href={href}
              className="block h-full rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 hover:border-emerald-600"
            >
              <span className="block text-2xl font-semibold tabular-nums text-emerald-950">
                {count.toLocaleString()}
              </span>
              <span className="text-sm text-stone-700">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
