import type { Metadata } from "next";
import { WorkspaceBackLink } from "../workspace-back-link";
import { ClearanceWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Employee clearance | Office Inventory",
};

export default async function ClearancePage({
  searchParams,
}: {
  searchParams: Promise<{ queue?: string }>;
}) {
  const { queue } = await searchParams;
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
          Employee clearance
        </h1>
        <ClearanceWorkspace initialView={queue === "open" ? "open" : ""} />
      </main>
    </>
  );
}
