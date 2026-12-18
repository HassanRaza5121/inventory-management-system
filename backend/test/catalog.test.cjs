const { randomUUID } = require("node:crypto");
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
const { newToken, tokenHash } = require("../dist/auth/tokens");

const origin = "https://inventory.example";
const suffix = randomUUID().slice(0, 6).toUpperCase();
const code = (name) => `${name}-${suffix}`;
const csv = (...rows) =>
  [
    "employee_ref,display_name,department_code,team_code,manager_ref",
    ...rows,
  ].join("\n");

describe("directory and inventory catalog", () => {
  let app;
  let database;
  let admin;
  let store;
  let buyer;
  let employee;
  const tenantId = randomUUID();

  function api(method, path, token = admin, source = origin) {
    const query = request(app.getHttpServer())
      [method](path)
      .set("Origin", source);
    return token
      ? query.set("Cookie", `__Host-inventory-session=${token}`)
      : query;
  }
  async function create(resource, name, values = {}) {
    return api("post", `/api/catalog/${resource}`)
      .send({ code: code(name), name, ...values })
      .expect(201);
  }
  async function person(name, role) {
    const reference = code(name);
    const account = await database.account.create({
      data: {
        employee: { create: { employeeRef: reference, displayName: name } },
        displayName: name,
        roles: [role],
        tenantId,
        objectId: randomUUID(),
      },
    });
    const token = newToken();
    await database.appSession.create({
      data: {
        tokenHash: tokenHash(token),
        accountId: account.id,
        expiresAt: new Date(Date.now() + 1_800_000),
      },
    });
    return token;
  }

  beforeAll(async () => {
    app = await createApp(
      readEnvironment({
        DATABASE_URL: process.env.TEST_DATABASE_URL,
        AUTH_PUBLIC_ORIGIN: origin,
      }),
    );
    await app.init();
    database = app.get(DatabaseService);
    admin = await person("ADMIN", "SUPER_ADMIN");
    store = await person("STORE", "STORE_ADMIN");
    buyer = await person("BUYER", "PROCUREMENT");
    employee = await person("STAFF", "EMPLOYEE");
    await create("org-units", "ENG", { kind: "DEPARTMENT" });
    await create("org-units", "WEB", { kind: "TEAM", parentCode: code("ENG") });
    await create("org-units", "FIN", { kind: "DEPARTMENT" });
  });
  afterAll(async () => app?.close());

  test("keeps catalog writes and employee directory limited to designated roles and origin", async () => {
    await api("get", "/api/catalog/locations", null).expect(401);
    await api("get", "/api/catalog/locations", employee).expect(403);
    await api("get", "/api/directory/employees", store).expect(403);
    await api("get", "/api/catalog/locations", store).expect(200);
    await api("post", "/api/catalog/locations", store)
      .send({ code: code("HQ"), name: "Campus", kind: "BUILDING" })
      .expect(403);
    await api(
      "post",
      "/api/catalog/locations",
      admin,
      "https://different.example",
    )
      .send({ code: code("HQ"), name: "Campus", kind: "BUILDING" })
      .expect(403);
    await create("vendors", "DEMO", { countryCode: "pk" });
    const vendors = await api("get", "/api/catalog/vendors", buyer).expect(200);
    expect(
      vendors.body.items.find((row) => row.code === code("DEMO")).countryCode,
    ).toBe("PK");
    await api("get", "/api/catalog/vendors", store).expect(403);
    await api("post", "/api/catalog/vendors")
      .send({ code: code("DEMO"), name: "Duplicate" })
      .expect(409);
    await api("patch", `/api/catalog/vendors/${code("DEMO")}`)
      .send({ active: false })
      .expect(200);
  });

  test("retains an archived room while forbidding active children and an invalid location hierarchy", async () => {
    await create("locations", "HQ", { kind: "BUILDING" });
    await create("locations", "F1", { kind: "FLOOR", parentCode: code("HQ") });
    await create("locations", "LAB", { kind: "ROOM", parentCode: code("F1") });
    await create("locations", "RACK", { kind: "BIN", parentCode: code("LAB") });
    await api("post", "/api/catalog/locations")
      .send({
        code: code("WRONG"),
        name: "Wrong level",
        kind: "ROOM",
        parentCode: code("HQ"),
      })
      .expect(409);
    await api("patch", `/api/catalog/locations/${code("LAB")}`)
      .send({ active: false })
      .expect(409);
    await api("patch", `/api/catalog/locations/${code("RACK")}`)
      .send({ active: false })
      .expect(200);
    await api("patch", `/api/catalog/locations/${code("LAB")}`)
      .send({ active: false })
      .expect(200);
    await api("post", "/api/catalog/locations")
      .send({
        code: code("NEW-BIN"),
        name: "New bin",
        kind: "BIN",
        parentCode: code("LAB"),
      })
      .expect(409);
    const active = await api("get", "/api/catalog/locations")
      .query({ search: code("LAB") })
      .expect(200);
    expect(active.body.items).toEqual([]);
    const archived = await api("get", "/api/catalog/locations")
      .query({ search: code("LAB"), activity: "archived" })
      .expect(200);
    expect(archived.body.items[0]).toMatchObject({
      code: code("LAB"),
      parentCode: code("F1"),
      active: false,
    });
    await api("patch", `/api/catalog/locations/${code("RACK")}`)
      .send({ active: true })
      .expect(409);
  });

  test("hides license definitions and category search results from stores", async () => {
    await create("groups", "TECH");
    await create("categories", "LAPTOP", {
      kind: "ASSET",
      parentCode: code("TECH"),
    });
    await create("categories", "ENTITLEMENT", {
      kind: "LICENSE",
      parentCode: code("TECH"),
    });
    await create("items", "HARDWARE", {
      parentCode: code("LAPTOP"),
      baseUnit: "unit",
    });
    await create("items", "LIC-ONLY", {
      parentCode: code("ENTITLEMENT"),
      baseUnit: "seat",
    });
    const adminResults = await api("get", "/api/catalog/items")
      .query({ search: code("LIC-ONLY") })
      .expect(200);
    expect(adminResults.body.items[0]).toMatchObject({
      category: { kind: "LICENSE" },
    });
    const items = await api("get", "/api/catalog/items", store)
      .query({ search: code("LIC-ONLY"), activity: "all" })
      .expect(200);
    const categories = await api("get", "/api/catalog/categories", store)
      .query({ search: code("ENTITLEMENT") })
      .expect(200);
    expect(items.body).toEqual({ items: [], nextCursor: null });
    expect(categories.body).toEqual({ items: [], nextCursor: null });
    await api("patch", `/api/catalog/categories/${code("LAPTOP")}`)
      .send({ kind: "CONSUMABLE" })
      .expect(400);
    await api("patch", `/api/catalog/categories/${code("LAPTOP")}`)
      .send({ active: false })
      .expect(409);
  });

  test("preserves staff history and rejects reporting cycles and archiving an enabled account", async () => {
    await api("post", "/api/directory/employees")
      .send({
        employeeRef: code("MANAGER"),
        displayName: "Synthetic manager",
        orgUnitCode: code("ENG"),
      })
      .expect(201);
    await api("post", "/api/directory/employees")
      .send({
        employeeRef: code("REPORT"),
        displayName: "Synthetic report",
        orgUnitCode: code("WEB"),
        managerRef: code("MANAGER"),
      })
      .expect(201);
    await api("post", "/api/directory/employees")
      .send({
        employeeRef: code("REPORT").toLowerCase(),
        displayName: "Case duplicate",
      })
      .expect(409);
    await api("patch", `/api/directory/employees/${code("MANAGER")}`)
      .send({ managerRef: code("REPORT") })
      .expect(409);
    await api("patch", `/api/directory/employees/${code("MANAGER")}`)
      .send({ active: false })
      .expect(409);
    await api("patch", `/api/directory/employees/${code("STAFF")}`)
      .send({ active: false })
      .expect(409);
    await api("patch", `/api/directory/employees/${code("REPORT")}`)
      .send({ managerRef: null })
      .expect(200);
    await api("patch", `/api/directory/employees/${code("MANAGER")}`)
      .send({ active: false })
      .expect(200);
    expect(
      await database.employee.findUnique({
        where: { employeeRef: code("MANAGER") },
      }),
    ).toMatchObject({ active: false, orgUnitCode: code("ENG") });
  });

  function preview(contents, token = admin) {
    return api("post", "/api/directory/employees/import/preview", token).send({
      csv: contents,
    });
  }
  function commit(contents, previewToken, token = admin) {
    return api("post", "/api/directory/employees/import/commit", token).send({
      csv: contents,
      previewToken,
    });
  }

  test("provides row errors and writes no employees for invalid or cyclic imports", async () => {
    const content = csv(
      `${code("GOOD")},One,${code("ENG")},,`,
      `${code("BAD")},Two,${code("FIN")},${code("WEB")},`,
      `${code("GOOD").toLowerCase()},Duplicate,${code("ENG")},,`,
      `${code("C1")},Three,${code("ENG")},,${code("C2")}`,
      `${code("C2")},Four,${code("ENG")},,${code("C1")}`,
    );
    const result = await preview(content).expect(201);
    expect(result.body.valid).toBe(false);
    expect(result.body).not.toHaveProperty("previewToken");
    expect(result.body.issues.map((issue) => issue.row)).toEqual([3, 4, 5, 6]);
    expect(
      await database.employee.findUnique({
        where: { employeeRef: code("GOOD") },
      }),
    ).toBeNull();
    const unexpected = await preview(
      "employee_ref,display_name,roles\nabc,Test,SUPER_ADMIN",
    ).expect(201);
    expect(unexpected.body.valid).toBe(false);
    await preview(content, store).expect(403);
  });

  test("binds a preview to one administrator, file and current directory version", async () => {
    const content = csv(`${code("STALE")},Original,${code("ENG")},,`);
    const result = await preview(content).expect(201);
    const token = result.body.previewToken;
    expect(result.body).toMatchObject({ valid: true, created: 1 });
    await commit(content.replace("Original", "Changed"), token).expect(409);
    const secondAdmin = await person("SECOND-ADMIN", "SUPER_ADMIN");
    await commit(content, token, secondAdmin).expect(409);
    await api("patch", `/api/catalog/org-units/${code("ENG")}`)
      .send({ name: "Engineering" })
      .expect(200);
    await commit(content, token).expect(409);
    expect(
      await database.employee.findUnique({
        where: { employeeRef: code("STALE") },
      }),
    ).toBeNull();
    const expired = await preview(content).expect(201);
    await database.employeeImport.update({
      where: { tokenHash: tokenHash(expired.body.previewToken) },
      data: { expiresAt: new Date(0) },
    });
    await commit(content, expired.body.previewToken).expect(409);
  });

  test("upserts in one audit batch, resolves same-file managers and preserves disabled Entra accounts", async () => {
    const account = await database.account.update({
      where: { employeeRef: code("STAFF") },
      data: { enabled: false, roles: ["EMPLOYEE", "HR"] },
    });
    const content =
      "\ufeff" +
      csv(
        `${code("NEW")},New staff,${code("ENG")},${code("WEB")},${code("LEAD")}`,
        `${code("STAFF")},"Updated, staff",${code("ENG")},,`,
        `${code("LEAD")},Lead,${code("ENG")},,`,
      );
    const checked = await preview(content).expect(201);
    expect(checked.body).toMatchObject({
      valid: true,
      created: 2,
      existing: 1,
    });
    expect(
      await database.employee.findUnique({
        where: { employeeRef: code("LEAD") },
      }),
    ).toBeNull();
    const token = checked.body.previewToken;
    const [first, retry] = await Promise.all([
      commit(content, token).expect(201),
      commit(content, token).expect(201),
    ]);
    expect(first.body).toMatchObject({ created: 2, updated: 1 });
    expect(retry.body).toEqual(first.body);
    expect(
      await database.employee.findUnique({
        where: { employeeRef: code("NEW") },
      }),
    ).toMatchObject({ managerRef: code("LEAD"), orgUnitCode: code("WEB") });
    expect(
      await database.employee.findUnique({
        where: { employeeRef: code("STAFF") },
      }),
    ).toMatchObject({ displayName: "Updated, staff" });
    expect(
      await database.account.findUnique({ where: { id: account.id } }),
    ).toMatchObject({
      enabled: false,
      roles: ["EMPLOYEE", "HR"],
      tenantId: account.tenantId,
      objectId: account.objectId,
    });
    expect(
      await database.employee.findUnique({
        where: { employeeRef: code("BUYER") },
      }),
    ).toMatchObject({ active: true });
    expect(
      await database.auditEvent.count({
        where: {
          action: "employee.import_committed",
          entityId: first.body.batchId,
        },
      }),
    ).toBe(1);
  });
});
