import type { Metadata } from "next";
import { Suspense } from "react";
import { WorkspaceBackLink } from "../workspace-back-link";
import { ReportWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Inventory reports | Office Inventory",
};

export default function ReportsPage() {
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
        className="mx-auto max-w-5xl space-y-5 px-6 py-12"
      >
        <h1 className="text-3xl font-semibold tracking-tight">
          Inventory reports
        </h1>
        <Suspense fallback={<p role="status">Loading reporting access…</p>}>
          <ReportWorkspace />
        </Suspense>
      </main>
    </>
  );
}
