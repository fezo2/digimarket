import { api, ok, pageParams } from "@/lib/seller-api/http";
import { listProducts } from "@/lib/seller-api/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(async (seller, req) => {
  const { page, perPage, skip } = pageParams(new URL(req.url));
  const r = await listProducts(seller, skip, perPage);
  return ok({ page, per_page: perPage, total: r.total, products: r.products });
});
