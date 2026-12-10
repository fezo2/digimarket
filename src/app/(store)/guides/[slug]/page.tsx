import { i18n } from "@/lib/prefs";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { GUIDES, GUIDES_UPDATED, guideFor } from "@/content/guides";
import { Breadcrumbs, ProductGrid } from "@/components/store-ui";
import { absolute, jsonLd, localized } from "@/lib/seo";
import { guideProducts } from "@/lib/guides";
import { siteHref } from "@/lib/sites";
import { SITE_NAME, SITE_NAME_EN } from "@/lib/config";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await i18n();
  const guide = guideFor((await params).slug);
  if (!guide) return {};
  const url = `/guides/${guide.slug}`;
  return {
    title: guide.title[lang],
    description: guide.description[lang],
    alternates: localized(url, lang),
    openGraph: { url, type: "article", title: guide.title[lang], description: guide.description[lang] },
  };
}

export default async function GuidePage({ params }: Props) {
  const { t, lang, day } = await i18n();
  const guide = guideFor((await params).slug);
  if (!guide) notFound();
  const products = await guideProducts(guide.categories);
  const url = absolute(`/guides/${guide.slug}`);
  const others = GUIDES.filter((g) => g.slug !== guide.slug && !g.forSellers).slice(0, 4);

  const structured = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: t("الرئيسية"), item: absolute("/") },
        { "@type": "ListItem", position: 2, name: t("أدلة الشراء"), item: absolute("/guides") },
        { "@type": "ListItem", position: 3, name: guide.title[lang], item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: guide.title[lang],
      description: guide.description[lang],
      inLanguage: lang === "en" ? "en" : "ar-EG",
      dateModified: GUIDES_UPDATED,
      mainEntityOfPage: url,
      publisher: { "@type": "Organization", name: SITE_NAME, alternateName: SITE_NAME_EN, url: absolute("/") },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: guide.faqs.map((f) => ({
        "@type": "Question",
        name: f.q[lang],
        acceptedAnswer: { "@type": "Answer", text: f.a[lang] },
      })),
    },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(structured) }} />
      <Breadcrumbs
        items={[
          { label: t("الرئيسية"), href: "/" },
          { label: t("أدلة الشراء"), href: "/guides" },
          { label: guide.title[lang] },
        ]}
      />
      <article className="card p-6 sm:p-8">
        <h1 className="text-2xl font-extrabold sm:text-3xl">{guide.title[lang]}</h1>
        <p className="mt-2 leading-7 text-slate-500">{guide.description[lang]}</p>

        <div className="mt-6 space-y-8">
          {guide.sections.map((section) => (
            <section key={section.heading.ar}>
              <h2 className="mb-2 text-lg font-bold">{section.heading[lang]}</h2>
              <div className="space-y-3 leading-8 text-slate-700">
                {section.paragraphs.map((p) => (
                  <p key={p.ar}>{p[lang]}</p>
                ))}
              </div>
            </section>
          ))}
        </div>

        {guide.forSellers ? (
          <Link href={siteHref("seller", "/seller/join")} className="btn-primary mt-8 inline-flex">
            {t("ابدأ البيع")}
          </Link>
        ) : (
          products.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-4 text-lg font-bold">{t("المنتجات المتاحة دلوقتي")}</h2>
              <ProductGrid products={products} dense />
              {guide.categories[0] && (
                <Link
                  href={`/categories/${encodeURIComponent(guide.categories[0])}`}
                  className="btn-outline mt-4 inline-flex"
                >
                  {t("كل المنتجات")}
                </Link>
              )}
            </section>
          )
        )}

        <section className="mt-10">
          <h2 className="mb-2 text-lg font-bold">{t("الأسئلة الشائعة")}</h2>
          <div className="divide-y divide-slate-100">
            {guide.faqs.map((f) => (
              <details key={f.q.ar} className="py-4" open>
                <summary className="cursor-pointer list-none font-bold marker:hidden">{f.q[lang]}</summary>
                <p className="mt-2 leading-8 text-slate-700">{f.a[lang]}</p>
              </details>
            ))}
          </div>
        </section>

        <p className="mt-10 border-t border-slate-100 pt-4 text-xs text-slate-400">
          {t("آخر تحديث: ")}
          {day(new Date(GUIDES_UPDATED))}
        </p>
      </article>

      {others.length > 0 && (
        <nav className="card mt-6 p-6">
          <h2 className="mb-3 text-lg font-bold">{t("أدلة تانية")}</h2>
          <ul className="space-y-2">
            {others.map((g) => (
              <li key={g.slug}>
                <Link href={`/guides/${g.slug}`} className="text-brand-600 hover:underline">
                  {g.title[lang]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
