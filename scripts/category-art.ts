// Draws the artwork for every category in prisma/category-tree.ts into
// public/categories/<slug>.svg. Run after adding categories:
//   npx tsx scripts/category-art.ts
//
// Brand subcategories get the brand itself: its logo (from simple-icons,
// CC0) on its own colour, or its name when the brand has no public logo.
// Top-level categories get their emoji on one flat tint. No gradients or
// decorative shapes: the product is the picture, same as the product images.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORY_TREE } from "../prisma/category-tree";

// slug → [simple-icons slug or null, background, wordmark when no logo]
const BRANDS: Record<string, [string | null, string, string?]> = {
  "steam-games": ["steam", "#171a21"],
  "playstation-games": ["playstation", "#0070d1"],
  "xbox-games": [null, "#107c10", "Xbox"],
  "nintendo-games": [null, "#e60012", "Nintendo"],
  "epic-games": ["epicgames", "#2a2a2a"],
  "ea-app-games": ["ea", "#ff4747"],
  "ubisoft-games": ["ubisoft", "#0070ff"],
  "battle-net-games": ["battledotnet", "#148eff"],
  "steam-wallet": ["steam", "#171a21"],
  "psn-cards": ["playstation", "#0070d1"],
  "xbox-cards": [null, "#107c10", "Xbox"],
  "itunes-cards": ["appstore", "#0d96f6"],
  "google-play-cards": ["googleplay", "#01875f"],
  "nintendo-eshop": [null, "#e60012", "eShop"],
  "razer-gold": ["razer", "#111111"],
  "roblox-cards": ["roblox", "#111111"],
  "amazon-cards": [null, "#232f3e", "amazon"],
  "pubg-uc": ["pubg", "#1c1c1c"],
  "free-fire-diamonds": [null, "#ff6a00", "Free Fire"],
  "fortnite-vbucks": ["fortnite", "#1f2a5a"],
  "valorant-points": ["valorant", "#fa4454"],
  "cod-points": [null, "#111111", "COD Points"],
  "genshin-crystals": [null, "#3e5c8a", "Genshin"],
  "fc-points": [null, "#0b3b2e", "EA FC"],
  "steam-accounts": ["steam", "#171a21"],
  "playstation-accounts": ["playstation", "#0070d1"],
  "xbox-game-pass": [null, "#107c10", "Game Pass"],
  "ps-plus": ["playstation", "#f5a300"],
  "fortnite-accounts": ["fortnite", "#1f2a5a"],
  chatgpt: [null, "#10a37f", "ChatGPT"],
  gemini: ["googlegemini", "#1a1c2e"],
  "claude-ai": ["claude", "#d97757"],
  midjourney: [null, "#111111", "Midjourney"],
  perplexity: ["perplexity", "#1f1f1f"],
  copilot: ["githubcopilot", "#24292f"],
  windows: [null, "#0078d4", "Windows"],
  "microsoft-office": [null, "#d83b01", "Office"],
  adobe: [null, "#eb1000", "Adobe"],
  canva: [null, "#7d2ae8", "Canva"],
  capcut: [null, "#111111", "CapCut"],
  netflix: ["netflix", "#141414"],
  shahid: [null, "#00b0a0", "Shahid"],
  spotify: ["spotify", "#121212"],
  anghami: [null, "#7e2ee3", "Anghami"],
  "youtube-premium": ["youtube", "#ff0033"],
  "disney-plus": [null, "#0b1b4d", "Disney+"],
  "prime-video": [null, "#1399ff", "Prime Video"],
  "osn-plus": [null, "#111111", "OSN+"],
  "telegram-premium": ["telegram", "#26a5e4"],
  "telegram-stars": ["telegram", "#26a5e4"],
  "discord-nitro": ["discord", "#5865f2"],
  "tiktok-coins": ["tiktok", "#111111"],
  "snapchat-plus": ["snapchat", "#fffc00"],
  "x-premium": ["x", "#111111"],
  "android-apps": ["android", "#3ddc84"],
  "ios-apps": ["appstore", "#0d96f6"],
  coursera: ["coursera", "#0056d2"],
  udemy: ["udemy", "#a435f0"],
  "linkedin-learning": [null, "#0a66c2", "LinkedIn"],
  "language-learning": ["duolingo", "#58cc02"],
  nordvpn: ["nordvpn", "#4687ff"],
  expressvpn: ["expressvpn", "#da3940"],
  surfshark: ["surfshark", "#178a9e"],
  "proton-vpn": ["protonvpn", "#6d4aff"],
  "password-managers": ["bitwarden", "#175ddc"],
  "cloud-storage": ["googledrive", "#1a73e8"],
  "stock-assets": ["freepik", "#1273eb"],
  antivirus: ["avast", "#ff7800"],
};

// Flat tints for the top-level categories and generic subcategories.
const TINTS: Record<string, string> = {
  games: "#ede9fe",
  "gift-cards": "#fef3c7",
  "game-topup": "#fae8ff",
  "game-accounts": "#e0e7ff",
  ai: "#ede9fe",
  productivity: "#e0e7ff",
  design: "#fae8ff",
  streaming: "#f3e8ff",
  "social-media": "#f3e8ff",
  mobile: "#ede9fe",
  learning: "#fef9c3",
  vpn: "#e0e7ff",
};

function esc(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// White or near-black ink, whichever reads on the background.
function ink(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 170 ? "#111111" : "#ffffff";
}

function logoPath(slug: string) {
  const svg = readFileSync(join(__dirname, "..", "node_modules", "simple-icons", "icons", `${slug}.svg`), "utf8");
  return svg.match(/ d="([^"]+)"/)![1];
}

const frame = (body: string, bg: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300">
  <rect width="400" height="300" fill="${bg}"/>
  ${body}
</svg>
`;

function brandArt([logo, bg, word]: [string | null, string, string?]) {
  const fg = ink(bg);
  if (logo) {
    // simple-icons draw on a 24×24 grid; scale to 110px, centred.
    return frame(`<path transform="translate(145 95) scale(4.583)" fill="${fg}" d="${logoPath(logo)}"/>`, bg);
  }
  const size = word!.length > 9 ? 44 : 56;
  return frame(
    `<text x="200" y="${150 + size * 0.35}" font-size="${size}" font-weight="800" text-anchor="middle" fill="${fg}" font-family="Inter, Segoe UI, Arial, Helvetica, sans-serif" letter-spacing="-1">${esc(word!)}</text>`,
    bg,
  );
}

function emojiArt(icon: string, bg: string) {
  return frame(
    `<text x="200" y="185" font-size="110" text-anchor="middle" font-family="Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif">${icon}</text>`,
    bg,
  );
}

const out = join(__dirname, "..", "public", "categories");
let n = 0;
for (const c of CATEGORY_TREE) {
  const tint = TINTS[c.slug] ?? "#ede9fe";
  writeFileSync(join(out, `${c.slug}.svg`), emojiArt(c.icon, tint));
  n++;
  for (const s of c.children) {
    const brand = BRANDS[s.slug];
    writeFileSync(join(out, `${s.slug}.svg`), brand ? brandArt(brand) : emojiArt(s.icon, tint));
    n++;
  }
}
console.log(`wrote ${n} images to public/categories`);
