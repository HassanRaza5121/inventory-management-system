import type { Metadata } from "next";
import Link from "next/link";
import { Budgets, SupplierCredits } from "./workspace";

export const metadata: Metadata = {
  title: "Procurement finance | Office Inventory",
};

export default async function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string }>;
}) {
  const { order } = await searchParams;
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <nav
          className="mx-auto flex max-w-5xl gap-4 px-6 py-5 text-sm font-semibold"
          aria-label="Procurement finance navigation"
        >
          <Link href="/" className="underline-offset-4 hover:underline">
            Office Inventory
          </Link>
          <Link
            href="/purchasing"
            className="underline-offset-4 hover:underline"
          >
            Requests and purchasing
          </Link>
        </nav>
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-5xl space-y-4 px-6 py-12"
      >
        <h1 className="text-3xl font-semibold tracking-tight">
          {typeof order === "string"
            ? "Supplier credits"
            : "Procurement budgets"}
        </h1>
        {typeof order === "string" ? (
          <SupplierCredits orderId={order} />
        ) : (
          <Budgets />
        )}
      </main>
    </>
  );
}
