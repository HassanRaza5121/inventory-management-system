const {
  createHash,
  generateKeyPairSync,
  randomUUID,
  sign,
} = require("node:crypto");
const { test, expect, jest: testing } = require("@jest/globals");
const { EntraIdentityProvider } = require("../dist/auth/oidc");
const { newToken } = require("../dist/auth/tokens");

test("Entra adapter sends PKCE and accepts only signed tokens with the expected nonce", async () => {
  const tenantId = randomUUID();
  const objectId = randomUUID();
  const clientId = randomUUID();
  const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;
  const tokenEndpoint = `${issuer}/token`;
  const keysEndpoint = `${issuer}/keys`;
  const authorizationEndpoint = `${issuer}/authorize`;
  const callback = new URL("https://inventory.example/api/auth/entra/callback");
  const flow = { nonce: newToken(), state: newToken(), verifier: newToken() };
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const unexpected = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = {
    ...keys.publicKey.export({ format: "jwk" }),
    kid: "test-signing-key",
    use: "sig",
  };

  function token(nonce, privateKey) {
    const now = Math.floor(Date.now() / 1000);
    const encode = (data) =>
      Buffer.from(JSON.stringify(data)).toString("base64url");
    const header = encode({ alg: "RS256", kid: jwk.kid, typ: "JWT" });
    const payload = encode({
      iss: issuer,
      aud: clientId,
      sub: "test-subject",
      iat: now,
      exp: now + 300,
      nonce,
      tid: tenantId,
      oid: objectId,
    });
    const body = `${header}.${payload}`;
    return `${body}.${sign("RSA-SHA256", Buffer.from(body), privateKey).toString("base64url")}`;
  }

  const mockedFetch = testing
    .spyOn(global, "fetch")
    .mockImplementation(async (input, options) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname.endsWith("/.well-known/openid-configuration")) {
        return Response.json({
          issuer,
          authorization_endpoint: authorizationEndpoint,
          token_endpoint: tokenEndpoint,
          jwks_uri: keysEndpoint,
          response_types_supported: ["code"],
          id_token_signing_alg_values_supported: ["RS256"],
          code_challenge_methods_supported: ["S256"],
        });
      }
      if (url.href === keysEndpoint) return Response.json({ keys: [jwk] });
      if (url.href === tokenEndpoint) {
        const body = new URLSearchParams(options.body);
        expect(body.get("code_verifier")).toBe(flow.verifier);
        expect(body.get("redirect_uri")).toBe(callback.href);
        const code = body.get("code");
        return Response.json({
          access_token: "synthetic-access-token",
          token_type: "Bearer",
          id_token: token(
            code === "wrong-nonce" ? newToken() : flow.nonce,
            code === "wrong-signature"
              ? unexpected.privateKey
              : keys.privateKey,
          ),
        });
      }
      throw new Error("Unexpected test-provider URL");
    });

  try {
    const adapter = new EntraIdentityProvider({
      tenantId,
      clientId,
      clientSecret: newToken(),
    });
    const target = await adapter.authorizationUrl(callback, flow);
    expect(target.origin).toBe("https://login.microsoftonline.com");
    expect(target.searchParams.get("state")).toBe(flow.state);
    expect(target.searchParams.get("nonce")).toBe(flow.nonce);
    expect(target.searchParams.get("code_challenge_method")).toBe("S256");
    expect(target.searchParams.get("code_challenge")).toBe(
      createHash("sha256").update(flow.verifier).digest("base64url"),
    );
    const grant = (code, state = flow.state) => {
      const url = new URL(callback);
      url.search = new URLSearchParams({ code, state }).toString();
      return adapter.exchange(url, flow);
    };
    await expect(grant("ok")).resolves.toEqual({ tenantId, objectId });
    await expect(grant("wrong-signature")).rejects.toThrow();
    await expect(grant("wrong-nonce")).rejects.toThrow();
    await expect(grant("ok", newToken())).rejects.toThrow();
  } finally {
    mockedFetch.mockRestore();
  }
});
