import "server-only";
import { lookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { randomBytes, randomUUID } from "node:crypto";
import type { Prisma, SellerWebhookEvent } from "@prisma/client";
import { after } from "next/server";
import { db } from "../db";
import {
  SELLER_API,
  codesFromResponse,
  isPrivateAddress,
  nextRetryAt,
  signPayload,
  webhookUrlError,
} from "./rules";
import { orderItemInclude, orderJson } from "./serialize";

type Tx = Prisma.TransactionClient;
export type WebhookEventName = "order.paid" | "order.refunded" | "ping";

export class WebhookError extends Error {}

export function newWebhookSecret() {
  return "whsec_" + randomBytes(24).toString("base64url");
}

// Saves (or clears) the store's webhook URL. A secret is made the first time.
export async function saveWebhookUrl(sellerId: string, value: string) {
  const url = value.trim();
  if (!url) {
    await db.sellerProfile.update({
      where: { id: sellerId },
      data: { webhookUrl: null },
    });
    return;
  }
  const error = webhookUrlError(url);
  if (error) throw new WebhookError(error);
  const seller = await db.sellerProfile.findUniqueOrThrow({
    where: { id: sellerId },
    select: { webhookSecret: true },
  });
  await db.sellerProfile.update({
    where: { id: sellerId },
    data: {
      webhookUrl: url,
      webhookSecret: seller.webhookSecret ?? newWebhookSecret(),
    },
  });
}

export async function rotateWebhookSecret(sellerId: string) {
  await db.sellerProfile.update({
    where: { id: sellerId },
    data: { webhookSecret: newWebhookSecret() },
  });
}

// Queues an order event for every seller in the order that has a webhook.
// Call inside the transaction that changed the order; sending starts once
// the response is done.
export async function queueOrderEvents(
  tx: Tx,
  orderId: string,
  event: "order.paid" | "order.refunded",
) {
  const items = await tx.orderItem.findMany({
    where: { orderId, seller: { webhookUrl: { not: null } } },
    include: orderItemInclude,
  });
  if (!items.length) return 0;
  await tx.sellerWebhookEvent.createMany({
    data: items.map((i) => ({
      sellerId: i.sellerId,
      event,
      dedupeKey: `${event}:${i.id}`,
      payload: JSON.stringify({ order: orderJson(i) }),
    })),
    skipDuplicates: true,
  });
  sendWebhooksSoon();
  return items.length;
}

function sendWebhooksSoon() {
  try {
    after(() =>
      sendDueWebhooks({ limit: 10 }).catch((error) =>
        console.error("Seller webhooks failed; the cron retries", error),
      ),
    );
  } catch {
    // Outside a request: the hourly job sends them.
  }
}

type Attempt = { ok: boolean; status?: number; body?: string; error?: string };
// Network seams, swapped in tests.
export type Deps = {
  fetcher?: typeof fetch;
  resolve?: (host: string) => Promise<{ address: string }[]>;
};

// POST over a connection pinned to an address we already checked: the
// socket's lookup returns only that IP, so a second DNS answer (rebinding to
// 127.0.0.1 or the metadata address) can never be used. TLS still verifies
// the certificate for the original host name.
export function pinnedPost(
  url: URL,
  address: { address: string; family: number },
  headers: Record<string, string>,
  body: string,
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const req = httpsRequest(
      {
        protocol: "https:",
        host,
        port: url.port || 443,
        path: url.pathname + url.search,
        method: "POST",
        headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
        servername: isIP(host) ? undefined : host,
        lookup: ((
          _h: string,
          opts: { all?: boolean },
          cb: (e: Error | null, a: unknown, f?: number) => void,
        ) =>
          opts?.all
            ? cb(null, [address])
            : cb(null, address.address, address.family)) as never,
        timeout: 10000,
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          if (text.length < 1_000_000) text += chunk;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
        res.on("error", reject);
      },
    );
    const timer = setTimeout(() => req.destroy(new TimeoutError()), 10000);
    req.on("timeout", () => req.destroy(new TimeoutError()));
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    req.on("close", () => clearTimeout(timer));
    req.end(body);
  });
}

class TimeoutError extends Error {
  name = "TimeoutError";
}

// One POST to the seller's server. Redirects are not followed and private
// addresses are refused, so a webhook can never reach our own network.
export async function postWebhook(
  url: string,
  secret: string,
  body: string,
  headers: Record<string, string>,
  deps: Deps = {},
): Promise<Attempt> {
  const resolve = deps.resolve ?? ((h: string) => lookup(h, { all: true }));
  const urlError = webhookUrlError(url);
  if (urlError) return { ok: false, error: urlError };
  const target = new URL(url);
  const host = target.hostname.replace(/^\[|\]$/g, "");
  let pinned: { address: string; family: number };
  try {
    const addresses = isIP(host)
      ? [{ address: host, family: isIP(host) }]
      : await resolve(host);
    if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address)))
      return { ok: false, error: "the webhook host resolves to a private address" };
    pinned = { address: addresses[0].address, family: isIP(addresses[0].address) || 4 };
  } catch {
    return { ok: false, error: "could not resolve the webhook host" };
  }
  const allHeaders = {
    "Content-Type": "application/json",
    "User-Agent": "Digiegy-Webhooks/1.0",
    "X-Digiegy-Signature": signPayload(secret, body, Math.floor(Date.now() / 1000)),
    ...headers,
  };
  try {
    let status: number;
    let text: string;
    if (deps.fetcher) {
      const res = await deps.fetcher(url, {
        method: "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
        headers: allHeaders,
        body,
      });
      status = res.status;
      text = await res.text().catch(() => "");
    } else ({ status, text } = await pinnedPost(target, pinned, allHeaders, body));
    return status >= 200 && status < 300
      ? { ok: true, status, body: text }
      : { ok: false, status, body: text, error: `HTTP ${status}` };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.name === "TimeoutError" ? "timeout (10s)" : "connection failed",
    };
  }
}

function envelope(row: SellerWebhookEvent) {
  return JSON.stringify({
    id: row.id,
    event: row.event,
    created_at: row.createdAt.toISOString(),
    data: JSON.parse(row.payload),
  });
}

// Sends one queued event. Answers to order.paid may carry the codes for an
// order the seller delivers from their own system.
async function sendEvent(row: SellerWebhookEvent, deps: Deps) {
  const seller = await db.sellerProfile.findUnique({
    where: { id: row.sellerId },
    select: { webhookUrl: true, webhookSecret: true },
  });
  const now = new Date();
  const attempts = row.attempts + 1;
  if (!seller?.webhookUrl || !seller.webhookSecret) {
    await db.sellerWebhookEvent.update({
      where: { id: row.id },
      data: { status: "failed", attempts, lastError: "no webhook URL" },
    });
    return { ok: false, error: "no webhook URL" } as Attempt;
  }
  const result = await postWebhook(
    seller.webhookUrl,
    seller.webhookSecret,
    envelope(row),
    { "X-Digiegy-Event": row.event, "X-Digiegy-Delivery": row.id },
    deps,
  );
  if (result.ok) {
    await db.sellerWebhookEvent.update({
      where: { id: row.id },
      data: {
        status: "sent",
        attempts,
        sentAt: now,
        lastStatus: result.status ?? null,
        lastError: null,
      },
    });
    if (row.event === "order.paid") await takeCodesFromAnswer(row, result.body ?? "");
  } else {
    const next = nextRetryAt(attempts, now);
    await db.sellerWebhookEvent.update({
      where: { id: row.id },
      data: {
        status: next ? "pending" : "failed",
        nextAt: next ?? now,
        attempts,
        lastStatus: result.status ?? null,
        lastError: (result.error ?? "failed").slice(0, 300),
      },
    });
  }
  return result;
}

async function takeCodesFromAnswer(row: SellerWebhookEvent, body: string) {
  const itemId = row.dedupeKey.slice("order.paid:".length);
  const item = await db.orderItem.findUnique({
    where: { id: itemId },
    select: { quantity: true, deliveredAt: true, supplier: true },
  });
  if (!item || item.deliveredAt || item.supplier !== SELLER_API) return;
  const codes = codesFromResponse(body, item.quantity);
  if (!codes) return;
  const { deliverExternalCodes } = await import("./delivery");
  await deliverExternalCodes(row.sellerId, { itemId }, codes).catch((error) =>
    console.error("Codes in the webhook answer were refused", {
      itemId,
      error: error instanceof Error ? error.message : "unknown",
    }),
  );
}

// Sends events that are due. Each row is claimed first (its nextAt pushed
// two minutes ahead), so overlapping runs never send the same event twice.
export async function sendDueWebhooks(
  opts: { limit?: number; ids?: string[] } & Deps = {},
) {
  const now = new Date();
  const due = await db.sellerWebhookEvent.findMany({
    where: {
      status: "pending",
      nextAt: { lte: now },
      ...(opts.ids ? { id: { in: opts.ids } } : {}),
    },
    orderBy: { nextAt: "asc" },
    take: opts.limit ?? 20,
  });
  let sent = 0;
  for (const row of due) {
    const claimed = await db.sellerWebhookEvent.updateMany({
      where: { id: row.id, status: "pending", nextAt: row.nextAt },
      data: { nextAt: new Date(Date.now() + 120000) },
    });
    if (!claimed.count) continue;
    const r = await sendEvent(row, opts).catch((error) => {
      console.error("Seller webhook send failed", error);
      return { ok: false } as Attempt;
    });
    if (r.ok) sent++;
  }
  return sent;
}

// "Send test event" in the seller panel: a ping sent right away.
export async function sendTestWebhook(sellerId: string, deps: Deps = {}) {
  const seller = await db.sellerProfile.findUnique({
    where: { id: sellerId },
    select: { webhookUrl: true, slug: true },
  });
  if (!seller?.webhookUrl) throw new WebhookError("احفظ رابط الـ Webhook الأول");
  const row = await db.sellerWebhookEvent.create({
    data: {
      sellerId,
      event: "ping",
      dedupeKey: `ping:${randomUUID()}`,
      payload: JSON.stringify({ store: seller.slug, message: "Digiegy webhook test" }),
      // A failed test is not retried.
      attempts: 0,
    },
  });
  const claimed = await db.sellerWebhookEvent.updateMany({
    where: { id: row.id, status: "pending" },
    data: { nextAt: new Date(Date.now() + 120000) },
  });
  if (!claimed.count) return { ok: false, error: "busy" } as Attempt;
  const result = await sendEvent(row, deps);
  if (!result.ok)
    await db.sellerWebhookEvent.update({
      where: { id: row.id },
      data: { status: "failed" },
    });
  return result;
}

// "Resend" on a failed or sent event in the seller panel.
export async function resendWebhookEvent(sellerId: string, id: string) {
  const r = await db.sellerWebhookEvent.updateMany({
    where: { id, sellerId, event: { not: "ping" } },
    data: { status: "pending", nextAt: new Date() },
  });
  if (!r.count) throw new WebhookError("الحدث مش موجود");
  await sendDueWebhooks({ ids: [id] });
}
