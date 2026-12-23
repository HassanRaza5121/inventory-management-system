import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { PilotWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Opening inventory and reconciliation",
};

export default function PilotPage() {
  return (
    <ModulePage title={"Opening inventory and reconciliation"}>
      <PilotWorkspace />
    </ModulePage>
  );
}
