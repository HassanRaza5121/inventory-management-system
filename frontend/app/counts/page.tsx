import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { CountWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Inventory counts | Office Inventory",
};

export default function CountsPage() {
  return (
    <ModulePage title={"Inventory counts"}>
      <CountWorkspace />
    </ModulePage>
  );
}
