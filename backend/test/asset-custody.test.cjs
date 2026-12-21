const { randomUUID } = require("node:crypto");
const { unzipSync, strFromU8 } = require("fflate");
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

const { addDays, officeToday } = require("../dist/deadlines/calendar");

const origin = "https://inventory.example";
const suffix = randomUUID().slice(0, 6).toUpperCase();
const code = (name) => `${name}-${suffix}`;
const group = code("IT");
const category = code("LAP");
const laptop = code("LAPTOP");
const spare = code("SPARE");
const office = code("OFFICE");
const stagedRoom = code("STAGED");
const tenantId = randomUUID();

describe("asset custody", () => {
  let app;
  let database;
  let store;
  let secondStore;
  let employee;
  let colleague;
  let executive;
  let administrator;

  async function person(role, label) {
    const employeeRef = code(label);
    const actor = await database.account.create({
      data: {
        employee: { create: { employeeRef, displayName: label } },
        displayName: label,
        tenantId,
        objectId: randomUUID(),
        roles: Array.isArray(role) ? role : [role],
      },
    });
    const token = newToken();
    await database.appSession.create({
      data: {
        accountId: actor.id,
        tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + 1_800_000),
      },
    });
    return { token, id: actor.id, ref: employeeRef };
  }

  function api(method, path, actor = store, source = origin) {
    const call = request(app.getHttpServer())
      [method](path)
      .set("Origin", source);
    return actor
      ? call.set("Cookie", `__Host-inventory-session=${actor.token}`)
      : call;
  }

  function registration(patch = {}) {
    return {
      requestKey: randomUUID(),
      itemCode: laptop,
      locationCode: spare,
      condition: "GOOD",
      ...patch,
    };
  }

  async function register(patch = {}) {
    const result = await api("post", "/api/assets")
      .send(registration(patch))
      .expect(201);
    return result.body;
  }

  function issue(
    asset,
    assignee = employee,
    actor = store,
    locationCode = office,
  ) {
    return api("post", `/api/assets/${asset.id}/issue`, actor).send({
      employeeRef: assignee.ref,
      expectedVersion: asset.version,
      locationCode,
    });
  }

  function accept(id, condition = "GOOD", locationCode = spare) {
    return api("post", `/api/assets/handovers/${id}/return`).send({
      locationCode,
      condition,
    });
  }

  function receipt(id, actor) {
    return api("get", `/api/assets/handovers/${id}/receipt`, actor)
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => callback(null, Buffer.concat(chunks)));
      });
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
    store = await person("STORE_ADMIN", "STORE");
    secondStore = await person("STORE_ADMIN", "STORE2");
    employee = await person("EMPLOYEE", "EMP");
    colleague = await person("EMPLOYEE", "OTHER");
    executive = await person("EXECUTIVE", "EXEC");
    administrator = await person("SUPER_ADMIN", "ADMIN");
    await database.itemGroup.create({
      data: { code: group, name: "Synthetic IT" },
    });
    await database.itemCategory.createMany({
      data: [
        {
          code: category,
          name: "Synthetic laptops",
          kind: "ASSET",
          parentCode: group,
        },
        {
          code: code("MON"),
          name: "Synthetic monitors",
          kind: "ASSET",
          parentCode: group,
        },
        {
          code: code("STATIONERY"),
          name: "Synthetic consumables",
          kind: "CONSUMABLE",
          parentCode: group,
        },
      ],
    });
    await database.itemDefinition.createMany({
      data: [
        {
          code: laptop,
          name: "Synthetic laptop",
          baseUnit: "unit",
          parentCode: category,
        },
        {
          code: code("MONITOR"),
          name: "Synthetic monitor",
          baseUnit: "unit",
          parentCode: code("MON"),
        },
        {
          code: code("PEN"),
          name: "Synthetic pen",
          baseUnit: "each",
          parentCode: code("STATIONERY"),
        },
      ],
    });
    await database.location.create({
      data: { code: code("HQ"), name: "Synthetic building", kind: "BUILDING" },
    });
    await database.location.create({
      data: {
        code: code("F1"),
        name: "Synthetic floor",
        kind: "FLOOR",
        parentCode: code("HQ"),
      },
    });
    await database.location.createMany({
      data: [
        {
          code: spare,
          name: "Synthetic storage",
          kind: "ROOM",
          parentCode: code("F1"),
        },
        {
          code: office,
          name: "Synthetic office",
          kind: "AREA",
          parentCode: code("F1"),
        },
        {
          code: stagedRoom,
          name: "Synthetic overflow",
          kind: "ROOM",
          parentCode: code("F1"),
        },
      ],
    });
  });
  afterAll(async () => app?.close());

  test("assigns permanent sequential tags per group and category under concurrent registration", async () => {
    const [first, second] = await Promise.all([register(), register()]);
    expect([first.tag, second.tag].sort()).toEqual([
      `${group}.${category}.000001`,
      `${group}.${category}.000002`,
    ]);
    const monitor = await register({ itemCode: code("MONITOR") });
    expect(monitor.tag).toBe(`${group}.${code("MON")}.000001`);
    await expect(
      database.asset.update({
        where: { id: first.id },
        data: { tag: "CHANGED" },
      }),
    ).rejects.toThrow();
    expect(
      (await database.asset.findUniqueOrThrow({ where: { id: first.id } })).tag,
    ).toBe(first.tag);
  });

  test("retries registration safely and finds case-insensitive legacy IDs and serial numbers", async () => {
    const payload = registration({
      serial: `Serial-${suffix}`,
      legacyIdentifier: `Legacy-${suffix}`,
    });
    const [result, replay] = await Promise.all([
      api("post", "/api/assets").send(payload).expect(201),
      api("post", "/api/assets").send(payload).expect(201),
    ]);
    expect(replay.body.id).toBe(result.body.id);
    expect(replay.body).not.toHaveProperty("registrationHash");
    expect(
      await database.auditEvent.count({
        where: { action: "asset.registered", entityId: result.body.id },
      }),
    ).toBe(1);
    await api("post", "/api/assets")
      .send({ ...payload, condition: "FAIR" })
      .expect(409);
    await api("post", "/api/assets", secondStore).send(payload).expect(409);
    await api("post", "/api/assets")
      .send(registration({ serial: payload.serial.toLowerCase() }))
      .expect(409);
    await api("post", "/api/assets")
      .send(
        registration({
          legacyIdentifier: payload.legacyIdentifier.toLowerCase(),
        }),
      )
      .expect(409);
    for (const search of [
      payload.serial.toLowerCase(),
      payload.legacyIdentifier.toLowerCase(),
    ]) {
      const found = await api("get", "/api/assets")
        .query({ search })
        .expect(200);
      expect(found.body.items.map((asset) => asset.id)).toEqual([
        result.body.id,
      ]);
    }
  });

  test("limits register, lookup and custody operations by role and origin", async () => {
    const asset = await register();
    await api("get", "/api/assets", null).expect(401);
    await api("get", "/api/assets", employee)
      .query({ search: asset.tag })
      .expect(403);
    await api("get", `/api/assets/${asset.id}`, employee).expect(403);
    await api("get", "/api/assets/recipients", employee).expect(403);
    await api("get", "/api/assets", executive).expect(200);
    await api("get", "/api/assets", administrator).expect(403);
    await api("post", "/api/assets", executive)
      .send(registration())
      .expect(403);
    await issue(asset, employee, administrator).expect(403);
    await api("post", "/api/assets", store, "https://other.example")
      .send(registration())
      .expect(403);
    const choices = await api("get", "/api/assets/item-options")
      .query({ search: code("PEN") })
      .expect(200);
    expect(choices.body.items).toEqual([]);
    await api("post", "/api/assets")
      .send(registration({ itemCode: code("PEN") }))
      .expect(409);
    await api("post", "/api/assets")
      .send(registration({ locationCode: code("HQ") }))
      .expect(409);
  });

  test("serializes concurrent issues and enforces exactly one open holder in PostgreSQL", async () => {
    const asset = await register();
    const outcomes = await Promise.all([
      issue(asset),
      issue(asset, colleague, secondStore),
    ]);
    expect(outcomes.map((result) => result.status).sort()).toEqual([201, 409]);
    const assignment = outcomes.find((result) => result.status === 201).body;
    const saved = await database.asset.findUniqueOrThrow({
      where: { id: asset.id },
    });
    expect(saved).toMatchObject({
      status: "ASSIGNED",
      version: 1,
      physicalLocationCode: office,
    });
    expect(
      await database.assetAssignment.count({
        where: { assetId: asset.id, returnedAt: null },
      }),
    ).toBe(1);
    expect(
      await database.auditEvent.count({
        where: { action: "asset.issued", entityId: asset.id },
      }),
    ).toBe(1);
    const data = {
      assetId: asset.id,
      custodianName: "Synthetic",
      issuedById: store.id,
      issuedByName: "Store",
      issueCondition: "GOOD",
      issueLocationCode: office,
    };
    await expect(
      database.assetAssignment.create({
        data: { ...data, employeeRef: employee.ref },
      }),
    ).rejects.toThrow();
    const another = await register();
    await expect(
      database.assetAssignment.create({
        data: { ...data, assetId: another.id },
      }),
    ).rejects.toThrow();
    await expect(
      database.assetAssignment.create({
        data: {
          ...data,
          assetId: another.id,
          employeeRef: employee.ref,
          custodyLocationCode: office,
        },
      }),
    ).rejects.toThrow();
    expect(assignment.issueLocationCode).toBe(office);
  });

  test("restricts acknowledgments, history and PDF to the recipient or authorized reviewer", async () => {
    const asset = await register({ serial: `Receipt-${suffix}` });
    const issued = (await issue(asset).expect(201)).body;
    const employeeList = await api("get", "/api/assets/mine", employee).expect(
      200,
    );
    expect(
      employeeList.body.items.find((row) => row.id === issued.id).asset.tag,
    ).toBe(asset.tag);
    const colleaguesList = await api(
      "get",
      "/api/assets/mine",
      colleague,
    ).expect(200);
    expect(colleaguesList.body.items.some((row) => row.id === issued.id)).toBe(
      false,
    );
    await api("get", "/api/assets/mine", colleague)
      .query({ after: issued.id })
      .expect(404);
    await receipt(issued.id, colleague).expect(404);
    await api("post", `/api/assets/handovers/${issued.id}/response`, store)
      .send({ response: "ACKNOWLEDGED" })
      .expect(404);
    await api(
      "post",
      `/api/assets/handovers/${issued.id}/response`,
      employee,
      "https://other.example",
    )
      .send({ response: "ACKNOWLEDGED" })
      .expect(403);
    await api("post", `/api/assets/handovers/${issued.id}/response`, employee)
      .send({ response: "ACKNOWLEDGED" })
      .expect(201);
    await api("post", `/api/assets/handovers/${issued.id}/response`, employee)
      .send({ response: "ACKNOWLEDGED" })
      .expect(409);
    const pdf = await receipt(issued.id, employee)
      .expect("Content-Type", /application\/pdf/)
      .expect("Cache-Control", "no-store")
      .expect(200);
    expect(pdf.body.subarray(0, 4).toString()).toBe("%PDF");
    await receipt(issued.id, executive).expect(200);

    await accept(issued.id, "FAIR").expect(201);
    const returned = (
      await api("get", `/api/assets/${asset.id}`, executive).expect(200)
    ).body;
    expect(returned.asset).toMatchObject({
      status: "IN_STOCK",
      condition: "FAIR",
      physicalLocationCode: spare,
      version: 2,
    });
    expect(returned.history.items[0]).toMatchObject({
      id: issued.id,
      response: "ACKNOWLEDGED",
      returnCondition: "FAIR",
    });
    await issue(asset, colleague).expect(409);
    const later = (await issue(returned.asset, colleague).expect(201)).body;
    await accept(issued.id).expect(409);
    const oldView = await api("get", "/api/assets/mine", employee).expect(200);
    const ownAssignment = oldView.body.items.find(
      (row) => row.id === issued.id,
    );
    expect(ownAssignment).not.toHaveProperty("asset.physicalLocationCode");
    expect(oldView.body.items.some((row) => row.id === later.id)).toBe(false);
    await receipt(later.id, employee).expect(404);
    expect(
      await database.assetAssignment.count({
        where: { id: later.id, returnedAt: null },
      }),
    ).toBe(1);
  });

  test("records disputes and prevents a damaged return from becoming available", async () => {
    const asset = await register();
    const assignment = (await issue(asset).expect(201)).body;
    const respond = (input) =>
      api(
        "post",
        `/api/assets/handovers/${assignment.id}/response`,
        employee,
      ).send(input);
    await respond({ response: "DISPUTED" }).expect(400);
    await respond({
      response: "DISPUTED",
      reason: "  Synthetic condition discrepancy  ",
    }).expect(201);
    await accept(assignment.id, "DAMAGED").expect(201);
    const details = (await api("get", `/api/assets/${asset.id}`).expect(200))
      .body;
    expect(details.asset).toMatchObject({
      status: "UNDER_MAINTENANCE",
      condition: "DAMAGED",
    });
    expect(details.history.items[0]).toMatchObject({
      response: "DISPUTED",
      responseReason: "Synthetic condition discrepancy",
      returnCondition: "DAMAGED",
    });
    await issue(details.asset).expect(409);
    await expect(
      database.asset.update({
        where: { id: asset.id },
        data: { status: "IN_STOCK" },
      }),
    ).rejects.toThrow();
  });

  test("rejects archived storage and disabled employees without altering stock custody", async () => {
    const asset = await register({ locationCode: stagedRoom });
    await api("patch", `/api/catalog/locations/${stagedRoom}`, administrator)
      .send({ active: false })
      .expect(200);
    await api("post", "/api/assets")
      .send(registration({ locationCode: stagedRoom }))
      .expect(409);
    await issue(asset).expect(409);
    await database.account.update({
      where: { id: colleague.id },
      data: { enabled: false },
    });
    const another = await register();
    await issue(another, colleague).expect(409);
    expect(
      await database.assetAssignment.count({ where: { assetId: another.id } }),
    ).toBe(0);
    expect(
      await database.asset.findUniqueOrThrow({ where: { id: another.id } }),
    ).toMatchObject({ status: "IN_STOCK", version: 0 });
  });
  test("transfers custody once and scopes the new department handover to its delegate", async () => {
    const departmentCode = code("DEPT");
    const delegate = await person("EMPLOYEE", "DELEGATE");
    await database.orgUnit.create({
      data: {
        code: departmentCode,
        name: "Synthetic department",
        kind: "DEPARTMENT",
      },
    });
    await database.employee.update({
      where: { employeeRef: delegate.ref },
      data: { orgUnitCode: departmentCode },
    });
    const asset = await register();
    const first = (await issue(asset).expect(201)).body;
    const original = await database.asset.findUnique({
      where: { id: asset.id },
    });
    const transfer = (actor, recipient = delegate) =>
      api("post", `/api/assets/${asset.id}/transfer`, actor).send({
        assignmentId: first.id,
        expectedVersion: original.version,
        departmentCode,
        delegateRef: recipient.ref,
        locationCode: office,
        reason: "Department redeployment",
      });
    await transfer(store, colleague).expect(409);
    const results = await Promise.all([transfer(store), transfer(secondStore)]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    const next = results.find((result) => result.status === 201).body;
    const chain = await database.assetAssignment.findMany({
      where: { assetId: asset.id },
      orderBy: { issuedAt: "asc" },
    });
    expect(chain).toHaveLength(2);
    expect(chain.find((row) => row.id === first.id)).toMatchObject({
      transferredAt: expect.any(Date),
      returnedAt: null,
    });
    expect(chain.find((row) => row.id === next.id)).toMatchObject({
      transferFromId: first.id,
      delegateRef: delegate.ref,
    });
    const own = await api("get", "/api/assets/mine", employee).expect(200);
    expect(own.body.items.find((row) => row.id === first.id)).toMatchObject({
      transferReason: null,
      transferredAt: expect.any(String),
    });
    expect(own.body.items.some((row) => row.id === next.id)).toBe(false);
    await accept(first.id).expect(409);
    const respond = (actor) =>
      api("post", `/api/assets/handovers/${next.id}/response`, actor).send({
        response: "ACKNOWLEDGED",
      });
    await respond(employee).expect(404);
    await respond(delegate).expect(201);
    const pdf = (await receipt(next.id, delegate).expect(200)).body;
    await receipt(next.id, employee).expect(404);
    const upload = (actor, bytes) =>
      api("post", `/api/assets/handovers/${next.id}/evidence`, actor).attach(
        "file",
        bytes,
        { filename: "private-scan.pdf", contentType: "application/pdf" },
      );
    await upload(delegate, Buffer.from("invalid evidence")).expect(400);
    await upload(employee, pdf).expect(404);
    const evidence = (await upload(delegate, pdf).expect(201)).body;
    expect((await upload(store, pdf).expect(201)).body.id).toBe(evidence.id);
    const path = `/api/assets/handovers/${next.id}/evidence/${evidence.id}`;
    await api("get", path, employee).expect(404);
    await api("get", path, executive)
      .expect("Content-Type", "application/pdf")
      .expect("Content-Disposition", /attachment/)
      .expect(200);
    await accept(next.id).expect(201);
    expect(
      (await database.asset.findUnique({ where: { id: asset.id } })).status,
    ).toBe("IN_STOCK");
  });

  test("scopes offboarding and closes only after assets and IT access are cleared", async () => {
    const departmentCode = code("EXIT");
    const otherDepartment = code("SCOPE");
    const exiting = await person("EMPLOYEE", "EXITING");
    const hr = await person("HR", "HR");
    const otherHr = await person("HR", "HR2");
    const it = await person("IT_HEAD", "IT");
    await database.orgUnit.createMany({
      data: [
        {
          code: departmentCode,
          name: "Synthetic exit department",
          kind: "DEPARTMENT",
        },
        {
          code: otherDepartment,
          name: "Synthetic restricted department",
          kind: "DEPARTMENT",
        },
      ],
    });
    await database.employee.update({
      where: { employeeRef: exiting.ref },
      data: { orgUnitCode: departmentCode },
    });
    const asset = await register();
    const handover = (await issue(asset, exiting).expect(201)).body;
    const start = (actor) =>
      api("post", "/api/clearance", actor).send({
        employeeRef: exiting.ref,
        accessRequired: true,
      });
    await start(hr).expect(404);
    const coverage = (actor, employeeRef, department) =>
      api("post", "/api/clearance/coverage", actor).send({
        employeeRef,
        departmentCode: department,
        active: true,
      });
    await coverage(hr, hr.ref, departmentCode).expect(403);
    await coverage(administrator, hr.ref, departmentCode).expect(201);
    await coverage(administrator, otherHr.ref, otherDepartment).expect(201);
    const holdings = (
      await api("get", "/api/reports", hr)
        .query({ kind: "holdings", employeeRef: exiting.ref })
        .expect(200)
    ).body.rows;
    expect(holdings).toEqual([
      expect.objectContaining({ tag: asset.tag, department: departmentCode }),
    ]);
    expect(
      (
        await api("get", "/api/reports", otherHr)
          .query({ kind: "holdings", employeeRef: exiting.ref })
          .expect(200)
      ).body.rows,
    ).toEqual([]);
    const requestReturn = (actor) =>
      api(
        "post",
        `/api/assets/handovers/${handover.id}/return-request`,
        actor,
      ).send({ note: "Return equipment before departure" });
    await requestReturn(otherHr).expect(404);
    const requested = (await requestReturn(exiting).expect(201)).body;
    expect(
      (await requestReturn(exiting).expect(201)).body.returnRequestedAt,
    ).toBe(requested.returnRequestedAt);
    const queue = (
      await api("get", "/api/assets")
        .query({ returns: "requested" })
        .expect(200)
    ).body;
    expect(queue.items).toContainEqual(
      expect.objectContaining({ tag: asset.tag }),
    );
    const record = (await start(hr).expect(201)).body;
    await api("post", `/api/clearance/${record.id}/due`, otherHr)
      .send({ dueOn: "2024-01-02" })
      .expect(404);
    await api("post", `/api/clearance/${record.id}/due`, hr)
      .send({ dueOn: "2024-01-02" })
      .expect(201);
    expect(
      (await api("get", "/api/reminders", hr).expect(200)).body.items,
    ).toContainEqual(
      expect.objectContaining({ id: record.id, kind: "clearance" }),
    );
    expect(
      (await api("get", "/api/reminders", otherHr).expect(200)).body.items.some(
        (row) => row.id === record.id,
      ),
    ).toBe(false);
    await api("post", `/api/assets/handovers/${handover.id}/return-due`, hr)
      .send({ dueOn: "2024-01-02" })
      .expect(403);
    await api("post", `/api/assets/handovers/${handover.id}/return-due`)
      .send({ dueOn: "2024-01-02" })
      .expect(201);
    expect(
      (await api("get", "/api/reminders").expect(200)).body.items,
    ).toContainEqual(
      expect.objectContaining({ id: handover.id, kind: "return" }),
    );

    await start(hr).expect(409);
    await api("get", "/api/auth/session", exiting).expect(401);
    expect(
      await database.appSession.count({ where: { accountId: exiting.id } }),
    ).toBe(0);
    expect(
      (await database.account.findUnique({ where: { id: exiting.id } }))
        .employmentStatus,
    ).toBe("LEAVING");
    await issue(await register(), exiting).expect(409);
    await api("patch", `/api/admin/accounts/${exiting.id}`, administrator)
      .send({ enabled: true, employmentStatus: "ACTIVE" })
      .expect(409);
    const list = (actor) => api("get", "/api/clearance", actor).expect(200);
    expect((await list(otherHr)).body.items).toEqual([]);
    const waiting = (actor) =>
      api("get", "/api/clearance?view=it-pending", actor).expect(200);
    expect((await waiting(hr)).body.items).toEqual([
      expect.objectContaining({ id: record.id }),
    ]);
    expect((await waiting(otherHr)).body.items).toEqual([]);
    expect((await list(it)).body.items).toEqual([
      expect.objectContaining({
        id: record.id,
        outstandingAssets: null,
        canConfirm: false,
      }),
    ]);
    expect((await list(hr)).body.items).toEqual([
      expect.objectContaining({
        id: record.id,
        outstandingAssets: [
          expect.objectContaining({
            asset: expect.objectContaining({ tag: asset.tag }),
          }),
        ],
      }),
    ]);
    const step = (name, actor) =>
      api("post", `/api/clearance/${record.id}/${name}`, actor).send({});
    await step("close", otherHr).expect(404);
    await step("close", hr).expect(409);
    await step("access", hr).expect(403);
    await accept(handover.id).expect(400);
    const verified = (
      await api("post", `/api/assets/handovers/${handover.id}/return`)
        .send({
          locationCode: spare,
          condition: "GOOD",
          verifiedTag: asset.tag,
          accessories: "MISSING",
          accessoriesNote: "Power adapter missing",
        })
        .expect(201)
    ).body;
    expect(verified).toMatchObject({
      returnAccessories: "MISSING",
      returnAccessoriesNote: "Power adapter missing",
    });
    await step("close", hr).expect(409);
    await step("access", it).expect(201);
    await step("close", hr).expect(201);
    expect((await waiting(hr)).body.items).toEqual([]);
    expect(
      (await api("get", "/api/clearance?view=closed", hr).expect(200)).body
        .items,
    ).toEqual([expect.objectContaining({ id: record.id })]);
    await step("close", hr).expect(409);
    expect(
      await database.account.findUnique({ where: { id: exiting.id } }),
    ).toMatchObject({ enabled: false, employmentStatus: "LEFT" });
    expect((await list(it)).body.items).toEqual([]);
    const clearanceEvents = await database.auditEvent.findMany({
      where: { entityId: record.id, entityType: "clearance-case" },
      select: { action: true },
    });
    expect(clearanceEvents.map(({ action }) => action).sort()).toEqual([
      "clearance.access_cleared",
      "clearance.closed",
      "clearance.due_updated",
      "clearance.started",
    ]);
  });
  test("holds a faulty asset through vendor repair and permits only authorized release", async () => {
    const tech = await person("IT_HEAD", "REPAIRTECH");
    const technician = await person("TECHNICIAN", "ASSIGNED-TECHNICIAN");
    const otherTechnician = await person("TECHNICIAN", "OTHER-TECHNICIAN");
    const reporter = await person("EMPLOYEE", "REPORTER");
    const other = await person("EMPLOYEE", "OBSERVER");
    const vendorCode = code("REPAIR");
    await database.vendor.create({
      data: { code: vendorCode, name: "Synthetic workshop" },
    });
    const asset = await register();
    const handover = (await issue(asset, reporter).expect(201)).body;
    const report = (actor) =>
      api("post", "/api/maintenance", actor).send({
        assetId: asset.id,
        kind: "FAULT",
        description: "Synthetic display fault",
      });
    await report(other).expect(404);
    const incident = (await report(reporter).expect(201)).body;
    const step = (action, actor = tech, options = {}) =>
      api("post", `/api/maintenance/${incident.id}/action`, actor).send({
        action,
        notes: "Synthetic repair workflow",
        ...options,
      });
    await report(reporter).expect(409);
    await issue(
      await database.asset.findUnique({ where: { id: asset.id } }),
      other,
    ).expect(409);
    await accept(handover.id).expect(409);
    await step("inspect", reporter, { locationCode: office }).expect(403);
    await step("release", tech, {
      locationCode: office,
      condition: "GOOD",
      destination: "holder",
    }).expect(409);
    const photo = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+4uZ0AAAAASUVORK5CYII=",
      "base64",
    );
    const photoPath = `/api/maintenance/${incident.id}/photo`;
    await api("post", photoPath, reporter)
      .attach("file", Buffer.from("invalid"), {
        filename: "fault.png",
        contentType: "image/png",
      })
      .expect(400);
    await api("post", photoPath, reporter)
      .attach("file", photo, {
        filename: "fault.png",
        contentType: "image/png",
      })
      .expect(201);
    await api("get", photoPath, other).expect(404);
    await api("get", photoPath, tech)
      .expect("Content-Disposition", /attachment/)
      .expect(200);
    await step("inspect", technician, { locationCode: spare }).expect(404);
    const assignment = (actor) =>
      api("post", `/api/maintenance/${incident.id}/technician`, actor).send({
        accountId: technician.id,
      });
    await assignment(technician).expect(403);
    await assignment(tech).expect(201);
    expect(
      (await api("get", "/api/maintenance", otherTechnician).expect(200)).body
        .items,
    ).toEqual([]);
    expect(
      (await api("get", "/api/maintenance", technician).expect(200)).body.items,
    ).toContainEqual(
      expect.objectContaining({ id: incident.id, canService: true }),
    );
    const warranty = (actor) =>
      api("post", `/api/maintenance/warranties/${asset.id}`, actor).send({
        expiresOn: "2029-01-04",
        provider: "Synthetic manufacturer",
        reference: "Warranty record",
      });
    await warranty(otherTechnician).expect(404);
    expect(
      (await warranty(technician).expect(201)).body.warrantyExpiresOn,
    ).toBe("2029-01-04T00:00:00.000Z");
    expect(
      (await api("get", "/api/maintenance/warranties", technician).expect(200))
        .body.items,
    ).toContainEqual(expect.objectContaining({ id: asset.id }));
    await step("inspect", technician, { locationCode: spare }).expect(201);
    await step("release", technician, {
      locationCode: office,
      condition: "GOOD",
      destination: "holder",
    }).expect(403);
    await step("repair", tech, { locationCode: spare, vendorCode }).expect(201);
    await step("repaired", tech).expect(400);
    await step("repaired", tech, { repairCost: "150.50" }).expect(201);
    const repairs = (
      await api("get", "/api/reports", executive)
        .query({ kind: "repairs", categoryCode: category })
        .expect(200)
    ).body.rows;
    expect(repairs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category, cost: "150.50", findings: 1 }),
      ]),
    );

    const employeeRecords = await api(
      "get",
      "/api/maintenance",
      reporter,
    ).expect(200);
    expect(employeeRecords.body.items[0]).not.toHaveProperty("repairCost");
    await step("release", executive, {
      locationCode: office,
      condition: "GOOD",
      destination: "holder",
    }).expect(403);
    await step("release", tech, {
      locationCode: office,
      condition: "GOOD",
      destination: "holder",
    }).expect(201);
    expect(
      await database.asset.findUnique({ where: { id: asset.id } }),
    ).toMatchObject({ status: "ASSIGNED", physicalLocationCode: office });
    const history = await api(
      "get",
      `/api/maintenance/${incident.id}/history`,
      executive,
    ).expect(200);
    expect(history.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "asset.incident_repaired",
          details: expect.objectContaining({ repairCost: "150.50" }),
        }),
        expect.objectContaining({
          action: "asset.incident_release",
          actor: "REPAIRTECH",
        }),
      ]),
    );
    await accept(handover.id).expect(201);
  });

  test("records recovery and discharges clearance only after independently approved loss", async () => {
    const tech = await person(["IT_HEAD", "EXECUTIVE"], "LOSSLEAD");
    const staff = await person("EMPLOYEE", "LOSSSTAFF");
    const hr = await person("HR", "LOSSHR");
    const departmentCode = code("LOSS");
    await database.orgUnit.create({
      data: {
        code: departmentCode,
        name: "Synthetic loss department",
        kind: "DEPARTMENT",
      },
    });
    await database.employee.update({
      where: { employeeRef: staff.ref },
      data: { orgUnitCode: departmentCode },
    });
    await api("post", "/api/clearance/coverage", administrator)
      .send({ employeeRef: hr.ref, departmentCode, active: true })
      .expect(201);
    const asset = await register();
    const handover = (await issue(asset, staff).expect(201)).body;
    const clearance = (
      await api("post", "/api/clearance", hr)
        .send({ employeeRef: staff.ref, accessRequired: false })
        .expect(201)
    ).body;
    const close = () =>
      api("post", `/api/clearance/${clearance.id}/close`, hr).send({});
    const report = () =>
      api("post", "/api/maintenance", tech).send({
        assetId: asset.id,
        kind: "MISSING",
        description: "Synthetic missing asset",
      });
    const incident = (await report().expect(201)).body;
    const step = (action, actor = tech, options = {}) =>
      api("post", `/api/maintenance/${incident.id}/action`, actor).send({
        action,
        notes: "Synthetic loss resolution",
        ...options,
      });
    const propose = () =>
      step("propose", tech, {
        disposition: "LOSS",
        evidenceRef: "IT-CASE/CHECK-01",
      });
    await close().expect(409);
    await propose().expect(201);
    await step("approve").expect(403);
    await step("reject", executive).expect(201);
    await step("recover", tech, { locationCode: office }).expect(201);
    await close().expect(409);
    await step("missing").expect(201);
    await propose().expect(201);
    await close().expect(409);
    const decisions = await Promise.all([
      step("approve", executive),
      step("approve", executive),
    ]);
    expect(decisions.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(
      await database.asset.findUnique({ where: { id: asset.id } }),
    ).toMatchObject({ status: "LOST" });
    expect(
      await database.assetAssignment.findUnique({ where: { id: handover.id } }),
    ).toMatchObject({
      returnedAt: null,
      dispositionAt: expect.any(Date),
      dispositionId: incident.id,
    });
    await close().expect(201);
    const history = (
      await api(
        "get",
        `/api/maintenance/${incident.id}/history`,
        executive,
      ).expect(200)
    ).body;
    expect(history.map((event) => event.action)).toEqual(
      expect.arrayContaining([
        "asset.incident_reject",
        "asset.incident_recover",
        "asset.incident_approve",
      ]),
    );
  });
  test("previews opening inventory and posts a mixed batch atomically and once", async () => {
    const importer = await person("IT_HEAD", "OPENING");
    const second = await person("IT_HEAD", "OPENING2");
    const employee = await person("EMPLOYEE", "OPENHOLDER");
    const place = code("OPENROOM");
    const itemCode = code("PEN");
    await database.location.create({
      data: {
        code: place,
        name: "Synthetic opening room",
        kind: "ROOM",
        parentCode: code("F1"),
      },
    });
    const header =
      "kind,itemCode,locationCode,legacyIdentifier,serial,condition,employeeRef,quantity";
    const makeFile = (legacy, location, quantity) =>
      [
        header,
        ["ASSET", laptop, location, legacy, "", "GOOD", employee.ref, ""].join(
          ",",
        ),
        ["STOCK", itemCode, location, "", "", "", "", quantity].join(","),
      ].join("\n");
    const file = makeFile(code("OPEN-LEGACY"), place, 12);
    const preview = (csv, actor = importer) =>
      api("post", "/api/pilot/opening/preview", actor).send({ csv });
    await preview(file, store).expect(403);
    const invalid = (await preview(makeFile(code("BAD"), place, 0)).expect(201))
      .body;
    expect(invalid).toMatchObject({
      valid: false,
      issues: [expect.objectContaining({ row: 3, field: "quantity" })],
    });
    const validated = (await preview(file).expect(201)).body;
    expect(validated).toMatchObject({
      valid: true,
      rows: expect.arrayContaining([
        expect.objectContaining({ row: 2, kind: "ASSET" }),
      ]),
    });
    const commit = (csv, previewToken, actor = importer) =>
      api("post", "/api/pilot/opening/commit", actor).send({
        csv,
        previewToken,
      });
    await commit(file.replace(/12$/, "13"), validated.previewToken).expect(409);
    await commit(file, validated.previewToken, second).expect(409);
    const outcomes = await Promise.all([
      commit(file, validated.previewToken),
      commit(file, validated.previewToken),
    ]);
    expect(outcomes.map((response) => response.status)).toEqual([201, 201]);
    expect(outcomes[0].body).toEqual(outcomes[1].body);
    const result = outcomes[0].body;
    expect(result.assets).toHaveLength(1);
    expect(result.stock).toHaveLength(1);
    expect(
      await database.assetAssignment.findUnique({
        where: { id: result.assets[0].assignmentId },
      }),
    ).toMatchObject({
      employeeRef: employee.ref,
      returnedAt: null,
    });
    expect(
      await database.stockMovement.findUnique({
        where: { id: result.stock[0].movementId },
      }),
    ).toMatchObject({ kind: "OPENING" });
    expect(
      (
        await database.stockPosition.findUnique({
          where: { itemCode_locationCode: { itemCode, locationCode: place } },
        })
      ).onHand.toString(),
    ).toBe("12");
    expect((await preview(file).expect(201)).body.valid).toBe(false);

    const staleFile = makeFile(code("STALE-LEGACY"), office, 8);
    const stale = (await preview(staleFile).expect(201)).body;
    expect(stale.valid).toBe(true);
    await api("post", "/api/stock/movements")
      .send({
        requestKey: randomUUID(),
        itemCode,
        kind: "RECEIPT",
        toCode: office,
        quantity: "1",
        unit: "each",
        reference: "Synthetic before commit",
      })
      .expect(201);
    await commit(staleFile, stale.previewToken).expect(409);
    expect(
      await database.asset.findFirst({
        where: { legacyIdentifier: code("STALE-LEGACY") },
      }),
    ).toBeNull();

    const summary = (
      await api(
        "get",
        `/api/pilot/reports?locationCode=${place}`,
        executive,
      ).expect(200)
    ).body;
    expect(summary).toMatchObject({
      assets: [{ status: "ASSIGNED", count: 1 }],
      stock: { positions: 1, mismatches: 0 },
    });
    await api("get", "/api/pilot/reports", employee).expect(403);
  });

  test("requires independent reconciliation and applies each approved correction once", async () => {
    const proposer = await person(["IT_HEAD", "EXECUTIVE"], "RECON");
    const place = code("COUNTROOM");
    const itemCode = code("PEN");
    await database.location.create({
      data: {
        code: place,
        name: "Synthetic count room",
        kind: "ROOM",
        parentCode: code("F1"),
      },
    });
    const receive = () =>
      api("post", "/api/stock/movements")
        .send({
          requestKey: randomUUID(),
          itemCode,
          kind: "RECEIPT",
          toCode: place,
          quantity: "10",
          unit: "each",
          reference: "Synthetic receipt",
        })
        .expect(201);
    await receive();
    const reconcile = (counted) =>
      api("post", "/api/pilot/reconciliation", proposer).send({
        kind: "STOCK_COUNT",
        itemCode,
        locationCode: place,
        counted,
        reason: "Synthetic count evidence",
      });
    const approve = (id, actor = executive) =>
      api("post", `/api/pilot/reconciliation/${id}/decision`, actor).send({
        decision: "approve",
        reason: "Reviewed synthetic count evidence",
      });
    await reconcile("10").expect(409);
    const stale = (await reconcile("9").expect(201)).body;
    await receive();
    await approve(stale.id).expect(409);
    const record = (await reconcile("18").expect(201)).body;
    await approve(record.id, proposer).expect(403);
    const outcomes = await Promise.all([
      approve(record.id),
      approve(record.id),
    ]);
    expect(outcomes.map((response) => response.status)).toEqual([201, 201]);
    expect(outcomes[0].body.correctionId).toBe(outcomes[1].body.correctionId);
    expect(
      (
        await database.stockPosition.findUnique({
          where: { itemCode_locationCode: { itemCode, locationCode: place } },
        })
      ).onHand.toString(),
    ).toBe("18");
    expect(
      await database.stockMovement.count({
        where: { reference: `Reconciliation ${record.id}` },
      }),
    ).toBe(1);

    const asset = await register();
    const missing = (
      await api("post", "/api/pilot/reconciliation", proposer)
        .send({
          kind: "ASSET_MISSING",
          tag: asset.tag,
          reason: "Synthetic asset absent from shelf",
        })
        .expect(201)
    ).body;
    expect(
      (await database.asset.findUnique({ where: { id: asset.id } })).status,
    ).toBe("IN_STOCK");
    const outcome = (await approve(missing.id).expect(201)).body;
    expect(
      (await database.asset.findUnique({ where: { id: asset.id } })).status,
    ).toBe("MISSING");
    expect(
      await database.assetIncident.findUnique({
        where: { id: outcome.correctionId },
      }),
    ).toMatchObject({ state: "MISSING" });
  });
  test("enforces license limits and gives HR only the clearance result", async () => {
    const tech = await person("IT_HEAD", "LICTECH");
    const hr = await person("HR", "LICHR");
    const exiting = await person("EMPLOYEE", "LICEXIT");
    const remaining = await person("EMPLOYEE", "LICSTAY");
    const departmentCode = code("LICDEPT");
    const teamCode = code("LICTEAM");
    const itemCode = code("LICPRODUCT");
    const categoryCode = code("LICCAT");
    const vendorCode = code("LICVENDOR");
    await database.orgUnit.create({
      data: {
        code: departmentCode,
        name: "Synthetic department",
        kind: "DEPARTMENT",
      },
    });
    await database.orgUnit.create({
      data: {
        code: teamCode,
        name: "Synthetic team",
        kind: "TEAM",
        parentCode: departmentCode,
      },
    });
    await database.employee.update({
      where: { employeeRef: exiting.ref },
      data: { orgUnitCode: teamCode },
    });
    await database.itemCategory.create({
      data: {
        code: categoryCode,
        name: "Restricted synthetic items",
        kind: "LICENSE",
        parentCode: group,
      },
    });
    await database.itemDefinition.create({
      data: {
        code: itemCode,
        name: "Restricted synthetic product",
        baseUnit: "seat",
        parentCode: categoryCode,
      },
    });
    await database.vendor.create({
      data: { code: vendorCode, name: "Restricted synthetic vendor" },
    });
    const today = new Date();
    const expires = new Date(today.getTime() + 8 * 86400000)
      .toISOString()
      .slice(0, 10);
    const terms = {
      ownerRef: tech.ref,
      quantity: 1,
      cycle: "YEARLY",
      cost: "1200.75",
      currency: "USD",
      renewsOn: expires,
    };
    const create = (kind, reference, actor = tech) =>
      api("post", "/api/licenses", actor).send({
        ...terms,
        itemCode,
        vendorCode,
        kind,
        reference,
      });
    await create("PER_SEAT", "TEST-LIC", administrator).expect(403);
    const license = (await create("PER_SEAT", "TEST-LIC").expect(201)).body;
    const teamLicense = (await create("PER_TEAM", "TEST-TEAM").expect(201))
      .body;
    const grant = (id, target) =>
      api("post", `/api/licenses/${id}/grants`, tech).send(target);
    await grant(teamLicense.id, { employeeRef: exiting.ref }).expect(400);
    await grant(teamLicense.id, { teamCode }).expect(201);
    const first = await grant(license.id, { employeeRef: exiting.ref }).expect(
      201,
    );
    await grant(license.id, { employeeRef: exiting.ref }).expect(409);
    await grant(license.id, { employeeRef: remaining.ref }).expect(409);
    await expect(
      database.licenseGrant.create({
        data: {
          licenseId: license.id,
          employeeRef: remaining.ref,
          grantedBy: tech.id,
        },
      }),
    ).rejects.toThrow();
    await create("PER_SEAT", "test-lic").expect(409);
    const list = (who) => api("get", "/api/licenses", who);
    await list(hr).expect(403);
    await list(exiting).expect(403);
    await list(store).expect(403);
    const viewed = (await list(executive).expect(200)).body.items.find(
      (row) => row.id === license.id,
    );
    expect(viewed).toMatchObject({
      currency: "USD",
      cost: "1200.75",
      allocated: 1,
      renewal: "DUE_30",
    });
    await api("post", "/api/clearance/coverage", administrator)
      .send({ employeeRef: hr.ref, departmentCode, active: true })
      .expect(201);
    const offboarding = (
      await api("post", "/api/clearance", hr)
        .send({ employeeRef: exiting.ref, accessRequired: false })
        .expect(201)
    ).body;
    expect(offboarding.licenseClearance).toBe("PENDING");
    const clear = () =>
      api("post", `/api/clearance/${offboarding.id}/close`, hr).send({});
    await clear().expect(409);
    const hrView = (await api("get", "/api/clearance", hr).expect(200)).body
      .items[0];
    expect(hrView.licenseClearance).toBe("PENDING");
    for (const sensitive of [
      itemCode,
      "1200.75",
      vendorCode,
      license.id,
      teamLicense.id,
    ])
      expect(JSON.stringify(hrView)).not.toContain(sensitive);
    await api("get", "/api/licenses/exit-tasks", hr).expect(403);
    const tasks = (
      await api("get", "/api/licenses/exit-tasks", tech).expect(200)
    ).body.items;
    expect(tasks).toHaveLength(2);
    for (const task of tasks) {
      await api("post", `/api/licenses/exit-tasks/${task.id}/clear`, tech)
        .send({ reason: "Synthetic provider confirmation" })
        .expect(201);
    }
    await clear().expect(201);
    expect(
      (await database.licenseGrant.findUnique({ where: { id: first.body.id } }))
        .revokedAt,
    ).toEqual(expect.any(Date));
    expect(
      await database.licenseGrant.count({
        where: { licenseId: teamLicense.id, revokedAt: null },
      }),
    ).toBe(1);
    await grant(license.id, { employeeRef: remaining.ref }).expect(201);
    const next = new Date(today.getTime() + 90 * 86400000)
      .toISOString()
      .slice(0, 10);
    await api("post", `/api/licenses/${license.id}/renew`, tech)
      .send({ ...terms, renewsOn: next, quantity: 2 })
      .expect(201);
  });
  test("creates local Code 128 and QR labels and scopes scanner and manual lookups", async () => {
    const holder = await person("EMPLOYEE", "LABELHOLDER");
    const other = await person("EMPLOYEE", "LABELOTHER");
    const asset = await register();
    await issue(asset, holder).expect(201);
    const lookup = (code, actor) =>
      api("get", "/api/labels/lookup", actor).query({ code });
    const tag = (await lookup(asset.tag, holder).expect(200)).body;
    expect(tag).toMatchObject({
      code: asset.tag,
      kind: "asset",
      barcode: expect.stringMatching(/^A:[A-F0-9]{32}$/),
    });
    await lookup(tag.barcode, holder).expect(200);
    await lookup(tag.barcode, other).expect(404);
    await lookup(asset.tag, executive).expect(200);
    const itemCodes = Array.from({ length: 13 }, (_, index) =>
      code("LBL" + index),
    );
    await database.itemDefinition.createMany({
      data: itemCodes.map((code) => ({
        code,
        name: "Synthetic labelled consumable",
        baseUnit: "each",
        parentCode: `STATIONERY-${suffix}`,
      })),
    });
    const binCode = code("LABELBIN");
    await database.location.create({
      data: {
        code: binCode,
        name: "Synthetic label bin",
        kind: "BIN",
        parentCode: spare,
      },
    });
    await lookup(`I:${itemCodes[0]}`, store).expect(200);
    await lookup(`L:${binCode}`, store).expect(200);
    await lookup(`I:${itemCodes[0]}`, holder).expect(404);
    await lookup(`I:${laptop}`, store).expect(404);
    const print = (codes, layout, actor = store, format) =>
      api("post", "/api/labels/pdf", actor)
        .send({ codes, layout, companyName: "Synthetic Office", format })
        .buffer(true)
        .parse((response, done) => {
          const chunks = [];
          response.on("data", (part) => chunks.push(part));
          response.on("end", () => done(null, Buffer.concat(chunks)));
        });
    await print([asset.tag], "single", holder).expect(403);
    await print([asset.tag, tag.barcode], "a4").expect(400);
    await print([asset.tag, `L:${binCode}`], "single").expect(400);
    const single = (
      await print([asset.tag], "single")
        .expect(201)
        .expect("Content-Type", "application/pdf")
    ).body.toString("latin1");
    expect(single).toMatch(/^%PDF/);
    expect(single).toMatch(/\/Subtype \/Image/);
    expect(single).toMatch(/\/Count 1\b/);
    const sheets = (
      await print(
        [asset.tag, `L:${binCode}`, ...itemCodes.map((code) => `I:${code}`)],
        "a4",
      ).expect(201)
    ).body.toString("latin1");
    expect(sheets).toMatch(/\/Count 2\b/);
    await print([asset.tag], "single", holder, "qr").expect(403);
    await print([asset.tag], "single", store, "invalid").expect(400);
    for (const layout of ["single", "a4"]) {
      const qr = (
        await print([asset.tag], layout, store, "qr").expect(201)
      ).body.toString("latin1");
      expect(qr).toMatch(/^%PDF/);
      expect(qr).toMatch(/\/Subtype \/Image/);
      expect(qr).toMatch(/\/Count 1\b/);
    }
  });
  test("keeps open counts blind and applies independent variances once", async () => {
    const counter = await person(["STORE_ADMIN", "EXECUTIVE"], "BLIND");
    const coordinator = await person("IT_HEAD", "COUNTS");
    const place = code("COUNT-ZONE");
    const itemCode = code("PEN");
    await database.location.create({
      data: {
        code: place,
        name: "Synthetic count zone",
        kind: "ROOM",
        parentCode: code("F1"),
      },
    });
    const found = await register({ locationCode: place });
    const absent = await register({ locationCode: place });
    const receive = (quantity) =>
      api("post", "/api/stock/movements")
        .send({
          requestKey: randomUUID(),
          kind: "RECEIPT",
          itemCode,
          unit: "each",
          toCode: place,
          quantity,
          reference: "Count fixture stock",
        })
        .expect(201);
    await receive("10");
    const open = () =>
      api("post", "/api/counts", coordinator)
        .send({
          counterRef: counter.ref,
          locationCode: place,
          spotCheck: false,
        })
        .expect(201);
    const scheduleInput = {
      requestKey: randomUUID(),
      counterRef: counter.ref,
      locationCode: place,
      spotCheck: false,
      dueOn: "2024-01-02",
      intervalDays: 14,
    };
    const schedule = () =>
      api("post", "/api/counts/schedules", coordinator)
        .send(scheduleInput)
        .expect(201);
    const planned = (await schedule()).body;
    expect((await schedule()).body.id).toBe(planned.id);
    expect(
      (await api("get", "/api/auth/session", counter).expect(200)).body
        .blindCounting,
    ).toBeUndefined();
    expect(
      (await api("get", "/api/reminders", counter).expect(200)).body.items,
    ).toContainEqual(
      expect.objectContaining({ id: planned.id, kind: "count" }),
    );
    const launch = (actor) =>
      api("post", `/api/counts/schedules/${planned.id}/start`, actor).send({
        dueOn: scheduleInput.dueOn,
      });
    await launch(counter).expect(403);
    const [firstStart, retryStart] = await Promise.all([
      launch(coordinator).expect(201),
      launch(coordinator).expect(201),
    ]);
    expect(firstStart.body.id).toBe(retryStart.body.id);
    expect(firstStart.body).toMatchObject({
      scheduleId: planned.id,
      scheduledFor: "2024-01-02T00:00:00.000Z",
    });
    const advanced = (
      await api("get", "/api/counts/schedules", coordinator).expect(200)
    ).body;
    expect(
      advanced.items
        .find((item) => item.id === planned.id)
        .nextDueOn.slice(0, 10) > advanced.today,
    ).toBe(true);
    const count = firstStart.body;
    const url = `/api/counts/${count.id}`;
    const own = (await api("get", url, counter).expect(200)).body;
    expect(own).toMatchObject({ state: "OPEN", observations: [] });
    expect(JSON.stringify(own)).not.toContain(absent.tag);
    expect(own).not.toHaveProperty("snapshot");
    expect(own).not.toHaveProperty("findings");
    expect(
      (await api("get", "/api/auth/session", counter).expect(200)).body
        .blindCounting,
    ).toBe(true);
    await api("get", "/api/assets", counter).expect(403);
    await api("get", "/api/stock/positions", counter).expect(403);
    await api("get", "/api/labels/lookup", counter)
      .query({ code: found.tag })
      .expect(403);
    await api("get", "/api/pilot/reports", counter).expect(403);
    await api("get", "/api/reminders", counter).expect(403);
    await api("post", "/api/labels/pdf", counter)
      .send({
        codes: [found.tag],
        layout: "single",
        companyName: "Synthetic Office",
      })
      .expect(403);
    const observe = (input) =>
      api("post", `${url}/observations`, counter).send({
        locationCode: place,
        ...input,
      });
    await observe({ kind: "ASSET", code: found.tag }).expect(201);
    await observe({
      kind: "ASSET",
      code: "A:" + found.id.replaceAll("-", ""),
    }).expect(409);
    await observe({ kind: "STOCK", code: itemCode, quantity: "8" }).expect(201);
    expect(
      (await api("get", url, counter).expect(200)).body.observations[0],
    ).not.toHaveProperty("key");
    await api("post", `${url}/submit`, counter).send({}).expect(201);
    await api("get", "/api/assets", counter).expect(200);
    const reviewed = (await api("get", url, executive).expect(200)).body;
    expect(reviewed.findings.assets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: found.id, result: "FOUND" }),
        expect.objectContaining({ id: absent.id, result: "MISSING" }),
      ]),
    );
    expect(reviewed.findings.stock).toEqual([
      expect.objectContaining({ itemCode, variance: "-2" }),
    ]);
    const decision = (actor) =>
      api("post", `${url}/review`, actor).send({
        action: "approve",
        reason: "Synthetic count review",
      });
    await decision(counter).expect(403);
    const repeated = await Promise.all([
      decision(executive).expect(201),
      decision(executive).expect(201),
    ]);
    expect(repeated[0].body.posted).toEqual(repeated[1].body.posted);
    expect(repeated[0].body.posted).toMatchObject({
      incidentIds: [expect.any(String)],
      movementIds: [expect.any(String)],
    });
    expect(
      (await database.asset.findUnique({ where: { id: absent.id } })).status,
    ).toBe("MISSING");
    expect(
      (
        await database.stockPosition.findUnique({
          where: { itemCode_locationCode: { itemCode, locationCode: place } },
        })
      ).onHand.toString(),
    ).toBe("8");

    const stale = (await open()).body;
    await api("post", `/api/counts/${stale.id}/submit`, counter)
      .send({})
      .expect(201);
    await receive("1");
    await api("post", `/api/counts/${stale.id}/review`, executive)
      .send({ action: "approve", reason: "Synthetic stale review" })
      .expect(409);
    const next = (
      await api("post", `/api/counts/${stale.id}/review`, executive)
        .send({
          action: "recount",
          reason: "Stock moved after cutoff",
          counterRef: counter.ref,
        })
        .expect(201)
    ).body;
    expect(next).toMatchObject({ state: "OPEN", previousId: stale.id });
    await api("post", `/api/counts/${next.id}/review`, executive)
      .send({ action: "cancel", reason: "Synthetic rehearsal complete" })
      .expect(201);
  });
  test("exports only scoped reports and treats spreadsheet formulas as text", async () => {
    const tech = await person("IT_HEAD", "REPORTTECH");
    const employee = await person("EMPLOYEE", "REPORTUSER");
    const categoryCode = code("REPCAT");
    const licenseCode = code("REPLICENSE");
    const vendorCode = code("REPVEND");
    await database.itemCategory.create({
      data: {
        code: categoryCode,
        name: "Synthetic license report category",
        kind: "LICENSE",
        parentCode: group,
      },
    });
    await database.itemDefinition.create({
      data: {
        code: licenseCode,
        name: "=1+1",
        baseUnit: "seat",
        parentCode: categoryCode,
      },
    });
    await database.vendor.create({
      data: { code: vendorCode, name: "Synthetic report vendor" },
    });
    await api("post", "/api/licenses", tech)
      .send({
        itemCode: licenseCode,
        vendorCode,
        ownerRef: tech.ref,
        reference: "REPORT-CONTRACT",
        kind: "PER_SEAT",
        quantity: 3,
        cycle: "YEARLY",
        cost: "9999999999999999.99",
        currency: "USD",
        renewsOn: "2080-01-01",
      })
      .expect(201);
    await api("get", "/api/reports/dashboard", employee).expect(403);
    const report = await api("get", "/api/reports", executive)
      .query({ kind: "licenses", categoryCode })
      .expect(200);
    expect(report.body.rows).toEqual([
      expect.objectContaining({
        item: "=1+1",
        allocated: 0,
        quantity: 3,
        cost: "9999999999999999.99",
      }),
    ]);
    const exportFile = (actor, format) =>
      api("get", "/api/reports/export", actor)
        .query({ kind: "licenses", format, categoryCode })
        .buffer(true)
        .parse((response, done) => {
          const data = [];
          response.on("data", (part) => data.push(part));
          response.on("end", () => done(null, Buffer.concat(data)));
        });
    await exportFile(store, "csv").expect(403);
    const csv = (
      await exportFile(executive, "csv")
        .expect(200)
        .expect("Content-Disposition", /attachment/)
    ).body.toString("utf8");
    expect(csv).toContain('"\'=1+1"');
    const xlsx = (await exportFile(executive, "xlsx").expect(200)).body;
    const contents = unzipSync(xlsx);
    const sheet = strFromU8(contents["xl/worksheets/sheet1.xml"]);
    expect(sheet).toContain(
      '<c t="inlineStr"><is><t xml:space="preserve">=1+1</t>',
    );
    expect(sheet).toContain(
      '<c t="inlineStr"><is><t xml:space="preserve">9999999999999999.99</t>',
    );
    expect(sheet).not.toContain("<f>");
    expect(
      await database.auditEvent.count({
        where: {
          action: "report.exported",
          actorId: executive.id,
          entityId: "licenses",
        },
      }),
    ).toBe(2);
  });
  test("limits audit review, scopes filters and redacts credential-shaped details", async () => {
    const requestId = randomUUID();
    const event = await database.auditEvent.create({
      data: {
        requestId,
        actorId: executive.id,
        entityType: "synthetic-fixture",
        entityId: "AUDIT-REVIEW-FIXTURE",
        action: "synthetic.review_needed",
        details: {
          reason: "Synthetic test",
          nested: { passwordHash: "SYNTHETIC-VALUE", safe: "retained" },
        },
      },
    });
    await api("get", "/api/audit", store).expect(403);
    await api("get", `/api/audit/${event.id}`, employee).expect(403);
    const review = (
      await api("get", "/api/audit", executive)
        .query({
          requestId,
          action: "synthetic.",
          entityType: "synthetic-fixture",
        })
        .expect(200)
    ).body;
    expect(review.items).toEqual([
      expect.objectContaining({
        id: event.id,
        requestId,
        actor: expect.objectContaining({ displayName: "EXEC" }),
      }),
    ]);
    expect(review.items[0]).not.toHaveProperty("details");
    const detail = (
      await api("get", `/api/audit/${event.id}`, administrator).expect(200)
    ).body;
    expect(detail.details).toEqual({
      reason: "Synthetic test",
      nested: { passwordHash: "[redacted]", safe: "retained" },
    });
    expect(
      await database.auditEvent.count({
        where: { action: "audit.event_reviewed", entityId: event.id },
      }),
    ).toBe(1);
    await api("get", "/api/audit", executive)
      .query({ from: "2026-04-30", through: "2026-04-01" })
      .expect(400);
  });

  test("keeps preventive schedules role scoped and records each service occurrence once", async () => {
    const technician = await person("IT_HEAD", "MAINT-TECH");
    const asset = await register();
    const date = (days) =>
      addDays(officeToday(), days).toISOString().slice(0, 10);
    const plans = "/api/maintenance/plans";
    const input = {
      requestKey: randomUUID(),
      assetId: asset.id,
      task: "Synthetic battery health check",
      instructions: "Record the test reading",
      dueOn: date(-10),
      intervalDays: 7,
    };
    await api("get", plans, employee).expect(403);
    await api("post", plans, executive).send(input).expect(403);
    await api("post", plans, technician, "https://untrusted.example")
      .send(input)
      .expect(403);
    const created = (
      await api("post", plans, technician).send(input).expect(201)
    ).body;
    expect(created).toMatchObject({
      id: input.requestKey,
      daysLeft: -10,
      active: true,
    });
    await api("post", plans, technician)
      .send({ ...input, task: "Different task" })
      .expect(409);
    const reminders = (
      await api("get", "/api/reminders", executive).expect(200)
    ).body.items;
    expect(reminders).toContainEqual(
      expect.objectContaining({ kind: "maintenance", id: created.id }),
    );
    const row = plans + "/" + created.id;
    const occurrence = { dueOn: input.dueOn, notes: "Battery test passed" };
    await api("post", row + "/complete", technician)
      .send({ ...occurrence, dueOn: date(-9) })
      .expect(409);
    const records = await Promise.all([
      api("post", row + "/complete", technician)
        .send(occurrence)
        .expect(201),
      api("post", row + "/complete", technician)
        .send(occurrence)
        .expect(201),
    ]);
    for (const result of records) {
      expect(result.body).toMatchObject({
        nextDueOn: date(4) + "T00:00:00.000Z",
        daysLeft: 4,
      });
      expect(result.body.completions).toHaveLength(1);
    }
    await api("post", row + "/complete", technician)
      .send({ ...occurrence, notes: "Conflicting report" })
      .expect(409);
    const history = (await api("get", row + "/history", executive).expect(200))
      .body.items;
    expect(history).toEqual([
      expect.objectContaining({
        notes: occurrence.notes,
        technician: { displayName: "MAINT-TECH" },
      }),
    ]);
    await expect(
      database.preventiveCompletion.update({
        where: { id: history[0].id },
        data: { notes: "Attempted rewrite" },
      }),
    ).rejects.toThrow();
    expect(
      (await database.asset.findUnique({ where: { id: asset.id } })).status,
    ).toBe("IN_STOCK");
    expect(
      (
        await api("post", row + "/archive", technician)
          .send({})
          .expect(201)
      ).body.active,
    ).toBe(false);
    await api("post", row + "/complete", technician)
      .send({ dueOn: date(4), notes: "Archived plan" })
      .expect(409);
    expect(
      (await api("get", plans + "?status=archived", executive).expect(200)).body
        .items,
    ).toContainEqual(
      expect.objectContaining({ id: created.id, active: false }),
    );
    expect(
      await database.auditEvent.count({
        where: {
          entityId: created.id,
          action: "maintenance.preventive.completed",
        },
      }),
    ).toBe(1);
  });
});
