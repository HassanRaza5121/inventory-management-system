import type { Metadata } from "next";
import { WorkspaceBackLink } from "../workspace-back-link";
import { CountWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Inventory counts | Office Inventory",
};

export default function CountsPage() {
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
          Inventory counts
        </h1>
        <CountWorkspace />
      </main>
    </>
  );
}
