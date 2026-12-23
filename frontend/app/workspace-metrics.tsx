"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { WorkspaceTile as Tile } from "./workspace-alerts";
import {
  availableWorkspaces,
  primaryWorkspaceRole,
  type Account,
} from "./workspace-access";
import { WorkspaceIcon } from "./workspace-icon";

export function WorkspaceMetrics({ account }: { account: Account }) {
  const [tiles, setTiles] = useState<Tile[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.visibilityState !== "visible") return;
      pending = true;
      try {
        const response = await fetch("/api/reports/workspace", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as { tiles: Tile[] };
        if (!controller.signal.aborted) {
          setTiles(data.tiles);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setFailed(true);
          setTiles(undefined);
        }
      } finally {
        pending = false;
      }
    }
    void refresh();
    const interval = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const role = primaryWorkspaceRole(account);
  const modules = new Map(
    availableWorkspaces(account).map((module) => [module.path, module.icon]),
  );
  const scoped = tiles?.filter(({ href }) =>
    modules.has(href.split(/[?#]/, 1)[0]),
  );
  const focused =
    scoped?.filter((tile) => role && tile.focus?.includes(role)) ?? [];
  const lead =
    focused.find((tile) => tile.action && tile.count > 0) ?? focused[0];
  const ordered = [
    ...focused,
    ...(scoped?.filter((tile) => !focused.includes(tile)) ?? []),
  ];
  const rest = ordered.filter((tile) => tile !== lead);

  return (
    <section
      className="workspace-panel"
      aria-labelledby="workspace-metrics-heading"
    >
      <h2 id="workspace-metrics-heading" className="workspace-section-heading">
        <span className="workspace-icon-tile">
          <WorkspaceIcon name="reports" />
        </span>
        Role insights
      </h2>
      {!tiles && (
        <p role="status" className="mt-3 text-sm text-stone-700">
          {failed
            ? "Could not load workspace insights. Try again shortly."
            : "Loading workspace insights…"}
        </p>
      )}
      {scoped?.length === 0 && (
        <p className="mt-3 text-sm text-stone-700">
          No workspace insights are available for this account.
        </p>
      )}
      {lead && (
        <Link href={lead.href} className="workspace-insight-lead mt-4">
          <span className="workspace-icon-tile">
            <WorkspaceIcon
              name={modules.get(lead.href.split(/[?#]/, 1)[0]) ?? "reports"}
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-2xl font-semibold tabular-nums">
              {lead.count.toLocaleString()}
            </span>
            <span className="block text-sm font-medium">{lead.label}</span>
          </span>
          <WorkspaceIcon name="arrow" className="shrink-0" />
        </Link>
      )}
      {rest.length > 0 && (
        <ul className="workspace-metrics-grid mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rest.map(({ label, count, href }) => (
            <li key={label}>
              <Link href={href} className="workspace-insight-link">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xl font-semibold tabular-nums text-office-accent">
                    {count.toLocaleString()}
                  </span>
                  <WorkspaceIcon
                    name={modules.get(href.split(/[?#]/, 1)[0]) ?? "reports"}
                    className="shrink-0 text-office-accent"
                  />
                </span>
                <span className="mt-1 block text-sm text-stone-700">
                  {label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
