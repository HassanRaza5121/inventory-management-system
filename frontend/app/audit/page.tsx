import type { Metadata } from "next";
import { WorkspaceBackLink } from "../workspace-back-link";
import { AuditWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Audit review | Office Inventory" };

export default function AuditPage() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-5xl space-y-5 px-6 py-10"
    >
      <WorkspaceBackLink />
      <h1 className="text-3xl font-semibold tracking-tight">Audit review</h1>
      <AuditWorkspace />
    </main>
  );
}
