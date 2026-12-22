import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { MaintenanceWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Asset maintenance | Office Inventory",
};

export default async function MaintenancePage({
  searchParams,
}: {
  searchParams: Promise<{
    asset?: string;
    tag?: string;
    state?: string;
    report?: string;
  }>;
}) {
  const { asset, tag, state, report } = await searchParams;
  return (
    <ModulePage title={"Asset maintenance"}>
      <MaintenanceWorkspace
        initialStatus={state === "REPAIRING" ? "REPAIRING" : ""}
        reportOwn={report === "own"}
        assetId={typeof asset === "string" ? asset : undefined}
        tag={typeof tag === "string" ? tag : undefined}
      />
    </ModulePage>
  );
}
