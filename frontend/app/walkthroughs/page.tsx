import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ModulePage } from "../module-page";
import { readWorkspaceSession } from "../workspace-session";
import { DemoScenarios } from "../demo-guide/demo-scenarios";

export const metadata: Metadata = {
  title: "Walkthroughs | Office Inventory",
};

export default async function DemoGuidePage() {
  const { account, error } = await readWorkspaceSession(
    (await headers()).get("cookie") ?? "",
  );
  if (!account) redirect("/sign-in?access=" + error);
  if (!account.demoEnabled || account.blindCounting) redirect("/workspace");

  return (
    <ModulePage title="Walkthroughs">
      <DemoScenarios />
    </ModulePage>
  );
}
