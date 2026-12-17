import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { secretMatches } from "./security";
import { telegramSend } from "./notifications";
import { linkTelegramAccount, sendWithStoreButton } from "./telegram-app";
export async function createTelegramLink(sellerId: string) {
  const token = randomBytes(32).toString("hex");
  await db.telegramLinkToken.create({
    data: { token, sellerId, expiresAt: new Date(Date.now() + 15 * 60000) },
  });
  return (
    "https://t.me/" + process.env.TELEGRAM_BOT_USERNAME + "?start=" + token
  );
}
export async function telegramWebhook(
  secret: string | null,
  body: unknown,
  fetcher: typeof fetch = fetch,
) {
  if (!secretMatches(secret, process.env.TELEGRAM_WEBHOOK_SECRET)) return 401;
  const v = z
    .object({
      message: z.object({
        text: z.string(),
        chat: z.object({
          id: z.number().int().positive(),
          type: z.literal("private"),
        }),
      }),
    })
    .safeParse(body);
  if (!v.success) return 200;
  const match = /^\/start ([a-f0-9]{64})$/.exec(v.data.message.text);
  if (!match) {
    await buyerCommand(v.data.message.text.trim(), v.data.message.chat.id, fetcher);
    return 200;
  }
  const chatId = String(v.data.message.chat.id);
  const linked = await db.$transaction(async (tx) => {
    const claimed = await tx.telegramLinkToken.updateMany({
      where: { token: match[1], usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (!claimed.count) return false;
    const token = await tx.telegramLinkToken.findUniqueOrThrow({
      where: { token: match[1] },
    });
    await tx.sellerProfile.update({
      where: { id: token.sellerId },
      data: { telegramChatId: chatId, telegramLinkedAt: new Date() },
    });
    return true;
  });
  if (linked)
    await telegramSend(chatId, "تم ربط متجرك ✅", fetcher).catch(() => {});
  return 200;
}

// Buyers talk to the same bot: /start, /shop and /orders answer with a
// button that opens the store inside Telegram, and /start l_<code> (from the
// account page) links their Telegram to their site account. In a private
// chat the chat id is the Telegram user id.
async function buyerCommand(text: string, chatId: number, fetcher: typeof fetch) {
  const cmd = /^\/(start|shop|orders)(?:@\w+)?(?:\s+(\S+))?$/.exec(text);
  if (!cmd) return;
  const send = (message: string, button: string, next?: string) =>
    sendWithStoreButton(chatId, message, button, next, fetcher).catch(() => null);
  const arg = cmd[2] ?? "";
  if (cmd[1] === "start" && arg.startsWith("l_")) {
    const result = await linkTelegramAccount(arg, chatId);
    const replies = {
      linked: "تم ربط حسابك على ديجي مصر بتليجرام ✅ طلباتك وتنبيهاتها هتوصلك هنا، وتقدر تشتري من المتجر من غير ما تخرج من تليجرام.",
      already: "حسابك مربوط بالفعل ✅",
      taken: "تليجرام ده مربوط بحساب تاني عليه طلبات. كلّم الدعم لو عايز تنقله.",
      invalid: "الرابط ده انتهى. افتح صفحة «حسابي» على الموقع واضغط «اربط تليجرام» تاني.",
    } as const;
    await send(replies[result], "افتح المتجر", result === "linked" ? "/account" : undefined);
    return;
  }
  if (cmd[1] === "orders") {
    await send("طلباتك ومشترياتك كلها هنا 👇", "طلباتي", "/account");
    return;
  }
  await send(
    "أهلاً بيك في ديجي مصر 👋\nاشتراكات وحسابات وبرامج بتسليم فوري. اشتري من جوه تليجرام وادفع بالمحفظة أو InstaPay.",
    "🛍️ افتح المتجر",
  );
}
