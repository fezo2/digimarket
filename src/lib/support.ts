import "server-only";
import { after } from "next/server";
import { z } from "zod";
import { db } from "./db";
import { alertAdmin, enqueueNotice } from "./notifications";
import { sendEmail } from "./account-security";
import { siteHref } from "./sites";
import { STAFF_DENIED, staffMayNotTouch } from "./staff-scope";

// Support chat between the admins and one store (one thread per seller).
// An admin message reaches the seller on Telegram and by email; a seller
// message pings the admins' Telegram chat. Both show as unread badges.

export class SupportError extends Error {}

const body = z
  .string()
  .trim()
  .min(1, "اكتب الرسالة")
  .max(5000, "الرسالة طويلة أوي");
const id = z.string().min(1).max(100);

function later(work: () => Promise<unknown>) {
  const run = () =>
    work().catch((error) =>
      console.error("Support notice failed", {
        kind: error instanceof Error ? error.name : "unknown",
      }),
    );
  try {
    after(run);
  } catch {
    void run();
  }
}

// Links in emails and Telegram must be absolute even on a single-host setup.
function absolute(site: "seller" | "admin", path: string) {
  const href = siteHref(site, path);
  return href.startsWith("http")
    ? href
    : (process.env.APP_URL || "").replace(/\/$/, "") + href;
}

const excerpt = (text: string) =>
  text.length > 280 ? text.slice(0, 280) + "…" : text;

export async function adminSendSupport(
  actorId: string,
  sellerId: string,
  text: string,
) {
  id.parse(sellerId);
  const message = body.parse(text);
  const seller = await db.$transaction(async (tx) => {
    const actor = await tx.user.findUnique({ where: { id: actorId } });
    if (actor?.role !== "ADMIN" || actor.suspendedAt)
      throw new SupportError("غير مسموح");
    const seller = await tx.sellerProfile.findUnique({
      where: { id: sellerId },
      select: { id: true, userId: true, storeName: true, user: { select: { email: true, name: true } } },
    });
    if (!seller) throw new SupportError("المتجر مش موجود");
    if (staffMayNotTouch(actor, { userIds: [seller.userId] }))
      throw new SupportError(STAFF_DENIED);
    await tx.supportMessage.create({
      data: { sellerId, senderId: actorId, fromAdmin: true, body: message },
    });
    // Opening the thread to answer counts as reading the seller's messages.
    await tx.supportMessage.updateMany({
      where: { sellerId, fromAdmin: false, readAt: null },
      data: { readAt: new Date() },
    });
    await enqueueNotice(tx, sellerId, "support.message", { title: excerpt(message) });
    return seller;
  });
  const email = seller.user.email;
  if (email)
    later(() =>
      sendEmail(
        email,
        "رسالة جديدة من دعم ديجي مصر",
        [
          `أهلاً ${seller.user.name}،`,
          "وصلتك رسالة من إدارة ديجي مصر:",
          "",
          excerpt(message),
          "",
          `اقرأها ورد عليها من هنا: ${absolute("seller", "/seller/support")}`,
          "",
          "ديجي مصر",
        ].join("\n"),
      ),
    );
  return true;
}

export async function sellerSendSupport(
  senderId: string,
  sellerId: string,
  text: string,
) {
  const message = body.parse(text);
  const seller = await db.sellerProfile.findUnique({
    where: { id: sellerId },
    select: { storeName: true },
  });
  if (!seller) throw new SupportError("المتجر مش موجود");
  await db.$transaction([
    db.supportMessage.create({
      data: { sellerId, senderId, fromAdmin: false, body: message },
    }),
    db.supportMessage.updateMany({
      where: { sellerId, fromAdmin: true, readAt: null },
      data: { readAt: new Date() },
    }),
  ]);
  later(() =>
    alertAdmin(
      [
        `رسالة دعم من متجر ${seller.storeName}:`,
        excerpt(message),
        absolute("admin", `/admin/support/${sellerId}`),
      ].join("\n"),
    ),
  );
  return true;
}

export function supportThread(sellerId: string) {
  return db.supportMessage.findMany({
    where: { sellerId },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: { id: true, fromAdmin: true, body: true, createdAt: true, readAt: true },
  });
}

// The viewer opened the thread: the other side's messages are now read.
export function markSupportRead(sellerId: string, viewer: "admin" | "seller") {
  return db.supportMessage.updateMany({
    where: { sellerId, fromAdmin: viewer === "seller", readAt: null },
    data: { readAt: new Date() },
  });
}

export function sellerSupportUnread(sellerId: string) {
  return db.supportMessage.count({
    where: { sellerId, fromAdmin: true, readAt: null },
  });
}

// Stores with a seller message no admin has opened yet.
export async function adminSupportUnread() {
  const rows = await db.supportMessage.groupBy({
    by: ["sellerId"],
    where: { fromAdmin: false, readAt: null },
  });
  return rows.length;
}

export function supportActionError(error: unknown) {
  if (error instanceof SupportError) return { error: error.message };
  if (error instanceof z.ZodError)
    return { error: error.issues[0]?.message ?? "راجع البيانات" };
  console.error("Support action failed", {
    kind: error instanceof Error ? error.name : "unknown",
  });
  return { error: "حصل خطأ، جرّب تاني" };
}
