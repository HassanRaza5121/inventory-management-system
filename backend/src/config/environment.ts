import { AuthSettings, readAuthSettings } from "../auth/settings";

export const API_SETTINGS = Symbol("API_SETTINGS");

export interface ApiSettings {
  databaseUrl: string;
  host: string;
  port: number;
  docsEnabled: boolean;
  auth: AuthSettings;
}

export function readEnvironment(
  env: NodeJS.ProcessEnv,
  { allowDemoReviewOrigin = false } = {},
): ApiSettings {
  const databaseUrl = env.DATABASE_URL;
  let validDatabaseUrl = false;
  if (databaseUrl) {
    try {
      const url = new URL(databaseUrl);
      validDatabaseUrl =
        ["postgres:", "postgresql:"].includes(url.protocol) &&
        Boolean(url.hostname && url.pathname.length > 1);
    } catch {
      // Report the setting name without echoing credentials.
    }
  }
  if (!validDatabaseUrl || !databaseUrl) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL");
  }

  const host = env.API_HOST ?? "127.0.0.1";
  if (!host.trim()) {
    throw new Error("API_HOST must be nonempty");
  }
  const rawPort = env.API_PORT ?? "3001";
  const port = Number(rawPort);
  if (
    !/^\d+$/.test(rawPort) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("API_PORT must be an integer from 1 to 65535");
  }

  const docs = env.API_DOCS_ENABLED ?? "false";
  if (docs !== "false" && docs !== "true") {
    throw new Error("API_DOCS_ENABLED must be true or false");
  }
  if (
    docs === "true" &&
    (env.NODE_ENV !== "development" || host !== "127.0.0.1")
  ) {
    throw new Error(
      "API docs require development mode and a loopback API listener",
    );
  }

  return {
    databaseUrl,
    host,
    port,
    docsEnabled: docs === "true",
    auth: readAuthSettings(env, host, allowDemoReviewOrigin),
  };
}
