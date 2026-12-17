import "server-only";
import type { Order, OrderItem, Product } from "@prisma/client";
import { readOrderSnapshot } from "../order-snapshot";
import { siteHref } from "../sites";
import { SELLER_API } from "./rules";

// JSON shapes of the seller API. Money is integer piasters (100 = 1 EGP),
// like everywhere else in Digiegy; dates are ISO 8601 in UTC.

export function productJson(
  p: Product & { _count?: { stock: number } },
) {
  const external = p.supplier === SELLER_API;
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    url: siteHref("store", `/products/${encodeURIComponent(p.slug)}`),
    status: p.status.toLowerCase(),
    sales_enabled: p.salesEnabled,
    price: p.price,
    compare_at_price: p.compareAtPrice,
    currency: "EGP",
    delivery_type: p.deliveryType.toLowerCase(),
    external_delivery: external,
    // Free stock codes; null when the product doesn't use codes kept here.
    stock_available:
      p.deliveryType === "UNIQUE_CODES" && !p.supplier && p._count
        ? p._count.stock
        : null,
    min_qty: p.minQty,
    max_qty: p.maxQty,
    sold_count: p.soldCount,
    created_at: p.createdAt.toISOString(),
    updated_at: p.updatedAt.toISOString(),
  };
}

export type ApiOrderItem = OrderItem & {
  order: Pick<
    Order,
    "number" | "status" | "createdAt" | "paidAt" | "refundedAt" | "buyerCountry"
  > & { buyer: { email: string } };
  stockItems?: { content: string }[];
};

function deliveryStatus(i: ApiOrderItem) {
  if (i.order.status === "REFUNDED") return "refunded";
  if (i.deliveredAt) return "delivered";
  if (i.order.status === "PAID") return "awaiting";
  return "unpaid";
}

export function orderJson(i: ApiOrderItem, opts: { codes?: boolean } = {}) {
  let options: { name: string; value: string }[] = [];
  try {
    options = readOrderSnapshot(i.optionsJson).choices;
  } catch {
    options = [];
  }
  return {
    number: i.order.number,
    status: i.order.status.toLowerCase(),
    created_at: i.order.createdAt.toISOString(),
    paid_at: i.order.paidAt?.toISOString() ?? null,
    refunded_at: i.order.refundedAt?.toISOString() ?? null,
    buyer: { email: i.order.buyer.email, country: i.order.buyerCountry },
    product: { id: i.productId, title: i.title },
    quantity: i.quantity,
    // Buyer's choices and text fields (e.g. the account email to upgrade).
    options,
    unit_price: i.unitPrice,
    total: i.total,
    commission: i.commissionAmount,
    seller_net: i.sellerNet,
    refunded_amount: i.refundedAmount,
    currency: "EGP",
    delivery: {
      mode: i.supplier === SELLER_API ? "external" : i.deliveryType.toLowerCase(),
      status: deliveryStatus(i),
      delivered_at: i.deliveredAt?.toISOString() ?? null,
      ...(opts.codes && i.stockItems
        ? { codes: i.stockItems.map((s) => s.content) }
        : {}),
    },
  };
}

export const orderItemInclude = {
  order: {
    select: {
      number: true,
      status: true,
      createdAt: true,
      paidAt: true,
      refundedAt: true,
      buyerCountry: true,
      buyer: { select: { email: true } },
    },
  },
} as const;
