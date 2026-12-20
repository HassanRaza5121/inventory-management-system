import { NextResponse, type NextRequest } from "next/server";
import {
  availableWorkspaces,
  workspaceHome,
  type Account,
} from "./app/workspace-access";

export async function proxy(request: NextRequest) {
  const home = request.nextUrl.clone();
  const rootPath = "/" + request.nextUrl.pathname.split("/")[1];
  home.pathname = "/";
  home.search = "";

  try {
    const origin = process.env.INVENTORY_API_ORIGIN ?? "http://127.0.0.1:3001";
    const session = await fetch(new URL("/api/auth/session", origin), {
      headers: { cookie: request.headers.get("cookie") ?? "" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
    });
    if (session.ok) {
      const account = (await session.json()) as Account;
      if (rootPath === "/workspace") {
        const destination = workspaceHome(account).path;
        if (request.nextUrl.pathname === destination)
          return NextResponse.next();
        home.pathname = destination;
        return NextResponse.redirect(home);
      }
      if (availableWorkspaces(account).some(({ path }) => path === rootPath)) {
        return NextResponse.next();
      }
      home.searchParams.set("access", "restricted");
    } else {
      home.searchParams.set(
        "access",
        session.status === 401 ? "signin" : "unavailable",
      );
    }
  } catch {
    home.searchParams.set("access", "unavailable");
  }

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
    "/workspace/:path*",
  ],
};
