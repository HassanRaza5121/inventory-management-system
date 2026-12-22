import type { Metadata } from "next";
import { ModulePage } from "../module-page";
import { AdminWorkspace } from "./workspace";

export const metadata: Metadata = {
  title: "Administration | Office Inventory",
};

export default function AdminPage() {
  return (
    <ModulePage title={"Administration"}>
      <AdminWorkspace />
    </ModulePage>
  );
}
