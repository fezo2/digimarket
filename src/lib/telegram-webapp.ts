import { createHmac, timingSafeEqual } from "node:crypto";

// Telegram Mini App helpers that need no database, so tests can run them.
// See https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app

export type TelegramUser = {
  id: number;
  firstName: string;
  lastName: string | null;
  username: string | null;
  languageCode: string | null;
};

export type InitData = { user: TelegramUser; startParam: string | null; authDate: number };

// Opening the store signs in for a day at most: an initData string copied
// out of Telegram stops working after that.
export const INIT_DATA_MAX_AGE = 24 * 3600;

function hmac(key: string | Buffer, data: string) {
  return createHmac("sha256", key).update(data).digest();
}

// Checks the hash Telegram signed with one of our bot tokens and returns the
// user it vouches for. Any bot of ours may host the Mini App.
export function verifyInitData(
  raw: unknown,
  botTokens: string[],
  now = Date.now(),
  maxAge = INIT_DATA_MAX_AGE,
): InitData | null {
  if (typeof raw !== "string" || !raw || raw.length > 4096) return null;
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash || !/^[a-f0-9]{64}$/.test(hash)) return null;
  params.delete("hash");
  const check = [...params.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");
  const given = Buffer.from(hash, "hex");
  const signed = botTokens.some((token) => {
    if (!token) return false;
    const expected = hmac(hmac("WebAppData", token), check);
    return timingSafeEqual(expected, given);
  });
  if (!signed) return null;
  const authDate = Number(params.get("auth_date"));
  if (!Number.isInteger(authDate) || authDate <= 0) return null;
  const age = now / 1000 - authDate;
  if (age > maxAge || age < -300) return null;
  let user: Record<string, unknown>;
  try {
    user = JSON.parse(params.get("user") ?? "");
  } catch {
    return null;
  }
  if (!user || typeof user !== "object" || !Number.isSafeInteger(user.id) || (user.id as number) <= 0)
    return null;
  if (user.is_bot === true) return null;
  const str = (v: unknown, max = 64) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;
  return {
    user: {
      id: user.id as number,
      firstName: str(user.first_name) ?? "",
      lastName: str(user.last_name),
      username: str(user.username, 32),
      languageCode: str(user.language_code, 8),
    },
    startParam: str(params.get("start_param"), 64),
    authDate,
  };
}

// Accounts made from Telegram alone have no inbox. They get an address on
// the reserved .invalid domain so the email column stays unique, and every
// email to it is skipped (see sendEmail).
export const TELEGRAM_EMAIL_DOMAIN = "telegram.invalid";

export function telegramEmail(id: number) {
  return `tg${id}@${TELEGRAM_EMAIL_DOMAIN}`;
}

export function isPlaceholderEmail(email: string | null | undefined) {
  return !!email && email.toLowerCase().endsWith(".invalid");
}

export function telegramDisplayName(user: TelegramUser) {
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  if (name.length >= 2) return name.slice(0, 80);
  return user.username ? user.username : `Telegram ${user.id}`;
}

// Links a site account to a Telegram user through the bot: the account page
// shows t.me/<bot>?start=<code>, and the bot links whoever opens it. The code
// carries the user id and expiry and is signed, so no table is needed. It
// stays within Telegram's 64 character /start limit.
const LINK_PREFIX = "l_";

function linkSignature(userId: string, expires: string, secret: string) {
  return createHmac("sha256", secret)
    .update(`telegram-link:${userId}:${expires}`)
    .digest("hex")
    .slice(0, 24);
}

export function accountLinkCode(userId: string, secret: string, now = Date.now(), ttlMs = 3600000) {
  if (!/^[a-z0-9]{1,30}$/.test(userId)) return null;
  const expires = Math.floor((now + ttlMs) / 1000).toString(36);
  return `${LINK_PREFIX}${userId}_${expires}_${linkSignature(userId, expires, secret)}`;
}

export function readAccountLinkCode(code: string, secret: string, now = Date.now()) {
  const m = /^l_([a-z0-9]{1,30})_([a-z0-9]{1,10})_([a-f0-9]{24})$/.exec(code);
  if (!m) return null;
  const [, userId, expires, sig] = m;
  const expected = Buffer.from(linkSignature(userId, expires, secret));
  if (!timingSafeEqual(expected, Buffer.from(sig))) return null;
  if (parseInt(expires, 36) * 1000 < now) return null;
  return userId;
}

// Where a Mini App link should land: "?startapp=o_<orderId>" opens an order,
// "p_<productId>" a product. Anything else opens the store's front page.
export function startTarget(startParam: string | null) {
  if (!startParam) return null;
  const m = /^(o|p)_([a-z0-9]{10,30})$/.exec(startParam);
  if (!m) return null;
  return { kind: m[1] === "o" ? ("order" as const) : ("product" as const), id: m[2] };
}

// Telegram counts as the password only: an account with two-step sign in
// still has to type its code. Inside Telegram Web's frame the code page can't
// keep its cookies, so those buyers are sent to the Telegram app instead.
export function telegramSignInStep(user: { twoFactorEnabledAt: Date | null }, embedded: boolean) {
  if (!user.twoFactorEnabledAt) return "session" as const;
  return embedded ? ("two-factor-embedded" as const) : ("two-factor" as const);
}
