import type { Metadata } from "next";
import { WorkspaceBackLink } from "../workspace-back-link";
import { CatalogWorkspace } from "./catalog-workspace";

export const metadata: Metadata = {
  title: "Inventory catalog | Office Inventory",
};

export default function CatalogPage() {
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
          Inventory catalog
        </h1>
        <CatalogWorkspace />
      </main>
    </>
  );
}
