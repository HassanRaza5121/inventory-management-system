const { randomBytes, randomUUID } = require("node:crypto");
const {
  beforeAll,
  afterAll,
  describe,
  expect,
  test,
} = require("@jest/globals");
const request = require("supertest");
const { createApp } = require("../dist/app");
const { readEnvironment } = require("../dist/config/environment");
const { DatabaseService } = require("../dist/database/database.service");
const { hashPassword } = require("../dist/auth/password");

const origin = "https://inventory.example";
const tenantId = randomUUID();
const clientId = randomUUID();
const clientSecret = randomBytes(24).toString("hex");

function settings(overrides = {}) {
  return readEnvironment({
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    AUTH_PUBLIC_ORIGIN: origin,
    ENTRA_TENANT_ID: tenantId,
    ENTRA_CLIENT_ID: clientId,
    ENTRA_CLIENT_SECRET: clientSecret,
    AUTH_EMERGENCY_ENABLED: "true",
    ...overrides,
  });
}

function cookie(response, name) {
  const header = response.headers["set-cookie"].find((value) =>
    value.startsWith(`${name}=`),
  );
  return header.split(";")[0];
}

const {
  demoPersonas,
  matchesDemoRoles,
  parseDemoAccounts,
} = require("../dist/auth/demo-access");

test("covers every product role with a distinct demo persona and blocks role crossover", () => {
  const roles = [
    "EMPLOYEE",
    "HR",
    "DEPARTMENT_HEAD",
    "STORE_ADMIN",
    "IT_HEAD",
    "TECHNICIAN",
    "PROCUREMENT",
    "FINANCE_MANAGER",
    "EXECUTIVE",
    "SUPER_ADMIN",
  ];
  const dedicated = Object.entries(demoPersonas).filter(
    ([, profile]) => !profile.walkthrough,
  );
  expect(
    [...new Set(dedicated.map(([, profile]) => profile.role))].sort(),
  ).toEqual(roles.sort());
  for (const [persona, profile] of dedicated) {
    expect(matchesDemoRoles(persona, ["EMPLOYEE", profile.role])).toBe(true);
    expect(
      matchesDemoRoles(persona, ["EMPLOYEE", profile.role, "EXECUTIVE"]),
    ).toBe(profile.role === "EXECUTIVE");
  }
  expect(
    matchesDemoRoles("Administrator", ["SUPER_ADMIN", "STORE_ADMIN"]),
  ).toBe(true);
  expect(matchesDemoRoles("Finance", ["EMPLOYEE"])).toBe(false);

  const roster = Object.keys(demoPersonas).map((persona, index) => ({
    persona,
    employeeRef: "DEMO-" + index,
    login: "demo-role-" + index,
    password: randomUUID(),
  }));
  expect(parseDemoAccounts(roster)).toHaveLength(13);
  expect(
    matchesDemoRoles("Design Manager", ["EMPLOYEE", "DEPARTMENT_HEAD"]),
  ).toBe(true);
  expect(matchesDemoRoles("Design Manager", ["EMPLOYEE", "STORE_ADMIN"])).toBe(
    false,
  );
  expect(matchesDemoRoles("New Hire", ["EMPLOYEE"])).toBe(true);
  expect(matchesDemoRoles("New Hire", ["EMPLOYEE", "STORE_ADMIN"])).toBe(false);
  expect(() =>
    parseDemoAccounts([
      roster[0],
      { ...roster[1], employeeRef: roster[0].employeeRef },
    ]),
  ).toThrow();
});
describe("authentication configuration", () => {
  test("demo credentials cannot be configured on the regular API database", async () => {
    const apiSettings = settings({
      DATABASE_URL: "postgresql://inventory@127.0.0.1:5432/inventory",
      ENTRA_TENANT_ID: "",
      ENTRA_CLIENT_ID: "",
      ENTRA_CLIENT_SECRET: "",
      AUTH_EMERGENCY_ENABLED: "false",
    });
    await expect(
      createApp(apiSettings, undefined, {
        credentials: [],
        authenticate: async () => undefined,
      }),
    ).rejects.toThrow("isolated loopback preview database");
  });

  test("only the isolated demo entry point can configure the loopback review origin", () => {
    const env = {
      DATABASE_URL: "postgresql://inventory@127.0.0.1:5432/inventory_preview",
      NODE_ENV: "development",
      AUTH_ALLOW_LOOPBACK_HTTP: "true",
      AUTH_PUBLIC_ORIGIN: "http://review.localhost:3000",
    };
    expect(() => readEnvironment(env)).toThrow("HTTPS public origin");
    expect(
      readEnvironment(env, { allowDemoReviewOrigin: true }).auth.origin,
    ).toBe("http://review.localhost:3000");
    expect(() =>
      readEnvironment(
        { ...env, AUTH_PUBLIC_ORIGIN: "http://another.localhost:3000" },
        { allowDemoReviewOrigin: true },
      ),
    ).toThrow("HTTPS public origin");
  });

  test("rejects partial Entra setup and HTTP authentication outside development loopback", () => {
    expect(() => settings({ ENTRA_CLIENT_SECRET: "" })).toThrow("valid Entra");
    expect(() =>
      settings({
        NODE_ENV: "production",
        AUTH_PUBLIC_ORIGIN: "http://localhost:3000",
        AUTH_ALLOW_LOOPBACK_HTTP: "true",
      }),
    ).toThrow("HTTPS public origin");
    expect(() =>
      settings({
        NODE_ENV: "development",
        AUTH_PUBLIC_ORIGIN: "http://localhost:3000",
        AUTH_ALLOW_LOOPBACK_HTTP: "true",
        ENTRA_TENANT_ID: "",
        ENTRA_CLIENT_ID: "",
        ENTRA_CLIENT_SECRET: "",
      }),
    ).not.toThrow();
  });
});

describe("authentication and account access", () => {
  const prefix = randomUUID().slice(0, 8);
  const login = `operator-${prefix}`;
  const password = randomBytes(24).toString("base64url");
  let app;
  let database;
  let administrator;
  let employee;
  let adminCookie;
  let exchanges = 0;
  let issuedFlow;

  const provider = {
    async authorizationUrl(callback, flow) {
      issuedFlow = flow;
      expect(callback.href).toBe(`${origin}/api/auth/entra/callback`);
      const url = new URL("https://identity.example/authorize");
      url.searchParams.set("state", flow.state);
      url.searchParams.set("nonce", flow.nonce);
      return url;
    },
    async exchange(callback, flow) {
      exchanges++;
      expect(flow.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(flow.nonce).toBe(issuedFlow.nonce);
      expect(callback.searchParams.get("state")).toBe(flow.state);
      const code = callback.searchParams.get("code");
      if (code === "rejected")
        throw new Error("Synthetic provider refused the grant");
      return {
        objectId: code === "unknown" ? randomUUID() : employee.objectId,
        tenantId: code === "other-tenant" ? randomUUID() : tenantId,
      };
    },
  };

  const client = () => request(app.getHttpServer());

  test("ordinary deployments omit and reject demo sign-in", async () => {
    const methods = await client().get("/api/auth/methods").expect(200);
    expect(methods.body).toEqual({ entra: true, emergency: true });
    await client()
      .post("/api/auth/demo")
      .set("Origin", origin)
      .send({ login, password })
      .expect(404);
  });

  async function begin() {
    const start = await client().get("/api/auth/entra").expect(303);
    const state = new URL(start.headers.location).searchParams.get("state");
    return { state, browser: cookie(start, "__Host-inventory-oidc") };
  }

  async function callback({ state, browser }, code, override = state) {
    return client()
      .get("/api/auth/entra/callback")
      .query({ code, state: override })
      .set("Cookie", browser);
  }

  async function employeeSession() {
    const result = await callback(await begin(), "employee");
    expect(result.status).toBe(303);
    expect(result.headers.location).toBe("/");
    return cookie(result, "__Host-inventory-session");
  }

  function adminPatch(payload, target = employee.id, source = origin) {
    return client()
      .patch(`/api/admin/accounts/${target}`)
      .set("Origin", source)
      .set("Cookie", adminCookie)
      .send(payload);
  }

  beforeAll(async () => {
    app = await createApp(settings(), provider);
    await app.init();
    database = app.get(DatabaseService);
    administrator = await database.account.create({
      data: {
        displayName: "Synthetic recovery operator",
        emergencyLogin: login,
        passwordHash: await hashPassword(password),
        roles: ["SUPER_ADMIN"],
      },
    });
    await database.employee.create({
      data: {
        employeeRef: `staff-${prefix}`,
        displayName: "Synthetic employee",
      },
    });
    employee = await database.account.create({
      data: {
        employeeRef: `staff-${prefix}`,
        displayName: "Synthetic employee",
        objectId: randomUUID(),
        tenantId,
      },
    });
    const result = await client()
      .post("/api/auth/emergency")
      .set("Origin", origin)
      .send({ login, password })
      .expect(204);
    expect(result.headers["set-cookie"][0]).toMatch(
      /HttpOnly; Secure; SameSite=Strict/,
    );
    adminCookie = cookie(result, "__Host-inventory-session");
  });

  afterAll(async () => {
    if (database && administrator && employee) {
      await database.account.deleteMany({
        where: {
          OR: [{ id: administrator.id }, { employeeRef: { endsWith: prefix } }],
        },
      });
      await database.employee.deleteMany({
        where: { employeeRef: { endsWith: prefix } },
      });
    }
    await app?.close();
  });

  test("requires an active session and grants staff only their own identity", async () => {
    await client().get("/api/auth/session").expect(401);
    const token = await employeeSession();
    const result = await client()
      .get("/api/auth/session")
      .set("Cookie", token)
      .expect(200);
    expect(result.body).toMatchObject({ id: employee.id, roles: ["EMPLOYEE"] });
    expect(result.body).not.toHaveProperty("passwordHash");
    expect(result.body).not.toHaveProperty("objectId");
    await client().get("/api/admin/accounts").set("Cookie", token).expect(403);
    await client()
      .patch(`/api/admin/accounts/${employee.id}`)
      .set("Cookie", token)
      .set("Origin", origin)
      .send({ roles: ["SUPER_ADMIN"] })
      .expect(403);
  });

  test("binds callback to the browser and state and consumes a successful flow once", async () => {
    const flow = await begin();
    const count = exchanges;
    const wrongState = await callback(
      flow,
      "employee",
      randomBytes(32).toString("base64url"),
    );
    expect(wrongState.headers.location).toBe("/?signin=failed");
    const wrongCookie = await callback(
      {
        ...flow,
        browser: `__Host-inventory-oidc=${randomBytes(32).toString("base64url")}`,
      },
      "employee",
    );
    expect(wrongCookie.headers.location).toBe("/?signin=failed");
    expect(exchanges).toBe(count);
    const first = await callback(flow, "employee");
    const replay = await callback(flow, "employee");
    expect(first.headers.location).toBe("/");
    expect(replay.headers.location).toBe("/?signin=failed");
    expect(exchanges).toBe(count + 1);
  });

  test("denies an expired flow, an unknown identity, a wrong tenant and a provider failure", async () => {
    const expired = await begin();
    await database.oidcFlow.updateMany({
      where: { state: expired.state },
      data: { expiresAt: new Date(0) },
    });
    expect((await callback(expired, "employee")).headers.location).toBe(
      "/?signin=failed",
    );
    for (const code of ["unknown", "other-tenant", "rejected"]) {
      const result = await callback(await begin(), code);
      expect(result.headers.location).toBe("/?signin=failed");
      expect(result.headers["set-cookie"].join(",")).not.toContain(
        "__Host-inventory-session",
      );
    }
  });

  test("provisions employee-only identities and rejects duplicate links and unknown fields", async () => {
    const payload = {
      employeeRef: `new-${prefix}`,
      displayName: "Synthetic new employee",
      objectId: randomUUID(),
    };
    const post = (body) =>
      client()
        .post("/api/admin/accounts")
        .set("Origin", origin)
        .set("Cookie", adminCookie)
        .send(body);
    await post({ ...payload, roles: ["SUPER_ADMIN"] }).expect(400);
    const created = await post(payload).expect(201);
    expect(created.body.roles).toEqual(["EMPLOYEE"]);
    await post({ ...payload, employeeRef: `duplicate-${prefix}` }).expect(409);
    let after;
    let found = false;
    do {
      const page = await client()
        .get("/api/admin/accounts")
        .query(after ? { after } : {})
        .set("Cookie", adminCookie)
        .expect(200);
      found = page.body.items.some((item) => item.id === created.body.id);
      expect(JSON.stringify(page.body)).not.toContain("passwordHash");
      after = page.body.nextCursor;
    } while (!found && after);
    expect(found).toBe(true);
  });

  test("revokes all active sessions on role change, deactivation and departure", async () => {
    const first = await employeeSession();
    const second = await employeeSession();
    await adminPatch({ roles: ["EMPLOYEE", "HR"] }).expect(200);
    for (const token of [first, second])
      await client().get("/api/auth/session").set("Cookie", token).expect(401);
    const promoted = await employeeSession();
    await client().get("/api/auth/session").set("Cookie", promoted).expect(200);
    await adminPatch({ enabled: false }).expect(200);
    await client().get("/api/auth/session").set("Cookie", promoted).expect(401);
    expect((await callback(await begin(), "employee")).headers.location).toBe(
      "/?signin=failed",
    );
    await adminPatch({ enabled: true, employmentStatus: "LEAVING" }).expect(
      200,
    );
    expect((await callback(await begin(), "employee")).headers.location).toBe(
      "/?signin=failed",
    );
    await adminPatch({
      employmentStatus: "ACTIVE",
      roles: ["EMPLOYEE"],
    }).expect(200);
    expect(
      await database.auditEvent.count({
        where: { actorId: administrator.id, action: "account.access_updated" },
      }),
    ).toBe(4);
  });

  test("rejects foreign or missing origins, protects emergency accounts and revokes logout server-side", async () => {
    await adminPatch(
      { enabled: false },
      employee.id,
      "https://untrusted.example",
    ).expect(403);
    await adminPatch({ enabled: false }, administrator.id).expect(403);
    const token = await employeeSession();
    await client().post("/api/auth/logout").set("Cookie", token).expect(403);
    await client().get("/api/auth/session").set("Cookie", token).expect(200);
    await client()
      .post("/api/auth/logout")
      .set("Origin", origin)
      .set("Cookie", token)
      .expect(204);
    await client().get("/api/auth/session").set("Cookie", token).expect(401);
  });

  test("rejects expired sessions even when the account remains active", async () => {
    const token = await employeeSession();
    await database.appSession.updateMany({
      where: { accountId: employee.id },
      data: { expiresAt: new Date(0) },
    });
    await client().get("/api/auth/session").set("Cookie", token).expect(401);
  });

  test("rate limits emergency failures and avoids disclosing account existence", async () => {
    const attempt = (name) =>
      client()
        .post("/api/auth/emergency")
        .set("Origin", origin)
        .send({ login: name, password: "invalid-fixture" });
    for (let index = 0; index < 7; index++) {
      const denied = await attempt(
        index % 2 ? login : `unknown-${prefix}`,
      ).expect(401);
      expect(denied.body.message).toBe("Authentication is required.");
    }
    const exhausted = await attempt(login).expect(429);
    expect(exhausted.headers["retry-after"]).toBe("60");
  }, 15_000);
});
