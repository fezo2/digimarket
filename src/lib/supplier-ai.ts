import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "./db";
import { fallbackColor, safeColor } from "./supplier-image";

// Arabic store copy and picture text for a new supplier product, written by
// Claude in the style of the hand-written cloudcart listings. Without a key a
// plain version is built from the supplier's English name. With a key, a
// failed call returns null so the product waits for the next run instead of
// going live with an English name.

export type ListingCopy = {
  title: string;
  summary: string[];
  brand: string;
  subtitle: string;
  color: string;
  warrantyDays: number;
  byAi: boolean;
};

export async function aiKey() {
  const saved = await db.supplierSettings.findUnique({
    where: { id: "prodseller" },
    select: { aiKey: true },
  });
  return saved?.aiKey || process.env.ANTHROPIC_API_KEY || "";
}

const copySchema = z.object({
  title: z.string().min(5).max(160),
  summary: z.array(z.string().min(5).max(300)).min(1).max(3),
  brand: z.string().min(1).max(28),
  subtitle: z.string().max(40),
  color: z.string(),
  warrantyDays: z.number().int().min(0).max(365),
});

const jsonSchema = {
  type: "object",
  properties: {
    title: { type: "string", description: "Arabic product name" },
    summary: {
      type: "array",
      items: { type: "string" },
      description: "1 to 3 short Arabic lines",
    },
    brand: { type: "string", description: "Brand in Latin letters, e.g. Claude API" },
    subtitle: { type: "string", description: "Short English plan/duration, e.g. 100M Tokens · 3 Days" },
    color: { type: "string", description: "Brand colour as #rrggbb" },
    warrantyDays: { type: "integer", description: "Warranty days stated by the supplier, 0 if none" },
  },
  required: ["title", "summary", "brand", "subtitle", "color", "warrantyDays"],
  additionalProperties: false,
} as const;

const SYSTEM = `You write product listings for Digiegy (ديجي مصر), an Egyptian digital-products store, for the store "CloudCart".
Given a supplier product (English name and description), return:
- title: Egyptian Arabic product name, up to about 70 characters. Keep the brand in Latin letters and add its common Arabic spelling when people search for it (e.g. "حساب يوتيوب بريميوم YouTube Premium لمدة شهر"). Say what the buyer gets (account, code, key, credit) and the duration or amount.
- summary: 1 to 3 short Egyptian Arabic sentences: what the buyer gets, where it works, and any important condition or warning from the supplier (e.g. don't change the email, needs activation within a time, region limits). Only facts in the supplier text. No marketing hype, no emoji, no prices, and never mention card brands or payment methods of the store.
- brand: the product brand in Latin letters, short (e.g. "Claude API", "CapCut Pro", "NordVPN").
- subtitle: a short English line for the product picture with plan, amount or duration, using " · " between parts (e.g. "Premium · 1 Month", "100M Tokens · 3 Days").
- color: the brand's main colour as #rrggbb (e.g. Claude #d97757, Spotify #1db954, YouTube #ff0033, Notion #191919).
- warrantyDays: warranty days the supplier states (full period of a "full warranty" subscription counts as its duration in days), 0 if none is stated.

Examples of the house style:
title: API Claude كلود رصيد 100 مليون توكن لمدة 3 أيام
summary: ["كود API لموديلات Claude فيه 100 مليون توكن، صالح 3 أيام من وقت التفعيل.", "بيشتغل مع Claude Code و Cursor و VS Code وأي أداة بتقبل API.", "استرداد كامل لو الـ API مش أصلي. المدة بتبدأ من التفعيل."]
title: حساب يوتيوب بريميوم YouTube Premium لمدة شهر
summary: ["حساب Gmail خاص بيك عليه YouTube Premium لمدة شهر، مع ضمان كامل.", "غيّر الباسورد وضيف رقمك للاسترجاع، ومتغيّرش طريقة الدفع."]
title: اشتراك Replit Core لمدة شهر (Claude و GPT)
summary: ["حساب Replit Core لمدة شهر، بيدّيك موديلات Claude و GPT جوه Replit. سعره الأصلي 20 دولار.", "ضمان 3 أيام."]
title: حساب فيجما برو Figma Pro تعليمي لمدة سنتين
summary: ["حساب Figma Pro تعليمي لمدة سنتين، فيه 3000 كريدت ذكاء اصطناعي كل شهر وميزة Make.", "متغيّرش إيميل Figma أبداً."]`;

// "CapCut Pro 1 Month (FW)" -> brand "CapCut Pro", subtitle "1 Month (FW)".
export function plainCopy(name: string): ListingCopy {
  const clean = name.replace(/\s+/g, " ").trim() || "Digital product";
  const cut = clean.search(/\s(\d|\$|\(|-|\|)/);
  const brand = (cut > 0 ? clean.slice(0, cut) : clean).slice(0, 28);
  const subtitle = (cut > 0 ? clean.slice(cut).replace(/^[\s|-]+/, "") : "").slice(0, 40);
  return {
    title: clean.slice(0, 160),
    summary: [],
    brand,
    subtitle,
    color: fallbackColor(brand),
    warrantyDays: 0,
    byAi: false,
  };
}

export async function writeListingCopy(product: {
  name: string;
  description: string;
}): Promise<ListingCopy | null> {
  const key = await aiKey();
  if (!key) return plainCopy(product.name);
  try {
    const client = new Anthropic({ apiKey: key, timeout: 20_000, maxRetries: 0 });
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: jsonSchema },
      },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Supplier product name: ${product.name}\n\nSupplier description:\n${product.description.slice(0, 6000) || "(none)"}`,
        },
      ],
    });
    if (response.stop_reason !== "end_turn") throw new Error(String(response.stop_reason));
    const text = response.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("");
    const v = copySchema.parse(JSON.parse(text));
    return {
      title: v.title.trim(),
      summary: v.summary.map((s) => s.trim()).filter(Boolean),
      brand: v.brand.trim(),
      subtitle: v.subtitle.trim(),
      color: safeColor(v.color) ?? fallbackColor(v.brand),
      warrantyDays: v.warrantyDays,
      byAi: true,
    };
  } catch (error) {
    console.error("Listing copy by Claude failed", error);
    return null;
  }
}
