export const AUTH_SETTINGS_ERROR =
  "Authentication needs an HTTPS public origin or explicit loopback development settings";
export const directoryIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const emergencyLoginPattern = /^[a-z][a-z0-9._-]{2,63}$/;

export interface EntraSettings {
  tenantId: string;
  clientId: string;
  clientSecret: string;
}

export interface AuthSettings {
  origin: string;
  secure: boolean;
  emergencyEnabled: boolean;
  entra?: EntraSettings;
}

export function readAuthSettings(
  env: NodeJS.ProcessEnv,
  host: string,
  allowDemoReviewOrigin = false,
): AuthSettings {
  const emergency = env.AUTH_EMERGENCY_ENABLED ?? "false";
  const insecure = env.AUTH_ALLOW_LOOPBACK_HTTP ?? "false";
  if (
    ![emergency, insecure].every(
      (value) => value === "true" || value === "false",
    )
  ) {
    throw new Error("Authentication flags must be true or false");
  }
  const tenantId = env.ENTRA_TENANT_ID?.toLowerCase();
  const clientId = env.ENTRA_CLIENT_ID?.toLowerCase();
  const clientSecret = env.ENTRA_CLIENT_SECRET;
  let entra: EntraSettings | undefined;
  if (tenantId || clientId || clientSecret) {
    if (
      !tenantId ||
      !clientId ||
      !clientSecret?.trim() ||
      !directoryIdPattern.test(tenantId) ||
      !directoryIdPattern.test(clientId)
    ) {
      throw new Error(
        "Set a valid Entra tenant ID, client ID and secret together",
      );
    }
    entra = { tenantId, clientId, clientSecret };
  }
  const publicOrigin = env.AUTH_PUBLIC_ORIGIN;
  if ((entra || emergency === "true" || insecure === "true") && !publicOrigin) {
    throw new Error("AUTH_PUBLIC_ORIGIN is required to enable authentication");
  }
  let url: URL;
  try {
    url = new URL(publicOrigin ?? "https://localhost");
  } catch {
    throw new Error(AUTH_SETTINGS_ERROR);
  }
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "AUTH_PUBLIC_ORIGIN must contain only a scheme, hostname and optional port",
    );
  }
  if (insecure === "true") {
    const isLocalHost =
      ["localhost", "127.0.0.1"].includes(url.hostname) ||
      (allowDemoReviewOrigin && url.hostname === "review.localhost");
    if (
      env.NODE_ENV !== "development" ||
      host !== "127.0.0.1" ||
      url.protocol !== "http:" ||
      !isLocalHost ||
      entra
    ) {
      throw new Error(AUTH_SETTINGS_ERROR);
    }
  } else if (url.protocol !== "https:") {
    throw new Error(AUTH_SETTINGS_ERROR);
  }
  return {
    origin: url.origin,
    secure: url.protocol === "https:",
    emergencyEnabled: emergency === "true",
    entra,
  };
}
