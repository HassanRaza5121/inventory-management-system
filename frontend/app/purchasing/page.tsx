import type { Metadata } from "next";
import { WorkspaceBackLink } from "../workspace-back-link";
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
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-5xl space-y-5 px-6 py-10"
    >
      <WorkspaceBackLink />
      <h1 className="text-3xl font-semibold tracking-tight">
        Requests and purchasing
      </h1>
      <PurchasingWorkspace
        defaults={defaults}
        initialOrderView={
          queue === "receiving" || queue === "overdue" || queue === "finance"
            ? queue
            : ""
        }
      />
    </main>
  );
}
