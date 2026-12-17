import { i18n } from "@/lib/prefs";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { deliveryLabels, statusLabels } from "@/lib/product-input";
import { SELLER_TIERS } from "@/lib/config";
import { ReviewForm } from "../review-form";
import { PauseForm } from "../pause-form";
import { ActionForm } from "@/components/action-form";
import { changeProductCategory } from "../../categories/actions";

export default async function ProductReview({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { t, money, cat } = await i18n();
  await requireAdmin();
  const { id } = await params;
  // Delivery secrets and stock code contents are deliberately absent from this query.
  const p = await db.product.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      description: true,
      imageUrl: true,
      price: true,
      compareAtPrice: true,
      minQty: true,
      maxQty: true,
      warrantyDays: true,
      status: true,
      reviewNote: true,
      salesEnabled: true,
      deliveryType: true,
      supplier: true,
      supplierStock: true,
      categoryId: true,
      category: { select: { nameAr: true, nameEn: true } },
      seller: { select: { storeName: true, type: true } },
      options: {
        orderBy: { sortOrder: "asc" },
        include: { values: { orderBy: { sortOrder: "asc" } } },
      },
      quantityDiscounts: true,
      _count: { select: { stock: { where: { status: "AVAILABLE" } } } },
    },
  });
  if (!p) notFound();
  const categories = await db.category.findMany({
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
    select: { id: true, nameAr: true, nameEn: true, parentId: true },
  });
  const roots = categories.filter((c) => !c.parentId);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{p.title}</h1>
      <div className="card space-y-4 p-6">
        <p>
          {p.seller.storeName} — {t(SELLER_TIERS[p.seller.type].label)}
        </p>
        <p>
          {cat(p.category)} — {t(statusLabels[p.status])}
        </p>
        {p.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.imageUrl} alt={p.title} className="max-h-72 rounded-xl" />
        )}
        <p className="whitespace-pre-line">{p.description}</p>
        <p>
          {money(p.price)}
          {p.compareAtPrice && <>{t("— قبل الخصم: ")}{money(p.compareAtPrice)}</>}
        </p>
        <p>
          {t("الكمية: من ")}{p.minQty}{t(" لـ ")}{p.maxQty}
        </p>
        <p>
          {deliveryLabels[p.deliveryType]}{t(" — المخزون المتاح: ")}{p.supplier === "seller-api" ? t("∞ (من نظام البائع عن طريق الـ API)") : p.supplier ? `${p.supplierStock ?? "?"} (ProdSeller)` : p._count.stock}
        </p>
        <p>
          {t("الضمان: ")}
          {p.warrantyDays === null
            ? t("مش محدد")
            : p.warrantyDays > 0
              ? t("{n} يوم", { n: p.warrantyDays })
              : t("بدون ضمان")}
        </p>
        <p>{t("المبيعات: ")}{p.salesEnabled ? t("شغالة") : t("متوقفة")}</p>
        {p.options.map((o) => (
          <div key={o.id}>
            <h2 className="font-bold">
              {o.name} ({o.required ? t("مطلوب") : t("اختياري")})
            </h2>
            {o.kind === "text" ? (
              <p>{t("نص يكتبه المشتري")}</p>
            ) : (
              o.values.map((v) => (
                <p key={v.id}>
                  {v.label}{t(" — فرق السعر ")}{money(v.priceDelta)}
                </p>
              ))
            )}
          </div>
        ))}
        {p.quantityDiscounts.map((d) => (
          <p key={d.id}>
            {t("من ")}{d.minQty}{t(" قطعة: خصم ")}{d.percentOff}%
          </p>
        ))}
      </div>
      {p.status === "PENDING_REVIEW" && <ReviewForm id={p.id} />}
      <section className="card space-y-3 p-6">
        <h2 className="font-bold">{t("قسم المنتج")}</h2>
        <ActionForm action={changeProductCategory} button={t("انقل المنتج")}>
          <input type="hidden" name="productId" value={p.id} />
          <label className="label">
            {t("القسم")}
            <select name="categoryId" className="input" defaultValue={p.categoryId}>
              {roots.map((r) => (
                <optgroup key={r.id} label={cat(r)}>
                  <option value={r.id}>{cat(r)} {t("(عام)")}</option>
                  {categories
                    .filter((c) => c.parentId === r.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>{cat(c)}</option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
        </ActionForm>
      </section>
      {(p.status === "ACTIVE" || p.status === "PAUSED") && (
        <section className="card space-y-3 p-6">
          <h2 className="font-bold">{t("تشغيل المنتج")}</h2>
          {p.status === "PAUSED" ? (
            <p className="rounded-xl bg-red-50 p-3 text-sm text-red-800">
              {t("المنتج موقوف من الإدارة ومش ظاهر للمشترين. التاجر يقدر يعدّله بس مش يقدر يشغّله، فراجع المحتوى قبل ما تشغّله.")}
              {p.reviewNote && <> {t("السبب: ")}{p.reviewNote}</>}
            </p>
          ) : (
            <p className="text-sm text-slate-500">
              {t("لو وقفته هيختفي من الموقع ومحدش هيقدر يشتريه لحد ما ترجّعه. الطلبات القديمة شغالة عادي.")}
            </p>
          )}
          <PauseForm id={p.id} paused={p.status === "PAUSED"} withReason />
        </section>
      )}
    </div>
  );
}
