// Pure helpers for the buyer support link (no database), so tests can run them.

const TG_NAME = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;

// Accepts "@MyBot", "MyBot", "t.me/MyBot", "https://t.me/MyBot" or any other
// https link (e.g. a WhatsApp or web chat). Returns a clean https URL, or null
// when the input is empty or not usable.
export function normalizeSupportUrl(raw: string | null | undefined): string | null {
  const input = (raw ?? "").trim();
  if (!input) return null;
  const name = input.replace(/^@/, "");
  if (TG_NAME.test(name)) return `https://t.me/${name}`;
  const withScheme = /^https?:\/\//i.test(input) ? input : `https://${input}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.protocol = "https:";
  if (url.username || url.password) return null;
  if (url.hostname === "telegram.me") url.hostname = "t.me";
  return url.toString().replace(/\/$/, "");
}

// A Telegram bot link that opens the chat with the order number already
// passed to the bot (/start order_1234). Other links come back unchanged.
export function supportUrlForOrder(base: string, orderNumber: number | string): string {
  const url = new URL(base);
  const bot = url.hostname === "t.me" && /^\/[A-Za-z][A-Za-z0-9_]{3,31}bot$/i.test(url.pathname);
  if (!bot) return base;
  url.searchParams.set("start", `order_${String(orderNumber).replace(/[^A-Za-z0-9_-]/g, "")}`);
  return url.toString();
}

// Telegram links show the handle (@MyBot); other links show the host.
export function supportHandle(url: string): string {
  const u = new URL(url);
  if (u.hostname === "t.me") return `@${u.pathname.split("/")[1] ?? ""}`;
  return u.hostname.replace(/^www\./, "");
}
