import { i18n } from "@/lib/prefs";
import { requireAdmin } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { savedSupportUrl, supportLink } from "@/lib/support-link";
import { supportHandle, supportUrlForOrder } from "@/lib/support-link-rules";
import { saveSupportLink } from "./actions";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: (await i18n()).t("دعم الزباين") };
}

export default async function BuyerSupportPage() {
  const { t } = await i18n();
  await requireAdmin();
  const [saved, live] = await Promise.all([savedSupportUrl(), supportLink()]);
  const alerts = !!(process.env.ADMIN_TELEGRAM_CHAT_ID && process.env.TELEGRAM_BOT_TOKEN);
  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("دعم الزباين")}</h1>
        <p className="text-sm text-slate-500">
          {t("اللينك اللي الزباين بيكلموا الدعم عليه، غالبًا بوت تيليجرام. بيظهر في أعلى الموقع، والفوتر، وصفحة تواصل معانا، وصفحة الطلب وصفحة التحويل اليدوي.")}
        </p>
      </div>
      <section className="card space-y-3 p-5 text-sm">
        <ActionForm action={saveSupportLink} button={t("حفظ")}>
          <label className="label">
            {t("يوزر بوت الدعم أو اللينك")}
            <input
              className="input mt-1"
              name="supportUrl"
              defaultValue={saved}
              placeholder="@digiegysupportbot"
              dir="ltr"
              maxLength={200}
            />
          </label>
          <p className="text-slate-500">{t("لو سبته فاضي بيستخدم @digiegysupportbot.")}</p>
        </ActionForm>
      </section>
      <section className="card space-y-2 p-5 text-sm">
        <h2 className="font-bold">{t("دلوقتي على الموقع")}</h2>
        {live ? (
          <>
            <p>
              <a href={live} target="_blank" rel="noopener" className="font-semibold text-brand-600 hover:underline" dir="ltr">
                {supportHandle(live)}
              </a>
            </p>
            {supportUrlForOrder(live, 1234) !== live && (
              <p className="text-slate-500">
                {t("في صفحة الطلب، اللينك بيفتح البوت ومعاه رقم الطلب، فأول رسالة توصلك بتبقى كده:")}{" "}
                <code dir="ltr">/start order_1234</code>
              </p>
            )}
          </>
        ) : (
          <p className="text-slate-500">{t("مفيش رابط دعم، فالزرار مش ظاهر.")}</p>
        )}
      </section>
      <section className="card space-y-2 p-5 text-sm">
        <h2 className="font-bold">{t("تنبيه التحويلات اليدوية")}</h2>
        <p className="text-slate-500">
          {alerts
            ? t("كل تحويل يدوي جديد بيوصلك عليه تنبيه على تيليجرام من بوت الموقع، ومعاه لينك صفحة التحويلات.")
            : t("تنبيه التحويلات اليدوية على تيليجرام مقفول. حط ADMIN_TELEGRAM_CHAT_ID في Vercel عشان يوصلك تنبيه مع كل تحويل.")}
        </p>
      </section>
    </div>
  );
}
