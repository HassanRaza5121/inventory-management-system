import type { Metadata } from "next";
import { ModulePage } from "../module-page";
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
    <ModulePage title={"Employee clearance"}>
      <ClearanceWorkspace initialView={queue === "open" ? "open" : ""} />
    </ModulePage>
  );
}
