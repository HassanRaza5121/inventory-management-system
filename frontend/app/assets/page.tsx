import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { AssetWorkspace } from "./asset-workspace";

export const metadata: Metadata = {
  title: "Assets and handovers | Office Inventory",
};

export default function AssetsPage() {
  return (
    <ModulePage title={"Assets and handovers"}>
      <AssetWorkspace />
    </ModulePage>
  );
}
