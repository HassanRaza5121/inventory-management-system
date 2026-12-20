import { NextResponse, type NextRequest } from "next/server";
import { availableWorkspaces, workspaceHome } from "./app/workspace-access";
import { readWorkspaceSession } from "./app/workspace-session";

export async function proxy(request: NextRequest) {
  const home = request.nextUrl.clone();
  const rootPath = "/" + request.nextUrl.pathname.split("/")[1];
  home.pathname = "/";
  home.search = "";

  const { account, error } = await readWorkspaceSession(
    request.headers.get("cookie") ?? "",
  );
  if (account && rootPath === "/workspace") {
    home.pathname = workspaceHome(account).path;
    return NextResponse.redirect(home);
  }
  if (
    account &&
    availableWorkspaces(account).some(({ path }) => path === rootPath)
  ) {
    return NextResponse.next();
  }
  home.searchParams.set(
    "access",
    account ? "restricted" : (error ?? "unavailable"),
  );
  return NextResponse.redirect(home);
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/assets/:path*",
    "/audit/:path*",
    "/catalog/:path*",
    "/clearance/:path*",
    "/counts/:path*",
    "/finance/:path*",
    "/labels/:path*",
    "/licenses/:path*",
    "/maintenance/:path*",
    "/pilot/:path*",
    "/purchasing/:path*",
    "/reports/:path*",
    "/sourcing/:path*",
    "/stock/:path*",
    "/workspace",
  ],
};
