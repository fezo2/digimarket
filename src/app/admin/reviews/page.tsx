import { ReviewMark } from "@/components/review-mark";
import { paginate } from "@/lib/pagination";
import { Pager } from "@/components/pager";
import { i18n } from "@/lib/prefs";
import { adminFrom, requireAdmin } from "@/lib/auth";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/action-form";
import { changeVisibility } from "./actions";

const PER_PAGE = 30;

const FILTERS: Record<string, Prisma.ReviewWhereInput> = {
  negative: { positive: false },
  positive: { positive: true },
  hidden: { hiddenAt: { not: null } },
  replied: { sellerReply: { not: null } },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; q?: string; page?: string }>;
}) {
  const { t, day } = await i18n();
  const admin = await requireAdmin();
  const { filter = "", q = "", page } = await searchParams;
  const term = q.trim().slice(0, 100);
  const pageParams = { q: term || undefined, filter: filter || undefined };
  const where: Prisma.ReviewWhereInput = {
    createdAt: adminFrom(admin),
    ...(FILTERS[filter] ?? {}),
    ...(term
      ? {
          OR: [
            { comment: { contains: term, mode: "insensitive" } },
            { product: { title: { contains: term, mode: "insensitive" } } },
            { seller: { storeName: { contains: term, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const info = paginate(await db.review.count({ where }), PER_PAGE, page);
  const reviews = await db.review.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: info.skip,
    take: info.take,
    include: {
      product: { select: { title: true } },
      seller: { select: { id: true, storeName: true } },
      buyer: { select: { id: true, name: true } },
    },
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("تعليقات وتقييمات العملاء")}</h1>
      <form className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={term}
          className="input max-w-sm"
          placeholder={t("ابحث في التعليق أو المنتج أو المتجر")}
        />
        <select name="filter" defaultValue={filter} className="input w-auto">
          <option value="">{t("الكل")}</option>
          <option value="negative">{t("سلبية")}</option>
          <option value="positive">{t("إيجابية")}</option>
          <option value="hidden">{t("مخفية")}</option>
          <option value="replied">{t("التاجر رد عليها")}</option>
        </select>
        <button className="btn-primary">{t("عرض")}</button>
      </form>
      {reviews.map((r) => (
        <section key={r.id} className="card space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-bold">
              <ReviewMark positive={r.positive} /> {r.product.title}
            </h2>
            <Link className="text-sm text-brand-600" href={`/admin/sellers/${r.seller.id}`}>
              {r.seller.storeName}
            </Link>
            <Link className="text-sm text-slate-600" href={`/admin/users/${r.buyer.id}`}>
              {t("من ")}{r.buyer.name}
            </Link>
            {r.hiddenAt && <span className="badge bg-slate-100">{t("مخفي")}</span>}
            <span className="ms-auto text-sm text-slate-500">
              {day(r.createdAt)}
            </span>
          </div>
          {r.comment && <p className="whitespace-pre-wrap">{r.comment}</p>}
          {r.sellerReply && (
            <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm">
              {t("رد التاجر: ")}{r.sellerReply}
            </p>
          )}
          {r.hiddenReason && (
            <p className="text-sm text-slate-500">{t("سبب الإخفاء: ")}{r.hiddenReason}</p>
          )}
          <details>
            <summary className="cursor-pointer text-sm font-semibold">
              {r.hiddenAt ? t("إظهار التقييم") : t("إخفاء التقييم")}
            </summary>
            <ActionForm
              action={changeVisibility}
              button={r.hiddenAt ? t("إظهار التقييم") : t("إخفاء التقييم")}
            >
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="hide" value={String(!r.hiddenAt)} />
              <label className="label">
                {t("سبب الإجراء")}
                <textarea className="input" name="reason" required maxLength={1000} />
              </label>
            </ActionForm>
          </details>
        </section>
      ))}
      {!reviews.length && <p className="text-slate-500">{t("مفيش تقييمات")}</p>}
      <Pager {...info} params={pageParams} />
    </div>
  );
}
