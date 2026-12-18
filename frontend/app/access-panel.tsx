"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";

const roles = [
  "EMPLOYEE",
  "HR",
  "IT_HEAD",
  "STORE_ADMIN",
  "DEPARTMENT_HEAD",
  "PROCUREMENT",
  "EXECUTIVE",
  "SUPER_ADMIN",
] as const;
type Role = (typeof roles)[number];

export interface Account {
  blindCounting?: boolean;
  id: string;
  displayName: string;
  employeeRef: string | null;
  enabled: boolean;
  employmentStatus: "ACTIVE" | "LEAVING" | "LEFT";
  roles: Role[];
}
interface Methods {
  entra: boolean;
  emergency: boolean;
}
interface AccountPage {
  items: Account[];
  nextCursor: string | null;
}

const button =
  "rounded-md bg-emerald-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-50";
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

export function AccessPanel() {
  const [account, setAccount] = useState<Account | null>(null);
  const [methods, setMethods] = useState<Methods>();
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const options = {
          cache: "no-store" as const,
          signal: controller.signal,
        };
        const [identity, available] = await Promise.all([
          fetch("/api/auth/session", options),
          fetch("/api/auth/methods", options),
        ]);
        if (!available.ok || (!identity.ok && identity.status !== 401))
          throw new Error();
        setMethods((await available.json()) as Methods);
        if (identity.ok) setAccount((await identity.json()) as Account);
        if (
          new URLSearchParams(window.location.search).get("signin") === "failed"
        )
          setMessage(
            "Microsoft sign-in could not be completed. Try again or contact IT.",
          );
      } catch {
        if (!controller.signal.aborted)
          setMessage(
            "Sign-in is temporarily unavailable. Refresh to try again.",
          );
      } finally {
        if (!controller.signal.aborted) setLoaded(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    form.reset();
    setBusy(true);
    setMessage("");
    try {
      const response = await request("/api/auth/emergency", "POST", input);
      if (response.status === 429) {
        setMessage("Too many attempts. Wait one minute and try again.");
      } else if (!response.ok) {
        setMessage("Sign-in failed. Check your emergency account details.");
      } else {
        const identity = await fetch("/api/auth/session", {
          cache: "no-store",
        });
        if (!identity.ok) throw new Error();
        setAccount((await identity.json()) as Account);
      }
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
      setAccount(null);
      setMessage("Signed out of Office Inventory.");
    } catch {
      setMessage("Could not sign out. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="access-heading"
      className="mt-8 max-w-xl rounded-xl border border-stone-200 bg-white p-6"
    >
      <h2 id="access-heading" className="font-semibold">
        {account ? "Your account" : "Sign in"}
      </h2>
      {message && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}
      {!loaded && (
        <p className="mt-2 text-sm text-stone-700">Checking sign-in options…</p>
      )}
      {account ? (
        <>
          <p className="mt-2 break-words">{account.displayName}</p>
          <p className="text-sm text-stone-700">
            {account.roles.map((role) => role.replaceAll("_", " ")).join(", ")}
          </p>
          <button
            type="button"
            className={`mt-4 ${button}`}
            disabled={busy}
            onClick={() => void signOut()}
          >
            Sign out
          </button>
          {account.roles.some((role) =>
            ["STORE_ADMIN", "IT_HEAD", "EXECUTIVE"].includes(role),
          ) && (
            <Link
              href="/counts"
              className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
            >
              {account.blindCounting
                ? "Continue blind count"
                : "Inventory counts"}
            </Link>
          )}
          {account.blindCounting ? (
            <p className="mt-2 text-sm">
              Other inventory views are paused until this blind count is
              submitted or cancelled.
            </p>
          ) : (
            <>
              {account.roles.some((role) =>
                [
                  "SUPER_ADMIN",
                  "IT_HEAD",
                  "STORE_ADMIN",
                  "EXECUTIVE",
                  "PROCUREMENT",
                ].includes(role),
              ) && (
                <Link
                  href="/catalog"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Open inventory catalog
                </Link>
              )}
              {(account.employeeRef ||
                account.roles.some((role) =>
                  ["STORE_ADMIN", "IT_HEAD", "EXECUTIVE"].includes(role),
                )) && (
                <Link
                  href="/assets"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Assets and handovers
                </Link>
              )}
              {account.roles.some((role) =>
                ["STORE_ADMIN", "IT_HEAD", "EXECUTIVE"].includes(role),
              ) && (
                <Link
                  href="/stock"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Stock ledger
                </Link>
              )}
              {(account.employeeRef ||
                account.roles.some((role) =>
                  [
                    "IT_HEAD",
                    "STORE_ADMIN",
                    "PROCUREMENT",
                    "EXECUTIVE",
                  ].includes(role),
                )) && (
                <Link
                  href="/purchasing"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Requests and purchasing
                </Link>
              )}
              {(account.employeeRef ||
                account.roles.includes("IT_HEAD") ||
                account.roles.includes("EXECUTIVE")) && (
                <Link
                  href="/maintenance"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Asset maintenance
                </Link>
              )}
              {account.roles.some((role) =>
                ["HR", "IT_HEAD", "SUPER_ADMIN"].includes(role),
              ) && (
                <Link
                  href="/clearance"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Employee clearance
                </Link>
              )}
              {account.roles.some((role) =>
                ["IT_HEAD", "STORE_ADMIN", "EXECUTIVE"].includes(role),
              ) && (
                <Link
                  href="/pilot"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Opening inventory and reconciliation
                </Link>
              )}
              {account.roles.includes("SUPER_ADMIN") && (
                <Link
                  href="/sourcing"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Quotation policy
                </Link>
              )}
              {account.roles.some((role) =>
                ["SUPER_ADMIN", "IT_HEAD", "PROCUREMENT", "EXECUTIVE"].includes(
                  role,
                ),
              ) && (
                <Link
                  href="/finance"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Procurement budgets
                </Link>
              )}
              {account.roles.some((role) =>
                ["IT_HEAD", "EXECUTIVE", "SUPER_ADMIN"].includes(role),
              ) && (
                <Link
                  href="/licenses"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Software licenses
                </Link>
              )}
              {(account.employeeRef ||
                account.roles.some((role) =>
                  ["STORE_ADMIN", "IT_HEAD", "EXECUTIVE"].includes(role),
                )) && (
                <Link
                  href="/labels"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Scan inventory labels
                </Link>
              )}
              {account.roles.some((role) =>
                [
                  "STORE_ADMIN",
                  "IT_HEAD",
                  "EXECUTIVE",
                  "PROCUREMENT",
                  "HR",
                  "SUPER_ADMIN",
                ].includes(role),
              ) && (
                <Link
                  href="/reports"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Inventory reports
                </Link>
              )}
              {account.roles.includes("SUPER_ADMIN") && (
                <Link
                  href="/admin"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Administration
                </Link>
              )}
              {account.roles.some((role) =>
                ["SUPER_ADMIN", "EXECUTIVE"].includes(role),
              ) && (
                <Link
                  href="/audit"
                  className="ml-4 inline-block text-sm font-semibold underline underline-offset-4"
                >
                  Audit review
                </Link>
              )}
            </>
          )}
        </>
      ) : (
        methods && (
          <>
            {!methods.entra && !methods.emergency && (
              <p className="mt-2 text-sm">
                Sign-in is awaiting configuration by IT.
              </p>
            )}
            {methods.entra && (
              <a
                className={`mt-4 inline-block ${button}`}
                href="/api/auth/entra"
              >
                Sign in with Microsoft
              </a>
            )}
            {methods.emergency && (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium">
                  Emergency access
                </summary>
                <form onSubmit={signIn} className="mt-3 space-y-3">
                  <label className="block text-sm">
                    Account
                    <input
                      className={field}
                      name="login"
                      autoComplete="username"
                      required
                      maxLength={64}
                    />
                  </label>
                  <label className="block text-sm">
                    Password
                    <input
                      className={field}
                      type="password"
                      name="password"
                      autoComplete="current-password"
                      required
                      maxLength={256}
                    />
                  </label>
                  <button className={button} disabled={busy}>
                    Sign in to emergency account
                  </button>
                </form>
              </details>
            )}
          </>
        )
      )}
    </section>
  );
}
