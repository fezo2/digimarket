// Visits that come from AI assistants (ChatGPT, Perplexity, Gemini, Copilot,
// Claude), found by referrer or by the utm_source tag ChatGPT adds to links.
// The store remembers the last one for 30 days and stamps it on new orders,
// so the admin can see which sales AI answers brought in (OpenAEO "Measure").

export const AI_COOKIE = "dm_ai";
export const AI_COOKIE_DAYS = 30;

export const AI_SOURCES = ["chatgpt", "perplexity", "gemini", "copilot", "claude"] as const;
export type AiSource = (typeof AI_SOURCES)[number];

export const AI_SOURCE_LABELS: Record<AiSource, string> = {
  chatgpt: "ChatGPT",
  perplexity: "Perplexity",
  gemini: "Gemini",
  copilot: "Copilot",
  claude: "Claude",
};

const HOSTS: [RegExp, AiSource][] = [
  [/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, "chatgpt"],
  [/(^|\.)perplexity\.ai$/, "perplexity"],
  [/^gemini\.google\.com$/, "gemini"],
  [/^(copilot\.microsoft\.com|copilot\.cloud\.microsoft)$/, "copilot"],
  [/(^|\.)claude\.ai$/, "claude"],
];

function fromHost(host: string): AiSource | null {
  const h = host.toLowerCase().replace(/\.$/, "");
  for (const [re, source] of HOSTS) if (re.test(h)) return source;
  return null;
}

// utm_source values AI engines put on their links: "chatgpt.com" and
// "openai" from ChatGPT, otherwise the engine's own host or name.
function fromUtm(value: string): AiSource | null {
  const v = value.trim().toLowerCase();
  if (v === "openai" || v === "chatgpt") return "chatgpt";
  if ((AI_SOURCES as readonly string[]).includes(v)) return v as AiSource;
  return fromHost(v);
}

export function aiSourceOf(referer: string | null, utmSource: string | null): AiSource | null {
  if (utmSource) {
    const s = fromUtm(utmSource);
    if (s) return s;
  }
  if (!referer) return null;
  try {
    return fromHost(new URL(referer).hostname);
  } catch {
    return null;
  }
}

// The cookie is client-held: only a known value is ever saved on an order.
export function normalizeAiSource(value: string | undefined | null): AiSource | undefined {
  return value && (AI_SOURCES as readonly string[]).includes(value) ? (value as AiSource) : undefined;
}
