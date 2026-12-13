import { BRAND_NOTE, FAQS, POLICY_PAGES } from "@/content/policies";
import { supportLink } from "@/lib/support-link";
import { i18n } from "@/lib/prefs";
import Link from "next/link";
import { siteHref } from "@/lib/sites";
import { listedProduct } from "@/lib/catalog";
import { db } from "@/lib/db";
import { ProductRowItem, productCardSelect, type ProductCardData } from "@/components/product-card";
import { ProductGrid, ProductScroller, SectionHeader } from "@/components/store-ui";
import { AutoScrollRow } from "@/components/auto-scroll-row";
import { Icon } from "@/components/icons";
import { CategoryThumb } from "@/components/category-thumb";
import { catalogCache, positivePercent, storeCategories } from "@/lib/storefront";
import { SELLER_TIERS } from "@/lib/config";
import { SITE_NAME, SITE_NAME_EN } from "@/lib/config";
import { paymentKind } from "@/lib/payments/config";
import type { Metadata } from "next";
import { absolute, jsonLd, localized } from "@/lib/seo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { lang } = await i18n();
  return { alternates: localized("/", lang) };
}

// The brand's own profiles elsewhere (Facebook page, Telegram channel…), so
// search engines and AI assistants tie them to this site. Comma-separated
// https URLs in SOCIAL_PROFILES; none when unset.
function socialProfiles() {
  return (process.env.SOCIAL_PROFILES ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter((u) => /^https:\/\/\S+$/.test(u));
}

const structured = (support: string | null) => [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    alternateName: SITE_NAME_EN,
    url: absolute("/"),
    inLanguage: "ar-EG",
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: absolute("/search?q={search_term_string}") },
      "query-input": "required name=search_term_string",
    },
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    alternateName: SITE_NAME_EN,
    url: absolute("/"),
    logo: absolute("/logo.png"),
    description: POLICY_PAGES.about.description.en,
    disambiguatingDescription: BRAND_NOTE.en,
    areaServed: "EG",
    sameAs: socialProfiles().length ? socialProfiles() : undefined,
    contactPoint: support
      ? {
          "@type": "ContactPoint",
          contactType: "customer support",
          url: support,
          availableLanguage: ["Arabic", "English"],
          areaServed: "EG",
        }
      : undefined,
  },
];

// Subcategories shown as the "popular" strip, in this order, while they exist.
const FEATURED = [
  "steam-wallet", "pubg-uc", "chatgpt", "psn-cards", "netflix", "free-fire-diamonds",
  "itunes-cards", "canva", "xbox-game-pass", "telegram-premium", "spotify", "windows",
];

// Cached for crawlers and anonymous visits (see catalogCache).
const homeLists = catalogCache("home", () =>
  Promise.all([
    db.product.findMany({
      where: listedProduct,
      orderBy: { soldCount: "desc" },
      take: 30,
      select: productCardSelect,
    }),
    db.product.findMany({
      where: listedProduct,
      orderBy: { createdAt: "desc" },
      take: 10,
      select: productCardSelect,
    }),
    db.product.findMany({
      where: { ...listedProduct, compareAtPrice: { not: null } },
      orderBy: { soldCount: "desc" },
      take: 30,
      select: productCardSelect,
    }),
    db.product.findMany({
      where: { ...listedProduct, positiveReviews: { gt: 0 } },
      orderBy: [{ positiveReviews: "desc" }, { soldCount: "desc" }],
      take: 6,
      select: productCardSelect,
    }),
    db.sellerProfile.findMany({
      where: { kycStatus: "APPROVED", salesSuspendedAt: null },
      take: 6,
      orderBy: { products: { _count: "desc" } },
      select: {
        slug: true,
        storeName: true,
        type: true,
        positiveReviews: true,
        negativeReviews: true,
        _count: { select: { products: true } },
      },
    }),
  ]),
);

export default async function HomePage() {
  const { t, cat, num, lang } = await i18n();
  const [categories, [bestSellers, newest, discounted, topRated, topStores], support] = await Promise.all([
    storeCategories(),
    homeLists(),
    supportLink(),
  ]);

  const subcategories = categories.flatMap((c) => c.children);
  // Only tiles that lead to products: a promoted brand with nothing on sale
  // is a dead end. Topped up with the fullest subcategories.
  const stocked = subcategories.filter((c) => c.count > 0);
  const featured = [
    ...FEATURED.map((slug) => stocked.find((c) => c.slug === slug)).filter((c) => c !== undefined),
    ...stocked.filter((c) => !FEATURED.includes(c.slug)).sort((a, b) => b.count - a.count),
  ].slice(0, 12);
  const deals = discounted.filter((p) => p.compareAtPrice! > p.price).slice(0, 10);
  // Full rows only: 10 fill two rows of five, 8 two rows of four.
  const topGrid = bestSellers.length >= 10 ? bestSellers.slice(0, 10) : bestSellers.slice(0, 8);
  const ranked: ProductCardData[] = topRated.length ? topRated : bestSellers.slice(0, 6);
  const heroProducts = bestSellers.filter((p) => p.imageUrl).slice(0, 6);

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-4 sm:space-y-10 sm:py-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured(support)) }} />

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid grid-cols-1 items-center gap-4 overflow-hidden rounded-3xl bg-brand-950 px-5 py-5 text-white sm:gap-6 sm:px-10 sm:py-10 xl:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p className="badge mb-4 bg-yellow-400 text-brand-950">
              <Icon name="bolt" className="me-1 h-3.5 w-3.5" />
              {t("تسليم فوري بعد الدفع")}
            </p>
            <h1 className="max-w-xl text-xl leading-tight font-extrabold text-white sm:text-4xl">
              {t("اشتراكات وبرامج ومفاتيح تفعيل، من تجار موثّقين وبتسليم فوري")}
            </h1>
            <p className="mt-3 hidden max-w-lg text-sm text-white/75 sm:block sm:text-base">
              {t("كل تاجر على ")}{t(SITE_NAME)}{paymentKind() === "cards"
                ? t(" اتحقّقنا من هويته قبل ما يبيع. ادفع بالكارت أو المحفظة، واستلم طلبك في ثواني.")
                : t(" اتحقّقنا من هويته قبل ما يبيع. ادفع بالمحفظة أو إنستاباي، واستلم طلبك في ثواني.")}
            </p>
            <Link href="/search?sort=popular" className="btn mt-6 hidden bg-yellow-400 font-bold text-brand-950 hover:bg-yellow-300 sm:inline-flex">
              {t("تصفّح الأكثر مبيعاً")}
            </Link>
          </div>
          {/* Real products instead of decoration: what is actually on sale.
              One row of six small pictures that always fits on phones, so the
              first screen already shows products; a 3×2 grid beside the text
              on wide screens. */}
          {heroProducts.length >= 6 && (
            <div className="grid max-w-md grid-cols-6 gap-2 xl:grid-cols-3">
              {heroProducts.map((p) => (
                <Link key={p.slug} href={`/products/${p.slug}`} title={p.title} className="block aspect-square overflow-hidden rounded-xl ring-1 ring-white/10 transition hover:ring-yellow-400 xl:w-24">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.imageUrl!} alt={p.title} className="h-full w-full object-cover" loading="lazy" />
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="hidden gap-4 sm:grid sm:grid-cols-2 lg:grid-cols-1">
          <Link
            href={siteHref("seller", "/seller/join")}
            className="card group flex flex-col justify-between p-5 hover:border-yellow-400"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-yellow-400 text-brand-950">
              <Icon name="store" />
            </span>
            <div className="mt-4">
              <p className="text-lg font-extrabold">{t("عندك منتجات رقمية؟")}</p>
              <p className="text-sm text-slate-500">{t("افتح متجرك على ")}{t(SITE_NAME)}{t(" وابدأ البيع النهارده.")}</p>
              <p className="mt-2 text-sm font-semibold text-brand-600 group-hover:underline">{t("ابدأ البيع")}</p>
            </div>
          </Link>
          <div className="card flex flex-col justify-between p-5">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white">
              <Icon name="shield" />
            </span>
            <div className="mt-4">
              <p className="text-lg font-extrabold">{t("فلوسك في أمان")}</p>
              <p className="text-sm text-slate-500">{t("أرباح التاجر بتتعلّق لحد ما تتأكد إن طلبك شغّال.")}</p>
            </div>
          </div>
        </div>
      </section>

      {featured.length > 0 && (
        <section>
          <SectionHeader title={t("الأكثر طلباً")} icon={<Icon name="fire" className="h-6 w-6 text-yellow-500" />} />
          <AutoScrollRow>
            {featured.map((c) => (
              <Link key={c.slug} href={`/categories/${c.slug}`} className="group w-36 shrink-0 sm:w-40">
                <CategoryThumb
                  category={c}
                  className="aspect-[4/3] w-full rounded-2xl text-4xl shadow-sm transition group-hover:-translate-y-0.5 group-hover:shadow-lg"
                />
                <p className="mt-2 line-clamp-1 text-center text-sm font-semibold group-hover:text-brand-600">{cat(c)}</p>
              </Link>
            ))}
          </AutoScrollRow>
        </section>
      )}

      {deals.length >= 3 && (
        <section className="rounded-3xl bg-amber-50 p-4 sm:p-6">
          <SectionHeader title={t("عروض وخصومات")} href="/search?sort=price-asc" />
          <ProductScroller products={deals} />
        </section>
      )}

      {bestSellers.length > 0 && (
        <section>
          <SectionHeader title={t("الأكثر مبيعاً")} href="/search?sort=popular" />
          <ProductGrid products={topGrid} dense={topGrid.length < 10} />
        </section>
      )}

      {newest.length > 0 && (
        <section>
          <SectionHeader title={t("وصل حديثاً")} href="/search?sort=newest" />
          <ProductScroller products={newest} />
        </section>
      )}

      <section className="grid items-start gap-6 lg:grid-cols-2">
        {ranked.length > 0 && (
          <div className="card p-4">
            <SectionHeader title={t("الأعلى تقييماً")} />
            <div className="space-y-1">
              {ranked.map((p, i) => (
                <ProductRowItem key={p.slug} product={p} rank={i + 1} />
              ))}
            </div>
          </div>
        )}
        {topStores.length > 0 && (
          <div className="card p-4">
            <SectionHeader title={t("متاجر موثّقة")} />
            <div className="space-y-1">
              {topStores.map((s) => {
                const rating = positivePercent(s.positiveReviews, s.negativeReviews);
                return (
                  <Link key={s.slug} href={`/stores/${s.slug}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-slate-50">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-50 text-lg font-bold text-brand-700">
                      {s.storeName.slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{s.storeName}</span>
                      <span className="text-xs text-emerald-700">✓ {t(SELLER_TIERS[s.type].badge)}</span>
                    </span>
                    <span className="text-end text-xs text-slate-500">
                      {t("{n} منتج", { n: num(s._count.products) })}
                      {rating !== null && <span className="block text-emerald-700">{t("{p}% إيجابي", { p: num(rating) })}</span>}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* A plain answer to "what is Digiegy and is it safe", in text that
          search engines and AI assistants can quote. */}
      <section className="card p-5 sm:p-8">
        <h2 className="text-xl font-extrabold sm:text-2xl">{t("ديجي مصر إيه؟")}</h2>
        <p className="mt-3 max-w-4xl leading-8 text-slate-700">{POLICY_PAGES.about.description[lang]}</p>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {FAQS.slice(0, 3).map((f) => (
            <div key={f.q.ar}>
              <h3 className="font-bold">{f.q[lang]}</h3>
              <p className="mt-1 text-sm leading-7 text-slate-600">{f.a[lang]}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href="/pages/faq" className="text-brand-600 hover:underline">{t("كل الأسئلة الشائعة")}</Link>
          <Link href="/guides" className="text-brand-600 hover:underline">{t("أدلة الشراء")}</Link>
          <Link href="/pages/about" className="text-brand-600 hover:underline">{t("عن ديجي مصر")}</Link>
        </p>
      </section>
    </div>
  );
}
