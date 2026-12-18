import type { Metadata } from "next";
import Link from "next/link";
import { PilotWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Opening inventory and reconciliation | Office Inventory",
};

export default function PilotPage() {
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto max-w-5xl px-6 py-5 text-sm font-semibold">
          <Link href="/" className="underline-offset-4 hover:underline">
            Office Inventory
          </Link>
        </div>
      </header>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-6 py-12"
      >
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">
          Opening inventory and reconciliation
        </h1>
        <PilotWorkspace />
      </main>
    </>
  );
}
