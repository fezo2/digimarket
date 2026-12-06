import Link from "next/link";
import { notFound } from "next/navigation";
import { i18n } from "@/lib/prefs";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { markSupportRead, supportThread } from "@/lib/support";
import { ChatRefresh } from "@/components/chat-refresh";
import { SupportThread } from "@/components/support-thread";
import { sendSupportToSeller } from "../actions";

export default async function SupportWithSeller({
  params,
}: {
  params: Promise<{ sellerId: string }>;
}) {
  const { t, date } = await i18n();
  await requireAdmin();
  const { sellerId } = await params;
  const seller = await db.sellerProfile.findUnique({
    where: { id: sellerId },
    select: { id: true, storeName: true, telegramLinkedAt: true, user: { select: { email: true } } },
  });
  if (!seller) notFound();
  await markSupportRead(seller.id, "admin");
  const messages = await supportThread(seller.id);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">{t("الدعم: ")}{seller.storeName}</h1>
          <p className="text-sm text-slate-500">
            <span dir="ltr">{seller.user.email}</span>
            {" · "}
            {seller.telegramLinkedAt
              ? t("الإشعار بيوصله على تليجرام والإيميل")
              : t("الإشعار بيوصله على الإيميل (مش رابط تليجرام)")}
          </p>
        </div>
        <Link href={`/admin/sellers/${seller.id}`} className="btn-outline">{t("صفحة التاجر")}</Link>
        <Link href="/admin/support" className="btn-outline">{t("كل المحادثات")}</Link>
      </div>
      <ChatRefresh />
      <SupportThread
        action={sendSupportToSeller}
        hidden={{ sellerId: seller.id }}
        otherName={seller.storeName}
        lines={messages.map((m) => ({
          id: m.id,
          mine: m.fromAdmin,
          body: m.body,
          at: date(m.createdAt),
          seen: !!m.readAt,
        }))}
      />
    </div>
  );
}
