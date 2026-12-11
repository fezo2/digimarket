// Marketing agent, step 1: write one new buyer guide and the posts that
// promote it.
//
//   npx tsx scripts/marketing/write-guide.ts
//
// Appends the guide to src/content/guides-auto.json (it goes live on the
// next deploy) and writes .marketing-out/latest.json for promote.ts.
// Needs GEMINI_API_KEY or ANTHROPIC_API_KEY (see llm.ts).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATEGORY_TREE } from "../../prisma/category-tree";
import { GUIDES } from "../../src/content/guides";
import { askJson } from "./llm";
import { guideProblems, type AutoGuide } from "./guide-schema";

const ROOT = join(import.meta.dirname, "..", "..");
const AUTO_FILE = join(ROOT, "src/content/guides-auto.json");
const OUT_DIR = join(ROOT, ".marketing-out");

export type Promotion = {
  slug: string;
  title: string;
  facebook: string;
  telegram: string;
  reddit: { subreddits: string[]; title: string; body: string };
};

const SYSTEM = `You are the content marketer of ديجي مصر (Digiegy, digiegy.com), an Egyptian marketplace for digital products: AI subscriptions (ChatGPT, Claude, Gemini, Midjourney...), streaming (Netflix, Shahid, Spotify...), game top-ups and gift cards, software keys (Windows, Office), design tools, VPNs and courses.
Facts you may use: buyers pay in Egyptian pounds by mobile wallet (Vodafone Cash, etc.) or InstaPay, without a Visa or international card; most products are delivered automatically after payment; every seller is identity-verified and their money is held during the warranty, so a buyer whose product does not work can open a dispute and get a refund. Anyone can also sell on Digiegy after verification.
Rules:
- Write the Arabic in natural Egyptian Arabic (عامية مصرية مهذبة) like the example, and the English as a faithful plain translation.
- Answer one real question Egyptian buyers type into Google or ask ChatGPT. Be genuinely useful: explain the problem, the options, what to check before buying, common mistakes.
- Never state any price or number of pounds/dollars: prices change; the page lists live products under the guide.
- Never invent facts about Digiegy beyond the facts above, never promise discounts, never claim to be official resellers of any brand, never criticise competitors by name.
- No HTML, no markdown, plain sentences only.
- Reply with one JSON object only.`;

function pickFocus() {
  // Rotate through the top-level categories so topics stay varied.
  const week = Math.floor(Date.now() / (7 * 24 * 3600 * 1000));
  const runs = Number(process.env.GITHUB_RUN_NUMBER || 0);
  const tops = CATEGORY_TREE;
  return tops[(week + runs) % tops.length];
}

function prompt(feedback: string[]) {
  const focus = pickFocus();
  const categories = CATEGORY_TREE.flatMap((c) => [
    `${c.slug} (${c.nameEn})`,
    ...c.children.map((s) => `${s.slug} (${s.nameEn})`),
  ]).join(", ");
  const existing = GUIDES.map((g) => `- ${g.slug}: ${g.title.ar}`).join("\n");
  const example = GUIDES[0];
  return `Write ONE new buyer guide for digiegy.com/guides. This time focus on the "${focus.nameEn}" area (${focus.children
    .map((c) => c.nameEn)
    .join(", ")}), unless every good question there is already covered.

Guides that already exist (do not repeat their question; a narrower or different question is fine):
${existing}

Category slugs you may list in "categories" (1 to 4, the products shown under the guide):
${categories}

Example of an existing guide (same shape and tone; yours must be longer and more detailed: 3 to 5 sections, 3 to 5 FAQs):
${JSON.stringify({ slug: example.slug, title: example.title, description: example.description, categories: example.categories, sections: example.sections, faqs: example.faqs })}

Return exactly this JSON shape:
{
  "guide": { "slug": "kebab-case-english-ending-in-egypt", "title": {"ar": "...", "en": "..."}, "description": {"ar": "...", "en": "..."}, "categories": ["..."], "sections": [{"heading": {"ar": "...", "en": "..."}, "paragraphs": [{"ar": "...", "en": "..."}]}], "faqs": [{"q": {"ar": "...", "en": "..."}, "a": {"ar": "...", "en": "..."}}] },
  "facebook": "Egyptian Arabic Facebook post, 3-6 short lines, a hook question first, 1-3 emojis, 2-4 Arabic hashtags at the end, no link (it is added automatically)",
  "telegram": "Egyptian Arabic Telegram channel post, 2-4 lines, no link (it is added automatically)",
  "reddit": { "subreddits": ["Egypt"], "title": "a question-style title", "body": "a genuinely helpful answer in Egyptian Arabic or English that solves the problem first and mentions the site once at the end as one option, never salesy" }
}
Title and description must contain the words people search for (brand name + مصر, and e.g. فودافون كاش / من غير فيزا when relevant).${
    feedback.length ? `\n\nYour previous answer was rejected for: ${feedback.join("; ")}. Fix these.` : ""
  }`;
}

async function main() {
  const taken = new Set(GUIDES.map((g) => g.slug));
  const today = new Date().toISOString().slice(0, 10);
  let feedback: string[] = [];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const answer = (await askJson(SYSTEM, prompt(feedback))) as {
      guide?: Record<string, unknown>;
      facebook?: string;
      telegram?: string;
      reddit?: Promotion["reddit"];
    };
    const guide = { ...answer.guide, published: today };
    feedback = guideProblems(guide, taken);
    if (!answer.facebook || !answer.telegram || !answer.reddit?.title || !answer.reddit?.body)
      feedback.push("facebook, telegram and reddit posts are required");
    if (feedback.length) {
      console.warn(`Attempt ${attempt} rejected:\n  ${feedback.join("\n  ")}`);
      continue;
    }
    const g = guide as AutoGuide;
    const auto = JSON.parse(readFileSync(AUTO_FILE, "utf8")) as AutoGuide[];
    auto.push(g);
    writeFileSync(AUTO_FILE, JSON.stringify(auto, null, 2) + "\n");
    const promotion: Promotion = {
      slug: g.slug,
      title: g.title.ar,
      facebook: answer.facebook!,
      telegram: answer.telegram!,
      reddit: answer.reddit!,
    };
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, "latest.json"), JSON.stringify(promotion, null, 2));
    console.log(`New guide: /guides/${g.slug} — ${g.title.ar}`);
    return;
  }
  throw new Error("The model failed 3 times; nothing was written.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
