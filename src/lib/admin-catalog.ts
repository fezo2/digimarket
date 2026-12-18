import "server-only";
import { z } from "zod";
import { db } from "./db";
import { slugify, uniqueSuffix } from "./slug";
import { STAFF_DENIED, STAFF_NO_DELETE, isStaffAdmin, staffMayNotTouch } from "./staff-scope";

// Admin catalog tools: add a category (top level or under a parent) and move
// any product to another category. Both are audit-logged.

export class CatalogError extends Error {}

const categoryInput = z.object({
  nameAr: z.string().trim().min(2, "اكتب اسم القسم بالعربي").max(60),
  nameEn: z.string().trim().min(2, "اكتب اسم القسم بالإنجليزي").max(60),
  icon: z.string().trim().max(8).default(""),
  parentId: z.string().max(100).default(""),
  percent: z.coerce.number().min(0, "العمولة من 0 لـ 50%").max(50, "العمولة من 0 لـ 50%"),
});

async function activeAdmin(actorId: string) {
  const actor = await db.user.findUnique({ where: { id: actorId } });
  if (actor?.role !== "ADMIN" || actor.suspendedAt) throw new CatalogError("غير مسموح");
  return actor;
}

export async function createCategory(actorId: string, input: Record<string, unknown>) {
  const v = categoryInput.parse(input);
  await activeAdmin(actorId);
  if (v.parentId) {
    const parent = await db.category.findUnique({ where: { id: v.parentId } });
    // Two levels only, like the seeded tree.
    if (!parent || parent.parentId) throw new CatalogError("اختار قسم رئيسي صحيح");
  }
  let slug = slugify(v.nameEn);
  if (await db.category.findUnique({ where: { slug } })) slug += `-${uniqueSuffix()}`;
  const last = await db.category.findFirst({
    where: { parentId: v.parentId || null },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  return db.$transaction(async (tx) => {
    const category = await tx.category.create({
      data: {
        slug,
        nameAr: v.nameAr,
        nameEn: v.nameEn,
        icon: v.icon || null,
        parentId: v.parentId || null,
        commissionBps: Math.round(v.percent * 100),
        sortOrder: (last?.sortOrder ?? 0) + 1,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: "category.created",
        targetId: category.id,
        data: JSON.stringify({ nameAr: v.nameAr, parentId: v.parentId || null, percent: v.percent }),
      },
    });
    return category;
  });
}

export async function moveProductCategory(actorId: string, productId: string, categoryId: string) {
  z.string().min(1).max(100).parse(productId);
  z.string().min(1, "اختار القسم").max(100).parse(categoryId);
  const actor = await activeAdmin(actorId);
  const [product, category] = await Promise.all([
    db.product.findUnique({
      where: { id: productId },
      select: { categoryId: true, title: true, seller: { select: { userId: true } } },
    }),
    db.category.findUnique({ where: { id: categoryId }, select: { id: true } }),
  ]);
  if (!product) throw new CatalogError("المنتج مش موجود");
  if (!category) throw new CatalogError("القسم مش موجود");
  if (staffMayNotTouch(actor, { userIds: [product.seller.userId] }))
    throw new CatalogError(STAFF_DENIED);
  if (product.categoryId === categoryId) return false;
  await db.$transaction([
    db.product.update({ where: { id: productId }, data: { categoryId } }),
    db.auditLog.create({
      data: {
        actorId,
        action: "product.category_changed",
        targetId: productId,
        data: JSON.stringify({ title: product.title, from: product.categoryId, to: categoryId }),
      },
    }),
  ]);
  return true;
}

// Only an empty category with no subcategories can go, so no product or
// order loses its category.
export async function deleteEmptyCategory(actorId: string, categoryId: string) {
  z.string().min(1).max(100).parse(categoryId);
  const actor = await activeAdmin(actorId);
  // Staff admins can do everything else; deleting stays with the owner.
  if (isStaffAdmin(actor)) throw new CatalogError(STAFF_NO_DELETE);
  const category = await db.category.findUnique({
    where: { id: categoryId },
    select: { nameAr: true, _count: { select: { products: true, children: true } } },
  });
  if (!category) throw new CatalogError("القسم مش موجود");
  if (category._count.products || category._count.children)
    throw new CatalogError("القسم فيه منتجات أو أقسام فرعية، انقلها الأول");
  await db.$transaction([
    db.category.delete({ where: { id: categoryId } }),
    db.auditLog.create({
      data: { actorId, action: "category.deleted", targetId: categoryId, data: JSON.stringify({ nameAr: category.nameAr }) },
    }),
  ]);
  return true;
}

export function catalogActionError(error: unknown) {
  if (error instanceof CatalogError) return { error: error.message };
  if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? "راجع البيانات" };
  console.error("Catalog action failed", { kind: error instanceof Error ? error.name : "unknown" });
  return { error: "حصل خطأ، جرّب تاني" };
}
