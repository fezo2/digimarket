import "server-only";
import { db } from "./db";
import { releaseExpiredOrders } from "./orders";
import { sendNotifications } from "./notifications";
import { secretMatches } from "./security";
export const jobs = [
  "release-expired-orders",
  "send-notifications",
  "cleanup",
  "supplier-sync",
  "checkout-reminders",
  "renewal-reminders",
  "indexnow",
  "hourly",
] as const;
export function cronAuthorization(job: string, header: string | null) {
  if (!jobs.includes(job as (typeof jobs)[number])) return 404;
  return secretMatches(
    header,
    process.env.CRON_SECRET ? "Bearer " + process.env.CRON_SECRET : undefined,
  )
    ? 200
    : 401;
}
export async function cleanupBatch() {
  return db.$transaction(
    async (tx) => {
      const reads =
        await tx.$executeRaw`DELETE FROM "OrderRead" WHERE ("orderId","userId") IN (SELECT r."orderId",r."userId" FROM "OrderRead" r JOIN "Order" o ON o.id=r."orderId" WHERE o."createdAt" < (NOW() AT TIME ZONE 'UTC') - INTERVAL '180 days' LIMIT 100)`;
      const tokens =
        await tx.$executeRaw`DELETE FROM "PasswordResetToken" WHERE id IN (SELECT id FROM "PasswordResetToken" WHERE "expiresAt" < (NOW() AT TIME ZONE 'UTC') LIMIT 100)`;
      await tx.$executeRaw`DELETE FROM "EmailVerificationToken" WHERE id IN (SELECT id FROM "EmailVerificationToken" WHERE "expiresAt" < (NOW() AT TIME ZONE 'UTC') LIMIT 100)`;
      await tx.$executeRaw`DELETE FROM "PendingSignup" WHERE id IN (SELECT id FROM "PendingSignup" WHERE "expiresAt" < (NOW() AT TIME ZONE 'UTC') LIMIT 100)`;
      await tx.$executeRaw`DELETE FROM "LoginAttempt" WHERE id IN (SELECT id FROM "LoginAttempt" WHERE "createdAt" < (NOW() AT TIME ZONE 'UTC') - INTERVAL '1 day' LIMIT 100)`;
      await tx.$executeRaw`DELETE FROM "TelegramLinkToken" WHERE token IN (SELECT token FROM "TelegramLinkToken" WHERE "expiresAt" < (NOW() AT TIME ZONE 'UTC') LIMIT 100)`;
      // Funnel history: a bit over a year is plenty for "vs last year".
      const events =
        await tx.$executeRaw`DELETE FROM "ProductEvent" WHERE id IN (SELECT id FROM "ProductEvent" WHERE "createdAt" < (NOW() AT TIME ZONE 'UTC') - INTERVAL '400 days' LIMIT 1000)`;
      return reads + tokens + events;
    },
    { timeout: 4000, maxWait: 1000 },
  );
}
// Every Neon wake-up keeps the database awake for at least 5 minutes, so the
// periodic work runs together in one call instead of several staggered ones.
// Notifications are also sent right after they are queued (see
// notifications.ts) and createOrder releases expired orders itself, so this
// is a catch-up pass that can safely run only once an hour.
export async function runHourly(now = new Date()) {
  const steps: [string, () => Promise<unknown>][] = [
    ["send-notifications", () => sendNotifications(fetch, 20000)],
    ["release-expired-orders", () => runJob("release-expired-orders")],
    ["supplier-sync", () => runJob("supplier-sync")],
    ["checkout-reminders", () => runJob("checkout-reminders")],
    ["renewal-reminders", () => runJob("renewal-reminders")],
    ["indexnow", () => runJob("indexnow")],
    [
      "seller-api",
      async () => (await import("./seller-api/delivery")).runSellerApiJob(),
    ],
  ];
  if (now.getUTCHours() === 3) steps.push(["cleanup", () => runJob("cleanup")]);
  const done: Record<string, unknown> = {};
  for (const [name, step] of steps) {
    // One failing job must not stop the others.
    done[name] = await step().catch((error) => {
      console.error("Cron step failed", { name, error });
      return "failed";
    });
  }
  return done;
}
export async function runJob(job: string): Promise<unknown> {
  if (job === "hourly") return runHourly();
  if (job === "send-notifications") return sendNotifications();
  if (job === "checkout-reminders")
    return (await import("./checkout-reminders")).sendCheckoutReminders();
  if (job === "renewal-reminders")
    return (await import("./renewal-reminders")).sendRenewalReminders();
  if (job === "indexnow")
    return (await import("./indexnow")).submitRecentChanges();
  if (job === "supplier-sync")
    return (await import("./supplier")).runSupplierJob();
  const deadline = Date.now() + 25000;
  let total = 0;
  while (Date.now() + 7000 < deadline) {
    const count =
      job === "cleanup" ? await cleanupBatch() : await releaseExpiredOrders();
    total += count;
    if (!count) break;
  }
  return total;
}
