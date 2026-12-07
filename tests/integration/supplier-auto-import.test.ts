import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

// New ProdSeller products show up on the store by themselves: Arabic copy
// from Claude (faked here), a generated picture and the usual price. Products
// that were there first, need email activation or were deleted stay off.
test("ProdSeller auto-import against PostgreSQL", async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.PRODSELLER_API_KEY = "psk_test";
  process.env.PRODSELLER_API_URL = "https://supplier.test/v1";
  delete process.env.ANTHROPIC_API_KEY;
  const { db } = await import("../../src/lib/db");
  const { autoImportNewProducts, saveSupplierSettings, saveAiKey } = await import(
    "../../src/lib/supplier"
  );

  const key = randomUUID();
  const users: string[] = [];
  const originalFetch = globalThis.fetch;
  type Item = Record<string, unknown>;
  let products: Item[] = [
    { id: "old1", name: "Old thing 1 Month", price: 1, inStock: true },
  ];
  let claude: "ok" | "down" = "ok";
  const claudeCalls: string[] = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (u.startsWith("https://api.anthropic.com/")) {
      claudeCalls.push(String(init?.body));
      if (claude === "down") return json({ type: "error", error: { type: "api_error", message: "down" } }, 500);
      return json({
        id: "msg_1",
        type: "message",
        role: "assistant",
        model: "claude-haiku-5-5",
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10 },
        content: [
          {
            type: "text",
            text: JSON.stringify({
              title: "اشتراك Perplexity Pro بيربلكسيتي لمدة سنة (كود)",
              summary: ["كود Perplexity Pro لمدة سنة بتفعّله على حسابك.", "فعّله خلال 7 أيام من الشراء."],
              brand: "Perplexity Pro",
              subtitle: "12 Months · Code",
              color: "#20808D",
              warrantyDays: 30,
            }),
          },
        ],
      });
    }
    const path = u.replace("https://supplier.test/v1", "");
    if (path === "/products") return json({ products });
    if (path.startsWith("/products/")) return json({ ...products[0], stock: 3 });
    return json({ error: "not found" }, 404);
  }) as typeof fetch;

  try {
    await db.supplierKnownProduct.deleteMany({ where: { supplier: "prodseller" } });
    const admin = await db.user.create({
      data: { email: `${key}-admin@test.local`, name: "admin", passwordHash: "x", role: "ADMIN" },
    });
    users.push(admin.id);
    const sellerUser = await db.user.create({
      data: {
        email: `${key}-seller@test.local`,
        name: "seller",
        passwordHash: "x",
        role: "SELLER",
        seller: { create: { storeName: "cloudcart", slug: key, type: "COMPANY", kycStatus: "APPROVED" } },
      },
      include: { seller: true },
    });
    users.push(sellerUser.id);
    const sellerId = sellerUser.seller!.id;
    await saveSupplierSettings(admin.id, { sellerId, usdRate: 55, multiplier: 2.5, autoImport: true });
    const mine = () =>
      db.product.findMany({ where: { sellerId }, orderBy: { createdAt: "asc" } });

    await t.test("first run only records what the supplier already has", async () => {
      assert.equal(await autoImportNewProducts(), 0);
      assert.equal((await mine()).length, 0);
      assert.equal(await db.supplierKnownProduct.count({ where: { supplier: "prodseller" } }), 1);
    });

    await t.test("a new product is added with plain copy when there's no Claude key", async () => {
      products = [...products, { id: "n1", name: "CapCut Pro 1 Month (FW)", description: "Private account, full warranty.", price: 0.8, inStock: true }];
      assert.equal(await autoImportNewProducts(), 1);
      const [p] = await mine();
      assert.equal(p.title, "CapCut Pro 1 Month (FW)");
      assert.equal(p.price, 11000); // $0.8 × 55 × 2.5
      assert.equal(p.status, "ACTIVE");
      assert.equal(p.supplierProductId, "n1");
      assert.match(p.imageUrl ?? "", /^\/img\/.+\.png$/);
      const capcut = await db.category.findUniqueOrThrow({ where: { slug: "capcut" } });
      assert.equal(p.categoryId, capcut.id);
      assert.equal(claudeCalls.length, 0);
    });

    await t.test("Claude writes the Arabic copy; a failed call waits for the next run", async () => {
      await saveAiKey(admin.id, "sk-ant-test-key-0123456789");
      products = [
        ...products,
        { id: "n2", name: "Perplexity Pro 12 Months Code", description: "Activate within 7 days.", price: 2, inStock: true },
        { id: "n3", name: "Activation thing", price: 3, inStock: true, requiresEmailActivation: true },
      ];
      claude = "down";
      assert.equal(await autoImportNewProducts(), 0);
      assert.equal((await mine()).length, 1);
      claude = "ok";
      assert.equal(await autoImportNewProducts(), 1);
      const p = (await mine())[1];
      assert.equal(p.title, "اشتراك Perplexity Pro بيربلكسيتي لمدة سنة (كود)");
      assert.ok(p.description.startsWith("كود Perplexity Pro لمدة سنة بتفعّله على حسابك.\nفعّله خلال 7 أيام من الشراء.\n\nActivate within 7 days."));
      assert.equal(p.warrantyDays, 30);
      assert.equal(p.price, 27500);
      assert.match(claudeCalls.at(-1)!, /Perplexity Pro 12 Months Code/);
      assert.ok(!(await db.product.findFirst({ where: { supplierProductId: "n3" } })), "email activation skipped");
    });

    await t.test("a deleted product is not added again, and the switch turns it off", async () => {
      await db.product.deleteMany({ where: { sellerId, supplierProductId: "n1" } });
      assert.equal(await autoImportNewProducts(), 0);
      assert.equal((await mine()).length, 1);
      await saveSupplierSettings(admin.id, { sellerId, usdRate: 55, multiplier: 2.5, autoImport: false });
      products = [...products, { id: "n4", name: "Notion Plus 12 Months", price: 1, inStock: true }];
      assert.equal(await autoImportNewProducts(), 0);
    });
  } finally {
    globalThis.fetch = originalFetch;
    await db.supplierSettings.deleteMany({ where: { id: "prodseller" } });
    await db.supplierKnownProduct.deleteMany({ where: { supplier: "prodseller" } });
    if (users.length) {
      const ids = (await db.product.findMany({ where: { seller: { userId: { in: users } } }, select: { id: true } })).map((p) => p.id);
      await db.auditLog.deleteMany({ where: { targetId: { in: ids } } });
      await db.product.deleteMany({ where: { seller: { userId: { in: users } } } });
      await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
    }
    await db.$disconnect();
  }
});
