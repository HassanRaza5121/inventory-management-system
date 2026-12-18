import type { Configuration } from "openid-client" with {
  "resolution-mode": "import",
};
import { directoryIdPattern, EntraSettings } from "./settings";

export const IDENTITY_PROVIDER = Symbol("IDENTITY_PROVIDER");

export interface LoginFlow {
  state: string;
  nonce: string;
  verifier: string;
}

export interface VerifiedIdentity {
  tenantId: string;
  objectId: string;
}

export interface IdentityProvider {
  authorizationUrl(callback: URL, flow: LoginFlow): Promise<URL>;
  exchange(callback: URL, flow: LoginFlow): Promise<VerifiedIdentity>;
}

export class EntraIdentityProvider implements IdentityProvider {
  private config?: Promise<Configuration>;

  constructor(private readonly settings: EntraSettings) {}

  private getConfig(): Promise<Configuration> {
    this.config ??= this.discover().catch((error: unknown) => {
      this.config = undefined;
      throw error;
    });
    return this.config;
  }

  private async discover(): Promise<Configuration> {
    const client = await import("openid-client");
    const issuer = new URL(
      `https://login.microsoftonline.com/${this.settings.tenantId}/v2.0`,
    );
    return client.discovery(
      issuer,
      this.settings.clientId,
      this.settings.clientSecret,
      undefined,
      {
        timeout: 5,
        execute: [client.enableNonRepudiationChecks],
      },
    );
  }

  async authorizationUrl(callback: URL, flow: LoginFlow): Promise<URL> {
    const client = await import("openid-client");
    return client.buildAuthorizationUrl(await this.getConfig(), {
      redirect_uri: callback.href,
      scope: "openid profile",
      response_mode: "query",
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: await client.calculatePKCECodeChallenge(flow.verifier),
      code_challenge_method: "S256",
    });
  }

  async exchange(callback: URL, flow: LoginFlow): Promise<VerifiedIdentity> {
    const client = await import("openid-client");
    const tokens = await client.authorizationCodeGrant(
      await this.getConfig(),
      callback,
      {
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        pkceCodeVerifier: flow.verifier,
      },
    );
    const claims = tokens.claims();
    const tenantId =
      typeof claims?.tid === "string" ? claims.tid.toLowerCase() : "";
    const objectId =
      typeof claims?.oid === "string" ? claims.oid.toLowerCase() : "";
    if (
      tenantId !== this.settings.tenantId ||
      !directoryIdPattern.test(objectId)
    ) {
      throw new Error("The identity is outside the configured tenant");
    }
    return { tenantId, objectId };
  }
}
