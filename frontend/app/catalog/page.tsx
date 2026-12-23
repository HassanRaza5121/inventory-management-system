import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { CatalogWorkspace } from "./catalog-workspace";

export const metadata: Metadata = {
  title: "Inventory catalog",
};

export default function CatalogPage() {
  return (
    <ModulePage title={"Inventory catalog"}>
      <CatalogWorkspace />
    </ModulePage>
  );
}
