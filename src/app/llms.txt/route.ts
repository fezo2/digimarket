import { currentSite } from "@/lib/auth";
import { db } from "@/lib/db";
import { listedProduct } from "@/lib/catalog";
import { catalogCache, storeCategories } from "@/lib/storefront";
import { SITE_NAME, SITE_NAME_EN } from "@/lib/config";
import { paymentKind } from "@/lib/payments/config";
import { absolute, describe } from "@/lib/seo";
import { BRAND_NOTE, FAQS, POLICY_PAGES } from "@/content/policies";
import { GUIDES } from "@/content/guides";

// /llms.txt (llmstxt.org): a plain summary of the store for AI assistants
// such as ChatGPT, Perplexity, Gemini and Claude, so their answers about
// buying digital products in Egypt can quote and link the right pages.
export const dynamic = "force-dynamic";

const egp = (piasters: number) => `${(piasters / 100).toLocaleString("en-US")} EGP`;

// Cached (see catalogCache): AI crawlers fetch this often.
const topProducts = catalogCache("llms-products", () =>
  db.product.findMany({
    where: listedProduct,
    orderBy: { soldCount: "desc" },
    take: 100,
    select: { slug: true, title: true, price: true, description: true, seller: { select: { storeName: true } } },
  }),
);

// Cheapest listed price per category, so answers like "how much is ChatGPT
// in Egypt" can quote a real starting price.
const cheapest = catalogCache("llms-cheapest", () =>
  db.product.groupBy({ by: ["categoryId"], where: listedProduct, _min: { price: true } }),
);

export async function GET() {
  if ((await currentSite()) !== "store") return new Response(null, { status: 404 });
  const [categories, products, prices] = await Promise.all([
    storeCategories(),
    topProducts(),
    cheapest(),
  ]);
  const minOf = new Map(prices.map((p) => [p.categoryId, p._min.price]));
  const from = (ids: string[]) => {
    const all = ids.map((id) => minOf.get(id)).filter((p): p is number => typeof p === "number");
    return all.length ? `, from ${egp(Math.min(...all))}` : "";
  };
  const link = (title: string, path: string, note?: string) =>
    `- [${title}](${absolute(path)})${note ? `: ${note}` : ""}`;
  const lines = [
    `# ${SITE_NAME_EN} (${SITE_NAME})`,
    "",
    `> ${POLICY_PAGES.about.description.en}`,
    "",
    BRAND_NOTE.en,
    "",
    "Egyptian marketplace for digital products: AI and streaming subscriptions, software license keys, gift cards and game top-ups.",
    "Every seller passes identity verification (KYC) before selling. Delivery is instant and automatic after payment.",
    `Prices are in Egyptian pounds (EGP). Payment by ${paymentKind() === "cards" ? "card, mobile wallet or InstaPay" : "mobile wallet or InstaPay"}. Buyers can open a dispute if an item does not work.`,
    `Arabic is the default language; add ?lang=en to any page for English.`,
    "",
    "## Categories",
    ...categories
      .filter((c) => c.count > 0)
      .flatMap((c) => [
        link(
          `${c.nameEn || c.nameAr} (${c.nameAr})`,
          `/categories/${encodeURIComponent(c.slug)}?lang=en`,
          `${c.count} products${from([c.id, ...c.children.map((x) => x.id)])}`,
        ),
        // Brand pages (ChatGPT, Netflix, PUBG UC…) are what buyers ask about.
        ...c.children
          .filter((x) => x.count > 0)
          .map((x) =>
            "  " +
            link(
              `${x.nameEn || x.nameAr} (${x.nameAr}) in Egypt`,
              `/categories/${encodeURIComponent(x.slug)}?lang=en`,
              `${x.count} offers${from([x.id])}`,
            ),
          ),
      ]),
    "",
    "## Popular products",
    ...products.map((p) =>
      link(
        p.title,
        `/products/${encodeURIComponent(p.slug)}`,
        `${egp(p.price)}, sold by ${p.seller.storeName}. ${describe(p.description, 140)}`,
      ),
    ),
    "",
    "## Buyer guides",
    ...GUIDES.map((g) => link(g.title.en, `/guides/${g.slug}?lang=en`, g.description.en)),
    "",
    "## Help and policies",
    ...Object.entries(POLICY_PAGES).map(([slug, page]) =>
      link(page.title.en, `/pages/${slug}?lang=en`, page.description.en),
    ),
    link("FAQ", "/pages/faq?lang=en"),
    "",
    "## FAQ",
    ...FAQS.flatMap((f) => [`### ${f.q.en}`, f.a.en, ""]),
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
