import "server-only";
import type { Prisma, SellerProfile } from "@prisma/client";
import { revalidateTag } from "next/cache";
import { db } from "../db";
import { addStockCodes } from "../product-stock";
import { CATALOG_TAG } from "../storefront";
import { ApiError } from "./http";
import { SELLER_API, cleanCodes } from "./rules";
import { productJson } from "./serialize";

const withStock = {
  _count: { select: { stock: { where: { status: "AVAILABLE" as const } } } },
};

function refresh() {
  try {
    revalidateTag(CATALOG_TAG);
  } catch {
    // Outside a request (tests).
  }
}

async function lockSeller(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM "SellerProfile" WHERE id = ${id} FOR UPDATE`;
}

export async function ownProduct(
  tx: Prisma.TransactionClient,
  seller: SellerProfile,
  id: string,
) {
  const p = id.length <= 100
    ? await tx.product.findFirst({
        where: { id, sellerId: seller.id },
        include: { ...withStock, options: { include: { values: true } } },
      })
    : null;
  if (!p) throw new ApiError(404, "not_found", "Product not found");
  return p;
}

export async function getProduct(seller: SellerProfile, id: string) {
  return productJson(await ownProduct(db, seller, id));
}

const intOrNull = (v: unknown) =>
  v === null ? null : typeof v === "number" && Number.isSafeInteger(v) ? v : undefined;

// Price, "was" price, selling on/off and external delivery. A price change
// here applies at once: unlike edits in the panel it isn't sent for review,
// so automatic price sync keeps the product on sale.
export async function updateProduct(
  seller: SellerProfile,
  id: string,
  body: Record<string, unknown>,
) {
  const allowed = ["price", "compare_at_price", "sales_enabled", "external_delivery"];
  const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
  if (unknown.length)
    throw new ApiError(422, "unknown_field", `Unknown field(s): ${unknown.join(", ")}. Editable: ${allowed.join(", ")}`);
  const result = await db.$transaction(async (tx) => {
    await lockSeller(tx, seller.id);
    const p = await ownProduct(tx, seller, id);
    const data: Prisma.ProductUpdateInput = {};
    let price = p.price;
    if ("price" in body) {
      const v = intOrNull(body.price);
      if (typeof v !== "number" || v < 100 || v > 100_000_000)
        throw new ApiError(422, "invalid_price", "price is in piasters: an integer from 100 (1 EGP) up");
      price = v;
      data.price = v;
    }
    // Negative option prices must not take a choice under 1 EGP.
    const lowest =
      price +
      p.options.reduce(
        (sum, o) =>
          sum +
          (o.kind === "select" && o.values.length
            ? Math.min(...o.values.map((x) => x.priceDelta), ...(o.required ? [] : [0]))
            : 0),
        0,
      );
    if (lowest < 100)
      throw new ApiError(422, "invalid_price", "An option would cost under 1 EGP at this price");
    let compare = p.compareAtPrice;
    if ("compare_at_price" in body) {
      const v = intOrNull(body.compare_at_price);
      if (v === undefined) throw new ApiError(422, "invalid_price", "compare_at_price is an integer (piasters) or null");
      compare = v;
      data.compareAtPrice = v;
    }
    if (compare !== null && compare <= price) {
      // A new price at or above the old "was" price drops the strike-through.
      if ("compare_at_price" in body)
        throw new ApiError(422, "invalid_price", "compare_at_price must be above price");
      data.compareAtPrice = null;
    }
    if ("sales_enabled" in body) {
      if (typeof body.sales_enabled !== "boolean")
        throw new ApiError(422, "invalid_value", "sales_enabled is true or false");
      data.salesEnabled = body.sales_enabled;
    }
    if ("external_delivery" in body) {
      const on = body.external_delivery;
      if (typeof on !== "boolean")
        throw new ApiError(422, "invalid_value", "external_delivery is true or false");
      if (p.supplier && p.supplier !== SELLER_API)
        throw new ApiError(409, "supplier_product", "This product is delivered by a supplier");
      if (on && p.deliveryType !== "UNIQUE_CODES")
        throw new ApiError(409, "not_codes", "External delivery is for unique-code products only");
      if (on && !seller.webhookUrl)
        throw new ApiError(409, "no_webhook", "Save a webhook URL in the seller panel first");
      data.supplier = on ? SELLER_API : null;
    }
    const saved = await tx.product.update({
      where: { id: p.id },
      data,
      include: withStock,
    });
    // Prices changed through the API skip review, so the admin can trace them.
    if (saved.price !== p.price || saved.compareAtPrice !== p.compareAtPrice)
      await tx.auditLog.create({
        data: {
          actorId: seller.userId,
          action: "product.price_api",
          targetId: p.id,
          data: JSON.stringify({
            from: p.price,
            to: saved.price,
            compareFrom: p.compareAtPrice,
            compareTo: saved.compareAtPrice,
          }),
        },
      });
    return productJson(saved);
  });
  refresh();
  return result;
}

export async function listStock(seller: SellerProfile, id: string) {
  const p = await ownProduct(db, seller, id);
  const counts = await db.stockItem.groupBy({
    by: ["status"],
    where: { productId: p.id },
    _count: true,
  });
  const of = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  return {
    product_id: p.id,
    external_delivery: p.supplier === SELLER_API,
    available: of("AVAILABLE"),
    reserved: of("RESERVED"),
    sold: of("SOLD"),
  };
}

async function codesProduct(tx: Prisma.TransactionClient, seller: SellerProfile, id: string) {
  const p = await ownProduct(tx, seller, id);
  if (p.deliveryType !== "UNIQUE_CODES" || p.supplier)
    throw new ApiError(409, "not_codes", "This product doesn't keep stock codes here");
  return p;
}

export async function addStock(seller: SellerProfile, id: string, body: Record<string, unknown>) {
  const codes = cleanCodes(body.codes);
  if (!codes)
    throw new ApiError(422, "invalid_codes", "codes: an array of 1 to 10000 non-empty strings");
  const r = await db.$transaction(
    async (tx) => {
      await lockSeller(tx, seller.id);
      const p = await codesProduct(tx, seller, id);
      return addStockCodes(tx.stockItem, p.id, codes);
    },
    { timeout: 30000 },
  );
  refresh();
  return r;
}

// Removes free codes by their exact text; reserved or sold codes stay.
export async function removeStock(seller: SellerProfile, id: string, body: Record<string, unknown>) {
  const codes = cleanCodes(body.codes);
  if (!codes)
    throw new ApiError(422, "invalid_codes", "codes: an array of 1 to 10000 non-empty strings");
  const r = await db.$transaction(async (tx) => {
    await lockSeller(tx, seller.id);
    const p = await codesProduct(tx, seller, id);
    return tx.stockItem.deleteMany({
      where: { productId: p.id, status: "AVAILABLE", content: { in: codes } },
    });
  });
  refresh();
  return { removed: r.count };
}

export async function listProducts(seller: SellerProfile, skip: number, take: number) {
  const where = { sellerId: seller.id };
  const [rows, total] = await Promise.all([
    db.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take,
      include: withStock,
    }),
    db.product.count({ where }),
  ]);
  return { total, products: rows.map(productJson) };
}
