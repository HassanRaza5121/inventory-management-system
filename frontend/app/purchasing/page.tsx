import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { PurchasingWorkspace } from "./purchasing-workspace";

export const metadata: Metadata = {
  title: "Requests and purchasing | Office Inventory",
};

export default async function PurchasingPage({
  searchParams,
}: {
  searchParams: Promise<{ item?: string; location?: string; queue?: string }>;
}) {
  const { item, location, queue } = await searchParams;
  const code = /^[A-Z0-9][A-Z0-9_-]{0,31}$/;
  const defaults =
    typeof item === "string" &&
    typeof location === "string" &&
    code.test(item) &&
    code.test(location)
      ? { item, location }
      : undefined;
  return (
    <ModulePage title={"Requests and purchasing"}>
      <PurchasingWorkspace
        defaults={defaults}
        initialOrderView={
          queue === "approval"
            ? "PENDING"
            : queue === "receiving" ||
                queue === "overdue" ||
                queue === "finance"
              ? queue
              : ""
        }
      />
    </ModulePage>
  );
}
