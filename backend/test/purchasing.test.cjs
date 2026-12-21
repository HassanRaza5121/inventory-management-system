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
const { fiscalYear } = require("../dist/finance/finance-rules");

const { addDays, officeToday } = require("../dist/deadlines/calendar");

const origin = "https://inventory.example";
const suffix = randomUUID().slice(0, 7).toUpperCase();
const code = (name) => name + "-" + suffix;
const room = code("ROOM");
const laptop = code("LAPTOP");
const pen = code("PEN");
const vendor = code("VENDOR");
const alternative = code("ALT");
const thirdVendor = code("THIRD");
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

  async function person(label, roles, orgUnitCode = department) {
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
            orgUnitCode,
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
  function offer(id, vendorCode, unitPrice, options = {}, actor = issuer) {
    return api("post", `/api/purchasing/sourcing/${id}/quotes`, actor).send({
      vendorCode,
      unitPrice,
      deliveryDays: 4,
      terms: "Delivery included",
      reference: "SYNTHETIC-QUOTE",
      validUntil: "2080-06-30",
      ...options,
    });
  }
  function proposeQuote(id, quoteId, selectionReason) {
    return api("post", `/api/purchasing/requests/${id}/order`, agent).send({
      quoteId,
      selectionReason,
    });
  }
  async function propose(id) {
    const quoted = (await offer(id, vendor, "10.25").expect(201)).body;
    await offer(id, alternative, "11").expect(201);
    await offer(id, thirdVendor, "12").expect(201);
    return proposeQuote(id, quoted.id).expect(201);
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
    const id = (await propose(supplyId)).body.id;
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
    await database.departmentBudget.create({
      data: {
        departmentCode: department,
        year: fiscalYear(),
        allocation: "1000000",
      },
    });
    requester = await person("REQUESTER", ["EMPLOYEE", "EXECUTIVE"]);
    agent = await person("IT", ["IT_HEAD", "EXECUTIVE"]);
    issuer = await person("ISSUER", ["PROCUREMENT", "STORE_ADMIN"]);
    executive = await person("EXEC", ["EXECUTIVE"]);
    clerk = await person("STORE", ["STORE_ADMIN"]);
    other = await person("OTHER", ["EMPLOYEE"]);
    await database.vendor.createMany({
      data: [vendor, alternative, thirdVendor].map((code) => ({
        code,
        name: `Synthetic vendor ${code}`,
      })),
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
    const order = (await propose(created.id)).body;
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
    const delivery = {
      promisedOn: "2024-01-02",
      trackingReference: "Synthetic delivery ref",
    };
    await api("post", `/api/purchasing/orders/${id}/delivery`, clerk)
      .send(delivery)
      .expect(403);
    await api("post", `/api/purchasing/orders/${id}/delivery`, issuer)
      .send({ ...delivery, promisedOn: "2024-02-30" })
      .expect(400);
    const tracked = (
      await api("post", `/api/purchasing/orders/${id}/delivery`, issuer)
        .send(delivery)
        .expect(201)
    ).body;
    expect(tracked.trackingReference).toBe(delivery.trackingReference);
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
    const due = await api(
      "get",
      "/api/purchasing/orders?view=receiving",
      clerk,
    ).expect(200);
    expect(due.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id, outstanding: "6" }),
      ]),
    );
    expect(
      due.body.items.every(
        (order) => order.state === "ISSUED" && Number(order.outstanding) > 0,
      ),
    ).toBe(true);
    const overdue = (
      await api("get", "/api/purchasing/orders?view=overdue", clerk).expect(200)
    ).body.items;
    expect(overdue).toContainEqual(
      expect.objectContaining({
        id,
        outstanding: "6",
        trackingReference: delivery.trackingReference,
      }),
    );
    const reminders = (await api("get", "/api/reminders", clerk).expect(200))
      .body.items;
    expect(reminders).toContainEqual(
      expect.objectContaining({ id, kind: "delivery" }),
    );
    expect(
      (await api("get", "/api/reminders", other).expect(200)).body.items.some(
        (row) => row.id === id,
      ),
    ).toBe(false);
    await transition(
      id,
      "cancel",
      issuer,
      "Synthetic supplier cancellation",
    ).expect(201);
    expect(
      (
        await api("get", "/api/purchasing/orders?view=overdue", clerk).expect(
          200,
        )
      ).body.items.some((row) => row.id === id),
    ).toBe(false);
    const approvals = await api(
      "get",
      "/api/purchasing/orders?view=PENDING",
      executive,
    ).expect(200);
    expect(approvals.body.items.some((order) => order.id === id)).toBe(false);
    await api("get", "/api/purchasing/orders?view=receiving", other).expect(
      403,
    );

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
        lotCode: "PURCHASE-CURRENT",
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
    const order = (await propose(row.id)).body;
    expect(order.quantity).toBe("4");
    const key = randomUUID();
    const issue = () =>
      api("post", `/api/purchasing/requests/${row.id}/fulfill`, clerk).send({
        requestKey: key,
        quantity: "6",
        lotCode: "PURCHASE-CURRENT",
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
    const lows = (
      await api("get", "/api/reports", clerk)
        .query({ kind: "shortages", locationCode: room })
        .expect(200)
    ).body.rows;
    expect(lows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          itemCode: pen,
          onHand: "0",
          inbound: "4",
          suggested: "16",
        }),
      ]),
    );
    const posted = (
      await receipt(order.id, {
        accepted: "2",
        rejected: "1",
        lotCode: "PURCHASE-EXPIRED",
        expiresOn: addDays(officeToday(), -1).toISOString().slice(0, 10),
      }).expect(201)
    ).body;
    const postedStock = (
      await api(
        "get",
        `/api/stock/movements/${posted.stockMovementId}`,
        clerk,
      ).expect(200)
    ).body;
    expect(postedStock.lot.code).toBe("PURCHASE-EXPIRED");
    const updatedAvailability = (
      await api(
        "get",
        `/api/purchasing/requests/${row.id}/availability`,
        agent,
      ).expect(200)
    ).body;
    expect(updatedAvailability).toMatchObject({ onHand: "0", shortage: "4" });
    await api("post", `/api/purchasing/requests/${row.id}/fulfill`, clerk)
      .send({
        requestKey: randomUUID(),
        quantity: "1",
        lotCode: "PURCHASE-EXPIRED",
      })
      .expect(409);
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
    const tracked = (
      await api("get", "/api/stock/lots", clerk)
        .query({ itemCode: pen })
        .expect(200)
    ).body.items;
    expect(tracked).toHaveLength(0);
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
  test("compares distinct normalized quotes and gates the selected sample and supplier choice", async () => {
    const created = (await supply({ quantity: "90" }).expect(201)).body;
    expect(created.minimumQuotes).toBe(3);
    await api("post", `/api/purchasing/requests/${created.id}/order`, agent)
      .send({ vendorCode: vendor, unitPrice: "10" })
      .expect(400);
    const lowest = (await offer(created.id, vendor, "10").expect(201)).body;
    const chosen = (
      await offer(created.id, alternative, "12", {
        sampleDue: "2080-01-01",
      }).expect(201)
    ).body;
    await offer(created.id, thirdVendor, "15").expect(201);
    await api("get", `/api/purchasing/sourcing/${created.id}`, clerk).expect(
      403,
    );
    const summary = (
      await api(
        "get",
        `/api/purchasing/sourcing/${created.id}`,
        executive,
      ).expect(200)
    ).body;
    expect(summary.quotes.map((row) => row.id)).toEqual([
      lowest.id,
      chosen.id,
      expect.any(String),
    ]);
    expect(summary.quotes.map((row) => row.total)).toEqual(
      ["10", "12", "15"].map((amount) =>
        (Number(summary.request.shortage) * Number(amount)).toFixed(2),
      ),
    );
    const sample = (actor, action, more = {}) =>
      api(
        "post",
        `/api/purchasing/sourcing/${created.id}/quotes/${chosen.id}/sample`,
        actor,
      ).send({ action, notes: "Synthetic sample evaluation", ...more });
    await proposeQuote(created.id, chosen.id, "Better delivery terms").expect(
      409,
    );
    await sample(issuer, "reschedule", { due: "2080-01-02" }).expect(201);
    await sample(issuer, "receive").expect(201);
    await sample(issuer, "pass").expect(403);
    const docPath = `/api/purchasing/sourcing/${created.id}/quotes/${chosen.id}/sample-attachments`;
    const pdf = Buffer.from("%PDF-1.4\nSynthetic test document\n%%EOF");
    const attached = (
      await api("post", docPath, issuer)
        .attach("file", pdf, {
          filename: "evaluation.pdf",
          contentType: "application/pdf",
        })
        .expect(201)
    ).body;
    await api("get", `${docPath}/${attached.id}`, other).expect(403);
    await api("get", `${docPath}/${attached.id}`, executive)
      .expect("Content-Disposition", /attachment/)
      .expect(200);
    await sample(agent, "pass", { evidenceRef: "SYNTHETIC-SAMPLE" }).expect(
      201,
    );
    await proposeQuote(created.id, chosen.id).expect(409);
    const order = (
      await proposeQuote(created.id, chosen.id, "Better delivery terms").expect(
        201,
      )
    ).body;
    expect(order).toMatchObject({
      vendorCode: alternative,
      unitPrice: "12",
      quoteId: chosen.id,
      selectionReason: "Better delivery terms",
    });
    await offer(created.id, alternative, "13").expect(201);
    await transition(order.id, "approve", executive).expect(409);
    const refreshed = (
      await proposeQuote(created.id, chosen.id, "Better delivery terms").expect(
        201,
      )
    ).body;
    expect(refreshed.unitPrice).toBe("13");
    await transition(order.id, "approve", executive).expect(201);
  });

  test("requires an independent sole-source exception and snapshots quote policy for new requests", async () => {
    const admin = await person("SOURCEADMIN", ["SUPER_ADMIN"]);
    const row = (await supply({ quantity: "100" }).expect(201)).body;
    const quote = (await offer(row.id, vendor, "10").expect(201)).body;
    await proposeQuote(row.id, quote.id).expect(409);
    const path = `/api/purchasing/sourcing/${row.id}/exception`;
    await api("post", path, agent)
      .send({
        quoteId: quote.id,
        rationale: "Synthetic sole supplier evidence",
      })
      .expect(201);
    const decide = (actor) =>
      api("post", `${path}/decision`, actor).send({
        decision: "approve",
        notes: "Reviewed supplier evidence",
      });
    await decide(agent).expect(403);
    await decide(requester).expect(403);
    await decide(executive).expect(201);
    await proposeQuote(row.id, quote.id).expect(201);
    const policyPath = "/api/purchasing/sourcing/policy";
    await api("post", policyPath, agent).send({ minimumQuotes: 2 }).expect(403);
    try {
      await api("post", policyPath, admin)
        .send({ minimumQuotes: 2 })
        .expect(201);
      const current = (await supply().expect(201)).body;
      expect(current.minimumQuotes).toBe(2);
      expect(
        (await database.supplyRequest.findUnique({ where: { id: row.id } }))
          .minimumQuotes,
      ).toBe(3);
    } finally {
      await api("post", policyPath, admin)
        .send({ minimumQuotes: 3 })
        .expect(201);
    }
  });
  test("values landed costs, reserves department budgets and applies independent supplier credits", async () => {
    const financedDepartment = code("FINANCE");
    const financeItem = code("FIN-LAP");
    const year = fiscalYear();
    await database.orgUnit.create({
      data: {
        code: financedDepartment,
        name: "Synthetic finance department",
        kind: "DEPARTMENT",
      },
    });
    await database.itemDefinition.create({
      data: {
        code: financeItem,
        name: "Synthetic financed laptops",
        parentCode: code("ASSET"),
        baseUnit: "unit",
      },
    });
    const financeRequester = await person(
      "FINREQ",
      ["EMPLOYEE"],
      financedDepartment,
    );
    const financeAdmin = await person(
      "FINADMIN",
      ["SUPER_ADMIN"],
      financedDepartment,
    );
    const secondExecutive = await person(
      "FINEXEC",
      ["EXECUTIVE"],
      financedDepartment,
    );
    const creditWriter = await person(
      "FINBUYER",
      ["PROCUREMENT", "EXECUTIVE"],
      financedDepartment,
    );
    const orderRequest = (
      await supply(
        { itemCode: financeItem, quantity: "3" },
        financeRequester,
      ).expect(201)
    ).body;
    const missingRate = { currency: "USD", exchangeRate: "750" };
    await offer(orderRequest.id, vendor, "10", missingRate).expect(400);
    const quotation = (
      await offer(orderRequest.id, vendor, "10", {
        ...missingRate,
        freight: "4",
        duties: "6",
        exchangeDate: "2026-01-01",
        exchangeSource: "Synthetic rate sheet",
      }).expect(201)
    ).body;
    await offer(orderRequest.id, alternative, "18000").expect(201);
    await offer(orderRequest.id, thirdVendor, "20000").expect(201);
    await proposeQuote(orderRequest.id, quotation.id).expect(409);
    const financePath = "/api/purchasing/finance";
    const budget = (allocation, who = financeAdmin) =>
      api("post", `${financePath}/budgets`, who).send({
        departmentCode: financedDepartment,
        year,
        allocation,
      });
    await budget("100000", agent).expect(403);
    await budget("100000").expect(201);
    await api("post", `${financePath}/policy`, financeAdmin)
      .send({ secondApprovalFrom: "25000" })
      .expect(201);
    try {
      const order = (
        await proposeQuote(orderRequest.id, quotation.id).expect(201)
      ).body;
      expect(order).toMatchObject({
        currency: "USD",
        total: "40",
        reportingTotal: "30000",
        requiresSecond: true,
      });
      expect(
        (await transition(order.id, "approve", executive).expect(201)).body
          .state,
      ).toBe("PENDING");
      await transition(order.id, "issue", issuer).expect(409);
      await transition(order.id, "approve", executive).expect(403);
      await transition(order.id, "approve", secondExecutive).expect(201);
      await transition(order.id, "issue", issuer).expect(201);
      const delivery = (
        await receipt(order.id, {
          accepted: "2",
          rejected: "0",
          reason: undefined,
        }).expect(201)
      ).body;

      const summary = async () =>
        (
          await api("get", `${financePath}/budgets`, executive)
            .query({ year: String(year), departmentCode: financedDepartment })
            .expect(200)
        ).body.items[0];
      expect(await summary()).toMatchObject({
        allocation: "100000.00",
        committed: "10000.00",
        actual: "20000.00",
        available: "70000.00",
      });
      const creditPath = `${financePath}/orders/${order.id}/credits`;
      const creditInput = {
        reference: "SYNTHETIC-CREDIT",
        amount: "4",
        reason: "Synthetic invoice allowance",
      };
      const credit = (
        await api("post", creditPath, creditWriter)
          .send(creditInput)
          .expect(201)
      ).body;
      expect(credit.reportingPkr).toBe("3000");
      expect(
        (
          await api("post", creditPath, creditWriter)
            .send(creditInput)
            .expect(201)
        ).body.id,
      ).toBe(credit.id);
      await api("post", creditPath, creditWriter)
        .send({ ...creditInput, reference: "EXCESS-CREDIT", amount: "100" })
        .expect(409);
      const decision = (actor) =>
        api("post", `${creditPath}/${credit.id}/decision`, actor).send({
          decision: "approve",
          reason: "Independently reviewed the supplier credit",
        });
      await decision(creditWriter).expect(403);
      await decision(secondExecutive).expect(201);
      await decision(secondExecutive).expect(201);
      expect(await summary()).toMatchObject({
        committed: "10000.00",
        actual: "17000.00",
        available: "73000.00",
      });
      const spend = (
        await api("get", "/api/reports", executive)
          .query({ kind: "spending", departmentCode: financedDepartment })
          .expect(200)
      ).body.rows;
      expect(spend).toEqual([
        expect.objectContaining({
          department: financedDepartment,
          monthlyActual: "17000.00",
          budget: "100000.00",
          commitments: "10000.00",
          actual: "17000.00",
          available: "73000.00",
        }),
      ]);
      await budget("20000").expect(409);
      await api(
        "post",
        `/api/purchasing/receipts/${delivery.id}/correction`,
        executive,
      )
        .send({ reason: "Synthetic invalid receipt reversal" })
        .expect(409);
      await api("get", creditPath, clerk).expect(403);
      expect(
        (
          await database.purchaseOrder.findUnique({ where: { id: order.id } })
        ).accepted.toString(),
      ).toBe("2");
    } finally {
      await api("post", `${financePath}/policy`, financeAdmin)
        .send({ secondApprovalFrom: "250000" })
        .expect(201);
    }
  });
});
