import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccessPanel } from "../access-panel";
import { isApiReady } from "../api-ready";
import { workspacePath } from "../workspace-access";
import { readWorkspaceSession, workspaceMessage } from "../workspace-session";

export const metadata: Metadata = { title: "Sign in | Office Inventory" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ access?: string; signin?: string; profile?: string }>;
}) {
  const [{ access, signin, profile }, requestHeaders] = await Promise.all([
    searchParams,
    headers(),
  ]);
  const cookie = requestHeaders.get("cookie") ?? "";
  if (cookie && (await readWorkspaceSession(cookie)).account)
    redirect(workspacePath);
  const message =
    signin === "failed"
      ? "Microsoft sign-in could not be completed. Try again or contact IT."
      : workspaceMessage(access);
  return (
    <AccessPanel
      ready={await isApiReady()}
      initialMessage={message}
      signInPage
      initialProfile={typeof profile === "string" ? profile : undefined}
    />
  );
}
