import "server-only";
import { db } from "../db";
import { deliverPaidOrder, lockOrder } from "../orders";
import { alertAdmin } from "../notifications";
import { LATE_DELIVERY_MINUTES, SELLER_API } from "./rules";
import { sendDueWebhooks } from "./webhooks";

// Products the seller delivers from their own system ("external delivery"):
// a paid order keeps no codes here. Digiegy sends the order.paid webhook and
// the seller either answers it with the codes or calls
// POST /api/v1/orders/{number}/deliver. The codes are then saved as the
// order's stock items and delivered like any other code product.

export class DeliveryError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status = 409,
  ) {
    super(message);
  }
}

export async function deliverExternalCodes(
  sellerId: string,
  which: { number?: number; itemId?: string },
  codes: string[],
) {
  const item = await db.orderItem.findFirst({
    where: {
      sellerId,
      ...(which.itemId ? { id: which.itemId } : { order: { number: which.number ?? -1 } }),
    },
    select: { id: true, orderId: true },
  });
  if (!item) throw new DeliveryError("Order not found", "not_found", 404);
  return db.$transaction(
    async (tx) => {
      await lockOrder(tx, item.orderId);
      const current = await tx.orderItem.findUniqueOrThrow({
        where: { id: item.id },
        include: { order: { select: { status: true } } },
      });
      if (current.supplier !== SELLER_API)
        throw new DeliveryError(
          "This order is not set for external delivery",
          "not_external",
        );
      if (current.deliveredAt)
        throw new DeliveryError("The order is already delivered", "already_delivered");
      if (current.order.status !== "PAID")
        throw new DeliveryError("The order is not paid", "not_paid");
      if (codes.length !== current.quantity)
        throw new DeliveryError(
          `Send exactly ${current.quantity} code(s)`,
          "wrong_quantity",
          422,
        );
      await tx.stockItem.deleteMany({
        where: { orderItemId: current.id, status: "RESERVED" },
      });
      await tx.stockItem.createMany({
        data: codes.map((content) => ({
          productId: current.productId,
          content,
          status: "RESERVED" as const,
          orderItemId: current.id,
        })),
      });
      const r = await deliverPaidOrder(tx, current.orderId);
      // Rolls the codes back: the admin sees the reason on the order.
      if (r.error) throw new DeliveryError(r.error, "review_required");
      await tx.orderItem.update({
        where: { id: current.id },
        data: { supplierError: null },
      });
      return { delivered: Boolean(r.delivered) };
    },
    { timeout: 15000 },
  );
}

// Called once an order is paid, and by the admin's "redeliver", which sends
// the order.paid webhook again now. Delivery happens when the seller answers.
export async function fulfilExternalOrder(
  orderId: string,
  opts: { retryFailed?: boolean } = {},
): Promise<{ delivered?: boolean; pending?: boolean; error?: string }> {
  const item = await db.orderItem.findFirst({
    where: { orderId, supplier: SELLER_API, order: { status: "PAID" } },
    select: { id: true, deliveredAt: true },
  });
  if (!item || item.deliveredAt) return {};
  // Right after payment the queued webhook goes out once the response is
  // done (queueOrderEvents), so a slow seller server never holds up the
  // payment callback.
  if (!opts.retryFailed) return { pending: true };
  const key = `order.paid:${item.id}`;
  await db.sellerWebhookEvent.updateMany({
    where: { dedupeKey: key },
    data: { status: "pending", nextAt: new Date() },
  });
  const event = await db.sellerWebhookEvent.findUnique({
    where: { dedupeKey: key },
    select: { id: true },
  });
  if (event) await sendDueWebhooks({ ids: [event.id] });
  const after = await db.orderItem.findUnique({
    where: { id: item.id },
    select: { deliveredAt: true },
  });
  return after?.deliveredAt ? { delivered: true } : { pending: true };
}

// Hourly: a paid order still waiting for the seller's codes after an hour is
// flagged for the admin (once) so the buyer isn't left waiting silently.
export async function flagLateExternalOrders(now = new Date()) {
  const late = await db.orderItem.findMany({
    where: {
      supplier: SELLER_API,
      deliveredAt: null,
      supplierError: null,
      order: {
        status: "PAID",
        paidAt: { lt: new Date(now.getTime() - LATE_DELIVERY_MINUTES * 60000) },
      },
    },
    select: {
      id: true,
      orderId: true,
      order: { select: { number: true } },
      seller: { select: { storeName: true } },
    },
    take: 50,
  });
  const reason = "البائع لسه مسلّمش الطلب من نظامه (API)";
  for (const i of late) {
    await db.$transaction(async (tx) => {
      await lockOrder(tx, i.orderId);
      await tx.orderItem.update({
        where: { id: i.id },
        data: { supplierError: reason },
      });
      await tx.order.updateMany({
        where: { id: i.orderId, status: "PAID" },
        data: { reviewReason: reason },
      });
    });
    await alertAdmin(
      `⚠️ طلب #${i.order.number} (متجر ${i.seller.storeName}) اتدفع من أكتر من ساعة والبائع لسه مسلّمهوش عن طريق الـ API.`,
    );
  }
  return late.length;
}

export async function runSellerApiJob() {
  const sent = await sendDueWebhooks({ limit: 50 });
  const late = await flagLateExternalOrders();
  return { sent, late };
}
