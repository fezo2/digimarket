import { paginate } from "@/lib/pagination";
import { Pager } from "@/components/pager";
import type { Prisma } from "@prisma/client";
import { i18n } from "@/lib/prefs";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { SELLER_TIERS } from "@/lib/config";
import { statusLabels } from "@/lib/product-input";
import { PauseForm } from "./pause-form";

const PER_PAGE = 30;

// "pending" is the review queue; the others let the admin switch any
// product off or back on.
const TABS = {
  pending: { label: "مستنية مراجعة", where: { status: "PENDING_REVIEW" } },
  active: { label: "نشطة", where: { status: "ACTIVE" } },
  paused: { label: "موقوفة من الإدارة", where: { status: "PAUSED" } },
  all: { label: "الكل", where: {} },
} satisfies Record<string, { label: string; where: Prisma.ProductWhereInput }>;
type Tab = keyof typeof TABS;

export async function generateMetadata() {
  return { title: (await i18n()).t("المنتجات") };
}

export default async function ProductQueue({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string; q?: string }>;
}) {
  const { t, money } = await i18n();
  await requireAdmin();
  const query = await searchParams;
  const tab: Tab =
    query.tab && Object.hasOwn(TABS, query.tab) ? (query.tab as Tab) : "pending";
  const q = (query.q ?? "").trim().slice(0, 100);
  const pageParams = { tab: tab === "pending" ? undefined : tab, q: q || undefined };
  const where: Prisma.ProductWhereInput = {
    ...TABS[tab].where,
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { id: q },
            { slug: q },
            { seller: { storeName: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const info = paginate(await db.product.count({ where }), PER_PAGE, query.page);
  const products = await db.product.findMany({
    where,
    skip: info.skip,
    take: info.take,
    orderBy: { updatedAt: tab === "pending" ? "asc" : "desc" },
    select: {
      id: true,
      title: true,
      price: true,
      status: true,
      salesEnabled: true,
      seller: { select: { storeName: true, type: true } },
    },
  });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("المنتجات")}</h1>
      <nav className="flex flex-wrap gap-2">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <Link
            key={key}
            href={`/admin/products${key === "pending" ? "" : `?tab=${key}`}${q ? `${key === "pending" ? "?" : "&"}q=${encodeURIComponent(q)}` : ""}`}
            className={key === tab ? "btn-primary" : "btn-outline"}
            aria-current={key === tab ? "page" : undefined}
          >
            {t(TABS[key].label)}
          </Link>
        ))}
      </nav>
      <form className="flex flex-wrap gap-2">
        {tab !== "pending" && <input type="hidden" name="tab" value={tab} />}
        <input
          name="q"
          defaultValue={q}
          className="input max-w-sm"
          placeholder={t("ابحث باسم المنتج أو المتجر أو الرقم")}
        />
        <button className="btn-primary">{t("بحث")}</button>
      </form>
      {products.map((p) => (
        <div key={p.id} className="card flex flex-wrap items-center gap-4 p-5">
          <Link href={`/admin/products/${p.id}`} className="min-w-0 flex-1 space-y-1">
            <h2 className="font-bold">{p.title}</h2>
            <p className="text-sm text-slate-600">
              {p.seller.storeName} — {t(SELLER_TIERS[p.seller.type].label)}
            </p>
            <p className="text-sm">
              <span className={p.status === "PAUSED" ? "font-semibold text-red-700" : ""}>
                {t(statusLabels[p.status])}
              </span>
              {p.status === "ACTIVE" && !p.salesEnabled && (
                <span className="text-amber-700">{t(" — التاجر قافل البيع")}</span>
              )}
              {" — "}
              {money(p.price)}
            </p>
          </Link>
          {(p.status === "ACTIVE" || p.status === "PAUSED") && (
            <PauseForm id={p.id} paused={p.status === "PAUSED"} />
          )}
        </div>
      ))}
      {!products.length && (
        <p className="card p-6">
          {tab === "pending" ? t("مفيش منتجات مستنية مراجعة.") : t("مفيش منتجات")}
        </p>
      )}
      <Pager {...info} params={pageParams} />
    </div>
  );
}
