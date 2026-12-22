import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { AuditWorkspace } from "./workspace";

export const metadata: Metadata = { title: "Audit review | Office Inventory" };

export default function AuditPage() {
  return (
    <ModulePage title={"Audit review"}>
      <AuditWorkspace />
    </ModulePage>
  );
}
