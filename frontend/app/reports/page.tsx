import type { Metadata } from "next";
import { Suspense } from "react";
import { ModulePage } from "../module-page";
import { ReportWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Inventory reports | Office Inventory",
};

export default function ReportsPage() {
  return (
    <ModulePage title={"Inventory reports"}>
      <Suspense fallback={<p role="status">Loading reporting access…</p>}>
        <ReportWorkspace />
      </Suspense>
    </ModulePage>
  );
}
