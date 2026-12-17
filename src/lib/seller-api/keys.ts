import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "../db";
import { tokenHash } from "../security";
import { KEY_PREFIX, MAX_KEYS, bearerKey } from "./rules";

export class ApiKeyError extends Error {}

// A new key is shown to the seller once; only its hash is stored.
export async function createApiKey(sellerId: string, name: string) {
  const label = name.trim().slice(0, 60) || "API";
  const key = KEY_PREFIX + randomBytes(24).toString("base64url");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "SellerProfile" WHERE id = ${sellerId} FOR UPDATE`;
    const active = await tx.sellerApiKey.count({
      where: { sellerId, revokedAt: null },
    });
    if (active >= MAX_KEYS)
      throw new ApiKeyError(`مسموح بـ ${MAX_KEYS} مفاتيح شغّالة بس، الغي مفتاح قديم الأول`);
    await tx.sellerApiKey.create({
      data: {
        sellerId,
        name: label,
        prefix: key.slice(0, KEY_PREFIX.length + 6),
        keyHash: tokenHash(key),
      },
    });
  });
  return key;
}

export async function revokeApiKey(sellerId: string, id: string) {
  const r = await db.sellerApiKey.updateMany({
    where: { id, sellerId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return r.count > 0;
}

// The store behind an API request, or null. A suspended account or a store
// that is not verified (KYC) can't use the API.
export async function apiSeller(headers: Headers) {
  const key = bearerKey(headers);
  if (!key) return null;
  const row = await db.sellerApiKey.findUnique({
    where: { keyHash: tokenHash(key) },
    include: {
      seller: { include: { user: { select: { suspendedAt: true } } } },
    },
  });
  if (!row || row.revokedAt) return null;
  const { seller } = row;
  if (seller.user.suspendedAt || seller.kycStatus !== "APPROVED") return null;
  // One write a minute at most, so a busy integration doesn't hammer the DB.
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60000)
    await db.sellerApiKey
      .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
      .catch(() => undefined);
  return seller;
}
