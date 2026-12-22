import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { StockWorkspace } from "./stock-workspace";

export const metadata: Metadata = { title: "Stock ledger | Office Inventory" };

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const { view } = await searchParams;
  return (
    <ModulePage title={"Stock ledger"}>
      <StockWorkspace initialLots={view === "lots"} />
    </ModulePage>
  );
}
