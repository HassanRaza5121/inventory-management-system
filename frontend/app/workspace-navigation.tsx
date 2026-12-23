"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { WorkspaceIcon } from "./workspace-icon";
import { WorkspaceNotifications } from "./workspace-notifications";
import { WorkspaceTheme } from "./workspace-theme";
import {
  availableWorkspaces,
  workspaceDisplayName,
  workspacePath,
  type Account,
} from "./workspace-access";

const groups = [
  { group: "people", label: "People and access", icon: "people" },
  { group: "inventory", label: "Inventory and operations", icon: "inventory" },
  { group: "oversight", label: "Reports and oversight", icon: "reports" },
] as const;

export function WorkspaceNavigation({ children }: { children: ReactNode }) {
  const path = usePathname();
  const publicPage = path === "/" || path === "/sign-in";
  const [account, setAccount] = useState<Account>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (publicPage) return;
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
  }, [path, publicPage]);

  if (publicPage) return children;
  const links = account ? availableWorkspaces(account) : [];
  const home = workspacePath;
  const accountName = account ? workspaceDisplayName(account) : "";

  return (
    <div className="workspace-app min-h-screen bg-[#f5f7f3] lg:grid lg:grid-cols-[14.75rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="workspace-sidebar border-b border-[#dce4db] bg-[#fcfdf9] lg:border-r lg:border-b-0">
        <div className="p-3 lg:sticky lg:top-0 lg:max-h-screen lg:overflow-y-auto lg:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 lg:mb-5">
            <div className="flex items-center gap-2.5 text-sm font-semibold">
              <span
                className="grid size-8 shrink-0 place-items-center workspace-brand-mark rounded-lg text-[11px] font-bold tracking-widest"
                aria-hidden="true"
              >
                OI
              </span>
              Office Inventory
            </div>
            {account && (
              <button
                type="button"
                className="workspace-nav-toggle min-h-10 rounded-lg border px-3 text-sm font-semibold lg:hidden"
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
                <WorkspaceIcon name="dashboard" className="size-4 shrink-0" />
                Dashboard
              </Link>
              {groups.map(({ group, label, icon }) => {
                const items = links.filter((link) => link.group === group);
                if (!items.length) return null;
                return (
                  <section
                    key={group}
                    aria-labelledby={`workspace-nav-${group}`}
                    className="workspace-nav-group"
                  >
                    <h2
                      id={`workspace-nav-${group}`}
                      className="workspace-nav-heading flex items-center gap-2 px-3 text-xs font-bold tracking-wide"
                    >
                      <WorkspaceIcon name={icon} className="size-4 shrink-0" />
                      {label}
                    </h2>
                    <ul className="workspace-nav-children space-y-0.5">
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
                            <WorkspaceIcon
                              name={link.icon}
                              className="size-4 shrink-0"
                            />
                            {link.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </nav>
          )}
        </div>
      </aside>
      <div className="min-w-0">
        {account && (
          <header className="workspace-toolbar flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-stone-200 bg-white px-4 py-2.5 sm:px-7">
            <Link
              className="flex items-center gap-2 rounded-md text-sm font-semibold hover:underline"
              href={home}
            >
              <span
                className="grid size-8 place-items-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-950"
                aria-hidden="true"
              >
                {accountName
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((part) => part[0])
                  .join("")
                  .toUpperCase()}
              </span>
              {accountName}
              <span className="sr-only">, dashboard</span>
            </Link>
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2 sm:gap-3">
              {account.demoEnabled && !account.blindCounting && (
                <Link className="workspace-secondary" href="/walkthroughs">
                  Walkthroughs
                </Link>
              )}
              <WorkspaceTheme />
              {!account.blindCounting && (
                <WorkspaceNotifications
                  key={account.id}
                  accountId={account.id}
                  path={path}
                />
              )}
            </div>
          </header>
        )}
        {children}
      </div>
    </div>
  );
}
