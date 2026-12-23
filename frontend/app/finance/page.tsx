import type { Metadata } from "next";
import { ModulePage } from "../module-page";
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
    <ModulePage
      title={
        typeof order === "string" ? "Supplier credits" : "Procurement budgets"
      }
      related={
        <Link
          href="/purchasing"
          className="text-sm font-semibold text-office-muted underline-offset-4 hover:underline"
        >
          Requests and purchasing
        </Link>
      }
    >
      {typeof order === "string" ? (
        <SupplierCredits orderId={order} />
      ) : (
        <Budgets />
      )}
    </ModulePage>
  );
}
