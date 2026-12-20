import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccessPanel } from "../../access-panel";
import { workspaceHome } from "../../workspace-access";
import {
  readWorkspaceSession,
  workspaceMessage,
} from "../../workspace-session";
import { WorkspaceShell } from "../../workspace-shell";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ role: string }>;
  searchParams: Promise<{ access?: string | string[] }>;
}) {
  const [{ role }, { access }, requestHeaders] = await Promise.all([
    params,
    searchParams,
    headers(),
  ]);
  const { account, error } = await readWorkspaceSession(
    requestHeaders.get("cookie") ?? "",
  );
  if (!account) redirect("/?access=" + error);
  const workspace = workspaceHome(account).path;
  if (workspace !== "/workspace/" + role) redirect(workspace);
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
