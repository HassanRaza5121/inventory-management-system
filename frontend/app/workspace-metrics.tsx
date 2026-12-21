"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Tile = { label: string; count: number; href: string };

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
    <section className="mt-6" aria-labelledby="workspace-metrics-heading">
      <h2 id="workspace-metrics-heading" className="mb-2 text-lg font-semibold">
        Workspace at a glance
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map(({ label, count, href }) => (
          <li key={label}>
            <Link
              href={href}
              className="block h-full rounded-xl border border-stone-200 bg-white p-4 hover:border-emerald-600"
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
