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
const suffix = randomUUID().slice(0, 7).toUpperCase();
const code = (name) => name + "-" + suffix;
const room = code("ROOM");
const laptop = code("LAPTOP");
const pen = code("PEN");
const vendor = code("VENDOR");
const department = code("DEPT");
const tenantId = randomUUID();

describe("stock-aware requests and purchasing", () => {
  let app;
  let database;
  let requester;
  let agent;
  let issuer;
  let executive;
  let clerk;
  let other;

  async function person(label, roles) {
    const account = await database.account.create({
      data: {
        displayName: label,
        tenantId,
        objectId: randomUUID(),
        roles,
        employee: {
          create: {
            employeeRef: code(label),
            displayName: label,
            orgUnitCode: department,
          },
        },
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
    return { id: account.id, token };
  }

  function api(method, path, user, source = origin) {
    return request(app.getHttpServer())
      [method](path)
      .set("Origin", source)
      .set("Cookie", `__Host-inventory-session=${user.token}`);
  }
  function supply(input = {}, user = requester) {
    return api("post", "/api/purchasing/requests", user).send({
      requestKey: randomUUID(),
      itemCode: laptop,
      locationCode: room,
      quantity: "10",
      purpose: "Synthetic replacement",
      needBy: "2027-06-01",
      ...input,
    });
  }
  function propose(id, input = {}) {
    return api("post", `/api/purchasing/requests/${id}/order`, agent).send({
      vendorCode: vendor,
      unitPrice: "10.25",
      ...input,
    });
  }
  function transition(id, action, user, note) {
    return api("post", `/api/purchasing/orders/${id}/transition`, user).send({
      action,
      note,
    });
  }
  function receipt(id, input = {}, user = clerk) {
    return api("post", `/api/purchasing/orders/${id}/receipts`, user).send({
      requestKey: randomUUID(),
      accepted: "4",
      rejected: "1",
      reference: "DELIVERY-" + randomUUID(),
      reason: "Damaged packaging",
      ...input,
    });
  }
  async function issueOrder(itemCode, quantity) {
    const supplyId = (await supply({ itemCode, quantity }).expect(201)).body.id;
    const id = (await propose(supplyId).expect(201)).body.id;
    await transition(id, "approve", executive).expect(201);
    await transition(id, "issue", issuer).expect(201);
    return { id, supplyId };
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
    await database.orgUnit.create({
      data: {
        code: department,
        name: "Synthetic department",
        kind: "DEPARTMENT",
      },
    });
    requester = await person("REQUESTER", ["EMPLOYEE", "EXECUTIVE"]);
    agent = await person("IT", ["IT_HEAD", "EXECUTIVE"]);
    issuer = await person("ISSUER", ["PROCUREMENT", "STORE_ADMIN"]);
    executive = await person("EXEC", ["EXECUTIVE"]);
    clerk = await person("STORE", ["STORE_ADMIN"]);
    other = await person("OTHER", ["EMPLOYEE"]);
    await database.vendor.create({
      data: { code: vendor, name: "Synthetic vendor" },
    });
    await database.itemGroup.create({
      data: { code: code("GROUP"), name: "Synthetic group" },
    });
    await database.itemCategory.createMany({
      data: [
        {
          code: code("ASSET"),
          name: "Synthetic assets",
          kind: "ASSET",
          parentCode: code("GROUP"),
        },
        {
          code: code("STOCK"),
          name: "Synthetic stock",
          kind: "CONSUMABLE",
          parentCode: code("GROUP"),
        },
      ],
    });
    await database.itemDefinition.createMany({
      data: [
        {
          code: laptop,
          name: "Synthetic laptop",
          baseUnit: "unit",
          parentCode: code("ASSET"),
        },
        {
          code: pen,
          name: "Synthetic pen",
          baseUnit: "each",
          parentCode: code("STOCK"),
        },
      ],
    });
    await database.location.create({
      data: {
        code: code("BUILDING"),
        name: "Synthetic building",
        kind: "BUILDING",
      },
    });
    await database.location.create({
      data: {
        code: code("FLOOR"),
        name: "Synthetic floor",
        kind: "FLOOR",
        parentCode: code("BUILDING"),
      },
    });
    await database.location.create({
      data: {
        code: room,
        name: "Synthetic room",
        kind: "ROOM",
        parentCode: code("FLOOR"),
      },
    });
  });
  afterAll(async () => app?.close());

  test("deduplicates scoped requests and enforces approval and receiving independence", async () => {
    const input = { requestKey: randomUUID() };
    const created = (await supply(input).expect(201)).body;
    expect((await supply(input).expect(201)).body.id).toBe(created.id);
    await supply({ ...input, quantity: "11" }).expect(409);
    const otherView = await api(
      "get",
      "/api/purchasing/requests",
      other,
    ).expect(200);
    expect(otherView.body.items).toEqual([]);
    await api(
      "get",
      `/api/purchasing/requests/${created.id}/availability`,
      other,
    ).expect(403);
    const order = (await propose(created.id).expect(201)).body;
    expect(order).toMatchObject({ quantity: "10", total: "102.5" });
    await transition(order.id, "approve", requester).expect(403);
    await transition(order.id, "approve", agent).expect(403);
    await transition(order.id, "issue", issuer).expect(409);
    await transition(order.id, "approve", executive).expect(201);
    await transition(order.id, "issue", issuer).expect(201);
    await receipt(order.id, {}, issuer).expect(403);
    const visible = await api("get", "/api/purchasing/orders", clerk).expect(
      200,
    );
    expect(
      visible.body.items.find((row) => row.id === order.id),
    ).not.toHaveProperty("unitPrice");
  });

  test("registers four accepted laptops once and leaves six due after one rejection", async () => {
    const { id } = await issueOrder(laptop, "10");
    const input = { requestKey: randomUUID(), reference: code("PARTIAL") };
    const [one, replay] = await Promise.all([
      receipt(id, input).expect(201),
      receipt(id, input).expect(201),
    ]);
    expect(replay.body.id).toBe(one.body.id);
    expect(one.body).toMatchObject({ accepted: "4", rejected: "1" });
    expect(one.body.assets).toHaveLength(4);
    expect(new Set(one.body.assets.map(({ tag }) => tag)).size).toBe(4);
    expect(await database.asset.count({ where: { itemCode: laptop } })).toBe(4);
    await receipt(id, { ...input, accepted: "3" }).expect(409);
    await receipt(id, { accepted: "7", rejected: "0", reason: null }).expect(
      409,
    );
    const rows = await api("get", "/api/purchasing/orders", clerk).expect(200);
    expect(rows.body.items.find((order) => order.id === id)).toMatchObject({
      outstanding: "6",
    });
    expect(
      await database.auditEvent.count({
        where: { action: "purchase.received", entityId: one.body.id },
      }),
    ).toBe(1);
  });

  test("buys only the shortfall, posts fulfillment once and switches reorder inbound to issued POs", async () => {
    await api("post", "/api/stock/movements", clerk)
      .send({
        requestKey: randomUUID(),
        kind: "RECEIPT",
        itemCode: pen,
        unit: "each",
        quantity: "6",
        toCode: room,
        reference: code("OPEN"),
      })
      .expect(201);
    const row = (await supply({ itemCode: pen }).expect(201)).body;
    const availability = (
      await api(
        "get",
        `/api/purchasing/requests/${row.id}/availability`,
        agent,
      ).expect(200)
    ).body;
    expect(availability).toMatchObject({ onHand: "6", shortage: "4" });
    const order = (await propose(row.id).expect(201)).body;
    expect(order.quantity).toBe("4");
    const key = randomUUID();
    const issue = () =>
      api("post", `/api/purchasing/requests/${row.id}/fulfill`, clerk).send({
        requestKey: key,
        quantity: "6",
      });
    const outcomes = await Promise.all([
      issue().expect(201),
      issue().expect(201),
    ]);
    expect(outcomes[0].body.id).toBe(outcomes[1].body.id);
    expect(
      await database.supplyFulfillment.count({ where: { requestId: row.id } }),
    ).toBe(1);
    expect(
      (
        await database.supplyRequest.findUniqueOrThrow({
          where: { id: row.id },
        })
      ).fulfilled.toString(),
    ).toBe("6");
    await api("put", `/api/stock/items/${pen}/locations/${room}/reorder`, agent)
      .send({
        reorderPoint: "12",
        target: "20",
        inbound: "17",
        inboundReference: "OLD-FORECAST",
      })
      .expect(200);
    await transition(order.id, "approve", executive).expect(201);
    await transition(order.id, "issue", issuer).expect(201);
    const due = await api("get", "/api/stock/positions", clerk)
      .query({ itemCode: pen, low: "true" })
      .expect(200);
    expect(due.body.items[0]).toMatchObject({
      onHand: "0",
      inbound: "4",
      suggestedOrder: "16",
    });
    const posted = (
      await receipt(order.id, { accepted: "2", rejected: "1" }).expect(201)
    ).body;
    const received = await api("get", "/api/stock/positions", clerk)
      .query({ itemCode: pen, low: "true" })
      .expect(200);
    expect(received.body.items[0]).toMatchObject({
      onHand: "2",
      inbound: "2",
      suggestedOrder: "16",
    });
    await api(
      "post",
      `/api/stock/movements/${posted.stockMovementId}/reverse`,
      agent,
    )
      .send({
        requestKey: randomUUID(),
        reference: "GENERIC",
        reason: "Synthetic correction",
      })
      .expect(409);
    await api(
      "post",
      `/api/purchasing/receipts/${posted.id}/correction`,
      executive,
    )
      .send({ reason: "Corrected delivery count" })
      .expect(201);
    const corrected = await api("get", "/api/stock/positions", clerk)
      .query({ itemCode: pen, low: "true" })
      .expect(200);
    expect(corrected.body.items[0]).toMatchObject({
      onHand: "0",
      inbound: "4",
    });
  });

  test("preserves posted receipt history and refuses correction after an asset handover", async () => {
    const { id } = await issueOrder(laptop, "10");
    const posted = (
      await receipt(id, { accepted: "1", rejected: "0", reason: null }).expect(
        201,
      )
    ).body;
    const asset = await database.asset.findUniqueOrThrow({
      where: { id: posted.assetIds[0] },
    });
    await api("post", `/api/assets/${asset.id}/issue`, clerk)
      .send({
        employeeRef: code("REQUESTER"),
        expectedVersion: 0,
        locationCode: room,
      })
      .expect(201);
    await api(
      "post",
      `/api/purchasing/receipts/${posted.id}/correction`,
      executive,
    )
      .send({ reason: "Wrong receipt" })
      .expect(409);
    await expect(
      database.purchaseReceipt.update({
        where: { id: posted.id },
        data: { reference: "EDIT" },
      }),
    ).rejects.toThrow();
    expect(
      await database.receiptCorrection.count({
        where: { receiptId: posted.id },
      }),
    ).toBe(0);
  });
});
