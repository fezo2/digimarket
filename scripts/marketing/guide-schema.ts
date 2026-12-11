// Checks a guide the marketing agent wrote before it reaches the site.
// Shared by write-guide.ts and tests/guides.test.ts.

import { z } from "zod";
import { CATEGORY_TREE } from "../../prisma/category-tree";

export const CATEGORY_SLUGS = new Set(
  CATEGORY_TREE.flatMap((c) => [c.slug, ...c.children.map((s) => s.slug)]),
);

const text = (min: number, max: number) =>
  z.object({ ar: z.string().trim().min(min).max(max), en: z.string().trim().min(min).max(max) }).strict();

export const guideSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).min(8).max(80),
    title: text(10, 120),
    description: text(40, 220),
    categories: z.array(z.string()).min(1).max(4),
    sections: z
      .array(z.object({ heading: text(2, 80), paragraphs: z.array(text(20, 900)).min(1).max(6) }).strict())
      .min(2)
      .max(6),
    faqs: z.array(z.object({ q: text(5, 160), a: text(10, 600) }).strict()).min(2).max(6),
    published: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

export type AutoGuide = z.infer<typeof guideSchema>;

// Prices change daily; guides show live products instead (see guides.ts).
const PRICE = /(\d[\d.,٠-٩]*\s*(جنيه|ج\.م|EGP|LE|USD|\$|دولار))|((EGP|USD|\$)\s*\d)/i;

// Returns the problems with a guide, or [] if it may be published.
export function guideProblems(guide: unknown, takenSlugs: Set<string>): string[] {
  const parsed = guideSchema.safeParse(guide);
  if (!parsed.success) return parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  const g = parsed.data;
  const problems: string[] = [];
  if (takenSlugs.has(g.slug)) problems.push(`slug ${g.slug} already exists`);
  for (const c of g.categories) if (!CATEGORY_SLUGS.has(c)) problems.push(`unknown category ${c}`);
  const all = JSON.stringify(g);
  if (PRICE.test(all)) problems.push("contains a price; guides must not state prices");
  if (/<[a-z/][^>]*>/i.test(all)) problems.push("contains HTML");
  return problems;
}
