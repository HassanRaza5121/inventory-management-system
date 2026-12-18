import type { Metadata } from "next";
import Link from "next/link";
import { LabelWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Inventory labels | Office Inventory",
};

export default async function LabelsPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const { code } = await searchParams;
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
          Inventory labels
        </h1>
        <LabelWorkspace initialCode={typeof code === "string" ? code : ""} />
      </main>
    </>
  );
}
