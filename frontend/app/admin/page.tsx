import type { Metadata } from "next";
import Link from "next/link";
import { AdminWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Administration | Office Inventory",
};

export default function AdminPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-5xl space-y-5 px-6 py-10"
    >
      <Link
        href="/"
        className="text-sm font-semibold underline underline-offset-4"
      >
        Office Inventory
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">Administration</h1>
      <AdminWorkspace />
    </main>
  );
}
