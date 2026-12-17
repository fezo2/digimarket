// Pure rules for the seller API, kept free of the database so tests can
// import them directly.
import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export const KEY_PREFIX = "dgy_";
export const MAX_KEYS = 5;
// Product marker for "the seller delivers from their own system": the order
// item waits for the seller's codes instead of using stock kept here.
export const SELLER_API = "seller-api";
// How long a paid order may wait for the seller's codes before the admin is
// alerted and the order is flagged for review.
export const LATE_DELIVERY_MINUTES = 60;
// Retry schedule for a webhook that did not answer 2xx, in minutes.
export const RETRY_MINUTES = [1, 5, 15, 60, 180, 360, 720];

export function bearerKey(headers: Headers) {
  const auth = headers.get("authorization");
  const m = auth?.match(/^Bearer\s+(\S+)$/i);
  const key = m?.[1] ?? headers.get("x-api-key")?.trim();
  return key && key.startsWith(KEY_PREFIX) && key.length <= 100 ? key : null;
}

function privateV4(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

// True for addresses a webhook must never reach: loopback, private
// networks, link-local (cloud metadata) and the like.
export function isPrivateAddress(ip: string) {
  const kind = isIP(ip);
  if (kind === 4) return privateV4(ip);
  if (kind !== 6) return true;
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return privateV4(mapped[1]);
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb") ||
    v6.startsWith("ff") ||
    v6.startsWith("64:ff9b:") ||
    v6.startsWith("::ffff:")
  );
}

// The webhook URL a seller saves: public https only. The host's addresses
// are checked again right before every call (see webhooks.ts).
export function webhookUrlError(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "اكتب رابط صحيح يبدأ بـ https://";
  }
  if (url.protocol !== "https:") return "الرابط لازم يبدأ بـ https://";
  if (url.username || url.password) return "الرابط مينفعش يكون فيه يوزر أو باسورد";
  if (value.length > 500) return "الرابط طويل جدًا";
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    (!host.includes(".") && !isIP(host)) ||
    (isIP(host) && isPrivateAddress(host))
  )
    return "الرابط لازم يكون لسيرفر على الإنترنت";
  return null;
}

// Stripe-style signature: HMAC-SHA256 of "<unix time>.<raw body>".
export function signPayload(secret: string, body: string, time: number) {
  const v1 = createHmac("sha256", secret).update(`${time}.${body}`).digest("hex");
  return `t=${time},v1=${v1}`;
}

export function nextRetryAt(attempts: number, now = new Date()) {
  const minutes = RETRY_MINUTES[attempts - 1];
  return minutes === undefined ? null : new Date(now.getTime() + minutes * 60000);
}

// Codes a seller sends to deliver an order: non-empty trimmed strings.
export function cleanCodes(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 10000) return null;
  const codes = value.map((c) => (typeof c === "string" ? c.trim() : ""));
  if (codes.some((c) => !c || c.length > 10000)) return null;
  return codes;
}

// Reads the seller's synchronous answer to order.paid: {"codes": [...]}
// (or {"content": "..."} for a single item). Anything else means "later".
export function codesFromResponse(body: string, quantity: number): string[] | null {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  if (!json || typeof json !== "object") return null;
  const o = json as { codes?: unknown; content?: unknown };
  const codes =
    o.codes !== undefined
      ? cleanCodes(o.codes)
      : typeof o.content === "string"
        ? cleanCodes([o.content])
        : null;
  return codes && codes.length === quantity ? codes : null;
}
