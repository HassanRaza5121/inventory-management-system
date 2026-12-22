import type { Metadata } from "next";
import { ModulePage } from "../module-page";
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
    <ModulePage title={"Inventory labels"}>
      <LabelWorkspace initialCode={typeof code === "string" ? code : ""} />
    </ModulePage>
  );
}
