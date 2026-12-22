"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  availableWorkspaces,
  workspaceHome,
  type Account,
} from "./workspace-access";

const groups = [
  { group: "people", label: "People and access" },
  { group: "inventory", label: "Inventory and operations" },
  { group: "oversight", label: "Reports and oversight" },
] as const;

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
  const links = account ? availableWorkspaces(account) : [];
  const home = account ? workspaceHome(account).path : "/workspace";

  return (
    <div className="min-h-screen bg-[#f5f7f3] lg:grid lg:grid-cols-[14.75rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="border-b border-[#dce4db] bg-[#fcfdf9] lg:border-r lg:border-b-0">
        <div className="p-3 lg:sticky lg:top-0 lg:max-h-screen lg:overflow-y-auto lg:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 lg:mb-5">
            <div className="flex items-center gap-2.5 text-sm font-semibold text-[#17392d]">
              <span
                className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#184334] text-[11px] font-bold tracking-widest text-white"
                aria-hidden="true"
              >
                OI
              </span>
              Office Inventory
            </div>
            {account && (
              <button
                type="button"
                className="min-h-10 rounded-lg border border-[#cbd8cd] px-3 text-sm font-semibold text-[#284e3e] lg:hidden"
                aria-expanded={open}
                aria-controls="workspace-links"
                onClick={() => setOpen(!open)}
              >
                {open ? "Close navigation" : "Open navigation"}
              </button>
            )}
          </div>
          {account && (
            <nav
              id="workspace-links"
              aria-label="Workspace modules"
              className={
                (open ? "block" : "hidden") + " mt-3 space-y-5 lg:mt-0 lg:block"
              }
            >
              <Link
                href={home}
                aria-current={path === home ? "page" : undefined}
                onClick={() => setOpen(false)}
                className="workspace-nav-link"
              >
                Dashboard
              </Link>
              {groups.map(({ group, label }) => {
                const items = links.filter((link) => link.group === group);
                if (!items.length) return null;
                return (
                  <div key={group}>
                    <p className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-[0.09em] text-[#577163]">
                      {label}
                    </p>
                    <ul className="space-y-0.5">
                      {items.map((link) => (
                        <li key={link.path}>
                          <Link
                            href={link.path}
                            aria-current={
                              path === link.path ? "page" : undefined
                            }
                            onClick={() => setOpen(false)}
                            className="workspace-nav-link"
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
          )}
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
