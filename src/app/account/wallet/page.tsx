import { i18n } from "@/lib/prefs";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { buyerBalance } from "@/lib/buyer-wallet";
import { walletEntryLabels } from "@/lib/buyer-wallet-labels";
import { releaseExpiredOrders } from "@/lib/orders";
import { paginate } from "@/lib/pagination";
import { Pager } from "@/components/pager";

const PER_PAGE = 20;

export async function generateMetadata() {
  return { title: (await i18n()).t("رصيدي") };
}

export default async function WalletPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const { t, money, date } = await i18n();
  const query = await searchParams;
  const user = await requireUser("/account/wallet");
  // Gives back the wallet part of any order that just expired.
  await releaseExpiredOrders();
  const where = { userId: user.id };
  const [balance, count] = await Promise.all([
    buyerBalance(user.id),
    db.buyerWalletEntry.count({ where }),
  ]);
  const info = paginate(count, PER_PAGE, query.page);
  const entries = await db.buyerWalletEntry.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: info.skip,
    take: info.take,
    select: {
      id: true,
      type: true,
      amount: true,
      note: true,
      createdAt: true,
      order: { select: { id: true, number: true } },
    },
  });
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Link href="/account" className="text-sm font-semibold text-brand-600">
        {t("← حسابي")}
      </Link>
      <section className="card space-y-2 p-6">
        <h1 className="text-sm text-slate-500">{t("رصيدك في الموقع")}</h1>
        <p className="text-3xl font-bold">{money(balance)}</p>
        <p className="text-sm text-slate-600">
          {t("لما يحصل استرداد لطلب، الفلوس بتنزل هنا. الرصيد بيتخصم لوحده من أي طلب جديد وتدفع الباقي بس.")}
        </p>
      </section>
      <section className="card p-6">
        <h2 className="mb-4 font-bold">{t("حركة الرصيد")}</h2>
        {entries.length === 0 ? (
          <p className="text-sm text-slate-500">{t("مفيش حركات لسه.")}</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className="font-semibold">{t(walletEntryLabels[e.type])}</span>
                {e.order && (
                  <Link href={`/account/orders/${e.order.id}`} className="text-brand-600">
                    {t("طلب #")}{e.order.number}
                  </Link>
                )}
                <span className="text-slate-500">{date(e.createdAt)}</span>
                <span
                  dir="ltr"
                  className={`ms-auto font-semibold ${e.amount > 0 ? "text-emerald-700" : "text-slate-700"}`}
                >
                  {e.amount > 0 ? "+" : "−"}
                  {money(Math.abs(e.amount))}
                </span>
                {e.type === "ADJUSTMENT" && e.note && (
                  <p className="w-full text-slate-500">{e.note}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        <Pager {...info} params={query} className="mt-4" />
      </section>
    </div>
  );
}
