import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccessPanel } from "../access-panel";
import { readWorkspaceSession, workspaceMessage } from "../workspace-session";
import { WorkspaceShell } from "../workspace-shell";

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ access?: string | string[] }>;
}) {
  const [{ access }, requestHeaders] = await Promise.all([
    searchParams,
    headers(),
  ]);
  const { account, error } = await readWorkspaceSession(
    requestHeaders.get("cookie") ?? "",
  );
  if (!account) redirect("/sign-in?access=" + error);
  return (
    <WorkspaceShell>
      <AccessPanel
        ready
        account={account}
        initialMessage={workspaceMessage(access)}
      />
    </WorkspaceShell>
  );
}
