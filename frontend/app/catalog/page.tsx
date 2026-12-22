import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { CatalogWorkspace } from "./catalog-workspace";

export const metadata: Metadata = {
  title: "Inventory catalog | Office Inventory",
};

export default function CatalogPage() {
  return (
    <ModulePage title={"Inventory catalog"}>
      <CatalogWorkspace />
    </ModulePage>
  );
}
