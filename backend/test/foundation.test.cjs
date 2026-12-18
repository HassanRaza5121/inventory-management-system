const { randomUUID } = require("node:crypto");
const {
  describe,
  test,
  expect,
  beforeAll,
  afterAll,
} = require("@jest/globals");
const request = require("supertest");
const { createApp } = require("../dist/app");
const { AuditService } = require("../dist/audit/audit.service");
const { DatabaseService } = require("../dist/database/database.service");
const { readEnvironment } = require("../dist/config/environment");

describe("environment", () => {
  test("rejects invalid database configuration without echoing its value", () => {
    expect(() => readEnvironment({ DATABASE_URL: "invalid" })).toThrow(
      "DATABASE_URL must be a PostgreSQL connection URL",
    );
  });

  test("requires a development loopback listener to expose API docs", () => {
    expect(() =>
      readEnvironment({
        DATABASE_URL: "postgresql://localhost/inventory",
        NODE_ENV: "development",
        API_HOST: "0.0.0.0",
        API_DOCS_ENABLED: "true",
      }),
    ).toThrow("API docs require development mode and a loopback API listener");
  });
});

describe("foundation with PostgreSQL", () => {
  let app;
  let database;
  let audit;
  const testEnvironment = {
    ...process.env,
    DATABASE_URL: process.env.TEST_DATABASE_URL,
  };

  beforeAll(async () => {
    app = await createApp(readEnvironment(testEnvironment));
    await app.init();
    database = app.get(DatabaseService);
    audit = app.get(AuditService);
  });

  afterAll(async () => app?.close());

  test("serves liveness and readiness and assigns its own request ID", async () => {
    const live = await request(app.getHttpServer())
      .get("/api/health/live")
      .set("x-request-id", "external-value")
      .expect(200, { status: "ok" });
    expect(live.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(live.headers["cache-control"]).toBe("no-store");

    await request(app.getHttpServer())
      .get("/api/health/ready")
      .expect(200, { status: "ok" });
  });

  test("returns a safe error envelope and keeps docs and audit private by default", async () => {
    for (const path of ["/api/docs", "/api/audit-events"]) {
      const result = await request(app.getHttpServer()).get(path).expect(404);
      expect(result.body).toEqual({
        statusCode: 404,
        message: "The resource was not found.",
        requestId: result.headers["x-request-id"],
      });
    }
  });

  test("enables Swagger only with explicit development settings", async () => {
    const docsApp = await createApp(
      readEnvironment({
        ...testEnvironment,
        NODE_ENV: "development",
        API_HOST: "127.0.0.1",
        API_DOCS_ENABLED: "true",
      }),
    );
    try {
      await docsApp.init();
      await request(docsApp.getHttpServer()).get("/api/docs").expect(200);
      const result = await request(docsApp.getHttpServer())
        .get("/api/docs-json")
        .expect(200);
      expect(result.body.paths["/api/health/ready"]).toBeDefined();
    } finally {
      await docsApp.close();
    }
  });

  test("stays live when the target database lacks the migration", async () => {
    const otherDatabase = new URL(testEnvironment.DATABASE_URL);
    otherDatabase.pathname = "/postgres";
    const unreadyApp = await createApp(
      readEnvironment({
        ...testEnvironment,
        DATABASE_URL: otherDatabase.href,
      }),
    );
    try {
      await unreadyApp.init();
      await request(unreadyApp.getHttpServer())
        .get("/api/health/live")
        .expect(200);
      const result = await request(unreadyApp.getHttpServer())
        .get("/api/health/ready")
        .expect(503);
      expect(result.body).toEqual({
        statusCode: 503,
        message: "A required service is unavailable.",
        requestId: result.headers["x-request-id"],
      });
    } finally {
      await unreadyApp.close();
    }
  });

  test("records an audit event through the caller transaction and rolls it back on failure", async () => {
    const event = {
      actorId: null,
      action: "test.rolled_back",
      entityType: "test",
      entityId: "fixture",
      requestId: randomUUID(),
    };
    await expect(
      database.$transaction(async (transaction) => {
        await audit.append(transaction, event);
        throw new Error("forced rollback");
      }),
    ).rejects.toThrow("forced rollback");
    expect(
      await database.auditEvent.count({
        where: { requestId: event.requestId },
      }),
    ).toBe(0);
  });

  test("persisted audit events reject update, delete and truncate", async () => {
    const event = {
      actorId: "synthetic-operator",
      action: "test.created",
      entityType: "test",
      entityId: "fixture",
      requestId: randomUUID(),
    };
    await database.$transaction((transaction) =>
      audit.append(transaction, event),
    );
    const saved = await database.auditEvent.findFirstOrThrow({
      where: { requestId: event.requestId },
    });

    const mutations = [
      () =>
        database.$executeRaw`UPDATE "audit_events" SET "action" = 'changed' WHERE "id" = ${saved.id}::uuid`,
      () =>
        database.$executeRaw`DELETE FROM "audit_events" WHERE "id" = ${saved.id}::uuid`,
      () =>
        database.$transaction(async (transaction) => {
          await transaction.$executeRaw`TRUNCATE TABLE "audit_events"`;
          throw new Error("The audit trigger failed to block truncate");
        }),
    ];
    for (const mutate of mutations) {
      await expect(mutate()).rejects.toMatchObject({
        code: "P2010",
        meta: {
          driverAdapterError: { message: "Audit events are append-only" },
        },
      });
    }
    expect(
      await database.auditEvent.findUnique({ where: { id: saved.id } }),
    ).toEqual(saved);
  });
});
