import Link from "next/link";
import { i18n } from "@/lib/prefs";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function generateMetadata() {
  return { title: (await i18n()).t("الدعم") };
}

// Support threads with stores, newest first, plus a store search to start one.
export default async function SupportInbox({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { t, date, num } = await i18n();
  await requireAdmin();
  const q = ((await searchParams).q ?? "").trim().slice(0, 100);
  const [latest, unread, found] = await Promise.all([
    db.supportMessage.groupBy({
      by: ["sellerId"],
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: "desc" } },
      take: 100,
    }),
    db.supportMessage.groupBy({
      by: ["sellerId"],
      where: { fromAdmin: false, readAt: null },
      _count: true,
    }),
    q
      ? db.sellerProfile.findMany({
          where: {
            OR: [
              { storeName: { contains: q, mode: "insensitive" } },
              { slug: q },
              { user: { email: { contains: q, mode: "insensitive" } } },
            ],
          },
          take: 10,
          select: { id: true, storeName: true, user: { select: { email: true } } },
        })
      : [],
  ]);
  const ids = latest.map((l) => l.sellerId);
  const [stores, lastMessages] = await Promise.all([
    db.sellerProfile.findMany({
      where: { id: { in: ids } },
      select: { id: true, storeName: true },
    }),
    Promise.all(
      ids.map((sellerId) =>
        db.supportMessage.findFirst({
          where: { sellerId },
          orderBy: { createdAt: "desc" },
          select: { body: true, fromAdmin: true, createdAt: true },
        }),
      ),
    ),
  ]);
  const name = new Map(stores.map((s) => [s.id, s.storeName]));
  const unreadBy = new Map(unread.map((u) => [u.sellerId, u._count]));
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("الدعم")}</h1>
      <form className="flex flex-wrap gap-2">
        <input
          name="q"
          defaultValue={q}
          className="input max-w-sm"
          placeholder={t("ابعت لتاجر: ابحث باسم المتجر أو الإيميل")}
        />
        <button className="btn-primary">{t("بحث")}</button>
      </form>
      {q && (
        <div className="card divide-y">
          {found.map((s) => (
            <Link key={s.id} href={`/admin/support/${s.id}`} className="flex flex-wrap gap-3 p-4 hover:bg-slate-50">
              <span className="font-semibold">{s.storeName}</span>
              <span className="text-sm text-slate-500" dir="ltr">{s.user.email}</span>
              <span className="ms-auto text-brand-600">{t("ابعت رسالة")}</span>
            </Link>
          ))}
          {!found.length && <p className="p-4 text-slate-500">{t("مفيش متاجر بالاسم ده")}</p>}
        </div>
      )}
      <div className="card divide-y">
        {ids.map((sellerId, i) => {
          const last = lastMessages[i];
          const count = unreadBy.get(sellerId) ?? 0;
          return (
            <Link key={sellerId} href={`/admin/support/${sellerId}`} className="block space-y-1 p-4 hover:bg-slate-50">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">{name.get(sellerId)}</span>
                {count > 0 && (
                  <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white">
                    {num(count)}
                  </span>
                )}
                {last && <span className="ms-auto text-sm text-slate-500">{date(last.createdAt)}</span>}
              </div>
              {last && (
                <p className={`truncate text-sm ${count ? "font-semibold" : "text-slate-500"}`}>
                  {last.fromAdmin && <span className="text-slate-400">{t("أنت: ")}</span>}
                  {last.body}
                </p>
              )}
            </Link>
          );
        })}
        {!ids.length && (
          <p className="p-6 text-slate-500">{t("مفيش محادثات دعم لسه. ابحث عن متجر فوق عشان تبعتله.")}</p>
        )}
      </div>
    </div>
  );
}
