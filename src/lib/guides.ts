import { db } from "@/lib/db";
import { listedProduct } from "@/lib/catalog";
import { catalogCache } from "@/lib/storefront";
import { productCardSelect } from "@/components/product-card";

// The cheapest listed products in a guide's categories (subcategories
// included), so guide pages always show live prices. Cached with the catalog.
export const guideProducts = catalogCache("guide-products", async (slugs: string[]) => {
  if (!slugs.length) return [];
  const categories = await db.category.findMany({
    where: { slug: { in: slugs } },
    select: { id: true, children: { select: { id: true } } },
  });
  const ids = categories.flatMap((c) => [c.id, ...c.children.map((x) => x.id)]);
  if (!ids.length) return [];
  return db.product.findMany({
    where: { ...listedProduct, categoryId: { in: ids } },
    orderBy: [{ soldCount: "desc" }, { price: "asc" }, { id: "asc" }],
    take: 8,
    select: productCardSelect,
  });
});
