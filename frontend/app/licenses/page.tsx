import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { LicenseWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Software licenses | Office Inventory",
};

export default function LicensesPage() {
  return (
    <ModulePage title={"Software licenses"}>
      <LicenseWorkspace />
    </ModulePage>
  );
}
