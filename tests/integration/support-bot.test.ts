import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

// Buyer support bot webhook against PostgreSQL, with Telegram faked.
test("support bot relays buyer messages and admin replies", async () => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to an isolated, migrated test database");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.SUPPORT_BOT_TOKEN = "123:test";
  process.env.AUTH_SECRET = process.env.AUTH_SECRET || "test-secret-test-secret-test-secret";
  process.env.ADMIN_TELEGRAM_CHAT_ID = "9000";
  delete process.env.SUPPORT_ADMIN_CHAT_ID;
  const { db } = await import("../../src/lib/db");
  const bot = await import("../../src/lib/support-bot");
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ method: String(url).split("/").pop()!, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
  }) as unknown as typeof fetch;
  const secret = bot.supportWebhookSecret();
  const key = randomUUID();
  const buyerChat = 700000000 + Math.floor(Math.random() * 1000000);
  const buyer = await db.user.create({
    data: { email: `${key}-buyer@test.local`, name: "b", passwordHash: "x" },
  });
  const order = await db.order.create({
    data: {
      buyerId: buyer.id, subtotal: 10000, total: 10000, paymentProvider: "manual",
      expiresAt: new Date(Date.now() + 3600000),
      manualPayment: { create: { method: "INSTAPAY", senderAccount: "x@instapay", reference: key.slice(0, 12), receiptKey: "r" } },
    },
  });
  const msg = (text: string, chat = buyerChat, extra: Record<string, unknown> = {}) => ({
    message: {
      message_id: Math.floor(Math.random() * 1e6),
      chat: { id: chat, type: "private" },
      from: { id: chat, first_name: "Ali", username: "ali" },
      text,
      ...extra,
    },
  });
  try {
    assert.equal(await bot.supportBotWebhook("wrong", msg("/start"), fetcher), 401);

    // Buyer opens the bot from the order page.
    calls.length = 0;
    assert.equal(await bot.supportBotWebhook(secret, msg(`/start order_${order.number}`), fetcher), 200);
    const toBuyer = calls.find((c) => c.body.chat_id === String(buyerChat))!;
    assert.match(String(toBuyer.body.text), /بنراجعه/);
    const toAdmin = calls.find((c) => c.body.chat_id === "9000")!;
    assert.match(String(toAdmin.body.text), new RegExp(`طلب #${order.number}`));
    assert.match(String(toAdmin.body.text), /مستني تأكيدك/);
    assert.match(String(toAdmin.body.text), new RegExp(`\\[chat:${buyerChat}\\]`));
    const saved = await db.supportChat.findUnique({ where: { chatId: String(buyerChat) } });
    assert.equal(saved?.orderNumber, order.number);

    // A plain message is forwarded with the order, and acked once.
    calls.length = 0;
    await bot.supportBotWebhook(secret, msg("حولت من ساعة"), fetcher);
    await bot.supportBotWebhook(secret, msg("لسه مستني"), fetcher);
    const forwarded = calls.filter((c) => c.body.chat_id === "9000");
    assert.equal(forwarded.length, 2);
    assert.match(String(forwarded[0].body.text), /حولت من ساعة/);
    assert.equal(calls.filter((c) => c.body.chat_id === String(buyerChat)).length, 1);

    // Admin replies to the forwarded message.
    calls.length = 0;
    await bot.supportBotWebhook(
      secret,
      msg("تمام هنراجعه", 9000, { reply_to_message: { text: String(forwarded[0].body.text) } }),
      fetcher,
    );
    assert.equal(calls[0].method, "sendMessage");
    assert.equal(calls[0].body.chat_id, String(buyerChat));
    assert.equal(calls[0].body.text, "تمام هنراجعه");

    // Admin writing without a reply gets a hint, nothing reaches buyers.
    calls.length = 0;
    await bot.supportBotWebhook(secret, msg("hello", 9000), fetcher);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].body.chat_id, "9000");

    // The owner links a new admin chat with the one-time code.
    calls.length = 0;
    const code = bot.adminLinkCode();
    await bot.supportBotWebhook(secret, msg(`/start admin_${code}`, 9100), fetcher);
    assert.equal(calls[0].body.chat_id, "9100");
    const settings = await db.siteSettings.findUnique({ where: { id: "default" } });
    assert.equal(settings?.supportAdminChat, "9100");
    // SUPPORT_ADMIN_CHAT_ID unset: saved chat wins over ADMIN_TELEGRAM_CHAT_ID.
    assert.equal(await bot.supportAdminChat(), "9100");
    calls.length = 0;
    await bot.supportBotWebhook(secret, msg("/start admin_wrong", 9200), fetcher);
    assert.equal((await db.siteSettings.findUnique({ where: { id: "default" } }))?.supportAdminChat, "9100");
    await db.siteSettings.update({ where: { id: "default" }, data: { supportAdminChat: null } });

    // Confirming the transfer tells the buyer.
    calls.length = 0;
    assert.equal(await bot.notifySupportChats(order.id, "confirmed", fetcher), 1);
    assert.match(String(calls[0].body.text), /اتأكد/);
  } finally {
    await db.supportChat.deleteMany({ where: { chatId: String(buyerChat) } });
    await db.order.deleteMany({ where: { buyerId: buyer.id } });
    await db.user.delete({ where: { id: buyer.id } });
    await db.$disconnect();
  }
});
