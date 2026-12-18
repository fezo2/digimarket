import { i18n } from "@/lib/prefs";
import { requireFullAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/action-form";
import { addStaff, removeStaff } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: (await i18n()).t("حسابات الأدمن") };
}

export default async function Admins() {
  const { t } = await i18n();
  const me = await requireFullAdmin();
  const admins = await db.user.findMany({
    where: { role: "ADMIN" },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      adminDataFrom: true,
      suspendedAt: true,
    },
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("حسابات الأدمن")}</h1>
      <p className="text-sm text-slate-500">
        {t("الأدمن المساعد يقدر يعمل كل حاجة الأونر بيعملها ويشوف كل البيانات: يوافق على المنتجات والتجار والتوثيق والتحويلات والسحب، ويتحكم في الحسابات. بس مايقدرش يحذف حاجة، ولا يضيف أو يشيل أدمن، ولا يعمل حاجة على حسابه هو أو متجره أو حساب أدمن تاني.")}
      </p>

      <section className="card space-y-4 p-5">
        <h2 className="font-bold">{t("ضيف أدمن مساعد")}</h2>
        <ActionForm action={addStaff} button={t("ضيف الأدمن")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="label">
              {t("الاسم")}
              <input className="input" name="name" required maxLength={100} />
            </label>
            <label className="label">
              {t("الإيميل")}
              <input className="input" name="email" type="email" dir="ltr" required />
            </label>
            <label className="label">
              {t("باسورد")}
              <input
                className="input"
                name="password"
                type="password"
                autoComplete="new-password"
                dir="ltr"
              />
              <span className="text-xs text-slate-500">
                {t("لو الإيميل ده عنده حساب على الموقع سيب الباسورد فاضي، هيدخل بالباسورد بتاعه.")}
              </span>
            </label>
          </div>
        </ActionForm>
      </section>

      <section className="space-y-3">
        {admins.map((a) => (
          <div key={a.id} className="card space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold">{a.name}</span>
              <span className="text-sm text-slate-500" dir="ltr">
                {a.email}
              </span>
              <span className="badge">
                {a.adminDataFrom ? t("أدمن مساعد") : t("أونر")}
              </span>
              {a.id === me.id && <span className="badge">{t("إنت")}</span>}
              {a.suspendedAt && <span className="badge">{t("موقوف")}</span>}
            </div>
            {a.adminDataFrom && (
              <ActionForm action={removeStaff} button={t("شيل صلاحية الأدمن")}>
                <input type="hidden" name="userId" value={a.id} />
              </ActionForm>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
