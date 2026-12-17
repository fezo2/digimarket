import "server-only";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { siteOrigins } from "./sites";
import {
  accountLinkCode,
  isPlaceholderEmail,
  readAccountLinkCode,
  telegramDisplayName,
  telegramEmail,
  type TelegramUser,
} from "./telegram-webapp";

// The store inside Telegram (a Mini App). It is hosted by the main site bot
// (TELEGRAM_BOT_TOKEN, @DigiegyBot). initData from the buyer support bot is
// accepted too, so the same store can be put on either bot's menu button.

export const TELEGRAM_PROVIDER = "telegram";

// While the store is open inside Telegram the layout drops the footer and
// loads Telegram's script (back button, full height).
export { TG_MODE_COOKIE } from "./sites";

type Fetcher = typeof fetch;

export function miniAppTokens() {
  return [process.env.TELEGRAM_BOT_TOKEN, process.env.SUPPORT_BOT_TOKEN]
    .map((t) => t?.trim())
    .filter((t): t is string => !!t);
}

export function storeOrigin() {
  return (siteOrigins()?.store ?? process.env.APP_URL ?? "").replace(/\/$/, "");
}

// The page Telegram opens. A ?next= path lands the buyer on that page after
// signing in (order links in bot messages).
export function miniAppUrl(next?: string) {
  const base = storeOrigin();
  if (!base.startsWith("https://")) return null;
  return base + "/tg" + (next ? `?next=${encodeURIComponent(next)}` : "");
}

export function mainBotUsername() {
  return process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "") || null;
}

export class TelegramSignInError extends Error {
  constructor(public code: "suspended") {
    super(code);
  }
}

// The account behind a Telegram user: the one linked to them, or a new one
// made on the spot (no email, no password anybody knows).
export async function userForTelegram(tg: TelegramUser) {
  const subject = String(tg.id);
  const linked = await db.oAuthAccount.findUnique({
    where: { provider_subject: { provider: TELEGRAM_PROVIDER, subject } },
    include: { user: true },
  });
  let user = linked?.user ?? null;
  let created = false;
  if (!user) {
    const email = telegramEmail(tg.id);
    try {
      user = await db.$transaction(async (tx) => {
        const made = await tx.user.create({
          data: {
            email,
            name: telegramDisplayName(tg),
            passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
            // Nothing to confirm: Telegram vouched for them.
            emailVerifiedAt: new Date(),
          },
        });
        await tx.oAuthAccount.create({
          data: { provider: TELEGRAM_PROVIDER, subject, userId: made.id, email: tg.username },
        });
        return made;
      });
      created = true;
    } catch (e) {
      // Two first opens at once: the other request made the account.
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
      const again = await db.oAuthAccount.findUnique({
        where: { provider_subject: { provider: TELEGRAM_PROVIDER, subject } },
        include: { user: true },
      });
      if (!again) throw e;
      user = again.user;
    }
  } else if (tg.username && linked?.email !== tg.username) {
    await db.oAuthAccount
      .update({ where: { id: linked!.id }, data: { email: tg.username } })
      .catch(() => {});
  }
  if (user.suspendedAt) throw new TelegramSignInError("suspended");
  return { user, created };
}

export async function telegramLinkOf(userId: string) {
  return db.oAuthAccount.findFirst({
    where: { userId, provider: TELEGRAM_PROVIDER },
    select: { subject: true, email: true, createdAt: true },
  });
}

// Link shown on the account page: opening it in Telegram links that
// Telegram account to this site account.
export function accountLinkUrl(userId: string) {
  const bot = mainBotUsername();
  const secret = process.env.AUTH_SECRET;
  if (!bot || !secret || !process.env.TELEGRAM_BOT_TOKEN) return null;
  const code = accountLinkCode(userId, secret);
  return code ? `https://t.me/${bot}?start=${code}` : null;
}

export type LinkResult = "linked" | "already" | "taken" | "invalid";

// Runs when the bot gets /start l_<code> from Telegram user `telegramId`.
// A Telegram-only account (made by opening the store first) that never
// ordered is left behind; one with orders keeps its link, and the buyer is
// told to ask support.
export async function linkTelegramAccount(code: string, telegramId: number): Promise<LinkResult> {
  const secret = process.env.AUTH_SECRET;
  const userId = secret ? readAccountLinkCode(code, secret) : null;
  if (!userId) return "invalid";
  const subject = String(telegramId);
  return db.$transaction(async (tx) => {
    const target = await tx.user.findUnique({ where: { id: userId }, select: { id: true, suspendedAt: true } });
    if (!target || target.suspendedAt) return "invalid";
    const current = await tx.oAuthAccount.findUnique({
      where: { provider_subject: { provider: TELEGRAM_PROVIDER, subject } },
      include: { user: { select: { id: true, email: true, _count: { select: { orders: true } } } } },
    });
    if (current?.userId === userId) return "already";
    if (current) {
      const throwaway = isPlaceholderEmail(current.user.email) && current.user._count.orders === 0;
      if (!throwaway) return "taken";
      // The empty account stays behind with no way in; nothing points to it.
      await tx.oAuthAccount.delete({ where: { id: current.id } });
    }
    // One Telegram account per site account: a new link replaces the old.
    await tx.oAuthAccount.deleteMany({ where: { userId, provider: TELEGRAM_PROVIDER } });
    await tx.oAuthAccount.create({
      data: { provider: TELEGRAM_PROVIDER, subject, userId },
    });
    return "linked";
  });
}

export async function unlinkTelegram(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  // A Telegram-only account has no other way in.
  if (!user || isPlaceholderEmail(user.email)) return false;
  await db.oAuthAccount.deleteMany({ where: { userId, provider: TELEGRAM_PROVIDER } });
  return true;
}

// --- Main bot (TELEGRAM_BOT_TOKEN) ------------------------------------

async function mainBot(method: string, payload: Record<string, unknown>, fetcher: Fetcher = fetch) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return { ok: false as const, result: null, description: "TELEGRAM_BOT_TOKEN ناقص" };
  try {
    const res = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      result?: unknown;
      description?: string;
    };
    return { ok: res.ok && body.ok === true, result: body.result ?? null, description: body.description };
  } catch {
    return { ok: false as const, result: null, description: "تعذّر الاتصال بتيليجرام" };
  }
}

export function openStoreKeyboard(text: string, next?: string) {
  const url = miniAppUrl(next);
  return url ? { inline_keyboard: [[{ text, web_app: { url } }]] } : undefined;
}

export async function sendWithStoreButton(
  chatId: string | number,
  text: string,
  button: string,
  next?: string,
  fetcher?: Fetcher,
) {
  return mainBot(
    "sendMessage",
    {
      chat_id: chatId,
      text,
      link_preview_options: { is_disabled: true },
      reply_markup: openStoreKeyboard(button, next),
    },
    fetcher,
  );
}

// Puts "Store" on the bot's menu button (next to the message box) for every
// chat, and lists /start and /shop in the bot's command menu.
export async function connectMiniApp(fetcher?: Fetcher) {
  const url = miniAppUrl();
  if (!url) return { ok: false, error: "APP_URL لازم يبدأ بـ https://" };
  const menu = await mainBot(
    "setChatMenuButton",
    { menu_button: { type: "web_app", text: "المتجر", web_app: { url } } },
    fetcher,
  );
  if (!menu.ok) return { ok: false, error: menu.description ?? "تيليجرام رفض الطلب" };
  await mainBot(
    "setMyCommands",
    {
      commands: [
        { command: "start", description: "افتح متجر ديجي مصر" },
        { command: "shop", description: "المتجر" },
        { command: "orders", description: "طلباتي" },
      ],
    },
    fetcher,
  );
  return { ok: true };
}

export async function miniAppStatus(fetcher?: Fetcher) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return { configured: false as const };
  const [me, menu] = await Promise.all([
    mainBot("getMe", {}, fetcher),
    mainBot("getChatMenuButton", {}, fetcher),
  ]);
  const button = (menu.result ?? {}) as { type?: string; web_app?: { url?: string } };
  return {
    configured: true as const,
    tokenOk: me.ok,
    username: ((me.result ?? {}) as { username?: string }).username ?? mainBotUsername(),
    connected: button.type === "web_app" && button.web_app?.url === miniAppUrl(),
    url: miniAppUrl(),
  };
}

// Order updates for buyers who use the store from Telegram. Best effort.
export async function notifyBuyerTelegram(
  buyerId: string,
  text: string,
  orderId: string,
  fetcher?: Fetcher,
) {
  try {
    const link = await telegramLinkOf(buyerId);
    if (!link) return false;
    const res = await sendWithStoreButton(
      link.subject,
      text,
      "افتح الطلب",
      `/account/orders/${orderId}`,
      fetcher,
    );
    return res.ok;
  } catch {
    return false;
  }
}
