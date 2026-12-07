import { i18n } from "@/lib/prefs";
import { requireAdmin } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { savedSupportUrl, supportLink } from "@/lib/support-link";
import { supportHandle, supportUrlForOrder } from "@/lib/support-link-rules";
import { connectBot, saveSupportLink } from "./actions";
import { supportBotStatus } from "@/lib/support-bot";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: (await i18n()).t("دعم الزباين") };
}

export default async function BuyerSupportPage() {
  const { t } = await i18n();
  await requireAdmin();
  const [saved, live, bot] = await Promise.all([savedSupportUrl(), supportLink(), supportBotStatus()]);
  const alerts =
    !!(process.env.ADMIN_TELEGRAM_CHAT_ID && process.env.TELEGRAM_BOT_TOKEN) ||
    (bot.configured && bot.tokenOk && !!bot.admin);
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
      <section className="card space-y-3 p-5 text-sm">
        <h2 className="font-bold">{t("بوت الدعم")}</h2>
        {!bot.configured ? (
          <p className="text-slate-500">
            {t("البوت لسه مش متوصّل. خد التوكن من @BotFather (أمر /token) وحطه في Vercel باسم SUPPORT_BOT_TOKEN، واعمل Redeploy، وارجع هنا.")}
          </p>
        ) : !bot.tokenOk ? (
          <p className="rounded-lg bg-red-50 p-3 text-red-800">{t("التوكن اللي في SUPPORT_BOT_TOKEN غلط، تيليجرام رفضه.")}</p>
        ) : (
          <>
            <p>
              <span dir="ltr" className="font-semibold">@{bot.username}</span>{" · "}
              {bot.connected ? (
                <span className="font-semibold text-emerald-700">{t("متربط وشغال")}</span>
              ) : (
                <span className="font-semibold text-amber-700">{t("مش متربط بالموقع")}</span>
              )}
            </p>
            {!bot.admin ? (
              <div className="space-y-2 rounded-lg bg-amber-50 p-3">
                <p>{t("البوت لسه مش عارف حسابك، فرسايل الزباين مش هتوصلك. افتح اللينك ده من تيليجرام بتاعك واضغط Start:")}</p>
                {bot.adminLink && (
                  <a href={bot.adminLink} target="_blank" rel="noopener" className="btn-primary">
                    {t("سجّل حسابي في البوت")}
                  </a>
                )}
              </div>
            ) : (
              <p className="text-slate-500">
                {t("رسايل الزباين بتوصل لحسابك على تيليجرام.")}{" "}
                {bot.adminLink && (
                  <a href={bot.adminLink} target="_blank" rel="noopener" className="font-semibold text-brand-600 hover:underline">
                    {t("غيّر الحساب")}
                  </a>
                )}
              </p>
            )}
            {bot.lastError && (
              <p className="text-red-700" dir="ltr">{bot.lastError}</p>
            )}
            {!bot.connected && (
              <ActionForm action={connectBot} button={t("اربط البوت بالموقع")} />
            )}
            <ul className="list-disc space-y-1 ps-5 text-slate-500">
              <li>{t("أي رسالة من زبون بتوصلك على تيليجرام ومعاها بيانات الطلب ولينك تأكيد التحويل.")}</li>
              <li>{t("عشان ترد على زبون اعمل Reply على رسالته في تيليجرام، والرد بيوصله من البوت.")}</li>
              <li>{t("لما تأكد أو ترفض تحويل يدوي، البوت بيبلّغ الزبون اللي سأل عن الطلب ده لوحده.")}</li>
            </ul>
          </>
        )}
      </section>
      <section className="card space-y-2 p-5 text-sm">
        <h2 className="font-bold">{t("تنبيه التحويلات اليدوية")}</h2>
        <p className="text-slate-500">
          {alerts
            ? t("كل تحويل يدوي جديد بيوصلك عليه تنبيه على تيليجرام، ومعاه لينك صفحة التحويلات.")
            : t("تنبيه التحويلات اليدوية مقفول. سجّل حسابك في بوت الدعم من فوق، وهيوصلك تنبيه مع كل تحويل.")}
        </p>
      </section>
    </div>
  );
}
