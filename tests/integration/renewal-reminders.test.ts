import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

test("subscription renewal reminders against PostgreSQL", async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.AUTH_SECRET ??= "test-secret-".padEnd(40, "x");
  const { db } = await import("../../src/lib/db");
  const { sendRenewalReminders, saveRenewalSettings, renewalStats } =
    await import("../../src/lib/renewal-reminders");
  const { unsubscribeToken } = await import("../../src/lib/checkout-reminder-text");
  const { POST } = await import("../../src/app/api/unsubscribe/route");
  const key = randomUUID();
  const users: string[] = [];
  let categoryId = "";
  const productIds: string[] = [];
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000);
  try {
    const sellerUser = await db.user.create({
      data: {
        email: `${key}-seller@test.local`,
        name: "تاجر",
        passwordHash: "x",
        role: "SELLER",
        seller: { create: { storeName: "متجر", slug: key, kycStatus: "APPROVED" } },
      },
      include: { seller: true },
    });
    users.push(sellerUser.id);
    const sellerId = sellerUser.seller!.id;
    categoryId = (
      await db.category.create({
        data: { slug: key, nameAr: "اختبار", nameEn: "Test", commissionBps: 1000 },
      })
    ).id;
    const product = async (title: string, subscriptionDays: number | null = null) => {
      const p = await db.product.create({
        data: {
          sellerId, categoryId, slug: `${key}-${productIds.length}`, title, description: "وصف",
          status: "ACTIVE", price: 10000, deliveryType: "TEXT", deliveryContent: "x", subscriptionDays,
        },
      });
      productIds.push(p.id);
      return p;
    };
    const monthly = await product("اشتراك ChatGPT Plus لمدة شهر");
    const gems = await product("شحن 100 جوهرة");
    const setByHand = await product("Canva Pro", 0);
    const buyer = async (name: string, extra: object = {}) => {
      const u = await db.user.create({
        data: { email: `${key}-${name}@test.local`, name, passwordHash: "x", ...extra },
      });
      users.push(u.id);
      return u;
    };
    // subscriptionDays left null, like items bought before this feature.
    const bought = (buyerId: string, p: { id: string; title: string }, delivered: number, extra: object = {}) =>
      db.order.create({
        data: {
          buyerId, status: "PAID", subtotal: 10000, total: 10000, expiresAt: daysAgo(delivered),
          createdAt: daysAgo(delivered), paidAt: daysAgo(delivered),
          items: {
            create: {
              productId: p.id, sellerId, title: p.title, quantity: 1, unitPrice: 10000, total: 10000,
              commissionBps: 1000, commissionAmount: 1000, sellerNet: 9000, deliveryType: "TEXT",
              deliveredAt: daysAgo(delivered), ...extra,
            },
          },
        },
        include: { items: true },
      });

    const a = await buyer("a");
    const aOrder = await bought(a.id, monthly, 29.5); // ends in half a day
    const b = await buyer("b");
    await bought(b.id, monthly, 10); // ends in 20 days
    const c = await buyer("c");
    await bought(c.id, monthly, 40); // already ended
    const d = await buyer("d");
    await bought(d.id, gems, 29.5); // not a subscription
    const e = await buyer("e", { renewalRemindersOffAt: new Date() });
    await bought(e.id, monthly, 29.5);
    const f = await buyer("f");
    await bought(f.id, monthly, 29.5);
    await bought(f.id, monthly, 2); // already renewed
    const g = await buyer("g");
    await bought(g.id, setByHand, 29.5);
    const h = await buyer("h");
    await bought(h.id, monthly, 29.5, { refundedAmount: 10000 });

    const mails: { to: string; subject: string; text: string; headers?: Record<string, string> }[] = [];
    let failFor = "";
    const deps = {
      email: async (to: string, subject: string, text: string, headers?: Record<string, string>) => {
        if (to === failFor) throw new Error("down");
        mails.push({ to, subject, text, headers });
      },
      telegram: async () => {},
    };
    const ours = () => mails.map((m) => m.to).filter((m) => m.startsWith(key));

    await t.test("only plans ending within a day, once", async () => {
      failFor = a.email;
      await sendRenewalReminders(now, deps);
      assert.deepEqual(ours(), []);
      const item = await db.orderItem.findUniqueOrThrow({ where: { id: aOrder.items[0].id } });
      assert.equal(item.subscriptionDays, 30);
      assert.equal(item.renewalReminderAt, null); // released after the failure
      failFor = "";
      await sendRenewalReminders(now, deps);
      assert.deepEqual(ours(), [a.email]);
      const mail = mails.find((m) => m.to === a.email)!;
      assert.match(mail.text, new RegExp(`/products/${key}-0`));
      assert.match(mail.headers!["List-Unsubscribe"], /k=renewal/);
      mails.length = 0;
      await sendRenewalReminders(now, deps);
      assert.deepEqual(ours(), []);
      assert.ok((await renewalStats(30, now)).sent >= 1);
    });

    await t.test("admin switch and days before", async () => {
      const i = await buyer("i");
      await bought(i.id, monthly, 27.5); // ends in 2.5 days
      await saveRenewalSettings(sellerUser.id, { enabled: true, daysBefore: 3 });
      await saveRenewalSettings(sellerUser.id, { enabled: false, daysBefore: 3 });
      mails.length = 0;
      await sendRenewalReminders(now, deps);
      assert.deepEqual(ours(), []);
      await saveRenewalSettings(sellerUser.id, { enabled: true, daysBefore: 3 });
      await sendRenewalReminders(now, deps);
      assert.deepEqual(ours(), [i.email]);
    });

    await t.test("one-click unsubscribe for renewals only", async () => {
      const j = await buyer("j");
      const wrongKind = await POST(
        new Request(`http://x/api/unsubscribe?u=${j.id}&t=${unsubscribeToken(j.id, process.env.AUTH_SECRET!)}&k=renewal`, { method: "POST" }),
      );
      assert.equal(wrongKind.status, 400);
      const ok = await POST(
        new Request(`http://x/api/unsubscribe?u=${j.id}&t=${unsubscribeToken(j.id, process.env.AUTH_SECRET!, "renewal")}&k=renewal`, { method: "POST" }),
      );
      assert.equal(ok.status, 200);
      const after = await db.user.findUniqueOrThrow({ where: { id: j.id } });
      assert.ok(after.renewalRemindersOffAt);
      assert.equal(after.checkoutRemindersOffAt, null);
    });
  } finally {
    await db.renewalReminderSettings.deleteMany({});
    await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await db.order.deleteMany({ where: { buyerId: { in: users } } });
    await db.product.deleteMany({ where: { id: { in: productIds } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    if (categoryId) await db.category.delete({ where: { id: categoryId } });
    await db.$disconnect();
  }
});
