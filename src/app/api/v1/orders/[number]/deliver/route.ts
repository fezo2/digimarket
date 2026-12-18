import { ApiError, api, ok, readJson } from "@/lib/seller-api/http";
import { deliverExternalCodes } from "@/lib/seller-api/delivery";
import { getOrder } from "@/lib/seller-api/orders";
import { cleanCodes } from "@/lib/seller-api/rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The seller's system hands over the codes for an external-delivery order.
export const POST = api(async (seller, req, { number }) => {
  const body = await readJson(req);
  const codes = cleanCodes(
    body.codes ?? (typeof body.content === "string" ? [body.content] : undefined),
  );
  if (!codes)
    throw new ApiError(422, "invalid_codes", "codes: an array of non-empty strings, one per unit bought");
  const n = Number(number);
  if (!Number.isSafeInteger(n) || n < 1) throw new ApiError(404, "not_found", "Order not found");
  await deliverExternalCodes(seller.id, { number: n }, codes);
  return ok(await getOrder(seller, number));
});
