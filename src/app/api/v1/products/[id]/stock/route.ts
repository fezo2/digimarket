import { api, ok, readJson } from "@/lib/seller-api/http";
import { addStock, listStock, removeStock } from "@/lib/seller-api/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(async (seller, _req, { id }) => ok(await listStock(seller, id)));

export const POST = api(async (seller, req, { id }) =>
  ok(await addStock(seller, id, await readJson(req)), 201),
);

export const DELETE = api(async (seller, req, { id }) =>
  ok(await removeStock(seller, id, await readJson(req))),
);
