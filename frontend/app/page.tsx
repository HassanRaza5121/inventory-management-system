import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isApiReady } from "./api-ready";
import { AccessPanel } from "./access-panel";
import { workspacePath } from "./workspace-access";
import { readWorkspaceSession, workspaceMessage } from "./workspace-session";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ access?: string; signin?: string }>;
}) {
  const [{ access, signin }, requestHeaders] = await Promise.all([
    searchParams,
    headers(),
  ]);
  const cookie = requestHeaders.get("cookie") ?? "";
  if (cookie && (await readWorkspaceSession(cookie)).account)
    redirect(workspacePath);
  // Preserve old sign-in links and redirects from the identity callback.
  if (signin === "failed") redirect("/sign-in?signin=failed");
  if (typeof access === "string" && workspaceMessage(access))
    redirect("/sign-in?" + new URLSearchParams({ access }));

  return <AccessPanel ready={await isApiReady()} initialMessage="" />;
}
