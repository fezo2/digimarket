import { i18n } from "@/lib/prefs";
import { AutoScrollRow } from "@/components/auto-scroll-row";
import { notFound } from "next/navigation";
import { listedProduct } from "@/lib/catalog";
import Link from "next/link";
import { db } from "@/lib/db";
import { productCardSelect } from "@/components/product-card";
import { Breadcrumbs, ProductGrid } from "@/components/store-ui";
import { catalogCache, storeCategories } from "@/lib/storefront";
import { CategoryThumb } from "@/components/category-thumb";
import { siteHref } from "@/lib/sites";
import type { Metadata } from "next";
import { absolute, describe, jsonLd, localized } from "@/lib/seo";
import { PAY_LINE, paymentKind } from "@/lib/payments/config";
import { pageParam, paginate } from "@/lib/pagination";
import { Pager } from "@/components/pager";
import { categoryFaq, categoryOffer, categorySummary, type CategoryFacts } from "@/lib/category-faq";
import { GUIDES } from "@/content/guides";

// Live numbers for the answer block and FAQ: offers, price range, sellers.
// Cached with the rest of the catalog (see catalogCache) so crawlers don't
// wake the database on every visit.
const categoryStats = catalogCache("category-facts", async (ids: string[]) => {
  const where = { ...listedProduct, categoryId: { in: ids } };
  const [stats, sellers] = await Promise.all([
    db.product.aggregate({ where, _min: { price: true }, _max: { price: true }, _count: true }),
    db.product.groupBy({ by: ["sellerId"], where }),
  ]);
  return { count: stats._count, min: stats._min.price, max: stats._max.price, sellers: sellers.length };
});

async function categoryFacts(
  category: { id: string; slug: string; children: { id: string }[] },
  name: string,
): Promise<CategoryFacts | null> {
  const stats = await categoryStats([category.id, ...category.children.map((c) => c.id)]);
  if (!stats.count || stats.min === null || stats.max === null) return null;
  return {
    slug: category.slug,
    name,
    count: stats.count,
    minPrice: stats.min,
    maxPrice: stats.max,
    sellers: stats.sellers,
    payment: paymentKind(),
  };
}

export const dynamic = "force-dynamic";

const PER_PAGE = 40;

const SORTS = {
  popular: { soldCount: "desc" },
  newest: { createdAt: "desc" },
  "price-asc": { price: "asc" },
  "price-desc": { price: "desc" },
} as const;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
}): Promise<Metadata> {
  const { t, cat, num, lang, money } = await i18n();
  const { slug } = await params;
  const page = pageParam((await searchParams).page);
  const category = await db.category.findUnique({
    where: { slug: decodeURIComponent(slug) },
    include: { children: { select: { id: true, nameAr: true, nameEn: true } } },
  });
  if (!category) return { title: t("القسم غير موجود") };
  const facts = await categoryFacts(category, cat(category));
  const listed = facts?.count ?? 0;
  const sub = category.children.map((c) => cat(c)).join(t("، "));
  // With offers, lead with the live price range: it is what searchers and
  // AI answers look for ("ChatGPT price in Egypt").
  const description = describe(
    (facts ? categoryOffer(facts, lang, money) + " " : "") +
      t("اشتري {name} أونلاين في مصر من تجار موثّقين بتسليم فوري{sub}.", {
        name: cat(category),
        sub: sub ? `: ${sub}` : "",
      }) +
      " " +
      (t(PAY_LINE[paymentKind()])),
  );
  const base = `/categories/${encodeURIComponent(category.slug)}`;
  // Each page of the listing is its own canonical URL (Google no longer reads
  // rel=prev/next); sort orders and price filters still point at the plain one.
  const url = page > 1 ? `${base}?page=${page}` : base;
  return {
    title:
      t("{nameAr} في مصر | الأسعار والعروض", { nameAr: cat(category) }) +
      (page > 1 ? ` · ${t("صفحة {n}", { n: num(page) })}` : ""),
    description,
    alternates: localized(url, lang),
    // An empty category is a thin page; keep it out of the index (and the
    // sitemap) until its first product is listed.
    robots: listed === 0 ? { index: false, follow: true } : undefined,
    openGraph: { url, title: cat(category), description },
  };
}

// "150" → 15000 piasters; anything else is ignored.
function priceParam(value?: string) {
  const egp = Number(value);
  return value && Number.isFinite(egp) && egp >= 0 ? Math.round(egp * 100) : undefined;
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ sort?: string; min?: string; max?: string; page?: string }>;
}) {
  const { t, cat, num, lang, money } = await i18n();
  const { slug } = await params;
  const query = await searchParams;
  const category = await db.category.findUnique({
    where: { slug: decodeURIComponent(slug) },
    include: { children: { orderBy: { sortOrder: "asc" } }, parent: true },
  });
  if (!category) notFound();

  const sortKey = (query.sort && Object.hasOwn(SORTS, query.sort) ? query.sort : "popular") as keyof typeof SORTS;
  const min = priceParam(query.min);
  const max = priceParam(query.max);
  const where = {
    ...listedProduct,
    categoryId: { in: [category.id, ...category.children.map((c) => c.id)] },
    ...(min !== undefined || max !== undefined ? { price: { gte: min, lte: max } } : {}),
  };
  const [total, tree, facts] = await Promise.all([
    db.product.count({ where }),
    storeCategories(),
    categoryFacts(category, cat(category)),
  ]);
  const allFaq = facts ? categoryFaq(facts, lang, money) : [];
  // Buyer guides that cover this category or its parent.
  const guides = GUIDES.filter(
    (g) =>
      !g.forSellers &&
      g.categories.some((c) => c === category.slug || c === category.parent?.slug || category.children.some((ch) => ch.slug === c)),
  ).slice(0, 4);
  const info = paginate(total, PER_PAGE, query.page);
  // The answer block and FAQ belong to the first page only.
  const faq = info.page === 1 ? allFaq : [];
  const products = await db.product.findMany({
    where,
    // id breaks ties so a product never shows on two pages.
    orderBy: [SORTS[sortKey], { id: "asc" }],
    skip: info.skip,
    take: info.take,
    select: productCardSelect,
  });
  // The sidebar lists the subcategories of the top-level category we are in.
  const top = tree.find((c) => c.id === (category.parentId ?? category.id));
  // Subcategories with nothing on sale lead nowhere: leave them out.
  const countOf = new Map(top?.children.map((c) => [c.id, c.count]) ?? []);
  const stockedChildren = category.children.filter((c) => (countOf.get(c.id) ?? 0) > 0);
  const keep = (change: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ sort: query.sort, min: query.min, max: query.max, ...change }))
      if (v) next.set(k, v);
    const qs = next.toString();
    return qs ? `?${qs}` : "?";
  };
  const path = `/categories/${encodeURIComponent(category.slug)}`;
  const url = absolute(path);
  const structured = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: t("الرئيسية"), item: absolute("/") },
        ...(category.parent
          ? [{ "@type": "ListItem", position: 2, name: cat(category.parent), item: absolute(`/categories/${encodeURIComponent(category.parent.slug)}`) }]
          : []),
        { "@type": "ListItem", position: category.parent ? 3 : 2, name: cat(category), item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: cat(category),
      url,
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: total,
        itemListElement: products.slice(0, 30).map((p, i) => ({
          "@type": "ListItem",
          position: info.skip + i + 1,
          url: absolute(`/products/${encodeURIComponent(p.slug)}`),
          name: p.title,
        })),
      },
    },
    ...(faq.length
      ? [
          {
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faq.map((f) => ({
              "@type": "Question",
              name: f.q,
              acceptedAnswer: { "@type": "Answer", text: f.a },
            })),
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />
      <Breadcrumbs
        items={[
          { label: t("الرئيسية"), href: "/" },
          ...(category.parent ? [{ label: cat(category.parent), href: `/categories/${category.parent.slug}` }] : []),
          { label: cat(category) },
        ]}
      />
      <div className="mb-6 flex items-center gap-4">
        <CategoryThumb
          category={{ imageUrl: category.imageUrl, icon: category.icon ?? category.parent?.icon }}
          className="h-16 w-20 rounded-2xl text-3xl shadow-sm sm:h-20 sm:w-28"
        />
        <div>
          <h1 className="text-2xl font-extrabold sm:text-3xl">{cat(category)}</h1>
          <p className="text-sm text-slate-500">{t("{n} منتج", { n: num(total) })}</p>
        </div>
      </div>
      {facts && info.page === 1 && (
        <p className="mb-6 max-w-3xl leading-7 text-slate-600">{categorySummary(facts, lang, money)}</p>
      )}

      {stockedChildren.length > 0 && (
        <div className="mb-6">
          <AutoScrollRow>
          {stockedChildren.map((c) => (
            <Link key={c.id} href={`/categories/${c.slug}`} className="group w-32 shrink-0 sm:w-36">
              <CategoryThumb
                category={c}
                className="aspect-[4/3] w-full rounded-xl text-3xl shadow-sm transition group-hover:-translate-y-0.5 group-hover:shadow-lg"
              />
              <p className="mt-1.5 line-clamp-1 text-center text-sm font-semibold group-hover:text-brand-600">{cat(c)}</p>
            </Link>
          ))}
          </AutoScrollRow>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          {/* On phones the picture tiles above already list the subcategories. */}
          {top && (
            <div className={`card p-1.5 lg:block lg:p-3 ${stockedChildren.length > 0 ? "hidden" : ""}`}>
              <p className="mb-2 hidden px-2 text-sm font-bold lg:block">{t("الأقسام")}</p>
              <nav className="no-scrollbar flex gap-1 overflow-x-auto text-sm lg:flex-col">
                {[{ id: top.id, slug: top.slug, label: t("الكل"), count: top.count }, ...top.children
                  .filter((c) => c.count > 0 || c.id === category.id)
                  .map((c) => ({ id: c.id, slug: c.slug, label: cat(c), count: c.count as number | undefined }))].map(
                  (c) => (
                    <Link
                      key={c.id}
                      href={`/categories/${c.slug}`}
                      className={`flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 whitespace-nowrap ${
                        c.id === category.id ? "bg-brand-600 font-semibold text-white" : "hover:bg-slate-50"
                      }`}
                    >
                      {c.label}
                      {c.count !== undefined && <span className="text-xs opacity-70">{num(c.count)}</span>}
                    </Link>
                  ),
                )}
              </nav>
            </div>
          )}
          <form className="card space-y-3 p-3 lg:p-4">
            <p className="text-sm font-bold">{t("السعر (ج.م)")}</p>
            {query.sort && <input type="hidden" name="sort" value={query.sort} />}
            <div className="flex items-center gap-2">
              <input name="min" type="number" min={0} inputMode="numeric" defaultValue={query.min} placeholder={t("من")} aria-label={t("أقل سعر")} className="input" />
              <span className="text-slate-400">–</span>
              <input name="max" type="number" min={0} inputMode="numeric" defaultValue={query.max} placeholder={t("إلى")} aria-label={t("أعلى سعر")} className="input" />
              <button className="btn-outline shrink-0 lg:hidden">{t("تطبيق")}</button>
            </div>
            <button className="btn-outline hidden w-full lg:flex">{t("تطبيق")}</button>
            {(query.min || query.max) && (
              <Link href={keep({ min: undefined, max: undefined })} className="block text-center text-xs text-slate-500 hover:text-red-600">
                {t("مسح الفلتر")}
              </Link>
            )}
          </form>
        </aside>

        <div>
          <div className="card no-scrollbar mb-4 flex items-center gap-1 overflow-x-auto p-1.5 text-sm lg:flex-wrap">
            <span className="shrink-0 px-2 text-slate-500">{t("ترتيب:")}</span>
            {[
              ["popular", t("الأكثر مبيعاً")],
              ["newest", t("الأحدث")],
              ["price-asc", t("الأرخص")],
              ["price-desc", t("الأغلى")],
            ].map(([key, label]) => (
              <Link
                key={key}
                href={keep({ sort: key === "popular" ? undefined : key })}
                className={`shrink-0 rounded-lg px-3 py-1.5 whitespace-nowrap ${sortKey === key ? "bg-brand-600 font-semibold text-white" : "text-slate-600 hover:bg-slate-50"}`}
              >
                {label}
              </Link>
            ))}
          </div>
          {products.length === 0 ? (
            <div className="card flex flex-col items-center gap-3 p-10 text-center">
              <CategoryThumb
                category={{ imageUrl: category.imageUrl, icon: category.icon ?? category.parent?.icon }}
                className="h-20 w-28 rounded-2xl text-4xl"
              />
              <p className="text-lg font-bold">
                {query.min || query.max ? t("مفيش منتجات في الفلتر ده.") : t("المنتجات في القسم ده جاية قريب")}
              </p>
              <p className="max-w-md text-sm text-slate-500">
                {t("التجار الموثّقين بيضيفوا منتجات جديدة كل يوم. جرّب البحث أو قسم تاني لحد ما توصل.")}
              </p>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                <Link href="/search" className="btn-primary">{t("كل المنتجات")}</Link>
                <Link href={siteHref("seller", "/seller/join")} className="btn-outline">{t("عندك منتجات؟ ابدأ البيع")}</Link>
              </div>
            </div>
          ) : (
            <ProductGrid products={products} dense />
          )}
          <Pager {...info} params={{ sort: query.sort, min: query.min, max: query.max }} path={path} />
        </div>
      </div>

      {faq.length > 0 && (
        <section className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="card p-5 sm:p-6">
            <h2 className="text-xl font-extrabold">{t("أسئلة شائعة عن {name}", { name: cat(category) })}</h2>
            <div className="mt-3 divide-y divide-slate-100">
              {faq.map((f) => (
                <div key={f.q} className="py-4">
                  <h3 className="font-bold">{f.q}</h3>
                  <p className="mt-1 leading-7 text-slate-700">{f.a}</p>
                </div>
              ))}
            </div>
          </div>
          {guides.length > 0 && (
            <div className="card self-start p-5 sm:p-6">
              <h2 className="text-lg font-extrabold">{t("أدلة الشراء")}</h2>
              <ul className="mt-3 space-y-3 text-sm">
                {guides.map((g) => (
                  <li key={g.slug}>
                    <Link href={`/guides/${g.slug}`} className="font-semibold text-brand-600 hover:underline">
                      {g.title[lang]}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
