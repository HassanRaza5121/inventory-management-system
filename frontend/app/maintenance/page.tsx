import type { Metadata } from "next";
import { WorkspaceBackLink } from "../workspace-back-link";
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
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-5 text-sm font-semibold">
          <WorkspaceBackLink />
        </div>
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-6 py-12"
      >
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">
          Asset maintenance
        </h1>
        <MaintenanceWorkspace
          initialStatus={state === "REPAIRING" ? "REPAIRING" : ""}
          reportOwn={report === "own"}
          assetId={typeof asset === "string" ? asset : undefined}
          tag={typeof tag === "string" ? tag : undefined}
        />
      </main>
    </>
  );
}
