import { i18n } from "@/lib/prefs";
import { PublicReviews } from "@/components/public-reviews";
import { isListed } from "@/lib/catalog";
import { listedProduct } from "@/lib/catalog";
import { productCardSelect } from "@/components/product-card";
import { Breadcrumbs, ProductScroller, SectionHeader } from "@/components/store-ui";
import { Icon } from "@/components/icons";
import { positivePercent } from "@/lib/storefront";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { BuyBox } from "@/components/product-pricing";
import { MobileBuyBar } from "@/components/mobile-buy-bar";
import { ViewTracker } from "@/components/view-tracker";
import { PAY_LINE, paymentKind } from "@/lib/payments/config";
import { releaseExpiredOrders } from "@/lib/orders";
import { SELLER_TIERS } from "@/lib/config";
import type { Metadata } from "next";
import { absolute, absoluteUrl, describe, jsonLd, localized, productBrand } from "@/lib/seo";
import { productFaq } from "@/lib/product-faq";
import { splitDescription, type DescriptionLine } from "@/lib/description";
import { getCurrentUser } from "@/lib/auth";
import { affiliateSettings, trackAffiliateClick } from "@/lib/affiliate";
import { affiliateCommission, affiliateRateFor } from "@/lib/affiliate-rules";
import { CopyField } from "@/components/copy-field";

export const dynamic = "force-dynamic";

const DELIVERY_LABEL = {
  UNIQUE_CODES: "كود أو حساب خاص بيك يظهر فوراً بعد الدفع",
  FILE: "ملف للتحميل فوراً بعد الدفع",
  TEXT: "التفاصيل تظهر فوراً بعد الدفع",
  LINK: "رابط التفعيل يظهر فوراً بعد الدفع",
} as const;

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<{ ref?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { t, money, lang } = await i18n();
  const { slug } = await params;
  const product = await db.product.findUnique({
    where: { slug: decodeURIComponent(slug) },
    include: { seller: true, category: true },
  });
  if (!product || !isListed(product)) return { title: t("المنتج غير موجود") };
  const url = `/products/${encodeURIComponent(product.slug)}`;
  const description = describe(
    `${t("{title} من {store} بسعر {price}.", { title: product.title, store: product.seller.storeName, price: money(product.price) })} ${product.description}`,
  );
  return {
    title: product.title,
    description,
    alternates: localized(url, lang),
    openGraph: {
      type: "website",
      url,
      title: product.title,
      description,
      images: product.imageUrl ? [{ url: product.imageUrl, alt: product.title }] : undefined,
    },
  };
}

export default async function ProductPage({
  params,
  searchParams,
}: Props) {
  const { t, cat, num, money, lang } = await i18n();
  const { slug } = await params;
  await releaseExpiredOrders();
  const product = await db.product.findUnique({
    where: { slug: decodeURIComponent(slug) },
    include: {
      seller: true,
      category: true,
      options: {
        orderBy: { sortOrder: "asc" },
        include: { values: { orderBy: { sortOrder: "asc" } } },
      },
      quantityDiscounts: { orderBy: { minQty: "asc" } },
      _count: { select: { stock: { where: { status: "AVAILABLE" } } } },
    },
  });
  if (!product || !isListed(product)) notFound();
  const ref = (await searchParams)?.ref;
  if (typeof ref === "string") await trackAffiliateClick(ref);
  const share = await affiliateShare(product);

  // A resold product shows the supplier's stock (null = unknown, allow).
  const available = product.supplier
    ? (product.supplierStock ?? 99)
    : product._count.stock;
  const inStock =
    product.deliveryType !== "UNIQUE_CODES" || available >= product.minQty;
  // Out of free codes only because unpaid orders hold them: say so, since
  // they come back when those orders are cancelled or expire.
  const reservedOnly =
    !inStock &&
    !product.supplier &&
    product._count.stock +
      (await db.stockItem.count({ where: { productId: product.id, status: "RESERVED" } })) >=
      product.minQty;

  const url = absolute(`/products/${encodeURIComponent(product.slug)}`);
  const reviewCount = product.positiveReviews + product.negativeReviews;
  const faq = productFaq(
    {
      title: product.title,
      deliveryType: product.deliveryType,
      storeName: product.seller.storeName,
      holdDays: product.seller.holdDays ?? SELLER_TIERS[product.seller.type].holdDays,
      payment: paymentKind(),
    },
    lang,
  );
  const brand = productBrand(product.category.slug, product.title);
  // Prices are re-checked on every visit; a year ahead tells search engines
  // the offer is current without promising a fixed price.
  const priceValidUntil = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
  const structured = [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.title,
      description: describe(product.description, 500),
      url,
      image: product.imageUrl ? absoluteUrl(product.imageUrl) : undefined,
      sku: product.id,
      category: product.category.nameAr,
      brand: brand ? { "@type": "Brand", name: brand } : undefined,
      offers: {
        "@type": "Offer",
        url,
        priceCurrency: "EGP",
        price: (product.price / 100).toFixed(2),
        priceValidUntil,
        itemCondition: "https://schema.org/NewCondition",
        availability: inStock
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
        seller: { "@type": "Organization", name: product.seller.storeName },
        // Digital delivery: nothing ships, it arrives on the order page.
        shippingDetails: {
          "@type": "OfferShippingDetails",
          shippingRate: { "@type": "MonetaryAmount", value: 0, currency: "EGP" },
          shippingDestination: { "@type": "DefinedRegion", addressCountry: "EG" },
          deliveryTime: {
            "@type": "ShippingDeliveryTime",
            handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 0, unitCode: "DAY" },
            transitTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 0, unitCode: "DAY" },
          },
        },
        // Delivered codes cannot be returned; refunds go through disputes.
        hasMerchantReturnPolicy: {
          "@type": "MerchantReturnPolicy",
          applicableCountry: "EG",
          returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
          url: absolute("/pages/refunds"),
        },
      },
      // Thumbs up/down mapped onto a 1–5 scale, only once there are reviews.
      aggregateRating:
        reviewCount > 0
          ? {
              "@type": "AggregateRating",
              ratingValue: (1 + (4 * product.positiveReviews) / reviewCount).toFixed(1),
              bestRating: 5,
              worstRating: 1,
              ratingCount: reviewCount,
            }
          : undefined,
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: t("الرئيسية"), item: absolute("/") },
        {
          "@type": "ListItem",
          position: 2,
          name: product.category.nameAr,
          item: absolute(`/categories/${encodeURIComponent(product.category.slug)}`),
        },
        { "@type": "ListItem", position: 3, name: product.title, item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ];

  const [fromSeller, similar, sellerProducts] = await Promise.all([
    db.product.findMany({
      where: { ...listedProduct, sellerId: product.sellerId, id: { not: product.id } },
      orderBy: { soldCount: "desc" },
      take: 10,
      select: productCardSelect,
    }),
    db.product.findMany({
      where: {
        ...listedProduct,
        categoryId: product.categoryId,
        sellerId: { not: product.sellerId },
      },
      orderBy: { soldCount: "desc" },
      take: 10,
      select: productCardSelect,
    }),
    db.product.count({ where: { ...listedProduct, sellerId: product.sellerId } }),
  ]);
  const rating = positivePercent(product.positiveReviews, product.negativeReviews);
  const description = splitDescription(product.description);
  const sellerRating = positivePercent(product.seller.positiveReviews, product.seller.negativeReviews);
  const off =
    product.compareAtPrice && product.compareAtPrice > product.price
      ? Math.round(100 - (product.price / product.compareAtPrice) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd(structured) }}
      />
      <Breadcrumbs
        items={[
          { label: t("الرئيسية"), href: "/" },
          { label: cat(product.category), href: `/categories/${product.category.slug}` },
          { label: product.title },
        ]}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="card grid grid-cols-1 gap-5 p-4 sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] sm:p-5">
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-gradient-to-br sm:aspect-square from-brand-50 to-slate-100">
            {product.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={product.imageUrl}
                alt={product.title}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex h-full items-center justify-center p-6 text-center text-2xl font-bold text-brand-700">
                {product.title}
              </div>
            )}
            {off > 0 && (
              <span className="badge absolute start-3 top-3 bg-yellow-400 font-extrabold text-brand-950">-{num(off)}%</span>
            )}
          </div>
          <div className="flex flex-col gap-4">
            <h1 className="text-xl leading-8 font-extrabold sm:text-2xl sm:leading-9">{product.title}</h1>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="badge bg-slate-100 py-1 text-slate-700">
                {t("اتباع {n}", { n: num(product.soldCount) })}
              </span>
              {rating !== null && (
                <a href="#reviews" className="badge bg-emerald-50 py-1 text-emerald-700">
                  <Icon name="thumb" className="me-1 h-3.5 w-3.5" />
                  {t("{p}% إيجابي ({n})", { p: num(rating), n: num(reviewCount) })}
                </a>
              )}
              {product.deliveryType === "UNIQUE_CODES" && (
                <span className={`badge py-1 ${inStock ? "bg-brand-50 text-brand-700" : "bg-red-50 text-red-700"}`}>
                  {inStock ? t("المتاح: ") + num(available) : reservedOnly ? t("محجوز مؤقتاً") : t("نفذت الكمية")}
                </span>
              )}
            </div>
            <ul className="space-y-3 rounded-2xl bg-slate-50 p-4 text-sm">
              <li className="flex items-start gap-3">
                <Icon name="bolt" className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
                <span>{t(DELIVERY_LABEL[product.deliveryType])}</span>
              </li>
              {product.warrantyDays !== null && (
                <li className="flex items-start gap-3">
                  <Icon name="shield" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  <span className="font-semibold">
                    {product.warrantyDays > 0
                      ? t("ضمان من التاجر: {n} يوم", { n: num(product.warrantyDays) })
                      : t("المنتج ده من غير ضمان")}
                  </span>
                </li>
              )}
              <li className="flex items-start gap-3">
                <Icon name="shield" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <span>{t("التاجر متحقّق من هويته، وفلوسه بتتعلّق لحد ما تتأكد إن طلبك شغّال.")}</span>
              </li>
              <li className="flex items-start gap-3">
                <Icon name="card" className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                <span>{t(PAY_LINE[paymentKind()])}</span>
              </li>
            </ul>
          </div>
        </section>

        <aside className="space-y-4 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <div id="buy" className="card scroll-mt-32 space-y-4 p-5 shadow-sm">
            <BuyBox
              productId={product.id}
              slug={product.slug}
              price={product.price}
              compareAtPrice={product.compareAtPrice}
              minQty={product.minQty}
              maxQty={product.supplier ? Math.min(product.maxQty, Math.max(available, product.minQty)) : product.maxQty}
              inStock={inStock}
              options={product.options.map((o) => ({
                id: o.id,
                name: o.name,
                kind: o.kind,
                required: o.required,
                values: o.values.map((v) => ({
                  id: v.id,
                  label: v.label,
                  priceDelta: v.priceDelta,
                })),
              }))}
              discounts={product.quantityDiscounts.map((d) => ({
                minQty: d.minQty,
                percentOff: d.percentOff,
              }))}
            />
            <p className="flex items-center gap-2 text-sm text-slate-600">
              <Icon name="bolt" className="h-4 w-4 text-amber-500" />
              {t("تسليم فوري بعد الدفع")}
            </p>
            {reservedOnly && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                {t("كل الكمية محجوزة لطلبات لسه مستنية الدفع. لو اتلغت أو مدتها خلصت (30 دقيقة) هترجع للبيع.")}
              </p>
            )}
          </div>

          {share && (
            <div className="card space-y-2 p-4">
              <p className="flex items-center gap-2 font-bold">
                <Icon name="bolt" className="h-4 w-4 text-brand-600" />
                {t("شارك واكسب")}
              </p>
              {share.link ? (
                <>
                  <p className="text-sm text-slate-600">
                    {t("لينكك للمنتج ده. هتاخد حوالي {amount} من كل عملية شراء بيه.", { amount: money(share.amount) })}
                  </p>
                  <CopyField value={share.link} />
                </>
              ) : (
                <p className="text-sm text-slate-600">
                  {t("انشر لينك المنتج ده واكسب حوالي {amount} من كل بيعة.", { amount: money(share.amount) })}{" "}
                  <Link href="/account/affiliate" className="font-semibold text-brand-600">{t("اشترك في برنامج الإحالة")}</Link>
                </p>
              )}
            </div>
          )}

          <div className="card p-4">
            <Link href={`/stores/${product.seller.slug}`} className="group flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-lg font-bold text-brand-700">
                {product.seller.storeName.slice(0, 1)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold group-hover:text-brand-600">{product.seller.storeName}</p>
                <p className="text-xs text-emerald-700">
                  ✓ {t(SELLER_TIERS[product.seller.type].badge)}
                </p>
              </div>
              <Icon name="chevron" className="h-4 w-4 text-slate-400 rtl:rotate-180" />
            </Link>
            <div className={`mt-4 grid ${sellerRating !== null ? "grid-cols-3" : "grid-cols-2"} divide-x divide-slate-100 text-center rtl:divide-x-reverse`}>
              <div>
                <p className="font-extrabold">{num(sellerProducts)}</p>
                <p className="text-xs text-slate-500">{t("منتج")}</p>
              </div>
              <div>
                <p className="font-extrabold text-emerald-700">{num(product.seller.positiveReviews)}</p>
                <p className="text-xs text-slate-500">{t("تقييم إيجابي")}</p>
              </div>
              {sellerRating !== null && (
                <div>
                  <p className="font-extrabold">{num(sellerRating)}%</p>
                  <p className="text-xs text-slate-500">{t("رضا المشترين")}</p>
                </div>
              )}
            </div>
            {product.seller.businessHours && (
              <p className="mt-3 text-xs text-slate-500">
                {t("ساعات العمل: ")}{product.seller.businessHours}
              </p>
            )}
          </div>
        </aside>

        <div className="space-y-6">
          <section id="description" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="mb-3 text-lg font-extrabold">{t("الوصف")}</h2>
            {/* Supplier text is often English: each line picks its own
                direction so punctuation and alignment stay right in RTL. */}
            <DescriptionLines lines={description.summary} />
            {description.details.length > 0 && (
              <details className="group mt-4 rounded-xl border border-slate-200">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold">
                  {t("تفاصيل المورّد وخطوات التفعيل")}
                  <Icon name="chevron" className="h-4 w-4 shrink-0 rotate-90 text-slate-400 transition group-open:-rotate-90" />
                </summary>
                <div className="border-t border-slate-200 px-4 py-3 text-sm">
                  <DescriptionLines lines={description.details} />
                </div>
              </details>
            )}
          </section>
          <section id="faq" className="card scroll-mt-24 p-5 sm:p-6">
            <h2 className="mb-2 text-lg font-extrabold">{t("أسئلة شائعة")}</h2>
            <div className="divide-y divide-slate-100">
              {faq.map((f) => (
                <details key={f.q} className="group py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-semibold">
                    {f.q}
                    <Icon name="chevron" className="h-4 w-4 shrink-0 rotate-90 text-slate-400 transition group-open:-rotate-90" />
                  </summary>
                  <p className="mt-2 leading-7 text-slate-600">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
          {/* Only once there is something to read: an empty "no reviews yet"
              box draws the eye to what a new store lacks. */}
          {reviewCount > 0 && (
          <section id="reviews" className="card scroll-mt-24 p-5 sm:p-6">
            <div className="mb-2 flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-extrabold">{t("التقييمات")}</h2>
              {rating !== null && (
                <span className="badge bg-emerald-50 text-emerald-700">
                  {t("{p}% إيجابي ({n})", { p: num(rating), n: num(reviewCount) })}
                </span>
              )}
              <Link className="ms-auto text-sm font-semibold text-brand-600 hover:underline" href={`/products/${product.slug}/reviews`}>
                {t("عرض الكل")}
              </Link>
            </div>
            <PublicReviews productId={product.id} size={5} />
          </section>
          )}
        </div>
      </div>

      {fromSeller.length > 0 && (
        <section className="mt-10">
          <SectionHeader title={t("منتجات تانية من {store}", { store: product.seller.storeName })} href={`/stores/${product.seller.slug}`} />
          <ProductScroller products={fromSeller} />
        </section>
      )}
      {similar.length > 0 && (
        <section className="mt-10">
          <SectionHeader title={t("منتجات مشابهة")} href={`/categories/${product.category.slug}`} />
          <ProductScroller products={similar} />
        </section>
      )}
      {inStock && <MobileBuyBar price={money(product.price)} label={t("اشتري دلوقتي")} target="buy" />}
      <ViewTracker productId={product.id} />
    </div>
  );
}

// Description lines: plain text, bullets, and warnings in amber.
function DescriptionLines({ lines }: { lines: DescriptionLine[] }) {
  return (
    <div className="space-y-1.5 leading-7 text-slate-700">
      {lines.map((line, i) => (
        <p
          key={i}
          dir="auto"
          className={`text-start break-words ${
            line.kind === "warning"
              ? "rounded-lg bg-amber-50 px-3 py-1.5 text-amber-900"
              : line.kind === "item"
                ? "flex gap-2 before:mt-3 before:h-1.5 before:w-1.5 before:shrink-0 before:rounded-full before:bg-brand-500 before:content-['']"
                : ""
          }`}
        >
          {line.kind === "item" ? <span className="min-w-0">{line.text}</span> : line.text}
        </p>
      ))}
    </div>
  );
}

// What sharing this product pays (at its base price), and the visitor's own
// link when they are an affiliate. Null when the program is off for it.
async function affiliateShare(product: {
  slug: string;
  price: number;
  seller: { userId: string; affiliateBps: number | null; commissionBps: number | null };
  category: { commissionBps: number };
}) {
  const settings = await affiliateSettings();
  if (!settings.enabled) return null;
  const user = await getCurrentUser();
  if (user?.id === product.seller.userId) return null;
  const affiliate = user
    ? await db.affiliate.findUnique({ where: { userId: user.id }, select: { code: true, rateBps: true, suspendedAt: true } })
    : null;
  if (affiliate?.suspendedAt) return null;
  const bps = affiliateRateFor({
    platformBps: settings.rateBps,
    sellerBps: product.seller.affiliateBps,
    affiliateBps: affiliate?.rateBps ?? null,
  });
  const commission = Math.floor(
    (product.price * (product.seller.commissionBps ?? product.category.commissionBps)) / 10000,
  );
  const amount = affiliateCommission(product.price, commission, bps);
  if (!amount) return null;
  const link = affiliate
    ? absolute(`/products/${encodeURIComponent(product.slug)}?ref=${affiliate.code}`)
    : null;
  return { amount, link };
}
