import { i18n } from "@/lib/prefs";
import Link from "next/link";
import { SITE_NAME, SITE_NAME_EN } from "@/lib/config";
import { siteHref } from "@/lib/sites";
import { storeCategories } from "@/lib/storefront";
import { supportLink } from "@/lib/support-link";
import { checkoutMethods, manualConfig, paymentKind } from "@/lib/payments/config";

// The ways to pay that checkout offers right now, as short labels.
// Never throws: the footer is on every page, including ones prerendered at
// build time, where payment settings may be missing or incomplete.
function paymentMethodLabels() {
  const labels: string[] = [];
  let methods: string[];
  try {
    methods = checkoutMethods();
  } catch {
    return labels;
  }
  if (methods.includes("kashier") || methods.includes("paymob")) {
    if (paymentKind() === "cards") labels.push("فيزا", "ماستركارد", "ميزة");
    labels.push("المحافظ الإلكترونية");
  }
  if (methods.includes("manual")) {
    try {
      const manual = manualConfig();
      if (manual.instapay) labels.push("إنستاباي");
      if (manual.wallet && !labels.includes("المحافظ الإلكترونية")) labels.push("المحافظ الإلكترونية");
    } catch {
      // Not configured: nothing to show for it.
    }
  }
  return labels;
}

export async function Footer() {
  const { t, lang, cat } = await i18n();
  const categories = await storeCategories();
  const payments = paymentMethodLabels();
  const support = await supportLink();
  const email = process.env.SUPPORT_EMAIL?.trim();
  // Digits only with the country code, e.g. 201xxxxxxxxx.
  const whatsapp = process.env.SUPPORT_WHATSAPP?.replace(/\D/g, "").replace(/^0/, "20");
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      {/* What a buyer checks before paying: how they can pay, and who to
          reach if something goes wrong. */}
      <div className="border-b border-slate-100">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-5 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="me-1 font-bold text-slate-900">{t("طرق الدفع")}</span>
            {payments.map((m) => (
              <span key={m} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {t(m)}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="font-bold text-slate-900">{t("محتاج مساعدة؟")}</span>
            {support && (
              <a href={support} target="_blank" rel="noopener" className="font-semibold text-brand-600 hover:underline">
                {t("كلّم الدعم")}
              </a>
            )}
            {whatsapp && (
              <a href={`https://wa.me/${whatsapp}`} className="font-semibold text-brand-600 hover:underline" rel="noopener">
                {t("واتساب")}
              </a>
            )}
            {email && (
              <a href={`mailto:${email}`} className="font-semibold text-brand-600 hover:underline" dir="ltr">
                {email}
              </a>
            )}
            <Link href="/pages/contact" className="font-semibold text-brand-600 hover:underline">{t("تواصل معانا")}</Link>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-x-4 gap-y-8 px-4 py-8 text-sm text-slate-600 sm:py-10 lg:grid-cols-5">
        <div className="col-span-2 lg:col-span-1">
          <p className="text-xl font-black text-brand-600">
            {t(SITE_NAME)}{" "}
            {lang === "ar" && <span className="text-sm font-semibold text-slate-400">{SITE_NAME_EN}</span>}
          </p>
          <p className="mt-2 leading-6">{t("سوق مصري للمنتجات الرقمية من تجار موثّقين، بتسليم فوري بعد الدفع.")}</p>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <p className="mb-3 font-bold text-slate-900">{t("الأقسام")}</p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2 sm:block sm:space-y-2">
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={`/categories/${c.slug}`} className="hover:text-brand-600">{cat(c)}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-3 font-bold text-slate-900">{t("للمشترين")}</p>
          <ul className="space-y-2">
            <li><Link href="/account" className="hover:text-brand-600">{t("مشترياتي")}</Link></li>
            <li><Link href="/account/affiliate" className="hover:text-brand-600">{t("برنامج الإحالة")}</Link></li>
            <li><Link href="/search" className="hover:text-brand-600">{t("كل المنتجات")}</Link></li>
            <li><Link href="/pages/refunds" className="hover:text-brand-600">{t("سياسة الاسترداد")}</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-3 font-bold text-slate-900">{t(SITE_NAME)}</p>
          <ul className="space-y-2">
            <li><Link href="/pages/about" className="hover:text-brand-600">{t("من نحن")}</Link></li>
            <li><Link href="/pages/faq" className="hover:text-brand-600">{t("الأسئلة الشائعة")}</Link></li>
            <li><Link href="/guides" className="hover:text-brand-600">{t("أدلة الشراء")}</Link></li>
            <li><Link href="/pages/contact" className="hover:text-brand-600">{t("تواصل معانا")}</Link></li>
            <li><Link href="/pages/privacy" className="hover:text-brand-600">{t("سياسة الخصوصية")}</Link></li>
          </ul>
        </div>
        <div>
          <p className="mb-3 font-bold text-slate-900">{t("للتجار")}</p>
          <ul className="space-y-2">
            <li><Link href={siteHref("seller", "/seller/join")} className="hover:text-brand-600">{t("ابدأ البيع")}</Link></li>
            <li><Link href="/pages/terms" className="hover:text-brand-600">{t("الشروط والأحكام")}</Link></li>
          </ul>
        </div>
      </div>
      <p className="border-t border-slate-100 py-4 text-center text-xs text-slate-400">
        © {new Date().getFullYear()} {t(SITE_NAME)}
      </p>
      {/* Room for the phone tab bar, which is pinned over the bottom of the page. */}
      <div aria-hidden className="h-16 md:hidden" />
    </footer>
  );
}
