import { api, ok } from "@/lib/seller-api/http";
import { getOrder } from "@/lib/seller-api/orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(async (seller, _req, { number }) => ok(await getOrder(seller, number)));
