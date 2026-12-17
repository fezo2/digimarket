import "server-only";
import { after } from "next/server";
import { db } from "./db";
import { formatEGP } from "./money";
import { siteHref } from "./sites";
import { sendEmail } from "./account-security";
import { notifyBuyerTelegram } from "./telegram-app";

// Buyer emails about an order: "pending" once the buyer sent a manual
// transfer for review, "paid" once the payment is confirmed and the product
// is on the order page. Best-effort: a failed email never blocks the order.
export type OrderEmail = "pending" | "paid";

export async function sendOrderEmail(orderId: string, kind: OrderEmail) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      number: true,
      total: true,
      buyerId: true,
      buyer: { select: { email: true, name: true } },
      items: { select: { title: true } },
    },
  });
  if (!order) return;
  const title = order.items.map((i) => i.title).join("، ");
  // Buyers who linked Telegram also get it there, with a button that opens
  // the order inside the Telegram store.
  await notifyBuyerTelegram(
    order.buyerId,
    kind === "pending"
      ? `⏳ استلمنا بيانات التحويل لطلب #${order.number} (${title}). أول ما الدفع يتأكد هنبعتلك هنا.`
      : `✅ طلب #${order.number} (${title}) اكتمل. المنتج جاهز في صفحة الطلب.`,
    orderId,
  );
  if (!order.buyer.email) return;
  const link = siteHref("store", `/account/orders/${orderId}`);
  const lines =
    kind === "pending"
      ? [
          `أهلاً ${order.buyer.name}،`,
          `استلمنا بيانات التحويل لطلب #${order.number} (${title}) بمبلغ ${formatEGP(order.total)}.`,
          "الطلب دلوقتي قيد المراجعة، وأول ما الدفع يتأكد هيوصلك إيميل والمنتج هيظهر في صفحة الطلب.",
          `تابع الطلب: ${link}`,
        ]
      : [
          `أهلاً ${order.buyer.name}،`,
          `الدفع لطلب #${order.number} (${title}) اتأكد والطلب اكتمل.`,
          `افتح صفحة الطلب عشان تستلم المنتج: ${link}`,
          "لو في أي مشكلة كلّم البائع من محادثة الطلب.",
        ];
  await sendEmail(
    order.buyer.email,
    kind === "pending"
      ? `طلبك #${order.number} قيد المراجعة`
      : `طلبك #${order.number} اكتمل`,
    [...lines, "", "ديجي مصر"].join("\n"),
  );
}

// Sends after the response (and the caller's transaction) is done; outside a
// request it sends right away.
export function sendOrderEmailSoon(orderId: string, kind: OrderEmail) {
  const run = () =>
    sendOrderEmail(orderId, kind).catch((error) =>
      console.error("Order email failed", {
        orderId,
        kind,
        kindOfError: error instanceof Error ? error.name : "unknown",
      }),
    );
  try {
    after(run);
  } catch {
    void run();
  }
}
