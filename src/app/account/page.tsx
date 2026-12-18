import { i18n } from "@/lib/prefs";
import Link from "next/link";
import { siteHref } from "@/lib/sites";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { orderStatusLabels } from "@/lib/order-snapshot";
import { releaseExpiredOrders } from "@/lib/orders";
import { logout } from "@/app/(auth)/actions";
import { isVerified } from "@/lib/email-verification";
import { paginate } from "@/lib/pagination";
import { Pager } from "@/components/pager";
import { toggleCheckoutReminders, toggleRenewalReminders } from "./reminder-actions";
import { buyerBalance } from "@/lib/buyer-wallet";
import { unlinkTelegramAction } from "./telegram-actions";
import { accountLinkUrl, telegramLinkOf } from "@/lib/telegram-app";
import { isPlaceholderEmail } from "@/lib/telegram-webapp";

const PER_PAGE = 15;

export async function generateMetadata() {
  return { title: (await i18n()).t("حسابي") };
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { t, money } = await i18n();
  const query = await searchParams;
  const user = await requireUser("/account");
  await releaseExpiredOrders();
  const where = { buyerId: user.id };
  const info = paginate(await db.order.count({ where }), PER_PAGE, query.page);
  const orders = await db.order.findMany({
    where,
    orderBy: { createdAt: "desc" },
    skip: info.skip,
    take: info.take,
    include: { items: { select: { title: true, quantity: true } } },
  });
  const balance = await buyerBalance(user.id);

  const telegram = await telegramLinkOf(user.id);
  const telegramOnly = isPlaceholderEmail(user.email);
  const linkUrl = telegram ? null : accountLinkUrl(user.id);

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      {!isVerified(user) && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {t("إيميلك لسه مش متأكد، ومش هتقدر تشتري قبل ما تأكده.")}{" "}
          <Link href="/verify-email?next=/account" className="font-semibold underline">{t("أكّد دلوقتي")}</Link>
        </p>
      )}
      <div>
        <h1 className="text-2xl font-bold">{t("أهلاً ")}{user.name}</h1>
        <p className="text-sm text-slate-500">
          {telegramOnly ? t("حساب تليجرام") : <span dir="ltr">{user.email}</span>}
        </p>
        <div className="mt-1 flex items-center gap-4">
          {/* A Telegram-only account has no password to change. */}
          {!telegramOnly && (
            <Link href="/account/security" className="text-sm font-semibold text-brand-600">{t("تغيير الباسورد")}</Link>
          )}
          <Link href="/account/affiliate" className="text-sm font-semibold text-brand-600">{t("برنامج الإحالة")}</Link>
          {/* The header's log-out button is hidden on phones. */}
          <form action={logout} className="md:hidden">
            <button className="text-sm font-semibold text-red-600">{t("خروج")}</button>
          </form>
        </div>
      </div>
      <Link href="/account/wallet" className="card flex flex-wrap items-center gap-3 p-6 hover:border-brand-300">
        <div className="flex-1">
          <p className="text-sm text-slate-500">{t("رصيدك في الموقع")}</p>
          <p className="text-xl font-bold">{money(balance)}</p>
        </div>
        <span className="text-sm font-semibold text-brand-600">{t("حركة الرصيد ←")}</span>
      </Link>
      <div className="card p-6">
        <h2 className="mb-4 font-bold">{t("مكتبتي (مشترياتي)")}</h2>
        {orders.length === 0 ? (
          <p className="text-sm text-slate-500">
            {t("لسه ماشتريتش حاجة. ")}<Link href="/" className="font-semibold text-brand-600">{t("ابدأ التسوق")}</Link>
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center justify-between py-3 text-sm">
                <Link href={`/account/orders/${o.id}`} className="font-semibold text-brand-600">
                  {t("طلب #")}{o.number} · {o.items.map((i) => i.title).join(t("، "))} · {t(orderStatusLabels[o.status])}
                </Link>
                <span className="font-semibold">{money(o.total)}</span>
              </li>
            ))}
          </ul>
        )}
        <Pager {...info} params={query} className="mt-4" />
      </div>
      {!telegramOnly && (
      <form action={toggleCheckoutReminders} className="card flex flex-wrap items-center gap-3 p-6">
        <input type="hidden" name="off" value={user.checkoutRemindersOffAt ? "0" : "1"} />
        <div className="flex-1">
          <p className="font-semibold">{t("تذكير الدفع")}</p>
          <p className="text-sm text-slate-500">
            {user.checkoutRemindersOffAt
              ? t("مقفول: مش هنفكّرك بالطلبات اللي ماكملتش دفعها.")
              : t("شغال: لو فتحت طلب ومادفعتش، هنبعتلك إيميل واحد نفكّرك بيه.")}
          </p>
        </div>
        <button className="btn-outline">
          {user.checkoutRemindersOffAt ? t("شغّل التذكير") : t("اقفل التذكير")}
        </button>
      </form>
      )}
      {!telegramOnly && (
      <form action={toggleRenewalReminders} className="card flex flex-wrap items-center gap-3 p-6">
        <input type="hidden" name="off" value={user.renewalRemindersOffAt ? "0" : "1"} />
        <div className="flex-1">
          <p className="font-semibold">{t("تنبيه انتهاء الاشتراك")}</p>
          <p className="text-sm text-slate-500">
            {user.renewalRemindersOffAt
              ? t("مقفول: مش هننبّهك قبل ما اشتراكاتك تخلص.")
              : t("شغال: لو اشتريت اشتراك بمدة، هنبعتلك إيميل قبل ما يخلص بيوم عشان تجدده.")}
          </p>
        </div>
        <button className="btn-outline">
          {user.renewalRemindersOffAt ? t("شغّل التنبيه") : t("اقفل التنبيه")}
        </button>
      </form>
      )}
      {(telegram || linkUrl) && (
        <div className="card flex flex-wrap items-center gap-3 p-6">
          <div className="flex-1">
            <p className="font-semibold">{t("تليجرام")}</p>
            <p className="text-sm text-slate-500">
              {telegram
                ? telegram.email
                  ? t("مربوط بحساب @{user}. تنبيهات طلباتك بتوصلك على البوت، وتقدر تشتري من متجر تليجرام.", { user: telegram.email })
                  : t("مربوط. تنبيهات طلباتك بتوصلك على البوت، وتقدر تشتري من متجر تليجرام.")
                : t("اربط حسابك ببوت ديجي مصر عشان توصلك تنبيهات الطلبات وتشتري من جوه تليجرام.")}
            </p>
          </div>
          {linkUrl && (
            <a href={linkUrl} target="_blank" rel="noopener" className="btn-primary">
              {t("اربط تليجرام")}
            </a>
          )}
          {telegram && !telegramOnly && (
            <form action={unlinkTelegramAction}>
              <button className="btn-outline">{t("فك الربط")}</button>
            </form>
          )}
        </div>
      )}
      {!user.seller && (
        <div className="card flex flex-wrap items-center gap-3 p-6">
          <p className="flex-1">{t("عندك منتجات رقمية عايز تبيعها؟")}</p>
          <Link href={siteHref("seller", "/seller/join")} className="btn-primary">{t("ابدأ البيع")}</Link>
        </div>
      )}
    </div>
  );
}
