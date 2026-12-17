import "server-only";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { db } from "./db";
import { deliverPaidOrder, lockOrder } from "./orders";
import { alertAdmin } from "./notifications";
import { saveProductImageBytes } from "./product-image";
import { slugify, uniqueSuffix } from "./slug";
import { guessCategorySlug, supplierPrice } from "./supplier-pricing";
import { writeListingCopy } from "./supplier-ai";
import { renderSupplierImage } from "./supplier-image";
import { siteOrigins } from "./sites";
import { CATALOG_TAG } from "./storefront";
import * as prodseller from "./suppliers/prodseller";
import { SupplierError } from "./suppliers/prodseller";
import { SELLER_API } from "./seller-api/rules";

// Resale of ProdSeller products: the admin imports them onto one store, a job
// keeps their cost, stock and price in sync, and every paid order is bought
// from ProdSeller and its keys delivered as ordinary stock codes.

export const SUPPLIER = "prodseller";
export class SupplierImportError extends Error {}

export async function supplierSettings() {
  return (
    (await db.supplierSettings.findUnique({ where: { id: SUPPLIER } })) ?? {
      id: SUPPLIER,
      sellerId: null,
      usdRate: 5500,
      multiplierBps: 25000,
      apiKey: null as string | null,
      autoImport: true,
      aiKey: null as string | null,
      updatedAt: new Date(0),
    }
  );
}

const settingsInput = z.object({
  sellerId: z.string().min(1, "اختار المتجر"),
  usdRate: z.coerce.number().min(1, "سعر الدولار مش صحيح").max(1000),
  multiplier: z.coerce.number().min(1, "مضاعف السعر لازم يكون 1 أو أكتر").max(20),
  autoImport: z.boolean().default(true),
});

export async function saveSupplierSettings(
  actorId: string,
  input: z.input<typeof settingsInput>,
) {
  const v = settingsInput.parse(input);
  const data = {
    sellerId: v.sellerId,
    usdRate: Math.round(v.usdRate * 100),
    multiplierBps: Math.round(v.multiplier * 10000),
    autoImport: v.autoImport,
  };
  await db.$transaction(async (tx) => {
    if (!(await tx.sellerProfile.findUnique({ where: { id: v.sellerId } })))
      throw new SupplierImportError("المتجر مش موجود");
    await tx.supplierSettings.upsert({
      where: { id: SUPPLIER },
      create: { id: SUPPLIER, ...data },
      update: data,
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: "supplier.settings",
        targetId: SUPPLIER,
        data: JSON.stringify(data),
      },
    });
  });
  await syncSupplierProducts();
  return true;
}

const keyInput = z
  .string()
  .trim()
  .min(10, "المفتاح قصير، انسخه كامل من ProdSeller")
  .max(300)
  .regex(/^\S+$/, "المفتاح مينفعش يكون فيه مسافات");

// Saves (or with an empty key, removes) the ProdSeller key. The key itself is
// never written to the audit log or sent back to a page.
export async function saveSupplierKey(actorId: string, key: string) {
  const apiKey = key.trim() ? keyInput.parse(key) : null;
  await db.$transaction(async (tx) => {
    await tx.supplierSettings.upsert({
      where: { id: SUPPLIER },
      create: { id: SUPPLIER, apiKey },
      update: { apiKey },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: apiKey ? "supplier.key_saved" : "supplier.key_removed",
        targetId: SUPPLIER,
      },
    });
  });
  return true;
}

const aiKeyInput = z
  .string()
  .trim()
  .min(20, "المفتاح قصير، انسخه كامل من Claude Console")
  .max(300)
  .regex(/^\S+$/, "المفتاح مينفعش يكون فيه مسافات");

// Claude key for the Arabic names of auto-added products. Like the supplier
// key, it is never logged or sent back to a page.
export async function saveAiKey(actorId: string, key: string) {
  const aiKey = key.trim() ? aiKeyInput.parse(key) : null;
  await db.$transaction(async (tx) => {
    await tx.supplierSettings.upsert({
      where: { id: SUPPLIER },
      create: { id: SUPPLIER, aiKey },
      update: { aiKey },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: aiKey ? "supplier.ai_key_saved" : "supplier.ai_key_removed",
        targetId: SUPPLIER,
      },
    });
  });
  return true;
}

async function downloadImage(sellerId: string, url: string | null) {
  if (!url || !/^https:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    const bytes = new Uint8Array(await res.arrayBuffer());
    return await saveProductImageBytes(sellerId, bytes, type);
  } catch {
    return null;
  }
}

const importInput = z.array(
  z.object({ id: z.string().min(1).max(100), categoryId: z.string().min(1) }),
);

// Creates the picked supplier products on the configured store. They go live
// straight away (an admin picked them), and only list once the store's KYC is
// approved. Products that need the buyer's email are left out: the supplier
// activates those by hand, so they can't be delivered instantly.
export async function importSupplierProducts(
  actorId: string,
  picks: z.input<typeof importInput>,
) {
  const items = importInput.parse(picks);
  if (!items.length) throw new SupplierImportError("اختار منتج واحد على الأقل");
  const settings = await supplierSettings();
  if (!settings.sellerId)
    throw new SupplierImportError("احفظ إعدادات المتجر وسعر الدولار الأول");
  const seller = await db.sellerProfile.findUniqueOrThrow({
    where: { id: settings.sellerId },
  });
  const catalog = new Map(
    (await prodseller.listProducts()).map((p) => [p.id, p]),
  );
  const categories = new Map<string, { id: string }>(
    (await db.category.findMany()).map((c) => [c.id, c]),
  );
  let created = 0;
  for (const pick of items) {
    const p = catalog.get(pick.id);
    const category = categories.get(pick.categoryId);
    if (!p || !category || p.needsEmail || !p.priceMills) continue;
    if (
      await db.product.findUnique({
        where: {
          supplier_supplierProductId: {
            supplier: SUPPLIER,
            supplierProductId: p.id,
          },
        },
      })
    )
      continue;
    const imageUrl = await downloadImage(seller.id, p.imageUrl);
    const title = p.name.slice(0, 160) || "منتج";
    const product = await db.product.create({
      data: {
        sellerId: seller.id,
        categoryId: category.id,
        slug: `${slugify(title)}-${uniqueSuffix()}`,
        title,
        description:
          p.description.length >= 10 ? p.description.slice(0, 20000) : title,
        imageUrl,
        price: supplierPrice({
          costMills: p.priceMills,
          usdRate: settings.usdRate,
          multiplierBps: settings.multiplierBps,
        }),
        deliveryType: "UNIQUE_CODES",
        instructions: "الكود أو بيانات الحساب بتظهر هنا على طول بعد الدفع.",
        status: "ACTIVE",
        minQty: 1,
        maxQty: 10,
        supplier: SUPPLIER,
        supplierProductId: p.id,
        supplierCostMills: p.priceMills,
        supplierStock: p.stock,
        supplierSyncedAt: new Date(),
      },
    });
    await db.auditLog.create({
      data: {
        actorId,
        action: "supplier.imported",
        targetId: product.id,
        data: JSON.stringify({ supplierProductId: p.id }),
      },
    });
    created++;
  }
  // Fill in exact stock counts for the new products.
  if (created) await syncSupplierProducts().catch(() => 0);
  return created;
}

// At most this many new products per run: each one waits on Claude and
// renders a picture, and the job shares one short function run.
const AUTO_IMPORT_PER_RUN = 2;

// Adds products that are new at the supplier to the store, with an Arabic
// name and summary, a picture in the cloudcart style and the usual price.
// The first run only records what the supplier already has: those stay in
// the manual list on the admin page. Every handled product is remembered, so
// one the admin deletes is not added again.
export async function autoImportNewProducts() {
  const settings = await supplierSettings();
  if (!settings.autoImport || !settings.sellerId) return 0;
  if (!(await prodseller.prodsellerConfigured())) return 0;
  const catalog = await prodseller.listProducts();
  const known = new Set(
    (
      await db.supplierKnownProduct.findMany({
        where: { supplier: SUPPLIER },
        select: { productId: true },
      })
    ).map((k) => k.productId),
  );
  const remember = (ids: string[]) =>
    ids.length
      ? db.supplierKnownProduct.createMany({
          data: ids.map((productId) => ({ supplier: SUPPLIER, productId })),
          skipDuplicates: true,
        })
      : null;
  if (!known.size) {
    await remember(catalog.map((p) => p.id));
    return 0;
  }
  const fresh = catalog.filter((p) => !known.has(p.id));
  if (!fresh.length) return 0;
  const linked = new Set(
    (
      await db.product.findMany({
        where: { supplier: SUPPLIER, supplierProductId: { in: fresh.map((p) => p.id) } },
        select: { supplierProductId: true },
      })
    ).map((p) => p.supplierProductId),
  );
  // Already on the store, or can't be sold instantly: nothing to add.
  await remember(
    fresh.filter((p) => linked.has(p.id) || p.needsEmail).map((p) => p.id),
  );
  const todo = fresh.filter(
    (p) => !linked.has(p.id) && !p.needsEmail && p.priceMills > 0,
  );
  if (!todo.length) return 0;
  const seller = await db.sellerProfile.findUnique({
    where: { id: settings.sellerId },
    select: { id: true, storeName: true },
  });
  if (!seller) return 0;
  const categories = await db.category.findMany({
    select: { id: true, slug: true },
    orderBy: { sortOrder: "asc" },
  });
  const bySlug = new Map(categories.map((c) => [c.slug, c.id]));
  const origin =
    siteOrigins()?.store ?? process.env.APP_URL ?? "http://localhost:3000";
  let created = 0;
  // The cron function stops at 60 seconds; leave room for the rest.
  const deadline = Date.now() + 30_000;
  for (const p of todo.slice(0, AUTO_IMPORT_PER_RUN)) {
    if (Date.now() > deadline) break;
    // Recheck: an admin import or a second run may have added it meanwhile.
    if (
      await db.product.findFirst({
        where: { supplier: SUPPLIER, supplierProductId: p.id },
        select: { id: true },
      })
    )
      continue;
    const copy = await writeListingCopy(p);
    if (!copy) continue; // Claude failed: try again next run.
    const categoryId =
      bySlug.get(guessCategorySlug(p.name)) ??
      bySlug.get("productivity") ??
      categories[0]?.id;
    if (!categoryId) return created;
    let imageUrl: string | null = null;
    try {
      const png = await renderSupplierImage({
        brand: copy.brand,
        subtitle: copy.subtitle,
        color: copy.color,
        store: /^cloud\s*cart$/i.test(seller.storeName) ? "CloudCart" : seller.storeName,
      });
      imageUrl = await saveProductImageBytes(seller.id, png, "image/png");
    } catch (error) {
      console.error("Supplier image failed", error);
      imageUrl = await downloadImage(seller.id, p.imageUrl);
    }
    const summary = copy.summary.join("\n");
    const original = p.description.trim();
    const description =
      [summary, original].filter(Boolean).join("\n\n").slice(0, 20000) ||
      copy.title;
    const product = await db.$transaction(async (tx) => {
      const made = await tx.product.create({
        data: {
          sellerId: seller.id,
          categoryId,
          slug: `${slugify(p.name) || "product"}-${uniqueSuffix()}`,
          title: copy.title,
          description: description.length >= 10 ? description : `${copy.title} - ${p.name}`,
          imageUrl,
          price: supplierPrice({
            costMills: p.priceMills,
            usdRate: settings.usdRate,
            multiplierBps: settings.multiplierBps,
          }),
          deliveryType: "UNIQUE_CODES",
          instructions: "الكود أو بيانات الحساب بتظهر هنا على طول بعد الدفع.",
          status: "ACTIVE",
          minQty: 1,
          maxQty: 10,
          warrantyDays: copy.warrantyDays,
          supplier: SUPPLIER,
          supplierProductId: p.id,
          supplierCostMills: p.priceMills,
          supplierStock: p.stock,
          supplierSyncedAt: new Date(),
        },
      });
      await tx.supplierKnownProduct.createMany({
        data: [{ supplier: SUPPLIER, productId: p.id }],
        skipDuplicates: true,
      });
      await tx.auditLog.create({
        data: {
          actorId: "system",
          action: "supplier.auto_imported",
          targetId: made.id,
          data: JSON.stringify({ supplierProductId: p.id, byAi: copy.byAi }),
        },
      });
      return made;
    });
    created++;
    await alertAdmin(
      `🆕 منتج جديد من ProdSeller اتضاف على ${seller.storeName}:\n${product.title}\nالسعر: ${product.price / 100} ج.م\n${origin}/products/${product.slug}`,
    ).catch(() => undefined);
  }
  if (created)
    try {
      revalidateTag(CATALOG_TAG);
    } catch {
      // Outside a request (tests): the catalogue cache expires on its own.
    }
  return created;
}

// Moves every imported product to the category its name points to.
export async function recategorizeSupplierProducts(actorId: string) {
  const bySlug = new Map(
    (await db.category.findMany({ select: { id: true, slug: true } })).map(
      (c) => [c.slug, c.id],
    ),
  );
  const products = await db.product.findMany({
    where: { supplier: SUPPLIER },
    select: { id: true, title: true, categoryId: true },
  });
  let moved = 0;
  for (const p of products) {
    const target = bySlug.get(guessCategorySlug(p.title));
    if (!target || target === p.categoryId) continue;
    await db.product.update({ where: { id: p.id }, data: { categoryId: target } });
    moved++;
  }
  await db.auditLog.create({
    data: {
      actorId,
      action: "supplier.recategorized",
      targetId: SUPPLIER,
      data: JSON.stringify({ moved }),
    },
  });
  return moved;
}

// Pulls cost and stock for every imported product and re-prices it from the
// current settings. A product the supplier dropped shows as out of stock.
export async function syncSupplierProducts() {
  if (!(await prodseller.prodsellerConfigured())) return 0;
  const products = await db.product.findMany({
    where: { supplier: SUPPLIER },
  });
  if (!products.length) return 0;
  const settings = await supplierSettings();
  const catalog = new Map(
    (await prodseller.listProducts()).map((p) => [p.id, p]),
  );
  let changed = 0;
  let details = 0;
  for (const product of products) {
    const p = catalog.get(product.supplierProductId ?? "");
    let stock = p ? p.stock : 0;
    // The list only says in stock or not; ask for the exact count, within
    // the supplier's rate limit (300 requests per 15 minutes).
    if (p && stock === null && details < 60) {
      details++;
      stock = await prodseller
        .getProduct(p.id)
        .then((d) => d.stock)
        .catch(() => null);
    }
    const cost = p?.priceMills || product.supplierCostMills || 0;
    const price = cost
      ? supplierPrice({
          costMills: cost,
          usdRate: settings.usdRate,
          multiplierBps: settings.multiplierBps,
        })
      : product.price;
    const dropCompare =
      product.compareAtPrice !== null && product.compareAtPrice <= price;
    // Unchanged rows aren't rewritten: a write bumps updatedAt, which would
    // resubmit every imported product to IndexNow and cost database time.
    if (
      (cost || null) === product.supplierCostMills &&
      stock === product.supplierStock &&
      price === product.price &&
      !dropCompare
    )
      continue;
    await db.product.update({
      where: { id: product.id },
      data: {
        supplierCostMills: cost || null,
        supplierStock: stock,
        supplierSyncedAt: new Date(),
        price,
        ...(dropCompare ? { compareAtPrice: null } : {}),
      },
    });
    changed++;
  }
  // One statement marks the rest as checked (raw SQL leaves updatedAt alone).
  await db.$executeRaw`UPDATE "Product" SET "supplierSyncedAt" = NOW() AT TIME ZONE 'UTC' WHERE supplier = ${SUPPLIER}`;
  return changed;
}

// Best-effort fresh stock right before checkout, so a buyer isn't sent to pay
// for something the supplier just sold out of.
export async function refreshSupplierStock(productId: string) {
  const product = await db.product.findUnique({
    where: { id: productId },
    select: { supplier: true, supplierProductId: true },
  });
  if (product?.supplier !== SUPPLIER || !product.supplierProductId) return;
  try {
    const p = await prodseller.getProduct(product.supplierProductId);
    await db.product.update({
      where: { id: productId },
      data: { supplierStock: p.stock, supplierSyncedAt: new Date() },
    });
  } catch {
    // Keep the last synced number.
  }
}

async function failItem(itemId: string, orderId: string, reason: string) {
  await db.$transaction(async (tx) => {
    await lockOrder(tx, orderId);
    await tx.orderItem.update({
      where: { id: itemId },
      data: { supplierError: reason, supplierAttempt: { increment: 1 } },
    });
    await tx.order.updateMany({
      where: { id: orderId, status: "PAID" },
      data: { reviewReason: reason },
    });
  });
}

// Buys a paid order from the supplier and delivers the keys. Safe to call
// again at any time: the idempotency key and the stored supplier order id
// stop a second purchase. A refused purchase (no balance, out of stock) is not
// retried by the job; an admin retries it from the order page.
export async function fulfilSupplierOrder(
  orderId: string,
  opts: { retryFailed?: boolean } = {},
): Promise<{ delivered?: boolean; pending?: boolean; error?: string }> {
  // Products the seller delivers from their own system through the API.
  if (
    await db.orderItem.findFirst({
      where: { orderId, supplier: SELLER_API },
      select: { id: true },
    })
  )
    return (await import("./seller-api/delivery")).fulfilExternalOrder(orderId, opts);
  const item = await db.orderItem.findFirst({
    where: { orderId, supplier: SUPPLIER, order: { status: "PAID" } },
    include: {
      product: { select: { supplierProductId: true } },
      order: { select: { number: true, total: true, paidAmount: true } },
    },
  });
  if (!item || item.deliveredAt) return {};
  // Spend supplier balance only on a fully paid order: a short manual
  // transfer would otherwise buy keys that delivery then refuses.
  if (item.order.paidAmount !== item.order.total) {
    const reason = "المبلغ المدفوع مختلف عن إجمالي الطلب";
    await db.order.updateMany({
      where: { id: orderId, status: "PAID" },
      data: { reviewReason: reason },
    });
    return { error: reason };
  }
  if (item.supplierError && !opts.retryFailed) return { error: item.supplierError };
  if (item.supplierError)
    await db.orderItem.update({
      where: { id: item.id },
      data: { supplierError: null },
    });
  const reserved = await db.stockItem.count({
    where: { orderItemId: item.id, status: "RESERVED" },
  });
  let keys: string[] = [];
  if (reserved < item.quantity) {
    if (!item.product.supplierProductId)
      return { error: "المنتج مش مربوط بمنتج عند المورد" };
    let bought;
    try {
      bought = item.supplierOrderId
        ? await prodseller.getOrder(item.supplierOrderId)
        : await prodseller.buy(
            item.product.supplierProductId,
            item.quantity,
            `digiegy-${item.id}-${item.supplierAttempt}`,
          );
    } catch (error) {
      if (error instanceof SupplierError && error.final) {
        await failItem(item.id, orderId, error.message);
        await alertAdmin(
          `⚠️ طلب #${item.order.number} اتدفع ومتسلمش من ProdSeller:\n${error.message}\nاشحن الرصيد أو راجع المنتج، وبعدين "إعادة التسليم" من صفحة الطلب في لوحة الأدمن.`,
        );
        return { error: error.message };
      }
      return { pending: true };
    }
    if (bought.orderId && bought.orderId !== item.supplierOrderId)
      await db.orderItem.update({
        where: { id: item.id },
        data: { supplierOrderId: bought.orderId },
      });
    if (bought.status === "failed") {
      const reason = "ProdSeller: الطلب فشل عند المورد";
      await failItem(item.id, orderId, reason);
      await alertAdmin(`⚠️ طلب #${item.order.number}: ${reason}`);
      return { error: reason };
    }
    if (bought.keys.length < item.quantity) return { pending: true };
    keys = bought.keys.slice(0, item.quantity);
  }
  const result = await db.$transaction(
    async (tx) => {
      await lockOrder(tx, orderId);
      const now = await tx.stockItem.count({
        where: { orderItemId: item.id, status: { in: ["RESERVED", "SOLD"] } },
      });
      if (now === 0 && keys.length)
        await tx.stockItem.createMany({
          data: keys.map((content) => ({
            productId: item.productId,
            content,
            status: "RESERVED" as const,
            orderItemId: item.id,
          })),
        });
      const r = await deliverPaidOrder(tx, orderId);
      if (r.error)
        await tx.order.updateMany({
          where: { id: orderId, status: "PAID" },
          data: { reviewReason: r.error },
        });
      return r;
    },
    { timeout: 15000 },
  );
  return result.error ? { error: result.error } : { delivered: Boolean(result.delivered) };
}

// Job: retry purchases that hit a network error or are still being prepared
// by the supplier, then refresh the catalogue.
export async function runSupplierJob() {
  if (!(await prodseller.prodsellerConfigured())) return 0;
  const waiting = await db.orderItem.findMany({
    where: {
      supplier: SUPPLIER,
      deliveredAt: null,
      supplierError: null,
      order: { status: "PAID" },
    },
    select: { orderId: true },
    take: 20,
  });
  let done = 0;
  for (const w of waiting)
    if (
      (
        await fulfilSupplierOrder(w.orderId).catch(
          (): { delivered?: boolean } => ({}),
        )
      ).delivered
    )
      done++;
  await syncSupplierProducts().catch((e) =>
    console.error("Supplier sync failed", e),
  );
  await autoImportNewProducts().catch((e) =>
    console.error("Supplier auto-import failed", e),
  );
  return done;
}
