import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

test("admin adds a category and moves a product into it", async () => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to an isolated, migrated test database");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const { db } = await import("../../src/lib/db");
  const catalog = await import("../../src/lib/admin-catalog");
  const key = randomUUID();
  const users: string[] = [];
  const categories: string[] = [];
  try {
    const admin = await db.user.create({
      data: { email: `${key}-admin@test.local`, name: "أدمن", passwordHash: "x", role: "ADMIN" },
    });
    users.push(admin.id);
    const sellerUser = await db.user.create({
      data: {
        email: `${key}-seller@test.local`, name: "تاجر", passwordHash: "x", role: "SELLER",
        seller: { create: { storeName: "متجر", slug: key, type: "INDIVIDUAL", kycStatus: "APPROVED" } },
      },
      include: { seller: true },
    });
    users.push(sellerUser.id);
    const root = await db.category.create({ data: { slug: key, nameAr: "برامج", nameEn: "Software" } });
    categories.push(root.id);
    const product = await db.product.create({
      data: {
        sellerId: sellerUser.seller!.id, categoryId: root.id, slug: key, title: "قالب إكسل",
        description: "وصف المنتج", status: "ACTIVE", price: 50000, deliveryType: "TEXT", deliveryContent: "x",
      },
    });

    await assert.rejects(catalog.createCategory(sellerUser.id, { nameAr: "قوالب", nameEn: "Templates", percent: "12" }), /غير مسموح/);
    await assert.rejects(catalog.createCategory(admin.id, { nameAr: "قوالب", nameEn: "Templates", percent: "60" }));
    const child = await catalog.createCategory(admin.id, {
      nameAr: "قوالب وأنظمة إكسل", nameEn: `Excel templates ${key}`, parentId: root.id, percent: "12.5",
    });
    categories.unshift(child.id);
    assert.equal(child.parentId, root.id);
    assert.equal(child.commissionBps, 1250);
    // No third level.
    await assert.rejects(
      catalog.createCategory(admin.id, { nameAr: "فرعي", nameEn: "Sub", parentId: child.id, percent: "10" }),
      /قسم رئيسي/,
    );

    assert.equal(await catalog.moveProductCategory(admin.id, product.id, child.id), true);
    assert.equal(await catalog.moveProductCategory(admin.id, product.id, child.id), false);
    const moved = await db.product.findUniqueOrThrow({ where: { id: product.id } });
    assert.equal(moved.categoryId, child.id);
    assert.equal(moved.status, "ACTIVE");
    const logs = await db.auditLog.findMany({ where: { actorId: admin.id }, orderBy: { createdAt: "asc" } });
    assert.deepEqual(logs.map((l) => l.action), ["category.created", "product.category_changed"]);
    await assert.rejects(catalog.deleteEmptyCategory(admin.id, child.id), /منتجات/);
    await assert.rejects(catalog.deleteEmptyCategory(admin.id, root.id), /منتجات/);
    const spare = await catalog.createCategory(admin.id, { nameAr: "فاضي", nameEn: `Empty ${key}`, parentId: root.id, percent: "10" });
    // A staff admin has owner powers except deleting.
    const staff = await db.user.create({
      data: { email: `${key}-staff@test.local`, name: "مساعد", passwordHash: "x", role: "ADMIN", adminDataFrom: new Date() },
    });
    users.push(staff.id);
    await assert.rejects(catalog.deleteEmptyCategory(staff.id, spare.id), /الحذف للأونر بس/);
    assert.equal(await catalog.deleteEmptyCategory(admin.id, spare.id), true);
    assert.equal(await db.category.findUnique({ where: { id: spare.id } }), null);
  } finally {
    await db.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
    for (const id of categories) await db.category.delete({ where: { id } }).catch(() => {});
  }
});
