import "server-only";
import { sendWithStoreButton, telegramLinkOf } from "./telegram-app";
import { db } from "./db";
import { isListed } from "./catalog";
import { sendEmail } from "./account-security";
import { telegramSend } from "./notifications";
import { siteOrigins } from "./sites";
import { readOrderSnapshot } from "./order-snapshot";
import { unsubscribeLinks } from "./checkout-reminder-text";
import {
  MIN_SUBSCRIPTION_DAYS,
  RENEWAL_DEFAULTS,
  clampDaysBefore,
  renewalText,
  subscriptionDaysFor,
} from "./subscription-duration";

// "Your subscription ends soon" emails: a buyer who bought a time-limited
// plan (ChatGPT for a month, NordVPN for 3 months) hears from us a day before
// it ends, with a link to buy it again. Runs from the hourly cron.

const SETTINGS_ID = "default";
// Older purchases than this are never looked at (the longest plan is 3 years
// but almost all are a year or less; this keeps the backfill cheap).
const BACKFILL_DAYS = 400;

export async function renewalSettings() {
  const row = await db.renewalReminderSettings.findUnique({
    where: { id: SETTINGS_ID },
  });
  return row
    ? { enabled: row.enabled, daysBefore: row.daysBefore }
    : RENEWAL_DEFAULTS;
}

export async function saveRenewalSettings(
  actorId: string,
  input: { enabled: boolean; daysBefore: number },
) {
  const data = { enabled: input.enabled, daysBefore: clampDaysBefore(input.daysBefore) };
  await db.$transaction([
    db.renewalReminderSettings.upsert({
      where: { id: SETTINGS_ID },
      create: { id: SETTINGS_ID, ...data },
      update: data,
    }),
    db.auditLog.create({
      data: {
        actorId,
        action: "renewal_reminders.settings",
        targetId: SETTINGS_ID,
        data: JSON.stringify(data),
      },
    }),
  ]);
  return data;
}

export async function setRenewalRemindersOff(userId: string, off: boolean) {
  await db.user.update({
    where: { id: userId },
    data: { renewalRemindersOffAt: off ? new Date() : null },
  });
}

function storeOrigin() {
  return (
    siteOrigins()?.store ?? process.env.APP_URL ?? "http://localhost:3000"
  ).replace(/\/$/, "");
}

// Items delivered before reminders existed have no plan length yet: work it
// out once from the options chosen, the product setting and the title.
export async function backfillSubscriptionDays(now: Date, limit = 200) {
  const items = await db.orderItem.findMany({
    where: {
      subscriptionDays: null,
      deliveredAt: { gte: new Date(now.getTime() - BACKFILL_DAYS * 86400000) },
    },
    select: {
      id: true,
      title: true,
      optionsJson: true,
      product: { select: { subscriptionDays: true } },
    },
    take: limit,
  });
  for (const item of items) {
    let choices: { value: string }[] = [];
    try {
      choices = readOrderSnapshot(item.optionsJson).choices ?? [];
    } catch {}
    await db.orderItem.update({
      where: { id: item.id },
      data: {
        subscriptionDays: subscriptionDaysFor({
          productDays: item.product.subscriptionDays,
          choices,
          title: item.title,
        }),
      },
    });
  }
  return items.length;
}

// Delivered, unrefunded subscriptions that end within `daysBefore` days and
// haven't ended yet, whose buyer hasn't bought the same product again since
// and still wants these emails.
export async function dueRenewals(now: Date, daysBefore: number, limit = 100) {
  const minDays = Math.max(MIN_SUBSCRIPTION_DAYS, daysBefore + 1);
  return db.$queryRaw<{ id: string }[]>`
    SELECT i.id
    FROM "OrderItem" i
    JOIN "Order" o ON o.id = i."orderId"
    JOIN "User" u ON u.id = o."buyerId"
    WHERE i."renewalReminderAt" IS NULL
      AND i."deliveredAt" IS NOT NULL
      AND i."subscriptionDays" >= ${minDays}::int
      AND i."refundedAmount" = 0
      AND o.status = 'PAID'
      AND o."refundedAt" IS NULL
      AND i."deliveredAt" + make_interval(days => i."subscriptionDays" - ${daysBefore}::int)
        <= (${now}::timestamptz AT TIME ZONE 'UTC')
      AND i."deliveredAt" + make_interval(days => i."subscriptionDays")
        > (${now}::timestamptz AT TIME ZONE 'UTC')
      AND u."renewalRemindersOffAt" IS NULL
      AND u."suspendedAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "OrderItem" j JOIN "Order" p ON p.id = j."orderId"
        WHERE p."buyerId" = o."buyerId" AND j."productId" = i."productId"
          AND j.id <> i.id AND p."paidAt" IS NOT NULL AND p."paidAt" > o."paidAt")
    ORDER BY i."deliveredAt"
    LIMIT ${limit}`;
}

type Deps = {
  email: typeof sendEmail;
  telegram: (chatId: string, text: string) => Promise<unknown>;
};

export async function sendRenewalReminders(
  now = new Date(),
  deps: Deps = { email: sendEmail, telegram: telegramSend },
) {
  const settings = await renewalSettings();
  const secret = process.env.AUTH_SECRET;
  if (!settings.enabled || !secret) return 0;
  const deadline = Date.now() + 20000;
  await backfillSubscriptionDays(now);
  const due = await dueRenewals(now, settings.daysBefore);
  if (!due.length) return 0;
  // Claim first, so two overlapping cron runs never send twice.
  const claimed: string[] = [];
  for (const { id } of due) {
    const r = await db.orderItem.updateMany({
      where: { id, renewalReminderAt: null },
      data: { renewalReminderAt: now },
    });
    if (r.count) claimed.push(id);
  }
  const items = await db.orderItem.findMany({
    where: { id: { in: claimed } },
    select: {
      id: true,
      title: true,
      deliveredAt: true,
      subscriptionDays: true,
      order: {
        select: {
          buyer: {
            select: {
              id: true,
              name: true,
              email: true,
              seller: { select: { telegramChatId: true } },
            },
          },
        },
      },
      product: {
        select: {
          slug: true,
          status: true,
          salesEnabled: true,
          seller: { select: { kycStatus: true, salesSuspendedAt: true } },
        },
      },
    },
  });
  // One email per buyer, listing every plan that ends soon.
  const byBuyer = new Map<string, typeof items>();
  for (const item of items) {
    // Nothing left to renew: the item stays marked so it isn't picked again.
    if (!isListed(item.product)) continue;
    const list = byBuyer.get(item.order.buyer.id) ?? [];
    list.push(item);
    byBuyer.set(item.order.buyer.id, list);
  }
  const origin = storeOrigin();
  let sent = 0;
  for (const list of byBuyer.values()) {
    const buyer = list[0].order.buyer;
    if (Date.now() > deadline) {
      await release(list.map((i) => i.id), now);
      continue;
    }
    const entries = list.map((i) => ({
      title: i.title,
      url: `${origin}/products/${i.product.slug}`,
      endsAt: new Date(i.deliveredAt!.getTime() + i.subscriptionDays! * 86400000),
    }));
    const links = unsubscribeLinks(origin, buyer.id, secret, "renewal");
    const base = { name: buyer.name, items: entries, ordersUrl: `${origin}/account` };
    const subject =
      entries.length > 1
        ? "اشتراكاتك قرّبت تخلص، جدّدها من ديجي مصر"
        : `اشتراك ${entries[0].title} قرّب يخلص`;
    try {
      await deps.email(buyer.email, subject, renewalText({ ...base, unsubscribeUrl: links.page }), {
        "List-Unsubscribe": `<${links.oneClick}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      });
    } catch (error) {
      console.error("Renewal reminder email failed", buyer.id, error);
      // Let the next run try again.
      await release(list.map((i) => i.id), now);
      continue;
    }
    sent++;
    const chatId = buyer.seller?.telegramChatId;
    if (chatId) await deps.telegram(chatId, renewalText(base)).catch(() => {});
    // Buyers who use the Telegram store get it in the bot too, with a button
    // that opens the product inside Telegram.
    await renewInTelegram(buyer.id, renewalText(base), `/products/${list[0].product.slug}`);
  }
  return sent;
}

async function release(ids: string[], now: Date) {
  await db.orderItem.updateMany({
    where: { id: { in: ids }, renewalReminderAt: now },
    data: { renewalReminderAt: null },
  });
}

// Reminders sent in the last `days` (per item), and how many of those buyers
// paid for the same product again within 7 days after the reminder.
export async function renewalStats(days = 30, now = new Date()) {
  const since = new Date(now.getTime() - days * 86400000);
  const [row] = await db.$queryRaw<{ sent: bigint; renewed: bigint }[]>`
    SELECT COUNT(*) AS sent,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "OrderItem" j
        JOIN "Order" p ON p.id = j."orderId"
        WHERE p."buyerId" = o."buyerId" AND j."productId" = i."productId"
          AND p."paidAt" >= i."renewalReminderAt"
          AND p."paidAt" < i."renewalReminderAt" + INTERVAL '7 days')) AS renewed
    FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
    WHERE i."renewalReminderAt" >= (${since}::timestamptz AT TIME ZONE 'UTC')`;
  return { sent: Number(row?.sent ?? 0), renewed: Number(row?.renewed ?? 0) };
}

async function renewInTelegram(buyerId: string, text: string, next: string) {
  try {
    const link = await telegramLinkOf(buyerId);
    if (link) await sendWithStoreButton(link.subject, text, "جدّد من المتجر", next);
  } catch {
    // Best effort: the email already went out.
  }
}
