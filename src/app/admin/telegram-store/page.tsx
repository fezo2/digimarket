import { i18n } from "@/lib/prefs";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/action-form";
import { TELEGRAM_PROVIDER, miniAppStatus } from "@/lib/telegram-app";
import { connectStore } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: (await i18n()).t("متجر تليجرام") };
}

export default async function TelegramStoreAdminPage() {
  const { t, num } = await i18n();
  await requireAdmin();
  const [status, linked, buyers] = await Promise.all([
    miniAppStatus(),
    db.oAuthAccount.count({ where: { provider: TELEGRAM_PROVIDER } }),
    db.order.count({
      where: {
        status: "PAID",
        buyer: { oauthAccounts: { some: { provider: TELEGRAM_PROVIDER } } },
      },
    }),
  ]);
  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("متجر تليجرام")}</h1>
        <p className="text-sm text-slate-500">
          {t("الزباين يفتحوا المتجر من جوه بوت تليجرام ويشتروا من غير ما يخرجوا. الدخول بيتم بحساب تليجرام بتاعهم تلقائي، والدفع بنفس طرق الموقع.")}
        </p>
      </div>
      {!status.configured ? (
        <p className="card p-5 text-sm text-red-700">{t("TELEGRAM_BOT_TOKEN مش متحط في Vercel.")}</p>
      ) : (
        <section className="card space-y-3 p-5 text-sm">
          <h2 className="font-bold">{t("البوت")}</h2>
          {!status.tokenOk && <p className="text-red-700">{t("تيليجرام رفض التوكن اللي في TELEGRAM_BOT_TOKEN.")}</p>}
          {status.username && (
            <p>
              <a href={`https://t.me/${status.username}`} target="_blank" rel="noopener" className="font-semibold text-brand-600" dir="ltr">
                @{status.username}
              </a>
            </p>
          )}
          <p>
            {status.connected
              ? t("زرار «المتجر» شغال في البوت ✅")
              : t("زرار «المتجر» لسه مش متفعّل في البوت.")}
          </p>
          {status.url && (
            <p className="text-slate-500">
              {t("رابط المتجر:")} <code dir="ltr">{status.url}</code>
            </p>
          )}
          <ActionForm action={connectStore} button={status.connected ? t("حدّث الزرار") : t("فعّل زرار المتجر")}>
            <p className="text-slate-500">
              {t("بيحط زرار «المتجر» جنب خانة الكتابة في البوت لكل الناس، وبيضيف أوامر /shop و /orders.")}
            </p>
          </ActionForm>
        </section>
      )}
      <section className="card space-y-2 p-5 text-sm">
        <h2 className="font-bold">{t("الأرقام")}</h2>
        <p>{t("حسابات مربوطة بتليجرام: {n}", { n: num(linked) })}</p>
        <p>{t("طلبات مدفوعة من حسابات تليجرام: {n}", { n: num(buyers) })}</p>
      </section>
      <section className="card space-y-2 p-5 text-sm text-slate-600">
        <h2 className="font-bold text-slate-800">{t("اختياري: رابط مباشر للمتجر")}</h2>
        <p>
          {t("عشان يبقى عندك رابط زي t.me/DigiegyBot/store تنشره في الجروبات: افتح @BotFather، ابعت /newapp، اختار البوت، وحط رابط المتجر اللي فوق، واختار اسم قصير زي store.")}
        </p>
        <p>
          {t("رابط منتج معيّن: ضيف ?startapp=p_ ورقم المنتج. رابط طلب: ?startapp=o_ ورقم الطلب.")}
        </p>
      </section>
    </div>
  );
}
