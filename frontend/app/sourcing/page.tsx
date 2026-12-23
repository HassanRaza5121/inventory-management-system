import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import Link from "next/link";
import { SourcingPolicy, SourcingWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Supplier sourcing | Office Inventory",
};

export default async function SourcingPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const { request } = await searchParams;
  return (
    <ModulePage
      title={"Supplier sourcing"}
      related={
        <Link
          href="/purchasing"
          className="text-sm font-semibold text-office-muted underline-offset-4 hover:underline"
        >
          Requests and purchasing
        </Link>
      }
    >
      {typeof request === "string" ? (
        <SourcingWorkspace requestId={request} />
      ) : (
        <SourcingPolicy />
      )}
    </ModulePage>
  );
}
