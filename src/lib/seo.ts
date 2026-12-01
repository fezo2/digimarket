import { SITE_NAME, SITE_NAME_EN } from "./config";

// Absolute store origin for canonical links, sitemaps and share cards.
export function storeOrigin() {
  try {
    return new URL(process.env.APP_URL || "http://localhost:3000").origin;
  } catch {
    return "http://localhost:3000";
  }
}

export const absolute = (path: string) => storeOrigin() + path;

// Image paths like /img/… made absolute for structured data and sitemaps.
export const absoluteUrl = (url: string) => (/^https?:\/\//.test(url) ? url : absolute(url));

// The English version of a store URL: the same page with ?lang=en.
export function englishPath(path: string) {
  return path + (path.includes("?") ? "&" : "?") + "lang=en";
}

// canonical + hreflang for a page served in Arabic (default) and English.
// Each language version is its own canonical, and both point at each other.
export function localized(path: string, lang: "ar" | "en") {
  const en = englishPath(path);
  return {
    canonical: lang === "en" ? en : path,
    languages: { "ar-EG": path, en, "x-default": path },
  };
}

export const BRAND = `${SITE_NAME} ${SITE_NAME_EN}`;

// Meta descriptions: one line, cut on a word near 155 characters.
export function describe(text: string, max = 155) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(" ") > 80 ? cut.lastIndexOf(" ") : max) + "…";
}

// JSON for a <script type="application/ld+json">, safe to inline in HTML.
export function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

// Subcategories that are one brand, for Product.brand in structured data.
const BRAND_BY_CATEGORY: Record<string, string> = {
  "steam-games": "Steam", "steam-wallet": "Steam", "steam-accounts": "Steam",
  "playstation-games": "PlayStation", "psn-cards": "PlayStation", "playstation-accounts": "PlayStation", "ps-plus": "PlayStation",
  "xbox-games": "Xbox", "xbox-cards": "Xbox", "xbox-game-pass": "Xbox",
  "nintendo-games": "Nintendo", "nintendo-eshop": "Nintendo", "epic-games": "Epic Games", "ea-app-games": "EA",
  "ubisoft-games": "Ubisoft", "battle-net-games": "Battle.net", "itunes-cards": "Apple", "google-play-cards": "Google Play",
  "razer-gold": "Razer Gold", "roblox-cards": "Roblox", "amazon-cards": "Amazon", "pubg-uc": "PUBG Mobile",
  "free-fire-diamonds": "Free Fire", "fortnite-vbucks": "Fortnite", "fortnite-accounts": "Fortnite", "valorant-points": "Valorant",
  "cod-points": "Call of Duty", "genshin-crystals": "Genshin Impact", "fc-points": "EA FC",
  chatgpt: "ChatGPT", gemini: "Gemini", "claude-ai": "Claude", midjourney: "Midjourney", perplexity: "Perplexity", copilot: "Copilot",
  windows: "Windows", "microsoft-office": "Microsoft Office", adobe: "Adobe", canva: "Canva", capcut: "CapCut",
  netflix: "Netflix", shahid: "Shahid", spotify: "Spotify", anghami: "Anghami", "youtube-premium": "YouTube",
  "disney-plus": "Disney+", "prime-video": "Prime Video", "osn-plus": "OSN+", "telegram-premium": "Telegram",
  "telegram-stars": "Telegram", "discord-nitro": "Discord", "tiktok-coins": "TikTok", "snapchat-plus": "Snapchat",
  "x-premium": "X", coursera: "Coursera", udemy: "Udemy", "linkedin-learning": "LinkedIn Learning",
  nordvpn: "NordVPN", expressvpn: "ExpressVPN", surfshark: "Surfshark", "proton-vpn": "Proton VPN",
};

// The product's brand, only when its category is a brand and the title
// names it too (a product filed in the wrong subcategory gets none).
export function productBrand(categorySlug: string, title: string) {
  const brand = BRAND_BY_CATEGORY[categorySlug];
  return brand && title.toLowerCase().includes(brand.toLowerCase()) ? brand : undefined;
}
