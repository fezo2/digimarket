import "server-only";
import type { SellerProfile } from "@prisma/client";
import { apiSeller } from "./keys";
import { DeliveryError } from "./delivery";

// Shared plumbing of the /api/v1 route handlers.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const noStore = { "Cache-Control": "no-store" };

export function ok(data: unknown, status = 200) {
  return Response.json(data, { status, headers: noStore });
}

function fail(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status, headers: noStore });
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 2_000_000) throw new ApiError(413, "too_large", "Body is over 2 MB");
  if (!text.trim()) return {};
  try {
    const json = JSON.parse(text);
    if (json && typeof json === "object" && !Array.isArray(json)) return json;
  } catch {
    // falls through
  }
  throw new ApiError(400, "invalid_json", "Send a JSON object body");
}

// Per-store request cap, kept in each server instance's memory: a light guard
// against a runaway integration, not a hard quota.
const RATE_LIMIT = 120; // requests a minute
const hits = new Map<string, { start: number; count: number }>();
function overLimit(sellerId: string, now = Date.now()) {
  const h = hits.get(sellerId);
  if (!h || now - h.start >= 60000) {
    if (hits.size > 5000) hits.clear();
    hits.set(sellerId, { start: now, count: 1 });
    return false;
  }
  h.count++;
  return h.count > RATE_LIMIT;
}

export function api(
  handler: (seller: SellerProfile, req: Request, params: Record<string, string>) => Promise<Response>,
) {
  return async (req: Request, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      const seller = await apiSeller(req.headers);
      if (!seller)
        return fail(401, "unauthorized", "Missing, revoked or invalid API key (Authorization: Bearer dgy_...)");
      if (overLimit(seller.id))
        return fail(429, "rate_limited", `Over ${RATE_LIMIT} requests a minute, slow down`);
      return await handler(seller, req, await ctx.params);
    } catch (error) {
      if (error instanceof ApiError) return fail(error.status, error.code, error.message);
      if (error instanceof DeliveryError) return fail(error.status, error.code, error.message);
      console.error("Seller API error", error);
      return fail(500, "server_error", "Something went wrong, try again");
    }
  };
}

export function pageParams(url: URL) {
  const page = Math.max(1, Math.min(10000, Number(url.searchParams.get("page")) || 1));
  const perPage = Math.max(1, Math.min(100, Number(url.searchParams.get("per_page")) || 50));
  return { page, perPage, skip: (page - 1) * perPage };
}
