"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

import {
  availableWorkspaces,
  workspaceDisplayName,
  workspacePath,
  workspaceRoleLabel,
  workspaceTitle,
  roles,
  type Account,
  type Role,
} from "./workspace-access";
import { SignInScreen, type DemoCredential } from "./sign-in-screen";
export type { Account } from "./workspace-access";

import { WorkspaceMetrics } from "./workspace-metrics";
import { WorkspaceReminders } from "./workspace-reminders";
import { WorkspaceIcon } from "./workspace-icon";

interface Methods {
  entra: boolean;
  emergency: boolean;
  demo?: DemoCredential[];
}
interface AccountPage {
  items: Account[];
  nextCursor: string | null;
}

const button =
  "rounded-md bg-office-action px-4 py-2 text-sm font-semibold text-white hover:bg-office-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-office-focus disabled:opacity-50";
const field =
  "block w-full rounded-md border border-stone-400 bg-white px-3 py-2 text-sm";

function request(
  path: string,
  method: "POST" | "PATCH",
  body?: object,
): Promise<Response> {
  return fetch(path, {
    method,
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
}

function AccountRow({
  account,
  onSave,
}: {
  account: Account;
  onSave: (account: Account) => void;
}) {
  const [selected, setSelected] = useState<Role[]>(account.roles);
  const [enabled, setEnabled] = useState(account.enabled);
  const [status, setStatus] = useState(account.employmentStatus);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const changed =
    enabled !== account.enabled ||
    status !== account.employmentStatus ||
    selected.length !== account.roles.length ||
    selected.some((role) => !account.roles.includes(role));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const result = await request(
        `/api/admin/accounts/${account.id}`,
        "PATCH",
        { roles: selected, enabled, employmentStatus: status },
      );
      if (!result.ok) throw new Error();
      onSave((await result.json()) as Account);
    } catch {
      setMessage(
        "Could not save access. Confirm your session is active and try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={save}
      className="space-y-3 rounded-md border border-stone-200 p-4"
    >
      <h4 className="font-semibold">
        {account.displayName}{" "}
        <span className="text-sm font-normal text-stone-700">
          ({account.employeeRef})
        </span>
      </h4>
      <label className="block text-sm">
        Employment status
        <select
          className={field}
          value={status}
          disabled={saving}
          onChange={(event) =>
            setStatus(event.target.value as Account["employmentStatus"])
          }
        >
          <option value="ACTIVE">Active</option>
          <option value="LEAVING">Leaving</option>
          <option value="LEFT">Left</option>
        </select>
      </label>
      <label className="flex gap-2 text-sm">
        <input
          type="checkbox"
          checked={enabled}
          disabled={saving}
          onChange={(event) => setEnabled(event.target.checked)}
        />{" "}
        Allow sign-in
      </label>
      <fieldset className="grid gap-1 sm:grid-cols-2" disabled={saving}>
        <legend className="mb-1 text-sm">Roles</legend>
        {roles.map((role) => (
          <label key={role} className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(role)}
              onChange={(event) =>
                setSelected(
                  event.target.checked
                    ? [...selected, role]
                    : selected.filter((existing) => existing !== role),
                )
              }
            />
            {role.replaceAll("_", " ")}
          </label>
        ))}
      </fieldset>
      <button
        className={button}
        disabled={saving || !changed || selected.length === 0}
      >
        Save access
      </button>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </form>
  );
}

export function AdminPanel({
  current,
  canProvision,
}: {
  current: Account;
  canProvision: boolean;
}) {
  const [page, setPage] = useState<AccountPage>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(cursor?: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/accounts${cursor ? `?after=${encodeURIComponent(cursor)}` : ""}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error();
      const result = (await response.json()) as AccountPage;
      setPage((previous) =>
        cursor && previous
          ? { ...result, items: [...previous.items, ...result.items] }
          : result,
      );
    } catch {
      setMessage(
        "Could not load accounts. Confirm your session is active and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function provision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage("");
    try {
      const response = await request("/api/admin/accounts", "POST", input);
      if (response.status === 409) {
        setMessage(
          "This employee reference or Entra object ID is already registered.",
        );
      } else if (!response.ok) {
        setMessage(
          "Could not provision the account. Check the details and try again.",
        );
      } else {
        form.reset();
        await load();
        setMessage("Account provisioned with the employee role.");
      }
    } catch {
      setMessage("Could not provision the account. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 space-y-4" aria-labelledby="accounts-heading">
      <h2 id="accounts-heading" className="text-xl font-semibold">
        Account administration
      </h2>
      {canProvision && (
        <form
          onSubmit={provision}
          className="space-y-3 rounded-md border border-stone-200 p-4"
        >
          <h4 className="font-semibold">Provision an employee</h4>
          <label className="block text-sm">
            Employee reference
            <input
              name="employeeRef"
              className={field}
              maxLength={64}
              required
            />
          </label>
          <label className="block text-sm">
            Display name
            <input
              name="displayName"
              className={field}
              maxLength={120}
              required
            />
          </label>
          <label className="block text-sm">
            Entra object ID
            <input
              name="objectId"
              className={field}
              minLength={36}
              maxLength={36}
              required
            />
          </label>
          <button className={button} disabled={busy}>
            Provision employee
          </button>
        </form>
      )}
      <button
        type="button"
        className={button}
        disabled={busy}
        onClick={() => void load()}
      >
        {page ? "Refresh accounts" : "Load accounts"}
      </button>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {page?.items
        .filter((item) => item.id !== current.id && item.employeeRef)
        .map((account) => (
          <AccountRow
            key={
              account.id +
              JSON.stringify([
                account.roles,
                account.enabled,
                account.employmentStatus,
              ])
            }
            account={account}
            onSave={(updated) => {
              setMessage("Access saved. Existing sessions were revoked.");
              setPage(
                (previous) =>
                  previous && {
                    ...previous,
                    items: previous.items.map((item) =>
                      item.id === updated.id ? updated : item,
                    ),
                  },
              );
            }}
          />
        ))}
      {page &&
        !page.items.some(
          (item) => item.id !== current.id && item.employeeRef,
        ) && (
          <p className="text-sm text-stone-700">
            No other staff accounts on this page.
          </p>
        )}
      {page?.nextCursor && (
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => void load(page.nextCursor ?? undefined)}
        >
          Load more accounts
        </button>
      )}
    </section>
  );
}

export function AccessPanel({
  ready,
  account,
  initialMessage,
  signInPage = false,
  initialProfile,
}: {
  ready: boolean;
  account?: Account;
  initialMessage: string;
  signInPage?: boolean;
  initialProfile?: string;
}) {
  const [methods, setMethods] = useState<Methods>();
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState(initialMessage);

  useEffect(() => {
    if (account) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/auth/methods", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        setMethods((await response.json()) as Methods);
      } catch {
        if (!controller.signal.aborted) {
          setMessage(
            "Sign-in is temporarily unavailable. Refresh to try again.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setLoaded(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [account]);

  async function signIn(method: "demo" | "emergency", input: object) {
    setBusy(true);
    setMessage("");
    try {
      const response = await request("/api/auth/" + method, "POST", input);
      if (response.status === 429) {
        setMessage("Too many attempts. Wait one minute and try again.");
        return;
      }
      if (!response.ok) {
        setMessage("Sign-in failed. Check your username and password.");
        return;
      }
      window.location.replace(workspacePath);
    } catch {
      setMessage("Could not sign in. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setMessage("");
    try {
      const response = await request("/api/auth/logout", "POST");
      if (!response.ok) throw new Error();
      window.location.replace("/sign-in?access=signedout");
    } catch {
      setMessage("Could not sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!account) {
    return (
      <SignInScreen
        ready={ready}
        loaded={loaded}
        methods={methods}
        busy={busy}
        message={message}
        onSignIn={signIn}
        open={signInPage}
        initialProfile={initialProfile}
      />
    );
  }

  const workspaces = availableWorkspaces(account);
  const sections = [
    { key: "people", title: "People and access", icon: "people" },
    { key: "inventory", title: "Inventory and requests", icon: "inventory" },
    { key: "oversight", title: "Reports and oversight", icon: "reports" },
  ] as const;
  const workspaceName = workspaceTitle(account);
  const words = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matching = workspaces.filter(({ title, description }) =>
    words.every((word) =>
      `${title} ${description}`.toLowerCase().includes(word),
    ),
  );
  const canOpen = (path: string) =>
    workspaces.some((workspace) => workspace.path === path);
  const orderAccess = account.roles.some((role) =>
    ["STORE_ADMIN", "IT_HEAD", "EXECUTIVE", "PROCUREMENT"].includes(role),
  );
  const quickLinks = [
    canOpen("/purchasing") &&
      orderAccess && {
        path: "/purchasing?queue=receiving",
        label: "Review outstanding deliveries",
      },
    canOpen("/maintenance") &&
      account.roles.some((role) => ["IT_HEAD", "EXECUTIVE"].includes(role)) && {
        path: "/maintenance?state=REPAIRING",
        label: "View equipment under repair",
      },
    canOpen("/clearance") &&
      account.roles.includes("HR") && {
        path: "/clearance?queue=open",
        label: "Review open clearances",
      },
  ].filter((link) => link !== false);

  return (
    <div className="workspace-frame">
      <section className="workspace-hero rounded-2xl bg-linear-to-br from-office-hero to-office-nav px-5 py-5 text-white sm:flex sm:items-center sm:justify-between sm:px-7 sm:py-6">
        <div>
          <p className="text-sm font-medium text-office-nav-muted">
            {workspaceName}
          </p>
          <h1 className="mt-1 font-[Georgia,serif] text-3xl tracking-[-0.04em] sm:text-4xl">
            Welcome, {workspaceDisplayName(account)}
          </h1>
          <p className="mt-2 text-sm text-office-nav-text">
            {account.roles.map(workspaceRoleLabel).join(" · ")}
          </p>
        </div>
        <button
          type="button"
          className="mt-5 min-h-11 shrink-0 rounded-lg border border-office-nav-muted/65 px-4 py-2 text-sm font-semibold hover:bg-white/10 focus-visible:outline-office-tint disabled:opacity-50 sm:mt-0"
          disabled={busy}
          onClick={() => void signOut()}
        >
          Sign out
        </button>
      </section>
      {message && (
        <p role="status" className="mt-4 text-sm text-stone-800">
          {message}
        </p>
      )}
      {account.blindCounting && (
        <p className="mt-5 rounded-lg bg-amber-50 p-4 text-sm text-amber-950">
          Other inventory views are paused until this blind count is submitted
          or cancelled.
        </p>
      )}
      {!account.blindCounting && (
        <div className="workspace-overview mt-5 grid items-start gap-4">
          <WorkspaceMetrics account={account} />
          <WorkspaceReminders />
        </div>
      )}
      {quickLinks.length > 0 && (
        <section
          className="mt-6 rounded-xl border border-office-border bg-office-tint px-4 py-3"
          aria-label="Work queues"
        >
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-office-accent">
            {quickLinks.map(({ path, label }) => (
              <li key={path}>
                <Link className="underline underline-offset-4" href={path}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {workspaces.length > 4 && (
        <div className="mt-6 space-y-2">
          <label className="block w-full max-w-sm text-sm font-medium">
            Find a module
            <input
              className={"mt-1.5 " + field}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          {words.length > 0 && (
            <p role="status" className="text-sm text-stone-700">
              {matching.length
                ? `${matching.length} matching modules`
                : "No modules match your search."}
            </p>
          )}
        </div>
      )}
      {sections.map(({ key, title, icon }) => {
        const entries = matching.filter((workspace) => workspace.group === key);
        if (!entries.length) return null;
        return (
          <section
            key={key}
            className="mt-8 border-t border-stone-200 pt-4"
            aria-labelledby={`dashboard-group-${key}`}
          >
            <h2
              id={`dashboard-group-${key}`}
              className="workspace-section-heading mb-3"
            >
              <span className="workspace-icon-tile">
                <WorkspaceIcon name={icon} />
              </span>
              {title}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {entries.map(({ path, icon, title, description }) => {
                const name = account.blindCounting
                  ? "Continue blind count"
                  : title;
                return (
                  <li key={path}>
                    <Link
                      href={path}
                      className="group block h-full rounded-xl border border-office-border bg-white p-4 transition-colors hover:border-office-control hover:bg-office-subtle"
                    >
                      <span className="flex items-center gap-3">
                        <span className="workspace-icon-tile">
                          <WorkspaceIcon name={icon} />
                        </span>
                        <span className="font-semibold text-office-ink underline-offset-4 group-hover:underline">
                          {name}
                        </span>
                        <span
                          className="ml-auto text-office-muted"
                          aria-hidden="true"
                        >
                          <WorkspaceIcon name="arrow" />
                        </span>
                      </span>
                      <span className="mt-2 block text-sm leading-6 text-stone-600">
                        {description}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
