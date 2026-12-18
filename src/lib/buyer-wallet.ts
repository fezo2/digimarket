import "server-only";
import { Prisma, type BuyerWalletType } from "@prisma/client";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { passwordHashFor } from "./site-password";
import { passwordCheckAllowed } from "./account-security";
import { STAFF_DENIED, staffMayNotTouch } from "./staff-scope";

// The buyer's site wallet. Refunds can land here and later orders can be
// paid from it, fully or in part. The balance is always the sum of the
// entries; every spend locks the buyer's row first so two checkouts can't
// spend the same money.

export class BuyerWalletError extends Error {}
type Tx = Prisma.TransactionClient;

export async function lockBuyer(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
}

export async function buyerBalance(userId: string, tx: Tx | typeof db = db) {
  const sum = await tx.buyerWalletEntry.aggregate({
    where: { userId },
    _sum: { amount: true },
  });
  return sum._sum.amount ?? 0;
}

async function addEntry(
  tx: Tx,
  data: {
    userId: string;
    type: BuyerWalletType;
    amount: number;
    orderId?: string;
    actorId?: string;
    note?: string;
  },
) {
  if (!Number.isSafeInteger(data.amount) || data.amount === 0) return null;
  return tx.buyerWalletEntry.create({ data });
}

// What the wallet currently holds for an order: spent at checkout minus
// anything given back when the order was cancelled or expired.
export async function walletHeld(tx: Tx, orderId: string) {
  const sum = await tx.buyerWalletEntry.aggregate({
    where: { orderId, type: { in: ["PAYMENT", "PAYMENT_RETURN"] } },
    _sum: { amount: true },
  });
  return -(sum._sum.amount ?? 0);
}

// Checkout: takes up to the order total from the wallet for this order. The
// caller holds the order lock and has checked the order is still payable.
export async function holdWalletForOrder(
  tx: Tx,
  order: { id: string; number: number; buyerId: string; total: number },
) {
  await lockBuyer(tx, order.buyerId);
  const balance = await buyerBalance(order.buyerId, tx);
  const amount = Math.min(Math.max(balance, 0), order.total);
  if (amount <= 0) return 0;
  await addEntry(tx, {
    userId: order.buyerId,
    type: "PAYMENT",
    amount: -amount,
    orderId: order.id,
    note: `دفع طلب #${order.number}`,
  });
  await tx.order.update({ where: { id: order.id }, data: { walletAmount: amount } });
  return amount;
}

// An unpaid order closed (cancelled, expired, transfer rejected): whatever
// the wallet paid towards it goes back.
export async function returnWalletHolds(tx: Tx, orderIds: string[]) {
  if (!orderIds.length) return;
  const orders = await tx.order.findMany({
    where: { id: { in: orderIds }, walletAmount: { gt: 0 } },
    select: { id: true, number: true, buyerId: true },
  });
  for (const order of orders) {
    const held = await walletHeld(tx, order.id);
    if (held > 0)
      await addEntry(tx, {
        userId: order.buyerId,
        type: "PAYMENT_RETURN",
        amount: held,
        orderId: order.id,
        note: `رجوع رصيد طلب #${order.number} اتلغى`,
      });
  }
}

// A late payment revived an expired order whose wallet part was given back:
// take it again if the balance still covers it. Returns what is held now.
export async function retakeWalletHold(
  tx: Tx,
  order: { id: string; number: number; buyerId: string; walletAmount: number },
) {
  const held = await walletHeld(tx, order.id);
  const missing = order.walletAmount - held;
  if (missing <= 0) return held;
  await lockBuyer(tx, order.buyerId);
  if ((await buyerBalance(order.buyerId, tx)) < missing) return held;
  await addEntry(tx, {
    userId: order.buyerId,
    type: "PAYMENT",
    amount: -missing,
    orderId: order.id,
    note: `دفع طلب #${order.number}`,
  });
  return order.walletAmount;
}

// Refund credited to the wallet. The caller guards against doing it twice
// (order status or refundPaidAt change in the same transaction).
export async function creditRefund(
  tx: Tx,
  order: { id: string; number: number; buyerId: string },
  amount: number,
  actorId: string,
  note?: string,
) {
  return addEntry(tx, {
    userId: order.buyerId,
    type: "REFUND",
    amount,
    orderId: order.id,
    actorId,
    note: note ? `استرداد طلب #${order.number}: ${note}` : `استرداد طلب #${order.number}`,
  });
}

// The full admin adds or takes balance by hand (a goodwill credit, or money
// paid back to the buyer outside the site). Needs the admin password.
export async function adjustBuyerWallet(
  actorId: string,
  userId: string,
  amount: number,
  note: string,
  password: string,
) {
  z.string().min(1).max(100).parse(userId);
  z.number().int().min(-999999999).max(999999999).refine((n) => n !== 0).parse(amount);
  const value = z.string().trim().min(1, "اكتب السبب").max(1000).parse(note);
  z.string().min(1, "اكتب الباسورد").max(200).parse(password);
  if (!(await passwordCheckAllowed(actorId)))
    throw new BuyerWalletError("محاولات كتير، جرّب بعد شوية");
  return db.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: actorId } });
    if (!actor || actor.role !== "ADMIN" || actor.suspendedAt)
      throw new BuyerWalletError("غير مسموح");
    // A staff admin can't adjust their own or another admin's balance.
    const target = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (staffMayNotTouch(actor, { userIds: [userId], admin: target?.role === "ADMIN" }))
      throw new BuyerWalletError(STAFF_DENIED);
    if (!(await bcrypt.compare(password, passwordHashFor(actor, "admin"))))
      throw new BuyerWalletError("الباسورد الحالي مش صحيح");
    await lockBuyer(tx, userId);
    if (!(await tx.user.findUnique({ where: { id: userId }, select: { id: true } })))
      throw new BuyerWalletError("الحساب مش موجود");
    if (amount < 0 && (await buyerBalance(userId, tx)) + amount < 0)
      throw new BuyerWalletError("الرصيد مش كفاية للخصم ده");
    const entry = await addEntry(tx, {
      userId,
      type: "ADJUSTMENT",
      amount,
      actorId,
      note: value,
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: "buyer_wallet.adjustment",
        targetId: userId,
        data: JSON.stringify({ amount, entryId: entry?.id }),
      },
    });
    return entry;
  });
}

export function buyerWalletActionError(error: unknown) {
  if (error instanceof BuyerWalletError) return { error: error.message };
  if (error instanceof z.ZodError)
    return { error: error.issues[0]?.message ?? "راجع البيانات" };
  console.error("Buyer wallet action failed", {
    kind: error instanceof Error ? error.name : "unknown",
  });
  return { error: "حصل خطأ، جرّب تاني" };
}
