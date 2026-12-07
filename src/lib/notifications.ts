import "server-only";
import { Prisma } from "@prisma/client";
import { after } from "next/server";
import { z } from "zod";
import { db } from "./db";
import { formatEGP } from "./money";
const payloadSchema = z.object({
  orderId: z.string().optional(),
  orderNumber: z.number().int().optional(),
  productId: z.string().optional(),
  title: z.string().max(300).optional(),
  amount: z.number().int().optional(),
});
export type NoticeEvent =
  | "sale"
  | "chat"
  | "dispute.opened"
  | "dispute.resolved"
  | "payout.paid"
  | "payout.rejected"
  | "product.approved"
  | "product.rejected"
  | "product.paused"
  | "product.resumed"
  | "support.message"
  | "stock.low"
  | "sales.suspended"
  | "sales.resumed"
  | "payouts.frozen"
  | "payouts.unfrozen";
const labels: Record<NoticeEvent, string> = {
  sale: "طلب مدفوع جديد",
  chat: "رسالة جديدة على طلب",
  "dispute.opened": "شكوى جديدة على طلب",
  "dispute.resolved": "اتسجل قرار الشكوى",
  "payout.paid": "طلب السحب اتدفع",
  "payout.rejected": "طلب السحب اترفض",
  "product.approved": "المنتج اتوافق عليه",
  "product.rejected": "المنتج اترفض",
  "product.paused": "الإدارة وقفت منتج في متجرك",
  "product.resumed": "الإدارة رجّعت منتج في متجرك",
  "support.message": "رسالة جديدة من دعم ديجي مصر",
  "stock.low": "مخزون المنتج قرب يخلص",
  "sales.suspended": "الإدارة وقفت البيع في متجرك",
  "sales.resumed": "الإدارة رجّعت البيع في متجرك",
  "payouts.frozen": "الإدارة جمّدت السحب من متجرك",
  "payouts.unfrozen": "الإدارة فكّت تجميد السحب",
};
export async function enqueueNotice(
  tx: Prisma.TransactionClient,
  sellerId: string,
  event: NoticeEvent,
  payload: z.input<typeof payloadSchema> = {},
) {
  const seller = await tx.sellerProfile.findUnique({
    where: { id: sellerId },
    select: { telegramChatId: true, telegramLinkedAt: true },
  });
  if (!seller?.telegramChatId || !seller.telegramLinkedAt) return;
  await tx.notification.create({
    data: {
      sellerId,
      event,
      payload: JSON.stringify(payloadSchema.parse(payload)),
    },
  });
  sendSoon();
}
// Sends the queue once the current response is done (and the caller's
// transaction has committed), so Telegram doesn't wait for the hourly cron
// and the database doesn't need a cron waking it every minute. Outside a
// request (scripts, tests) there is nothing to hook into, and the cron's
// catch-up pass sends it instead.
// Several sends in one request are harmless: rows are claimed with SKIP LOCKED.
function sendSoon() {
  try {
    after(async () => {
      await sendNotifications(fetch, 20000).catch((error) =>
        console.error("Sending notifications failed; the cron retries", error),
      );
    });
  } catch {
    // No request scope.
  }
}
export function noticeText(event: NoticeEvent, raw: string) {
  const p = payloadSchema.parse(JSON.parse(raw));
  const path = event === "support.message"
    ? "/seller/support"
    : p.orderId
    ? "/seller/sales/" + encodeURIComponent(p.orderId)
    : p.productId
      ? "/seller/products/" + encodeURIComponent(p.productId)
      : "/seller/wallet";
  return [
    labels[event],
    p.orderNumber ? "#" + p.orderNumber : "",
    p.title || "",
    p.amount === undefined ? "" : formatEGP(p.amount),
    (process.env.SELLER_URL || process.env.APP_URL || "").replace(/\/$/, "") +
      path,
  ]
    .filter(Boolean)
    .join("\n");
}
export async function telegramSend(
  chatId: string,
  text: string,
  fetcher: typeof fetch = fetch,
) {
  const response = await fetcher(
    "https://api.telegram.org/bot" +
      process.env.TELEGRAM_BOT_TOKEN +
      "/sendMessage",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(10000),
    },
  );
  const result = await response.json().catch(() => ({ ok: false }));
  return {
    ok: response.ok && result.ok === true,
    blocked: response.status === 403 || result.error_code === 403,
  };
}
export async function sendNotifications(
  fetcher: typeof fetch = fetch,
  budgetMs = 25000,
) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return 0;
  const deadline = Date.now() + Math.min(budgetMs, 25000);
  let count = 0;
  while (count < 100 && Date.now() + 17000 < deadline) {
    const found = await db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM "Notification" WHERE status='PENDING' AND "nextAttemptAt" <= (NOW() AT TIME ZONE 'UTC') ORDER BY "createdAt" LIMIT 1 FOR UPDATE SKIP LOCKED`;
        if (!rows.length) return false;
        const n = await tx.notification.findUniqueOrThrow({
          where: { id: rows[0].id },
        });
        const seller = await tx.sellerProfile.findUnique({
          where: { id: n.sellerId },
        });
        if (!seller?.telegramChatId || !seller.telegramLinkedAt) {
          await tx.notification.update({
            where: { id: n.id },
            data: { status: "FAILED", lastError: "unlinked" },
          });
          return true;
        }
        let result = { ok: false, blocked: false };
        try {
          result = await telegramSend(
            seller.telegramChatId,
            noticeText(n.event as NoticeEvent, n.payload),
            fetcher,
          );
        } catch {
          /* Never persist transport exceptions: they can contain bot tokens. */
        }
        const attempts = n.attempts + 1;
        if (result.blocked)
          await tx.sellerProfile.updateMany({
            where: { id: seller.id, telegramChatId: seller.telegramChatId },
            data: { telegramChatId: null, telegramLinkedAt: null },
          });
        await tx.notification.updateMany({
          where: { id: n.id, status: "PENDING" },
          data: result.ok
            ? { status: "SENT", sentAt: new Date(), attempts, lastError: null }
            : {
                attempts,
                status: result.blocked || attempts >= 5 ? "FAILED" : "PENDING",
                lastError: result.blocked ? "blocked" : "delivery_failed",
                nextAttemptAt: new Date(
                  Date.now() + ([1, 5, 30, 120][attempts - 1] || 120) * 60000,
                ),
              },
        });
        return true;
      },
      { timeout: 15000 },
    );
    if (!found) break;
    count++;
  }
  return count;
}

// Best-effort ping to the platform owner's own Telegram chat, for queues an
// admin has to work by hand (manual transfers). Never throws.
export async function alertAdmin(text: string, fetcher: typeof fetch = fetch) {
  const chatId = process.env.ADMIN_TELEGRAM_CHAT_ID;
  if (!chatId || !process.env.TELEGRAM_BOT_TOKEN) {
    // No site-bot chat: use the buyer support bot, if the owner linked it.
    const { supportBotAlert } = await import("./support-bot");
    return supportBotAlert(text, fetcher);
  }
  try {
    return (await telegramSend(chatId, text, fetcher)).ok;
  } catch {
    return false;
  }
}
