import assert from "node:assert/strict";
import test from "node:test";
import { createHmac, randomUUID } from "node:crypto";

test("seller API: keys, products, stock, webhooks and external delivery", async () => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to an isolated, migrated test database");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.APP_URL ??= "https://digiegy.test";
  const { db } = await import("../../src/lib/db");
  const { createApiKey, revokeApiKey } = await import("../../src/lib/seller-api/keys");
  const { createOrder, markOrderPaid } = await import("../../src/lib/orders");
  const { sendDueWebhooks } = await import("../../src/lib/seller-api/webhooks");
  const { flagLateExternalOrders } = await import("../../src/lib/seller-api/delivery");
  const me = await import("../../src/app/api/v1/me/route");
  const productRoute = await import("../../src/app/api/v1/products/[id]/route");
  const stockRoute = await import("../../src/app/api/v1/products/[id]/stock/route");
  const ordersRoute = await import("../../src/app/api/v1/orders/route");
  const orderRoute = await import("../../src/app/api/v1/orders/[number]/route");
  const deliverRoute = await import("../../src/app/api/v1/orders/[number]/deliver/route");

  const key = randomUUID();
  const users: string[] = [];
  let categoryId = "";
  try {
    const buyer = await db.user.create({
      data: { email: `${key}-buyer@test.local`, name: "مشتري", passwordHash: "x" },
    });
    users.push(buyer.id);
    const sellerUser = await db.user.create({
      data: {
        email: `${key}-seller@test.local`,
        name: "تاجر",
        passwordHash: "x",
        role: "SELLER",
        seller: { create: { storeName: "متجر", slug: key, type: "COMPANY", kycStatus: "APPROVED" } },
      },
      include: { seller: true },
    });
    users.push(sellerUser.id);
    const seller = sellerUser.seller!;
    const category = await db.category.create({
      data: { slug: key, nameAr: "اختبار", nameEn: "Test", commissionBps: 1000 },
    });
    categoryId = category.id;
    const product = await db.product.create({
      data: {
        sellerId: seller.id,
        categoryId,
        slug: key,
        title: "كود",
        description: "وصف",
        imageUrl: "/img/x.webp",
        price: 10000,
        deliveryType: "UNIQUE_CODES",
        status: "ACTIVE",
        warrantyDays: 0,
      },
    });

    const apiKey = await createApiKey(seller.id, "test");
    const call = async (
      mod: Record<string, unknown>,
      method: string,
      params: Record<string, string> = {},
      body?: unknown,
      query = "",
      auth = apiKey,
    ) => {
      const handler = mod[method] as (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>;
      const res = await handler(
        new Request(`https://seller.digiegy.test/api/v1/x${query}`, {
          method,
          headers: { authorization: `Bearer ${auth}`, "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        { params: Promise.resolve(params) },
      );
      return { status: res.status, json: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    };

    // Auth
    assert.equal((await call(me, "GET", {}, undefined, "", "dgy_wrong")).status, 401);
    const who = await call(me, "GET");
    assert.equal(who.status, 200);
    assert.equal(who.json.slug, key);

    // Stock
    const added = await call(stockRoute, "POST", { id: product.id }, { codes: ["A1", "A2", "A1"] });
    assert.equal(added.status, 201);
    assert.deepEqual(added.json, { added: 2, duplicates: 1 });
    const removed = await call(stockRoute, "DELETE", { id: product.id }, { codes: ["A2"] });
    assert.equal(removed.json.removed, 1);
    assert.equal((await call(stockRoute, "GET", { id: product.id })).json.available, 1);

    // Price: applied at once, the product stays ACTIVE.
    const patched = await call(productRoute, "PATCH", { id: product.id }, { price: 12000, compare_at_price: 15000 });
    assert.equal(patched.status, 200);
    assert.equal(patched.json.price, 12000);
    assert.equal(patched.json.status, "active");
    assert.equal(await db.auditLog.count({ where: { targetId: product.id, action: "product.price_api" } }), 1);
    assert.equal((await call(productRoute, "PATCH", { id: product.id }, { price: 50 })).status, 422);
    assert.equal((await call(productRoute, "PATCH", { id: product.id }, { title: "x" })).status, 422);
    // Another seller's product is not found.
    assert.equal((await call(productRoute, "GET", { id: "nope" })).status, 404);

    // External delivery needs a webhook URL first.
    assert.equal((await call(productRoute, "PATCH", { id: product.id }, { external_delivery: true })).status, 409);
    await db.sellerProfile.update({
      where: { id: seller.id },
      data: { webhookUrl: "https://hooks.example.com/digiegy", webhookSecret: "whsec_test" },
    });
    const ext = await call(productRoute, "PATCH", { id: product.id }, { external_delivery: true });
    assert.equal(ext.json.external_delivery, true);

    // A paid order waits for the seller's codes; the webhook answer delivers them.
    const seen: { body: string; sig: string; event: string }[] = [];
    let answer = '{"codes":["FROM-SELLER-1"]}';
    const deps = {
      resolve: async () => [{ address: "93.184.216.34" }],
      fetcher: (async (_url: string, init: RequestInit) => {
        const h = new Headers(init.headers);
        seen.push({ body: String(init.body), sig: h.get("x-digiegy-signature")!, event: h.get("x-digiegy-event")! });
        return new Response(answer, { status: 200 });
      }) as unknown as typeof fetch,
    };
    const pay = async () => {
      const { id } = await createOrder({ buyerId: buyer.id, productId: product.id, quantity: 1, selections: {}, textInputs: {} });
      const order = await db.order.findUniqueOrThrow({ where: { id } });
      await markOrderPaid(id, { provider: "test", reference: `t-${id}`, amount: order.total });
      return db.order.findUniqueOrThrow({ where: { id }, include: { items: true } });
    };
    const first = await pay();
    assert.equal(first.items[0].deliveredAt, null, "waits for the seller");
    assert.equal(await db.stockItem.count({ where: { productId: product.id, status: "AVAILABLE" } }), 1, "stored codes untouched");
    assert.equal(await sendDueWebhooks(deps), 1);
    const [hit] = seen;
    assert.equal(hit.event, "order.paid");
    const t = hit.sig.match(/t=(\d+)/)![1];
    assert.equal(hit.sig, `t=${t},v1=${createHmac("sha256", "whsec_test").update(`${t}.${hit.body}`).digest("hex")}`);
    assert.equal(JSON.parse(hit.body).data.order.delivery.mode, "external");
    const done = await db.orderItem.findUniqueOrThrow({ where: { id: first.items[0].id }, include: { stockItems: true } });
    assert.ok(done.deliveredAt);
    assert.deepEqual(done.stockItems.map((s) => [s.content, s.status]), [["FROM-SELLER-1", "SOLD"]]);
    assert.equal(await db.ledgerEntry.count({ where: { orderItemId: done.id, type: "SALE" } }), 1);

    // Second order: empty answer, then POST /orders/{n}/deliver.
    answer = "";
    const second = await pay();
    await sendDueWebhooks(deps);
    const waiting = await call(ordersRoute, "GET", {}, undefined, "?status=awaiting_external");
    assert.deepEqual(waiting.json.orders.map((o: { number: number }) => o.number), [second.number]);
    assert.equal((await call(deliverRoute, "POST", { number: String(second.number) }, { codes: ["X", "Y"] })).status, 422);
    const delivered = await call(deliverRoute, "POST", { number: String(second.number) }, { codes: ["LATER-1"] });
    assert.equal(delivered.status, 200);
    assert.equal(delivered.json.delivery.status, "delivered");
    assert.deepEqual(delivered.json.delivery.codes, ["LATER-1"]);
    assert.equal((await call(deliverRoute, "POST", { number: String(second.number) }, { codes: ["LATER-2"] })).status, 409);
    assert.equal((await call(orderRoute, "GET", { number: String(first.number) })).json.buyer.email, `${key}-buyer@test.local`);

    // Third order left waiting for over an hour is flagged for the admin.
    const third = await pay();
    await db.order.update({ where: { id: third.id }, data: { paidAt: new Date(Date.now() - 2 * 3600000) } });
    assert.ok((await flagLateExternalOrders()) >= 1);
    const flagged = await db.order.findUniqueOrThrow({ where: { id: third.id } });
    assert.ok(flagged.reviewReason);
    // Delivering still works and clears the flag.
    assert.equal((await call(deliverRoute, "POST", { number: String(third.number) }, { codes: ["LATE"] })).status, 200);
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: third.id } })).reviewReason, null);

    // A revoked key stops working.
    const row = await db.sellerApiKey.findFirstOrThrow({ where: { sellerId: seller.id } });
    await revokeApiKey(seller.id, row.id);
    assert.equal((await call(me, "GET")).status, 401);
  } finally {
    if (users.length) {
      await db.ledgerEntry.deleteMany({ where: { seller: { userId: { in: users } } } });
      await db.order.deleteMany({ where: { buyerId: { in: users } } });
      await db.product.deleteMany({ where: { seller: { userId: { in: users } } } });
      await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
    }
    if (categoryId) await db.category.delete({ where: { id: categoryId } });
    await db.$disconnect();
  }
});
