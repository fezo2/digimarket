import "server-only";
import type { Prisma, SellerProfile } from "@prisma/client";
import { db } from "../db";
import { ApiError } from "./http";
import { SELLER_API } from "./rules";
import { orderItemInclude, orderJson } from "./serialize";

const STATUS: Record<string, Prisma.OrderItemWhereInput> = {
  paid: { order: { status: { in: ["PAID", "PARTIALLY_REFUNDED"] } } },
  awaiting_delivery: { deliveredAt: null, order: { status: "PAID" } },
  awaiting_external: {
    deliveredAt: null,
    supplier: SELLER_API,
    order: { status: "PAID" },
  },
  delivered: { deliveredAt: { not: null } },
  refunded: { order: { status: { in: ["REFUNDED", "PARTIALLY_REFUNDED"] } } },
};

// The store's paid orders (unpaid checkouts are left out), newest first.
export async function listOrders(seller: SellerProfile, url: URL, skip: number, take: number) {
  const status = url.searchParams.get("status");
  if (status && !STATUS[status])
    throw new ApiError(422, "invalid_status", `status is one of: ${Object.keys(STATUS).join(", ")}`);
  const since = url.searchParams.get("since");
  const sinceDate = since ? new Date(since) : null;
  if (sinceDate && Number.isNaN(sinceDate.getTime()))
    throw new ApiError(422, "invalid_since", "since is an ISO 8601 date, e.g. 2026-12-01T00:00:00Z");
  const where: Prisma.OrderItemWhereInput = {
    AND: [
      { sellerId: seller.id },
      { order: { paidAt: { not: null, ...(sinceDate ? { gte: sinceDate } : {}) } } },
      status ? STATUS[status] : {},
    ],
  };
  const [rows, total] = await Promise.all([
    db.orderItem.findMany({
      where,
      include: orderItemInclude,
      orderBy: { order: { paidAt: "desc" } },
      skip,
      take,
    }),
    db.orderItem.count({ where }),
  ]);
  return { total, orders: rows.map((r) => orderJson(r)) };
}

export async function getOrder(seller: SellerProfile, number: string) {
  const n = Number(number);
  if (!Number.isSafeInteger(n) || n < 1) throw new ApiError(404, "not_found", "Order not found");
  const item = await db.orderItem.findFirst({
    where: { sellerId: seller.id, order: { number: n, paidAt: { not: null } } },
    include: {
      ...orderItemInclude,
      stockItems: { where: { status: "SOLD" }, select: { content: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!item) throw new ApiError(404, "not_found", "Order not found");
  return orderJson(item, { codes: true });
}
