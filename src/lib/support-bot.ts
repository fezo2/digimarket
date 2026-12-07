import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { formatEGP } from "./money";
import { secretMatches } from "./security";
import { siteHref, siteOrigins } from "./sites";
import { orderStatusLabels } from "./order-snapshot";
import { SITE_SETTINGS_ID } from "./support-link";
import {
  clip,
  findOrderNumber,
  parseChatTag,
  parseStart,
  senderLine,
  shouldAck,
  displayName,
  type TgUser,
} from "./support-bot-rules";

// The buyer support bot (@digiegysupportbot by default). Buyers write to it;
// every message is passed to the owner's Telegram (SUPPORT_ADMIN_CHAT_ID, else
// ADMIN_TELEGRAM_CHAT_ID) with the order it is about, and the owner answers
// by replying to that message in Telegram. Needs SUPPORT_BOT_TOKEN; the
// webhook is set from /admin/buyer-support.

type Fetcher = typeof fetch;

export function supportBotToken() {
  return process.env.SUPPORT_BOT_TOKEN?.trim() || null;
}

// Where buyer messages go: SUPPORT_ADMIN_CHAT_ID, else the chat saved from
// the admin link, else ADMIN_TELEGRAM_CHAT_ID.
export async function supportAdminChat() {
  const env = process.env.SUPPORT_ADMIN_CHAT_ID?.trim();
  if (env) return env;
  const row = await db.siteSettings
    .findUnique({ where: { id: SITE_SETTINGS_ID }, select: { supportAdminChat: true } })
    .catch(() => null);
  return row?.supportAdminChat || process.env.ADMIN_TELEGRAM_CHAT_ID?.trim() || null;
}

// The owner opens t.me/<bot>?start=admin_<code> once; the bot then saves
// their chat as the admin chat. The code only shows on the admin page.
export function adminLinkCode() {
  const token = supportBotToken();
  if (!token || !process.env.AUTH_SECRET) return null;
  return createHmac("sha256", process.env.AUTH_SECRET)
    .update("support-admin-link:" + token)
    .digest("hex")
    .slice(0, 32);
}

// Telegram echoes this in X-Telegram-Bot-Api-Secret-Token. Derived from the
// token and AUTH_SECRET so there is no extra env var to set.
export function supportWebhookSecret() {
  const token = supportBotToken();
  if (!token || !process.env.AUTH_SECRET) return null;
  return createHmac("sha256", process.env.AUTH_SECRET).update("support-bot:" + token).digest("hex");
}

export function supportWebhookUrl() {
  const base = (siteOrigins()?.store ?? process.env.APP_URL ?? "").replace(/\/$/, "");
  return base ? base + "/api/telegram/support" : null;
}

async function tg(method: string, payload: Record<string, unknown>, fetcher: Fetcher = fetch) {
  const token = supportBotToken();
  if (!token) return { ok: false as const, blocked: false, result: null };
  try {
    const response = await fetcher(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => ({ ok: false }));
    return {
      ok: response.ok && data.ok === true,
      blocked: response.status === 403 || data.error_code === 403,
      result: data.result ?? null,
      description: typeof data.description === "string" ? data.description : undefined,
    };
  } catch {
    return { ok: false as const, blocked: false, result: null };
  }
}

function send(chatId: string | number, text: string, fetcher?: Fetcher, extra: Record<string, unknown> = {}) {
  return tg(
    "sendMessage",
    { chat_id: chatId, text, link_preview_options: { is_disabled: true }, ...extra },
    fetcher,
  );
}

const userSchema = z.object({
  id: z.number().int(),
  is_bot: z.boolean().optional(),
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  username: z.string().optional(),
});
const messageSchema = z
  .object({
    message_id: z.number().int(),
    chat: z.object({ id: z.number().int(), type: z.string() }),
    from: userSchema.optional(),
    text: z.string().optional(),
    caption: z.string().optional(),
    reply_to_message: z
      .object({ text: z.string().optional(), caption: z.string().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();
const updateSchema = z.object({ message: messageSchema.optional() }).passthrough();
type TgMessage = z.infer<typeof messageSchema>;

async function orderBrief(number: number) {
  return db.order.findUnique({
    where: { number },
    select: {
      id: true,
      number: true,
      status: true,
      total: true,
      paymentProvider: true,
      createdAt: true,
      buyer: { select: { email: true } },
      manualPayment: { select: { status: true, method: true, reference: true } },
      items: { select: { title: true, quantity: true }, take: 5 },
    },
  });
}
type Brief = NonNullable<Awaited<ReturnType<typeof orderBrief>>>;

const MANUAL_LABEL = { SUBMITTED: "مستني تأكيدك", CONFIRMED: "اتأكد", REJECTED: "اترفض" } as const;

function adminOrderLines(o: Brief) {
  const lines = [
    `طلب #${o.number} · ${orderStatusLabels[o.status]} · ${formatEGP(o.total)}`,
    o.items.map((i) => `- ${i.title}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`).join("\n"),
    `المشتري: ${o.buyer.email}`,
  ];
  if (o.paymentProvider === "manual") {
    const mp = o.manualPayment;
    lines.push(
      mp
        ? `تحويل يدوي (${mp.method === "INSTAPAY" ? "إنستاباي" : "محفظة"}): ${MANUAL_LABEL[mp.status]} · مرجع ${mp.reference}`
        : "تحويل يدوي: المشتري لسه مابعتش بيانات التحويل",
    );
    if (mp?.status === "SUBMITTED") lines.push(`أكّده من هنا: ${siteHref("admin", "/admin/payments")}`);
  } else if (o.paymentProvider) {
    lines.push(`الدفع: ${o.paymentProvider}`);
  }
  lines.push(siteHref("admin", `/admin/orders/${o.id}`));
  return lines.filter(Boolean).join("\n");
}

// What the buyer is told about their order. Only the status: no amounts,
// emails or codes, since anyone can type any order number.
function buyerOrderText(o: Brief | null, number: number) {
  if (!o) return `مش لاقيين طلب رقم #${number}. اتأكد من الرقم من صفحة "مشترياتي" وابعته تاني.`;
  if (o.manualPayment?.status === "SUBMITTED")
    return `طلب #${number}: التحويل بتاعك وصلنا وبنراجعه دلوقتي. أول ما يتأكد هنبعتلك هنا، والمنتج هيظهر في صفحة الطلب.\nلو عندك أي حاجة تانية اكتبها هنا.`;
  if (o.status === "PAID")
    return `طلب #${number} مدفوع ✅ والمنتج موجود في صفحة الطلب على الموقع. لو فيه مشكلة في المنتج اكتبها هنا بالتفصيل.`;
  if (o.status === "PENDING_PAYMENT")
    return `طلب #${number} لسه مستني الدفع. لو حوّلت بإنستاباي أو بالمحفظة، ابعت بيانات التحويل وصورة الإيصال من صفحة الطلب، أو ابعت صورة الإيصال هنا.`;
  return `طلب #${number}: ${orderStatusLabels[o.status]}. اكتب مشكلتك هنا وهنرد عليك.`;
}

const WELCOME =
  "أهلاً بيك في دعم ديجي مصر 👋\nاكتب رقم الطلب (زي #1234) ومشكلتك، ولو حوّلت يدوي ابعت صورة الإيصال. هنرد عليك هنا في أسرع وقت.";
const ACK = "وصلتنا رسالتك ✅ هنرد عليك هنا في أسرع وقت.";

async function forwardToAdmin(admin: string, msg: TgMessage, header: string, fetcher?: Fetcher) {
  const body = msg.text ?? msg.caption ?? "";
  if (msg.text !== undefined)
    return send(admin, clip(`${header}\n\n${body}`), fetcher);
  // Photos, files, voice notes: copy them with the header as the caption.
  const copied = await tg(
    "copyMessage",
    { chat_id: admin, from_chat_id: msg.chat.id, message_id: msg.message_id, caption: clip(`${header}${body ? `\n\n${body}` : ""}`, 1000) },
    fetcher,
  );
  if (copied.ok) return copied;
  // Stickers and other media that take no caption: header first, then copy.
  await send(admin, header, fetcher);
  return tg("copyMessage", { chat_id: admin, from_chat_id: msg.chat.id, message_id: msg.message_id }, fetcher);
}

async function fromBuyer(msg: TgMessage, admin: string, fetcher?: Fetcher) {
  const from = msg.from as TgUser;
  const chatId = String(msg.chat.id);
  const text = msg.text ?? msg.caption ?? "";
  const start = msg.text ? parseStart(msg.text) : { start: false, order: null };
  const typed = start.start ? start.order : findOrderNumber(text);
  const chat = await db.supportChat.upsert({
    where: { chatId },
    create: { chatId, name: displayName(from), username: from.username ?? null, orderNumber: typed },
    update: { name: displayName(from), username: from.username ?? null, ...(typed ? { orderNumber: typed } : {}) },
  });
  const order = typed ? await orderBrief(typed) : null;

  if (start.start) {
    await send(chatId, typed ? buyerOrderText(order, typed) : WELCOME, fetcher);
    if (!typed) return;
    const head = order?.manualPayment?.status === "SUBMITTED" ? "💳 زبون بيسأل عن تحويل يدوي" : "🆘 زبون فتح الدعم";
    await send(
      admin,
      clip(`${head}\n${senderLine(from)}\n\n${order ? adminOrderLines(order) : `طلب #${typed} مش موجود`}\n\nاعمل Reply على الرسالة دي عشان ترد عليه.`),
      fetcher,
    );
    return;
  }

  const about = chat.orderNumber ? (order ?? (await orderBrief(chat.orderNumber))) : null;
  const header = [
    "✉️ رسالة دعم",
    senderLine(from),
    about ? adminOrderLines(about) : chat.orderNumber ? `طلب #${chat.orderNumber} مش موجود` : "",
  ]
    .filter(Boolean)
    .join("\n");
  await forwardToAdmin(admin, msg, header, fetcher);
  if (typed) await send(chatId, buyerOrderText(order, typed), fetcher);
  else if (shouldAck(chat.ackedAt)) {
    await send(chatId, ACK, fetcher);
    await db.supportChat.update({ where: { chatId }, data: { ackedAt: new Date() } });
  }
}

async function fromAdmin(msg: TgMessage, admin: string, fetcher?: Fetcher) {
  const reply = msg.reply_to_message;
  const target = parseChatTag(reply?.text ?? reply?.caption);
  if (!target) {
    if (msg.text?.startsWith("/start")) {
      await send(admin, "البوت شغال ✅ رسايل الزباين هتوصلك هنا. عشان ترد على زبون اعمل Reply على رسالته.", fetcher);
      return;
    }
    await send(admin, "عشان ترد على زبون اعمل Reply على رسالته (الرسالة اللي فيها [chat:...]).", fetcher);
    return;
  }
  const sent =
    msg.text !== undefined
      ? await send(target, msg.text, fetcher)
      : await tg("copyMessage", { chat_id: target, from_chat_id: msg.chat.id, message_id: msg.message_id }, fetcher);
  if (!sent.ok)
    await send(
      admin,
      sent.blocked ? "⚠️ الرسالة ماوصلتش: الزبون قافل البوت." : "⚠️ الرسالة ماوصلتش، جرّب تاني.",
      fetcher,
      { reply_parameters: { message_id: msg.message_id } },
    );
  else
    await tg(
      "setMessageReaction",
      { chat_id: admin, message_id: msg.message_id, reaction: [{ type: "emoji", emoji: "👍" }] },
      fetcher,
    );
}

// Returns the HTTP status for Telegram. Errors after the secret check still
// answer 200 so Telegram doesn't retry the same update forever.
export async function supportBotWebhook(secret: string | null, body: unknown, fetcher?: Fetcher) {
  const expected = supportWebhookSecret();
  if (!expected || !secretMatches(secret, expected)) return 401;
  const parsed = updateSchema.safeParse(body);
  const msg = parsed.success ? parsed.data.message : undefined;
  if (!msg || msg.chat.type !== "private" || !msg.from || msg.from.is_bot) return 200;
  const code = adminLinkCode();
  if (code && msg.text && secretMatches(msg.text.trim(), `/start admin_${code}`)) {
    const chatId = String(msg.chat.id);
    await db.siteSettings.upsert({
      where: { id: SITE_SETTINGS_ID },
      create: { id: SITE_SETTINGS_ID, supportAdminChat: chatId },
      update: { supportAdminChat: chatId },
    });
    await send(chatId, "تمام ✅ حسابك اتسجّل. رسايل الزباين وتنبيهات التحويلات اليدوية هتوصلك هنا. عشان ترد على زبون اعمل Reply على رسالته.", fetcher);
    return 200;
  }
  const admin = await supportAdminChat();
  if (!admin) {
    if (!msg.text?.startsWith("/start")) await send(msg.chat.id, "وصلتنا رسالتك ✅ هنرد عليك هنا في أسرع وقت.", fetcher);
    else await send(msg.chat.id, "أهلاً بيك في دعم ديجي مصر 👋 اكتب رقم الطلب ومشكلتك وهنرد عليك هنا.", fetcher);
    return 200;
  }
  if (String(msg.chat.id) === admin) await fromAdmin(msg, admin, fetcher);
  else await fromBuyer(msg, admin, fetcher);
  return 200;
}

// Tell buyers who asked the bot about this order what happened to their
// manual transfer. Best effort, never throws.
export async function notifySupportChats(
  orderId: string,
  event: "confirmed" | "rejected",
  fetcher?: Fetcher,
) {
  if (!supportBotToken()) return 0;
  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      select: { id: true, number: true, manualPayment: { select: { reviewNote: true } } },
    });
    if (!order) return 0;
    const chats = await db.supportChat.findMany({ where: { orderNumber: order.number }, take: 5 });
    const link = siteHref("store", `/account/orders/${order.id}`);
    const text =
      event === "confirmed"
        ? `✅ الدفع بتاع طلب #${order.number} اتأكد. المنتج موجود في صفحة الطلب:\n${link}`
        : `❌ التحويل بتاع طلب #${order.number} اترفض${order.manualPayment?.reviewNote ? `: ${order.manualPayment.reviewNote}` : "."}\nلو شايف إن فيه غلط ابعتلنا صورة الإيصال هنا.`;
    let sent = 0;
    for (const c of chats) if ((await send(c.chatId, text, fetcher)).ok) sent++;
    return sent;
  } catch {
    return 0;
  }
}

export async function supportBotStatus(fetcher?: Fetcher) {
  if (!supportBotToken()) return { configured: false as const };
  const [me, hook] = await Promise.all([tg("getMe", {}, fetcher), tg("getWebhookInfo", {}, fetcher)]);
  const info = (hook.result ?? {}) as { url?: string; last_error_message?: string; pending_update_count?: number };
  const bot = (me.result ?? {}) as { username?: string };
  return {
    configured: true as const,
    tokenOk: me.ok,
    username: bot.username ?? null,
    connected: !!info.url && info.url === supportWebhookUrl(),
    webhookUrl: info.url || null,
    lastError: info.last_error_message ?? null,
    pending: info.pending_update_count ?? 0,
    admin: await supportAdminChat(),
    adminLink: bot.username && adminLinkCode() ? `https://t.me/${bot.username}?start=admin_${adminLinkCode()}` : null,
  };
}

export async function connectSupportBot(fetcher?: Fetcher) {
  const url = supportWebhookUrl();
  const secret = supportWebhookSecret();
  if (!url || !secret) return { ok: false, error: "APP_URL أو AUTH_SECRET أو SUPPORT_BOT_TOKEN ناقص" };
  const res = await tg(
    "setWebhook",
    { url, secret_token: secret, allowed_updates: ["message"], drop_pending_updates: false },
    fetcher,
  );
  return res.ok ? { ok: true } : { ok: false, error: res.description ?? "تيليجرام رفض الطلب" };
}

// Owner alerts through the support bot, for when the main site bot has no
// ADMIN_TELEGRAM_CHAT_ID. Never throws.
export async function supportBotAlert(text: string, fetcher?: Fetcher) {
  if (!supportBotToken()) return false;
  const admin = await supportAdminChat().catch(() => null);
  if (!admin) return false;
  return (await send(admin, text, fetcher)).ok;
}
