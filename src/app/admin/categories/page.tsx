import { i18n } from "@/lib/prefs";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { updateCommission } from "../actions";
import { ActionForm } from "@/components/action-form";
import { addCategory, removeCategory } from "./actions";

export async function generateMetadata() {
  return { title: (await i18n()).t("الأقسام والعمولات") };
}

export default async function CategoriesAdmin() {
  const { t, cat } = await i18n();
  const admin = await requireAdmin();
  const categories = await db.category.findMany({
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }],
    include: { parent: { select: { nameAr: true } }, _count: { select: { products: true, children: true } } },
  });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("الأقسام والعمولات")}</h1>
      <p className="text-sm text-slate-600">{t("عمولة المنصة بتتحسب على كل بيعة حسب قسم المنتج، وبتتثبّت على الطلب وقت الشراء.")}</p>
      <section className="card space-y-3 p-5">
        <h2 className="font-bold">{t("إضافة قسم")}</h2>
        <ActionForm action={addCategory} button={t("أضف القسم")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="label">
              {t("الاسم بالعربي")}
              <input name="nameAr" required maxLength={60} className="input" />
            </label>
            <label className="label">
              {t("الاسم بالإنجليزي")}
              <input name="nameEn" required maxLength={60} className="input" dir="ltr" />
            </label>
            <label className="label">
              {t("جوا قسم")}
              <select name="parentId" className="input" defaultValue="">
                <option value="">{t("قسم رئيسي جديد")}</option>
                {categories
                  .filter((c) => !c.parentId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>{cat(c)}</option>
                  ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="label">
                {t("أيقونة (إيموجي، اختياري)")}
                <input name="icon" maxLength={8} className="input" />
              </label>
              <label className="label">
                {t("العمولة %")}
                <input name="percent" type="number" step="0.5" min={0} max={50} required defaultValue={10} className="input" dir="ltr" />
              </label>
            </div>
          </div>
        </ActionForm>
      </section>
      <div className="card divide-y divide-slate-100">
        {categories.map((c) => (
          <form key={c.id} action={updateCommission} className="flex flex-wrap items-center gap-3 p-4">
            <input type="hidden" name="id" value={c.id} />
            <span className="text-xl">{c.icon}</span>
            <div className="flex-1">
              <p className="font-semibold">{cat(c)}</p>
              <p className="text-xs text-slate-500">
                {c.parent ? t("جوا {nameAr} · ", { nameAr: cat(c.parent) }) : ""}
                {c._count.products}{t(" منتج")}
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              {t("العمولة")}
              <input
                name="percent"
                type="number"
                step="0.5"
                min={0}
                max={50}
                defaultValue={c.commissionBps / 100}
                className="input w-24"
                dir="ltr"
              />
              %
            </label>
            <button className="btn-outline">{t("حفظ")}</button>
            {!admin.adminDataFrom && !c._count.products && !c._count.children && (
              <button formAction={removeCategory} className="btn-danger">{t("احذف")}</button>
            )}
          </form>
        ))}
      </div>
    </div>
  );
}
