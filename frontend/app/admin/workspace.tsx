"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AdminPanel, type Account } from "../access-panel";

export function AdminWorkspace() {
  const [state, setState] = useState<{ account?: Account; entra?: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: "no-store" as const };
    void Promise.all([
      fetch("/api/auth/session", options),
      fetch("/api/auth/methods", options),
    ])
      .then(async ([session, methods]) => {
        if (!session.ok || !methods.ok)
          throw new Error("Unable to open administration");
        const account = (await session.json()) as Account;
        const { entra } = (await methods.json()) as { entra: boolean };
        if (!controller.signal.aborted) setState({ account, entra });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({});
      });
    return () => controller.abort();
  }, []);
  if (!state) return <p role="status">Checking administration access…</p>;
  if (
    !state.account?.roles.includes("SUPER_ADMIN") ||
    state.account.blindCounting
  ) {
    return (
      <p role="alert">Administration requires an active Super Admin account.</p>
    );
  }
  return (
    <>
      <nav
        aria-label="Administrative settings"
        className="flex flex-wrap gap-4 rounded-xl border border-stone-200 bg-white p-5 text-sm font-semibold underline underline-offset-4"
      >
        <Link href="/catalog">Catalog and directory</Link>
        <Link href="/clearance">HR department coverage</Link>
        <Link href="/sourcing">Quotation policy</Link>
        <Link href="/finance">Procurement budgets</Link>
        <Link href="/audit">Audit review</Link>
      </nav>
      <AdminPanel current={state.account} canProvision={Boolean(state.entra)} />
    </>
  );
}
