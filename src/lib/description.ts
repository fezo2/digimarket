// Product descriptions are often pasted from a supplier: English, full of
// emoji used as bullets ("✅ 12 Month", "⚠️ Do not…", "1️⃣ Login"). This turns
// such text into plain lines the page can style consistently.

export type DescriptionLine = { text: string; kind: "text" | "item" | "warning" };

// Pictographs, their variation selectors and joiners, and keycap marks.
const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}\u{20E3}]/gu;
const WARNING = /^\s*(?:⚠️?|❌|🚫|❗|‼️?|⛔|مهم\s*:)/u;
const KEYCAP = /(\d)\u{FE0F}?\u{20E3}/gu;

export function cleanLine(raw: string): DescriptionLine | null {
  const warning = WARNING.test(raw);
  const startsWithEmoji = /^\s*[\p{Extended_Pictographic}]/u.test(raw);
  let text = raw.replace(KEYCAP, "$1.").replace(EMOJI, "");
  // Bullet characters suppliers type by hand.
  const bullet = /^\s*[•‣▪◦*\-–]\s+/.test(text);
  text = text
    .replace(/^\s*[•‣▪◦*\-–]\s+/, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/^[\s:،,]+/, "")
    .trim();
  if (!text || /^[━─—_=.\s]+$/.test(text)) return null;
  return { text, kind: warning ? "warning" : startsWithEmoji || bullet ? "item" : "text" };
}

const hasArabic = (s: string) => /[؀-ۿ]/.test(s);

// Splits a description into what is shown first and the rest. When it opens
// with an Arabic summary (a paragraph, then a blank line) followed by mostly
// non-Arabic supplier text, the supplier text goes under "more details".
export function splitDescription(description: string) {
  const lines = (text: string) =>
    text
      .split(/\n+/)
      .map(cleanLine)
      .filter((l): l is DescriptionLine => l !== null);
  const [first, ...rest] = description.trim().split(/\n\s*\n/);
  const remainder = rest.join("\n");
  const arabicShare = remainder
    ? (remainder.match(/[؀-ۿ]/g)?.length ?? 0) / Math.max(1, remainder.replace(/[^\p{L}]/gu, "").length)
    : 1;
  if (first && hasArabic(first) && remainder.length > 200 && arabicShare < 0.3) {
    return { summary: lines(first), details: lines(remainder) };
  }
  return { summary: lines(description), details: [] as DescriptionLine[] };
}
