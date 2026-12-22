const { randomUUID } = require("node:crypto");
const {
  beforeAll,
  afterAll,
  describe,
  expect,
  jest: testJest,
  test,
} = require("@jest/globals");
const request = require("supertest");
const { createApp } = require("../dist/app");
const { readEnvironment } = require("../dist/config/environment");
const { writeXlsx } = require("../dist/reports/report-export");
const { StockLedgerService } = require("../dist/stock/stock-ledger.service");
const { DatabaseService } = require("../dist/database/database.service");
const { newToken, tokenHash } = require("../dist/auth/tokens");

const { addDays, officeToday } = require("../dist/deadlines/calendar");

const origin = "https://inventory.example";
const suffix = randomUUID().slice(0, 6).toUpperCase();
const code = (name) => `${name}-${suffix}`;
const depot = code("STORES");
const office = code("OFFICE");
const archived = code("OLD");
const group = code("SUPPLIES");
const category = code("PENS");
const tenantId = randomUUID();

describe("consumable stock ledger", () => {
  let app;
  let database;
  let store;
  let secondStore;
  let it;
  let executive;
  let employee;
  let admin;

  async function person(label, role) {
    const employeeRef = code(label);
    const record = await database.account.create({
      data: {
        employee: { create: { employeeRef, displayName: label } },
        displayName: label,
        tenantId,
        objectId: randomUUID(),
        roles: [role],
      },
    });
    const token = newToken();
    await database.appSession.create({
      data: {
        accountId: record.id,
        tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + 1_800_000),
      },
    });
    return { id: record.id, token };
  }

  function api(method, path, actor = store, source = origin) {
    const call = request(app.getHttpServer())
      [method](path)
      .set("Origin", source);
    return actor
      ? call.set("Cookie", `__Host-inventory-session=${actor.token}`)
      : call;
  }

  function draft(kind, itemCode, input = {}) {
    return {
      requestKey: randomUUID(),
      kind,
      itemCode,
      unit: "each",
      quantity: "1",
      reference: `REF-${suffix}`,
      ...input,
    };
  }
  function post(kind, itemCode, input = {}, actor = store) {
    return api("post", "/api/stock/movements", actor).send(
      draft(kind, itemCode, input),
    );
  }
  function reverse(id, input = {}, actor = it) {
    return api("post", `/api/stock/movements/${id}/reverse`, actor).send({
      requestKey: randomUUID(),
      reference: "CORR-SYNTHETIC",
      reason: "Corrected a synthetic posting",
      ...input,
    });
  }
  async function position(itemCode, locationCode = depot) {
    return database.stockPosition.findUniqueOrThrow({
      where: { itemCode_locationCode: { itemCode, locationCode } },
    });
  }
  function configure(item, fields) {
    return api(
      "put",
      `/api/stock/items/${item}/locations/${depot}/reorder`,
      it,
    ).send(fields);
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
    store = await person("STOCK-STORE", "STORE_ADMIN");
    secondStore = await person("STOCK-STORE2", "STORE_ADMIN");
    it = await person("STOCK-IT", "IT_HEAD");
    executive = await person("STOCK-EXEC", "EXECUTIVE");
    employee = await person("STOCK-EMP", "EMPLOYEE");
    admin = await person("STOCK-ADMIN", "SUPER_ADMIN");
    await database.itemGroup.create({
      data: { code: group, name: "Synthetic stationery" },
    });
    await database.itemCategory.create({
      data: {
        code: category,
        name: "Synthetic consumables",
        kind: "CONSUMABLE",
        parentCode: group,
      },
    });
    await database.itemCategory.create({
      data: {
        code: code("ASSETS"),
        name: "Synthetic assets",
        kind: "ASSET",
        parentCode: group,
      },
    });
    await database.itemDefinition.createMany({
      data: [
        ...[
          "PEN",
          "RACE",
          "RETURN",
          "CHANGE",
          "MEASURE",
          "REPLAY",
          "DB",
          "ARCHIVE",
          "REORDER",
          "LOTS",
          "BULK-A",
          "BULK-B",
          "BULK-ROLLBACK",
        ].map((name) => ({
          code: code(name),
          name: `Synthetic ${name.toLowerCase()}`,
          baseUnit: "each",
          parentCode: category,
        })),
        {
          code: code("LAPTOP"),
          name: "Synthetic laptop",
          baseUnit: "each",
          parentCode: code("ASSETS"),
        },
      ],
    });
    await database.location.create({
      data: {
        code: code("BLDG"),
        name: "Synthetic building",
        kind: "BUILDING",
      },
    });
    await database.location.create({
      data: {
        code: code("FLOOR"),
        name: "Synthetic floor",
        kind: "FLOOR",
        parentCode: code("BLDG"),
      },
    });
    await database.location.createMany({
      data: [
        {
          code: depot,
          name: "Synthetic stores",
          kind: "ROOM",
          parentCode: code("FLOOR"),
        },
        {
          code: office,
          name: "Synthetic office",
          kind: "AREA",
          parentCode: code("FLOOR"),
        },
        {
          code: archived,
          name: "Archived room",
          active: false,
          kind: "ROOM",
          parentCode: code("FLOOR"),
        },
      ],
    });
  });
  afterAll(async () => app?.close());

  const importPath = "/api/stock/receipts/import";
  const receiptColumns = [
    { key: "item", label: "Item code" },
    { key: "location", label: "Location code" },
    { key: "qty", label: "Quantity", number: true },
    { key: "unit", label: "Unit" },
    { key: "reference", label: "Delivery reference" },
    { key: "lot", label: "Lot code" },
    { key: "expiry", label: "Expiry date" },
    { key: "notes", label: "Notes" },
  ];

  function spreadsheet(rows, actor = store, source = origin) {
    return api("post", `${importPath}/preview`, actor, source).attach(
      "file",
      writeXlsx(receiptColumns, rows),
      "delivery.xlsx",
    );
  }

  test("reviews Excel delivery lines, posts a whole batch and prevents duplicate receipts", async () => {
    const firstItem = code("BULK-A");
    const secondItem = code("BULK-B");
    const reference = `DELIVERY-${suffix}`;
    await database.stockUnitConversion.create({
      data: { itemCode: firstItem, unit: "box", factor: "12" },
    });
    const expiresOn = addDays(officeToday(), 60).toISOString().slice(0, 10);
    const lines = [
      { item: firstItem, location: depot, qty: "2", unit: "box", reference },
      {
        item: secondItem,
        location: office,
        qty: "10",
        unit: "each",
        reference,
        lot: "NEW-LOT",
        expiry: expiresOn,
        notes: "Synthetic replenishment",
      },
    ];

    await api("get", `${importPath}/template`)
      .expect(200)
      .expect("Content-Type", /spreadsheetml/);
    await api("get", `${importPath}/template`, it).expect(403);
    await spreadsheet(lines, employee).expect(403);
    await spreadsheet(lines, store, "https://other.example").expect(403);
    const invalid = await spreadsheet([
      lines[0],
      { ...lines[1], location: archived },
    ]).expect(201);
    expect(invalid.body.issues).toEqual([expect.objectContaining({ row: 3 })]);
    await expect(
      database.stockMovement.count({ where: { reference } }),
    ).resolves.toBe(0);
    await expect(
      database.stockLot.count({ where: { itemCode: secondItem } }),
    ).resolves.toBe(0);

    const reviewed = await spreadsheet(lines).expect(201);
    const secondReview = await spreadsheet(
      [...lines].reverse(),
      secondStore,
    ).expect(201);
    expect(reviewed.body.lines).toEqual([
      expect.objectContaining({ row: 2, baseQuantity: "24", baseUnit: "each" }),
      expect.objectContaining({
        row: 3,
        baseQuantity: "10",
        effectiveExpiry: expiresOn,
      }),
    ]);
    await expect(
      database.stockMovement.count({ where: { reference } }),
    ).resolves.toBe(0);
    const endpoint = (id) => `${importPath}/${id}/commit`;
    await api("post", endpoint(reviewed.body.id), secondStore).expect(404);
    await api("post", endpoint(reviewed.body.id), employee).expect(403);

    const results = await Promise.all([
      api("post", endpoint(reviewed.body.id)).expect(201),
      api("post", endpoint(secondReview.body.id), secondStore).expect(201),
    ]);
    expect(results.filter(({ body }) => !body.replayed)).toHaveLength(1);
    const batch = results.find(({ body }) => !body.replayed).body;
    expect(results.every(({ body }) => body.id === batch.id)).toBe(true);
    const retry = await api("post", endpoint(reviewed.body.id)).expect(201);
    expect(retry.body).toEqual({ ...batch, replayed: true });
    const uploadedAgain = await spreadsheet(lines).expect(201);
    expect(uploadedAgain.body.posted).toEqual({ ...batch, replayed: true });

    expect((await position(firstItem)).onHand.toString()).toBe("24");
    expect((await position(secondItem, office)).onHand.toString()).toBe("10");
    const history = await api(
      "get",
      `/api/stock/movements?kind=RECEIPT&itemCode=${firstItem}`,
    ).expect(200);
    expect(history.body.items).toEqual([
      expect.objectContaining({
        unit: "box",
        entered: "2",
        baseQuantity: "24",
        reference,
      }),
    ]);
    const events = await database.auditEvent.findMany({
      where: { entityId: { in: [batch.id, ...batch.movementIds] } },
    });
    expect(events.map((event) => event.action).sort()).toEqual([
      "stock.receipt",
      "stock.receipt",
      "stock.receipt_batch_posted",
    ]);
    expect(new Set(events.map((event) => event.requestId)).size).toBe(1);
  });

  test("requires a fresh review when unit conversion changes and rolls back a late posting failure", async () => {
    const firstItem = code("BULK-ROLLBACK");
    const secondItem = code("BULK-B");
    const reference = `DELIVERY-ROLLBACK-${suffix}`;
    const rows = [
      { item: firstItem, location: depot, qty: "1", unit: "box", reference },
      {
        item: secondItem,
        location: office,
        qty: "3",
        unit: "each",
        reference,
        lot: "ROLLBACK-LOT",
      },
    ];
    await post("RECEIPT", firstItem, { toCode: depot }).expect(201);
    await database.stockUnitConversion.create({
      data: { itemCode: firstItem, unit: "box", factor: "12" },
    });
    const initial = await spreadsheet(rows).expect(201);
    await database.stockUnitConversion.update({
      where: { itemCode_unit: { itemCode: firstItem, unit: "box" } },
      data: { factor: "10" },
    });
    const commit = (id) => api("post", `${importPath}/${id}/commit`);
    const conflict = await commit(initial.body.id).expect(409);
    expect(conflict.body.code).toBe("receipt_review_changed");
    await expect(
      database.stockMovement.count({ where: { reference } }),
    ).resolves.toBe(0);

    const fresh = await spreadsheet(rows).expect(201);
    const before = (await position(firstItem)).onHand.toString();
    const ledger = app.get(StockLedgerService);
    const realPost = ledger.postReceipt.bind(ledger);
    const failSecond = testJest
      .spyOn(ledger, "postReceipt")
      .mockImplementation(async (...args) => {
        const id = await realPost(...args);
        if (args[3].itemCode === secondItem)
          throw new Error("Simulated late posting failure");
        return id;
      });
    try {
      await commit(fresh.body.id).expect(500);
    } finally {
      failSecond.mockRestore();
    }
    expect((await position(firstItem)).onHand.toString()).toBe(before);
    await expect(
      database.stockMovement.count({ where: { reference } }),
    ).resolves.toBe(0);
    await expect(
      database.stockLot.count({
        where: { itemCode: secondItem, code: "ROLLBACK-LOT" },
      }),
    ).resolves.toBe(0);
    await expect(
      database.auditEvent.count({ where: { entityId: fresh.body.id } }),
    ).resolves.toBe(0);
    await commit(fresh.body.id).expect(201);
  });

  test("keeps stock lots isolated and traces expiry, transfers, returns and reversals", async () => {
    const item = code("LOTS");
    const date = (days) =>
      addDays(officeToday(), days).toISOString().slice(0, 10);
    const receipt = draft("RECEIPT", item, {
      quantity: "5",
      toCode: depot,
      lotCode: "CURRENT-LOT",
      expiresOn: date(0),
    });
    const posted = await api("post", "/api/stock/movements")
      .send(receipt)
      .expect(201);
    expect(
      (await api("post", "/api/stock/movements").send(receipt).expect(201)).body
        .id,
    ).toBe(posted.body.id);
    await api("post", "/api/stock/movements")
      .send({ ...receipt, expiresOn: date(2) })
      .expect(409);
    await post("RECEIPT", item, {
      ...receipt,
      requestKey: randomUUID(),
      expiresOn: date(2),
    }).expect(409);
    await post("RECEIPT", item, { toCode: depot, expiresOn: date(1) }).expect(
      400,
    );
    await post("RECEIPT", item, {
      toCode: depot,
      lotCode: "INVALID",
      expiresOn: "2026-02-31",
    }).expect(400);
    await post("RECEIPT", item, {
      quantity: "9",
      toCode: depot,
      lotCode: "EXPIRED-LOT",
      expiresOn: date(-1),
    }).expect(201);
    await post("RECEIPT", item, { quantity: "2", toCode: depot }).expect(201);
    await post("ISSUE", item, { fromCode: depot, quantity: "3" }).expect(409);
    const blocked = await post("ISSUE", item, {
      fromCode: depot,
      lotCode: "EXPIRED-LOT",
    }).expect(409);
    expect(blocked.body).toMatchObject({
      code: "lot_expired",
      message: "Expired lots cannot be issued.",
    });
    await post("ISSUE", item, {
      fromCode: depot,
      quantity: "6",
      lotCode: "CURRENT-LOT",
    }).expect(409);
    const issue = (
      await post("ISSUE", item, {
        fromCode: depot,
        lotCode: "CURRENT-LOT",
      }).expect(201)
    ).body;
    await post("RETURN", item, {
      toCode: depot,
      relatedIssueId: issue.id,
      lotCode: "EXPIRED-LOT",
    }).expect(409);
    const returned = (
      await post("RETURN", item, {
        toCode: depot,
        relatedIssueId: issue.id,
      }).expect(201)
    ).body;
    expect(returned.lot.code).toBe("CURRENT-LOT");
    expect((await reverse(returned.id).expect(201)).body.lot.code).toBe(
      "CURRENT-LOT",
    );
    const transfer = (
      await post("TRANSFER", item, {
        fromCode: depot,
        toCode: office,
        lotCode: "EXPIRED-LOT",
        quantity: "4",
      }).expect(201)
    ).body;
    expect(transfer.lot.code).toBe("EXPIRED-LOT");
    const lots = "/api/stock/lots";
    await api("get", lots, employee).expect(403);
    const expired = await api("get", lots, executive)
      .query({ itemCode: item, expiry: "expired" })
      .expect(200);
    expect(expired.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          onHand: "5",
          locationCode: depot,
          daysLeft: -1,
        }),
        expect.objectContaining({
          onHand: "4",
          locationCode: office,
          daysLeft: -1,
        }),
      ]),
    );
    expect(expired.body.items).toHaveLength(2);
    const expiring = await api("get", lots)
      .query({ itemCode: item, locationCode: depot, expiry: "expiring" })
      .expect(200);
    expect(expiring.body.items).toEqual([
      expect.objectContaining({
        onHand: "4",
        daysLeft: 0,
        lot: expect.objectContaining({ code: "CURRENT-LOT" }),
      }),
    ]);
    expect((await position(item)).onHand.toString()).toBe("11");
    const reminders = (await api("get", "/api/reminders").expect(200)).body
      .items;
    expect(reminders).toContainEqual(
      expect.objectContaining({
        kind: "expiry",
        label: expect.stringContaining(item),
      }),
    );
  });

  test("posts only within approved roles, item kinds, and active locations", async () => {
    const item = code("PEN");
    await api("get", "/api/stock/positions", null).expect(401);
    await api("get", "/api/stock/positions", employee).expect(403);
    await api("get", "/api/stock/movements", executive).expect(200);
    await post("RECEIPT", item, { toCode: depot }, executive).expect(403);
    await post("RECEIPT", item, { toCode: depot }, admin).expect(403);
    await post("OPENING", item, { toCode: depot }, store).expect(403);
    await post("RECEIPT", code("LAPTOP"), { toCode: depot }).expect(409);
    await post("RECEIPT", item, { toCode: archived }).expect(409);
    await post("RECEIPT", item, { toCode: code("BLDG") }).expect(409);
    await post("TRANSFER", item, { fromCode: depot, toCode: depot }).expect(
      400,
    );
    await api("post", "/api/stock/movements", store, "https://other.example")
      .send(draft("RECEIPT", item, { toCode: depot }))
      .expect(403);
  });

  test("reconciles two boxes of twelve, five issued and a paired transfer of six", async () => {
    const item = code("PEN");
    await api("put", `/api/stock/items/${item}/conversions`, store)
      .send({ unit: "box", factor: "12", active: true })
      .expect(403);
    await api("put", `/api/stock/items/${item}/conversions`, it)
      .send({ unit: "box", factor: "12", active: true })
      .expect(200);
    const receipt = (
      await post("RECEIPT", item, {
        unit: "box",
        quantity: "2",
        toCode: depot,
      }).expect(201)
    ).body;
    expect(receipt).toMatchObject({
      entered: "2",
      unit: "box",
      factor: "12",
      baseQuantity: "24",
      entries: [{ locationCode: depot, delta: "24" }],
    });
    await post("ISSUE", item, { quantity: "5", fromCode: depot }).expect(201);
    const transfer = (
      await post("TRANSFER", item, {
        quantity: "6",
        fromCode: depot,
        toCode: office,
      }).expect(201)
    ).body;
    expect(transfer.entries).toEqual(
      expect.arrayContaining([
        { locationCode: depot, delta: "-6" },
        { locationCode: office, delta: "6" },
      ]),
    );
    expect(transfer.entries).toHaveLength(2);
    const balances = await Promise.all([
      position(item),
      position(item, office),
    ]);
    expect(balances.map((row) => row.onHand.toString())).toEqual(["13", "6"]);
    for (const [index, row] of balances.entries()) {
      const result = await api(
        "get",
        `/api/stock/positions/${row.id}/reconciliation`,
        executive,
      ).expect(200);
      expect(result.body).toMatchObject({
        ledgerOnHand: ["13", "6"][index],
        matches: true,
      });
    }
    await api("put", `/api/stock/items/${item}/conversions`, it)
      .send({ unit: "box", factor: "15", active: true })
      .expect(200);
    const historical = await api(
      "get",
      `/api/stock/movements/${receipt.id}`,
    ).expect(200);
    expect(historical.body).toMatchObject({ factor: "12", baseQuantity: "24" });
    await post("RECEIPT", item, {
      unit: "carton",
      quantity: "1",
      toCode: depot,
    }).expect(400);
  });

  test("serializes two simultaneous issues of seven from ten and refuses a second opening", async () => {
    const item = code("RACE");
    await post("OPENING", item, { quantity: "10", toCode: depot }, it).expect(
      201,
    );
    await post("OPENING", item, { quantity: "1", toCode: depot }, it).expect(
      409,
    );
    const result = await Promise.all([
      post("ISSUE", item, { quantity: "7", fromCode: depot }, store),
      post("ISSUE", item, { quantity: "7", fromCode: depot }, secondStore),
    ]);
    expect(result.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    expect((await position(item)).onHand.toString()).toBe("3");
    expect(
      await database.stockMovement.count({
        where: { itemCode: item, kind: "ISSUE" },
      }),
    ).toBe(1);
    const found = result.find((response) => response.status === 201);
    expect(
      await database.auditEvent.count({
        where: { entityId: found.body.id, action: "stock.issue" },
      }),
    ).toBe(1);
  });

  test("shows reorder alerts at equality and accounts for explicitly recorded inbound", async () => {
    const item = code("REORDER");
    await configure(item, {
      reorderPoint: "5",
      target: "20",
      inbound: "4",
    }).expect(400);
    await configure(item, {
      reorderPoint: "5",
      target: "20",
      inbound: "4",
      inboundReference: "Expected delivery 001",
    }).expect(200);
    await post("RECEIPT", item, { quantity: "5", toCode: depot }).expect(201);
    const alert = await api("get", "/api/stock/positions", executive)
      .query({ itemCode: item, low: "true" })
      .expect(200);
    expect(alert.body.items[0]).toMatchObject({
      onHand: "5",
      low: true,
      reorderPoint: "5",
      target: "20",
      inbound: "4",
      inboundReference: "Expected delivery 001",
      suggestedOrder: "11",
    });
    await configure(item, {
      reorderPoint: "5",
      target: "20",
      inbound: "18",
      inboundReference: "Expected delivery 002",
    }).expect(200);
    const covered = await api("get", "/api/stock/positions")
      .query({ itemCode: item, low: "true" })
      .expect(200);
    expect(covered.body.items[0]).toMatchObject({
      low: true,
      suggestedOrder: "0",
    });
    await post("RECEIPT", item, { quantity: "1", toCode: depot }).expect(201);
    const resolved = await api("get", "/api/stock/positions")
      .query({ itemCode: item, low: "true" })
      .expect(200);
    expect(resolved.body.items).toEqual([]);
  });

  test("links usable returns to their issue and rejects excess returns or reversal until cleared", async () => {
    const item = code("RETURN");
    await post("RECEIPT", item, { quantity: "9", toCode: depot }).expect(201);
    const issue = (
      await post("ISSUE", item, { quantity: "4", fromCode: depot }).expect(201)
    ).body;
    await post("RETURN", item, { quantity: "1", toCode: office }).expect(400);
    await post("RETURN", code("PEN"), {
      quantity: "1",
      toCode: office,
      relatedIssueId: issue.id,
    }).expect(409);
    const returned = (
      await post("RETURN", item, {
        quantity: "3",
        toCode: office,
        relatedIssueId: issue.id,
      }).expect(201)
    ).body;
    await post("RETURN", item, {
      quantity: "2",
      toCode: office,
      relatedIssueId: issue.id,
    }).expect(409);
    await reverse(issue.id).expect(409);
    await reverse(returned.id, {}, store).expect(403);
    await reverse(returned.id).expect(201);
    await reverse(issue.id).expect(201);
    await post("RETURN", item, {
      quantity: "1",
      toCode: office,
      relatedIssueId: issue.id,
    }).expect(409);
    expect((await position(item)).onHand.toString()).toBe("9");
    expect((await position(item, office)).onHand.toString()).toBe("0");
  });

  test("does not reverse consumed transfers, then offsets both sides only once after replenishment", async () => {
    const item = code("CHANGE");
    await post("RECEIPT", item, { quantity: "12", toCode: depot }).expect(201);
    const transfer = (
      await post("TRANSFER", item, {
        quantity: "6",
        fromCode: depot,
        toCode: office,
      }).expect(201)
    ).body;
    await post("ISSUE", item, { quantity: "2", fromCode: office }).expect(201);
    await reverse(transfer.id).expect(409);
    expect((await position(item)).onHand.toString()).toBe("6");
    expect((await position(item, office)).onHand.toString()).toBe("4");
    await post(
      "ADJUSTMENT_IN",
      item,
      { quantity: "2", toCode: office },
      it,
    ).expect(400);
    await post(
      "ADJUSTMENT_IN",
      item,
      { quantity: "2", toCode: office, reason: "Corrected a synthetic count" },
      it,
    ).expect(201);
    const requestKey = randomUUID();
    const results = await Promise.all([
      reverse(transfer.id, { requestKey }).expect(201),
      reverse(transfer.id, { requestKey }).expect(201),
    ]);
    expect(results[0].body.id).toEqual(results[1].body.id);
    expect(results[0].body.entries).toEqual(
      expect.arrayContaining([
        { locationCode: depot, delta: "6" },
        { locationCode: office, delta: "-6" },
      ]),
    );
    await reverse(transfer.id).expect(409);
    await reverse(results[0].body.id).expect(409);
    expect((await position(item)).onHand.toString()).toBe("12");
    expect((await position(item, office)).onHand.toString()).toBe("0");
  });

  test("uses exact decimals and never rounds an incompatible conversion", async () => {
    const item = code("MEASURE");
    await post("RECEIPT", item, { quantity: "0.5", toCode: depot }).expect(400);
    await api("put", `/api/stock/items/${item}/scale`, it)
      .send({ scale: 3 })
      .expect(200);
    await api("put", `/api/stock/items/${item}/conversions`, it)
      .send({ unit: "portion", factor: "0.333", active: true })
      .expect(200);
    await post("RECEIPT", item, {
      quantity: "0.01",
      unit: "portion",
      toCode: depot,
    }).expect(400);
    const posted = await post("RECEIPT", item, {
      quantity: "3",
      unit: "portion",
      toCode: depot,
    }).expect(201);
    expect(posted.body.baseQuantity).toBe("0.999");
    expect((await position(item)).onHand.toString()).toBe("0.999");
    await api("put", `/api/stock/items/${item}/scale`, it)
      .send({ scale: 1 })
      .expect(409);
    await post("RECEIPT", item, { quantity: "1e2", toCode: depot }).expect(400);
    await post("RECEIPT", item, { quantity: 1, toCode: depot }).expect(400);
  });

  test("retries receipts safely and rejects catalog archive while stock is present", async () => {
    const item = code("REPLAY");
    const requestKey = randomUUID();
    const payload = draft("RECEIPT", item, {
      toCode: depot,
      quantity: "7",
      requestKey,
    });
    const first = await api("post", "/api/stock/movements")
      .send(payload)
      .expect(201);
    const retry = await api("post", "/api/stock/movements")
      .send(payload)
      .expect(201);
    expect(retry.body.id).toBe(first.body.id);
    await api("post", "/api/stock/movements")
      .send({ ...payload, quantity: "8" })
      .expect(409);
    await api("post", "/api/stock/movements", secondStore)
      .send(payload)
      .expect(409);
    expect((await position(item)).onHand.toString()).toBe("7");
    await api("patch", `/api/catalog/items/${item}`, admin)
      .send({ active: false })
      .expect(409);
    await api("patch", `/api/catalog/locations/${depot}`, admin)
      .send({ active: false })
      .expect(409);
    await post("SUPPLIER_RETURN", item, {
      quantity: "7",
      fromCode: depot,
    }).expect(400);
    await post("SUPPLIER_RETURN", item, {
      quantity: "7",
      fromCode: depot,
      reason: "Synthetic supplier return",
    }).expect(201);
    await api("patch", `/api/catalog/items/${item}`, admin)
      .send({ active: false })
      .expect(200);
    await post("RECEIPT", item, { toCode: depot }).expect(409);
  });

  test("PostgreSQL rejects mutation, incomplete transfers and negative stock without partial projection", async () => {
    const itemCode = code("DB");
    const initial = (
      await post("RECEIPT", itemCode, { quantity: "3", toCode: depot }).expect(
        201,
      )
    ).body;
    const header = {
      itemCode,
      unit: "each",
      entered: "1",
      factor: "1",
      baseQuantity: "1",
      actorId: store.id,
      actorName: "Synthetic store",
      reference: "DB synthetic",
      payloadHash: tokenHash("test-db"),
    };
    await expect(
      database.stockMovement.update({
        where: { id: initial.id },
        data: { reference: "changed" },
      }),
    ).rejects.toThrow();
    await expect(
      database.stockEntry.deleteMany({ where: { movementId: initial.id } }),
    ).rejects.toThrow();
    await expect(
      database.$transaction(async (tx) => {
        await tx.$executeRaw`TRUNCATE TABLE "stock_entries"`;
        throw new Error("The stock trigger failed to block truncate");
      }),
    ).rejects.toThrow("Posted stock is append-only");
    await expect(
      database.$transaction(async (tx) => {
        const row = await tx.stockMovement.create({
          data: {
            ...header,
            kind: "TRANSFER",
            fromCode: depot,
            toCode: office,
            requestKey: randomUUID(),
          },
        });
        await tx.stockEntry.create({
          data: { movementId: row.id, locationCode: depot, delta: "-1" },
        });
      }),
    ).rejects.toThrow("Stock entries must match the posted movement");
    await expect(
      database.$transaction(async (tx) => {
        const row = await tx.stockMovement.create({
          data: {
            ...header,
            kind: "ISSUE",
            fromCode: office,
            requestKey: randomUUID(),
          },
        });
        await tx.stockEntry.create({
          data: { movementId: row.id, locationCode: office, delta: "-1" },
        });
      }),
    ).rejects.toThrow("Insufficient stock");
    expect((await position(itemCode)).onHand.toString()).toBe("3");
    expect(
      await database.stockPosition.findUnique({
        where: { itemCode_locationCode: { itemCode, locationCode: office } },
      }),
    ).toBeNull();
    expect(await database.stockMovement.count({ where: { itemCode } })).toBe(1);
  });
});
