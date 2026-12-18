import type { Metadata } from "next";
import Link from "next/link";
import { LicenseWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Software licenses | Office Inventory",
};

export default function LicensesPage() {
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
        className="mx-auto max-w-5xl space-y-5 px-6 py-12"
      >
        <h1 className="text-3xl font-semibold tracking-tight">
          Software licenses
        </h1>
        <LicenseWorkspace />
      </main>
    </>
  );
}
