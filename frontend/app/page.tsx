import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isApiReady } from "./api-ready";
import { AccessPanel } from "./access-panel";
import { workspaceHome } from "./workspace-access";
import { readWorkspaceSession, workspaceMessage } from "./workspace-session";
import { WorkspaceShell } from "./workspace-shell";

export const dynamic = "force-dynamic";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ access?: string | string[]; signin?: string }>;
}) {
  const [{ access, signin }, requestHeaders] = await Promise.all([
    searchParams,
    headers(),
  ]);
  const cookie = requestHeaders.get("cookie") ?? "";
  if (cookie) {
    const { account } = await readWorkspaceSession(cookie);
    if (account) {
      const query =
        typeof access === "string" && workspaceMessage(access)
          ? "?" + new URLSearchParams({ access })
          : "";
      redirect(workspaceHome(account).path + query);
    }
  }
  const message =
    signin === "failed"
      ? "Microsoft sign-in could not be completed. Try again or contact IT."
      : workspaceMessage(access);
  return (
    <WorkspaceShell>
      <AccessPanel ready={await isApiReady()} initialMessage={message} />
    </WorkspaceShell>
  );
}
