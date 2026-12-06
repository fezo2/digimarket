import { i18n } from "@/lib/prefs";
import { requireSeller } from "@/lib/auth";
import { markSupportRead, supportThread } from "@/lib/support";
import { ChatRefresh } from "@/components/chat-refresh";
import { SupportThread } from "@/components/support-thread";
import { sendSupport } from "./actions";

export async function generateMetadata() {
  return { title: (await i18n()).t("الدعم") };
}

export default async function SellerSupport() {
  const { t, date } = await i18n();
  const { seller } = await requireSeller("MESSAGES");
  await markSupportRead(seller.id, "seller");
  const messages = await supportThread(seller.id);
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 lg:p-6">
      <div>
        <h1 className="text-2xl font-bold">{t("الدعم")}</h1>
        <p className="text-sm text-slate-500">
          {t("محادثتك مع إدارة ديجي مصر. لما الإدارة تبعتلك رسالة بيوصلك إشعار على تليجرام والإيميل.")}
        </p>
      </div>
      <ChatRefresh />
      <SupportThread
        action={sendSupport}
        hidden={{}}
        otherName={t("إدارة ديجي مصر")}
        lines={messages.map((m) => ({
          id: m.id,
          mine: !m.fromAdmin,
          body: m.body,
          at: date(m.createdAt),
          seen: !!m.readAt,
        }))}
      />
    </div>
  );
}
