// Pure helpers for the buyer support bot, kept free of the database so the
// tests can run them.

const MAX_ORDER = 2147483647;

function orderNumber(raw: string | undefined) {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 && n <= MAX_ORDER ? n : null;
}

// "/start" or "/start order_1234" (the deep link from the order page).
export function parseStart(text: string): { start: boolean; order: number | null } {
  const m = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(text.trim());
  if (!m) return { start: false, order: null };
  return { start: true, order: orderNumber(/^order_(\d{1,10})$/.exec(m[1] ?? "")?.[1]) };
}

// An order number the buyer typed: "#1234", "طلب 1234", "order 1234".
export function findOrderNumber(text: string): number | null {
  const m = /(?:#|طلب\s*(?:رقم\s*)?#?|order\s*#?)\s*(\d{1,10})/i.exec(text);
  return orderNumber(m?.[1]);
}

// Every message forwarded to the admin starts with this tag; replying to it
// tells the bot which buyer gets the answer. The first tag wins, so a buyer
// who types a fake tag in their own text can't redirect the reply.
export function chatTag(chatId: string | number) {
  return `[chat:${chatId}]`;
}
export function parseChatTag(text: string | undefined | null): string | null {
  const m = /\[chat:(-?\d{1,20})\]/.exec(text ?? "");
  return m ? m[1] : null;
}

export type TgUser = { id: number; first_name?: string; last_name?: string; username?: string };

export function displayName(u: TgUser) {
  const name = [u.first_name, u.last_name].filter(Boolean).join(" ").trim();
  return (name || "بدون اسم").slice(0, 80);
}

export function senderLine(u: TgUser) {
  return `${displayName(u)}${u.username ? ` (@${u.username})` : ""} ${chatTag(u.id)}`;
}

// Long buyer messages are cut so the header always fits in one Telegram
// message (4096 characters).
export function clip(text: string, max = 3500) {
  return text.length > max ? text.slice(0, max) + "…" : text;
}

// Only the ack is rate-limited: one "we got it" per hour per buyer.
export const ACK_EVERY_MS = 60 * 60 * 1000;
export function shouldAck(ackedAt: Date | null | undefined, now = new Date()) {
  return !ackedAt || now.getTime() - ackedAt.getTime() >= ACK_EVERY_MS;
}
