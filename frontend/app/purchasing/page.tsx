import type { Metadata } from "next";
import Link from "next/link";
import { PurchasingWorkspace } from "./purchasing-workspace";

export const metadata: Metadata = {
  title: "Requests and purchasing | Office Inventory",
};

export default function PurchasingPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-5 px-6 py-10">
      <Link
        href="/"
        className="text-sm font-semibold underline underline-offset-4"
      >
        Office Inventory
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight">
        Requests and purchasing
      </h1>
      <PurchasingWorkspace />
    </main>
  );
}
