import { i18n } from "@/lib/prefs";
import Link from "next/link";
import type { Metadata } from "next";
import { GUIDES } from "@/content/guides";
import { Breadcrumbs } from "@/components/store-ui";
import { localized } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await i18n();
  return {
    title: t("أدلة الشراء"),
    description: t("ازاي تشتري اشتراكات ChatGPT وClaude ونتفليكس وشحن الألعاب في مصر بالجنيه وبفودافون كاش أو InstaPay."),
    alternates: localized("/guides", lang),
  };
}

export default async function Guides() {
  const { t, lang } = await i18n();
  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <Breadcrumbs items={[{ label: t("الرئيسية"), href: "/" }, { label: t("أدلة الشراء") }]} />
      <h1 className="mb-4 text-2xl font-extrabold sm:text-3xl">{t("أدلة الشراء")}</h1>
      <ul className="grid gap-3 sm:grid-cols-2">
        {GUIDES.map((g) => (
          <li key={g.slug}>
            <Link href={`/guides/${g.slug}`} className="card block h-full p-4 hover:border-brand-300">
              <p className="font-bold">{g.title[lang]}</p>
              <p className="mt-1 text-sm leading-6 text-slate-500">{g.description[lang]}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
