import { api, ok, readJson } from "@/lib/seller-api/http";
import { getProduct, updateProduct } from "@/lib/seller-api/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(async (seller, _req, { id }) => ok(await getProduct(seller, id)));

export const PATCH = api(async (seller, req, { id }) =>
  ok(await updateProduct(seller, id, await readJson(req))),
);
