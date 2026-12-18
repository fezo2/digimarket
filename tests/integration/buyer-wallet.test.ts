import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

test("buyer wallet: refunds credit it, checkout spends it", async (t) => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to an isolated migrated test database");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import("../../src/lib/db");
  const wallet = await import("../../src/lib/wallet");
  const bw = await import("../../src/lib/buyer-wallet");
  const orders = await import("../../src/lib/orders");
  const { sellerBalance } = await import("../../src/lib/ledger");
  const key = randomUUID();
  const users: string[] = [];
  const productIds: string[] = [];
  let categoryId = "";
  let serial = 0;
  const password = "buyer-wallet-pass";
  const passwordHash = await bcrypt.hash(password, 4);
  try {
    const admin = await db.user.create({
      data: { email: `${key}-admin@test.local`, name: "Admin", passwordHash, role: "ADMIN" },
    });
    users.push(admin.id);
    const buyer = await db.user.create({
      data: { email: `${key}-buyer@test.local`, name: "Buyer", passwordHash },
    });
    users.push(buyer.id);
    const sellerUser = await db.user.create({
      data: {
        email: `${key}-seller@test.local`, name: "Seller", passwordHash, role: "SELLER",
        seller: { create: { storeName: "BW", slug: key, kycStatus: "APPROVED" } },
      },
      include: { seller: true },
    });
    users.push(sellerUser.id);
    const sellerId = sellerUser.seller!.id;
    categoryId = (
      await db.category.create({ data: { slug: key, nameAr: "اختبار", nameEn: "Test", commissionBps: 1000 } })
    ).id;
    async function newOrder(price = 20000) {
      const p = await db.product.create({
        data: {
          sellerId, categoryId, slug: `${key}-p-${++serial}`, title: "BW", description: "x",
          price, status: "ACTIVE", deliveryType: "TEXT", deliveryContent: "secret",
        },
      });
      productIds.push(p.id);
      return orders.createOrder({ buyerId: buyer.id, productId: p.id, quantity: 1, selections: {}, textInputs: {} });
    }
    async function paidOrder(price = 20000) {
      const order = await newOrder(price);
      await orders.preparePayment(order.id, buyer.id, "test");
      await orders.markOrderPaid(order.id, { provider: "test", reference: `${key}-${++serial}`, amount: price });
      return order;
    }

    await t.test("seller refund lands in the wallet, not the transfer queue", async () => {
      const order = await paidOrder();
      const before = await sellerBalance(sellerId);
      assert.ok(await wallet.sellerRefundOrder(sellerUser.id, order.id, "الكود مش شغال"));
      const after = await db.order.findUniqueOrThrow({ where: { id: order.id } });
      assert.equal(after.status, "REFUNDED");
      assert.equal(after.refundMethod, "wallet");
      assert.ok(after.refundPaidAt);
      assert.equal(await bw.buyerBalance(buyer.id), 20000);
      assert.equal((await sellerBalance(sellerId)).total, before.total - 18000);
    });

    await t.test("the wallet pays a whole order", async () => {
      const order = await newOrder(15000);
      const ready = await orders.preparePayment(order.id, buyer.id, "wallet", true);
      assert.equal(ready.walletPaid, true);
      assert.equal(ready.total, 0);
      await orders.markOrderPaid(order.id, { provider: "wallet", reference: "wallet:" + order.id, amount: 0 });
      const paid = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
      assert.equal(paid.status, "PAID");
      assert.equal(paid.paidAmount, 15000);
      assert.ok(paid.items[0].deliveredAt);
      assert.equal(await bw.buyerBalance(buyer.id), 5000);
    });

    await t.test("partial wallet payment, then the gateway pays the rest", async () => {
      const order = await newOrder(20000);
      // Not enough for the whole order: "wallet" alone is refused and nothing is spent.
      await assert.rejects(orders.preparePayment(order.id, buyer.id, "wallet", true), /رصيدك مش كفاية/);
      const fresh = await newOrder(20000);
      const ready = await orders.preparePayment(fresh.id, buyer.id, "test", true);
      assert.equal(ready.walletPaid, false);
      assert.equal(ready.total, 15000);
      assert.equal(await bw.buyerBalance(buyer.id), 0);
      // A second checkout click does not spend again.
      await orders.preparePayment(fresh.id, buyer.id, "test", true);
      assert.equal(await bw.buyerBalance(buyer.id), 0);
      await orders.markOrderPaid(fresh.id, { provider: "test", reference: `${key}-rest`, amount: 15000 });
      const paid = await db.order.findUniqueOrThrow({ where: { id: fresh.id }, include: { items: true } });
      assert.equal(paid.paidAmount, 20000);
      assert.ok(paid.items[0].deliveredAt);
      // Admin refund (not to wallet): only the wallet's part comes back to it.
      assert.equal(await wallet.refundOrder(admin.id, fresh.id, "test refund"), true);
      assert.equal(await bw.buyerBalance(buyer.id), 5000);
      // The first order was spending nothing; cancel it.
      await orders.cancelPendingOrder(order.id, buyer.id);
      assert.equal(await bw.buyerBalance(buyer.id), 5000);
    });

    await t.test("a cancelled order gives the wallet part back; a late payment takes it again", async () => {
      const order = await newOrder(20000);
      await orders.preparePayment(order.id, buyer.id, "test", true);
      assert.equal(await bw.buyerBalance(buyer.id), 0);
      assert.equal(await orders.cancelPendingOrder(order.id, buyer.id), true);
      assert.equal(await bw.buyerBalance(buyer.id), 5000);
      await orders.markOrderPaid(order.id, { provider: "test", reference: `${key}-late`, amount: 15000 });
      const paid = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
      assert.equal(paid.status, "PAID");
      assert.equal(paid.paidAmount, 20000);
      assert.ok(paid.items[0].deliveredAt);
      assert.equal(await bw.buyerBalance(buyer.id), 0);
      // Admin refund to the wallet: all of it.
      assert.equal(await wallet.refundOrder(admin.id, order.id, "to wallet", undefined, true), true);
      assert.equal(await bw.buyerBalance(buyer.id), 20000);
    });

    await t.test("expired orders return the wallet part", async () => {
      const order = await newOrder(5000);
      await orders.preparePayment(order.id, buyer.id, "test", true);
      // Covered in full: provider switches to wallet; leave it unpaid and expire it.
      assert.equal(await bw.buyerBalance(buyer.id), 15000);
      await db.order.update({ where: { id: order.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
      await orders.releaseExpiredOrders();
      assert.equal(await bw.buyerBalance(buyer.id), 20000);
    });

    await t.test("a pending refund can be moved to the wallet once", async () => {
      const order = await paidOrder(10000);
      await db.order.update({ where: { id: order.id }, data: { paymentProvider: "kashier" } });
      await wallet.refundOrder(admin.id, order.id, "kashier refund");
      const pending = await db.order.findUniqueOrThrow({ where: { id: order.id } });
      assert.equal(pending.refundPaidAt, null);
      assert.equal(await wallet.refundPendingToWallet(admin.id, order.id), true);
      assert.equal(await wallet.refundPendingToWallet(admin.id, order.id), false);
      assert.equal(await bw.buyerBalance(buyer.id), 30000);
      // Gone from the Kashier queue too.
      assert.equal(await wallet.claimGatewayRefund(admin.id, order.id), null);
    });

    await t.test("admin adjustment needs the password and can't overdraw", async () => {
      await assert.rejects(bw.adjustBuyerWallet(admin.id, buyer.id, -100, "x", "wrong"), /الباسورد/);
      await assert.rejects(bw.adjustBuyerWallet(buyer.id, buyer.id, 100, "x", password), /غير مسموح/);
      await assert.rejects(bw.adjustBuyerWallet(admin.id, buyer.id, -40000, "x", password), /مش كفاية/);
      await bw.adjustBuyerWallet(admin.id, buyer.id, -30000, "حوّلناها إنستاباي", password);
      assert.equal(await bw.buyerBalance(buyer.id), 0);
      assert.ok(await db.auditLog.findFirst({ where: { actorId: admin.id, action: "buyer_wallet.adjustment" } }));
    });

    await t.test("two checkouts can't spend the same balance", async () => {
      await bw.adjustBuyerWallet(admin.id, buyer.id, 10000, "هدية", password);
      const a = await newOrder(10000);
      const b = await newOrder(10000);
      const results = await Promise.allSettled([
        orders.preparePayment(a.id, buyer.id, "wallet", true),
        orders.preparePayment(b.id, buyer.id, "wallet", true),
      ]);
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(await bw.buyerBalance(buyer.id), 0);
    });
  } finally {
    await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await db.ledgerEntry.deleteMany({ where: { seller: { userId: { in: users } } } });
    await db.buyerWalletEntry.deleteMany({ where: { userId: { in: users } } });
    await db.message.deleteMany({ where: { order: { buyerId: { in: users } } } });
    await db.order.deleteMany({ where: { buyerId: { in: users } } });
    await db.product.deleteMany({ where: { id: { in: productIds } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    if (categoryId) await db.category.delete({ where: { id: categoryId } });
    await db.$disconnect();
  }
});
