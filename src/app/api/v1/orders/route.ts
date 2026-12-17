import { api, ok, pageParams } from "@/lib/seller-api/http";
import { listOrders } from "@/lib/seller-api/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(async (seller, req) => {
  const url = new URL(req.url);
  const { page, perPage, skip } = pageParams(url);
  const r = await listOrders(seller, url, skip, perPage);
  return ok({ page, per_page: perPage, total: r.total, orders: r.orders });
});
