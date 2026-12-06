import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

test("support chat between admins and a store", async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to an isolated, migrated test database");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import("../../src/lib/db");
  const support = await import("../../src/lib/support");
  const key = randomUUID();
  const users: string[] = [];
  try {
    const admin = await db.user.create({
      data: { email: `${key}-admin@test.local`, name: "أدمن", passwordHash: "x", role: "ADMIN" },
    });
    users.push(admin.id);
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
        seller: {
          create: {
            storeName: "متجر",
            slug: key,
            type: "INDIVIDUAL",
            kycStatus: "APPROVED",
            telegramChatId: "1",
            telegramLinkedAt: new Date(),
          },
        },
      },
      include: { seller: true },
    });
    users.push(sellerUser.id);
    const sellerId = sellerUser.seller!.id;

    await t.test("only an admin can write to a store, and the seller is notified", async () => {
      await assert.rejects(support.adminSendSupport(buyer.id, sellerId, "أهلاً"), /غير مسموح/);
      await assert.rejects(support.adminSendSupport(admin.id, sellerId, "   "));
      await support.adminSendSupport(admin.id, sellerId, "عندك شكوى على طلب، رد علينا");
      assert.equal(await support.sellerSupportUnread(sellerId), 1);
      const notice = await db.notification.findFirst({ where: { sellerId, event: "support.message" } });
      assert.ok(notice);
    });

    await t.test("seller reply marks admin messages read and shows as unread for admins", async () => {
      const before = await support.adminSupportUnread();
      await support.sellerSendSupport(sellerUser.id, sellerId, "تمام، هحلها النهارده");
      assert.equal(await support.sellerSupportUnread(sellerId), 0);
      assert.equal(await support.adminSupportUnread(), before + 1);
      await support.markSupportRead(sellerId, "admin");
      assert.equal(await support.adminSupportUnread(), before);
      const thread = await support.supportThread(sellerId);
      assert.deepEqual(thread.map((m) => m.fromAdmin), [true, false]);
      assert.ok(thread.every((m) => m.readAt));
    });
  } finally {
    const stores = await db.sellerProfile.findMany({ where: { userId: { in: users } }, select: { id: true } });
    await db.notification.deleteMany({ where: { sellerId: { in: stores.map((s) => s.id) } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
});
