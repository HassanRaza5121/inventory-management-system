import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions, Request } from "express";
import type { AuthSettings } from "./settings";

const opaqueToken = /^[A-Za-z0-9_-]{43}$/;

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function cookieName(
  settings: AuthSettings,
  purpose: "session" | "oidc",
): string {
  return settings.secure
    ? `__Host-inventory-${purpose}`
    : `inventory-dev-${purpose}`;
}

export function readToken(request: Request, name: string): string | undefined {
  const entries = (request.headers.cookie ?? "")
    .split(";")
    .map((entry) => entry.trim());
  const candidates = entries.filter((entry) => entry.startsWith(`${name}=`));
  const token =
    candidates.length === 1 ? candidates[0].slice(name.length + 1) : "";
  return opaqueToken.test(token) ? token : undefined;
}

export function cookieOptions(
  settings: AuthSettings,
  purpose: "session" | "oidc",
): CookieOptions {
  return {
    secure: settings.secure,
    httpOnly: true,
    path: "/",
    sameSite: purpose === "session" ? "strict" : "lax",
  };
}
