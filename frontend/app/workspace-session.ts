import type { Account } from "./workspace-access";

type WorkspaceSession =
  | { account: Account; error?: never }
  | { account?: never; error: "signin" | "unavailable" };

export async function readWorkspaceSession(
  cookie: string,
): Promise<WorkspaceSession> {
  try {
    const origin = process.env.INVENTORY_API_ORIGIN ?? "http://127.0.0.1:3001";
    const response = await fetch(new URL("/api/auth/session", origin), {
      headers: { cookie },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    if (response.ok) return { account: (await response.json()) as Account };
    return { error: response.status === 401 ? "signin" : "unavailable" };
  } catch {
    return { error: "unavailable" };
  }
}

const accessMessages: Record<string, string> = {
  restricted: "Your account does not have access to that workspace.",
  signin: "Sign in to open that workspace.",
  unavailable: "The workspace is temporarily unavailable. Try again shortly.",
  signedout: "Signed out of Office Inventory.",
};

export function workspaceMessage(access?: string | string[]) {
  return typeof access === "string" && Object.hasOwn(accessMessages, access)
    ? accessMessages[access]
    : "";
}
