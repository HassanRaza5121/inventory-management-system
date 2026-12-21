"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  availableWorkspaces,
  workspaceHome,
  type Account,
} from "./workspace-access";

export function WorkspaceNavigation({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [account, setAccount] = useState<Account>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (path === "/") return;
    const controller = new AbortController();
    void fetch("/api/auth/session", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!controller.signal.aborted && response.ok) {
          const account = (await response.json()) as Account;
          if (!controller.signal.aborted) setAccount(account);
        } else if (!controller.signal.aborted) setAccount(undefined);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccount(undefined);
      });
    return () => controller.abort();
  }, [path]);

  if (path === "/") return children;
  const groups = [
    { group: "people", label: "People and access" },
    { group: "inventory", label: "Inventory and operations" },
    { group: "oversight", label: "Reports and oversight" },
  ] as const;
  const links = account ? availableWorkspaces(account) : [];
  const home = account ? workspaceHome(account).path : "/workspace";
  return (
    <div className="lg:flex lg:min-h-screen">
      {account && (
        <aside className="border-b border-stone-200 bg-white lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="px-4 py-3 lg:sticky lg:top-0 lg:max-h-screen lg:overflow-auto lg:py-5">
            <button
              type="button"
              className="rounded border border-stone-300 px-3 py-2 text-sm font-semibold lg:hidden"
              aria-expanded={open}
              aria-controls="workspace-links"
              onClick={() => setOpen(!open)}
            >
              {open ? "Close navigation" : "Open navigation"}
            </button>
            <nav
              id="workspace-links"
              aria-label="Workspace modules"
              className={`${open ? "block" : "hidden"} lg:block space-y-4 pt-3 lg:pt-0`}
            >
              <Link
                href={home}
                aria-current={path === home ? "page" : undefined}
                onClick={() => setOpen(false)}
                className="block rounded-md bg-emerald-900 px-3 py-2 text-sm font-semibold text-white"
              >
                Dashboard
              </Link>
              {groups.map(({ group, label }) => {
                const items = links.filter((link) => link.group === group);
                if (!items.length) return null;
                return (
                  <div key={group}>
                    <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-stone-600">
                      {label}
                    </p>
                    <ul>
                      {items.map((link) => (
                        <li key={link.path}>
                          <Link
                            href={link.path}
                            aria-current={
                              path === link.path ? "page" : undefined
                            }
                            onClick={() => setOpen(false)}
                            className={`block rounded-md px-3 py-2 text-sm ${path === link.path ? "bg-emerald-50 font-semibold text-emerald-950" : "text-stone-800 hover:bg-stone-100"}`}
                          >
                            {link.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </nav>
          </div>
        </aside>
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
