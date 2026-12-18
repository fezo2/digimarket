import Link from "next/link";
import { i18n } from "@/lib/prefs";
import { requireSeller } from "@/lib/auth";
import { db } from "@/lib/db";
import { SELLER_API } from "@/lib/seller-api/rules";
import { Page, PageTitle, Panel } from "../ui";
import { createKey, resendEvent, revokeKey, toggleExternal, webhookSettings } from "./actions";
import { NewKeyForm, RowAction, WebhookForm } from "./forms";

export async function generateMetadata() {
  return { title: (await i18n()).t("الربط بالـ API") };
}

const EVENT_STATUS: Record<string, string> = {
  pending: "مستني",
  sent: "وصل",
  failed: "فشل",
};

export default async function SellerApiPage() {
  const { t, date, num } = await i18n();
  const { seller } = await requireSeller("OWNER");
  if (seller.kycStatus !== "APPROVED")
    return (
      <Page wide={false}>
        <PageTitle title={t("الربط بالـ API")} />
        <Panel>
          <p>{t("لازم توثّق حسابك الأول عشان تستخدم الـ API.")}</p>
        </Panel>
      </Page>
    );
  const [keys, events, products] = await Promise.all([
    db.sellerApiKey.findMany({
      where: { sellerId: seller.id },
      orderBy: [{ revokedAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      take: 20,
    }),
    db.sellerWebhookEvent.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    db.product.findMany({
      where: {
        sellerId: seller.id,
        deliveryType: "UNIQUE_CODES",
        OR: [{ supplier: null }, { supplier: SELLER_API }],
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, supplier: true, status: true },
      take: 200,
    }),
  ]);
  const orderOf = (payload: string) => {
    try {
      return (JSON.parse(payload) as { order?: { number?: number } }).order?.number;
    } catch {
      return undefined;
    }
  };
  return (
    <Page wide={false}>
      <PageTitle title={t("الربط بالـ API")}>
        <Link href="/seller/api/docs" className="btn-outline">
          {t("التوثيق")}
        </Link>
      </PageTitle>
      <p className="text-slate-600">
        {t("اربط متجرك بنظامك: حدّث الأسعار والأكواد، اقرا الطلبات، واستلم إشعار فوري بكل بيعة على سيرفرك. ولو عايز، نظامك هو اللي يسلّم الأكواد للمشتري تلقائي.")}
      </p>

      <Panel className="space-y-4">
        <h2 className="text-lg font-bold">{t("مفاتيح الـ API")}</h2>
        <NewKeyForm action={createKey} />
        {keys.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-start text-slate-500">
                <tr>
                  <th className="py-2 text-start">{t("الاسم")}</th>
                  <th className="text-start">{t("المفتاح")}</th>
                  <th className="text-start">{t("آخر استخدام")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id} className={`border-t ${k.revokedAt ? "text-slate-400" : ""}`}>
                    <td className="py-2">{k.name}</td>
                    <td>
                      <code dir="ltr">{k.prefix}…</code>
                    </td>
                    <td>{k.lastUsedAt ? date(k.lastUsedAt) : t("لسه")}</td>
                    <td className="text-end">
                      {k.revokedAt ? (
                        t("ملغي")
                      ) : (
                        <RowAction action={revokeKey} id={k.id} label="إلغاء المفتاح" className="btn-danger" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-lg font-bold">{t("Webhook: إشعار البيع على سيرفرك")}</h2>
        <p className="text-sm text-slate-600">
          {t("مع كل طلب مدفوع بنبعت POST لرابطك فيه بيانات الطلب، وموقّع بمفتاح التوقيع عشان تتأكد إنه مننا. لو سيرفرك مردش بنعيد المحاولة لحد 7 مرات.")}
        </p>
        <WebhookForm action={webhookSettings} url={seller.webhookUrl ?? ""} secret={seller.webhookSecret} />
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-lg font-bold">{t("التسليم من نظامك")}</h2>
        <p className="text-sm text-slate-600">
          {t("لمنتجات الأكواد: لو شغّلته، مش هنستخدم الأكواد المخزنة هنا. أول ما المشتري يدفع بنبعت الطلب لرابط الـ Webhook، ونظامك يرد بالأكواد أو يبعتها بعدين على الـ API. لو الطلب متسلّمش خلال ساعة الإدارة بتتنبّه.")}
        </p>
        {!seller.webhookUrl && (
          <p className="text-sm font-semibold text-amber-700">{t("احفظ رابط الـ Webhook الأول")}</p>
        )}
        {products.length === 0 ? (
          <p className="text-sm text-slate-500">{t("مفيش منتجات أكواد لسه.")}</p>
        ) : (
          <ul className="divide-y">
            {products.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0 flex-1 truncate">
                  {p.title}
                  {p.supplier === SELLER_API && (
                    <span className="badge ms-2 bg-emerald-50 text-emerald-700">{t("من نظامك")}</span>
                  )}
                </span>
                <code dir="ltr" className="text-xs text-slate-400">{p.id}</code>
                <RowAction
                  action={toggleExternal}
                  id={p.id}
                  label={p.supplier === SELLER_API ? "رجّعه للأكواد المخزنة" : "سلّمه من نظامي"}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="space-y-4">
        <h2 className="text-lg font-bold">{t("آخر الأحداث")}</h2>
        {events.length === 0 ? (
          <p className="text-sm text-slate-500">{t("لسه مفيش أحداث.")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-2 text-start">{t("الحدث")}</th>
                  <th className="text-start">{t("الطلب")}</th>
                  <th className="text-start">{t("الحالة")}</th>
                  <th className="text-start">{t("المحاولات")}</th>
                  <th className="text-start">{t("الوقت")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const n = orderOf(e.payload);
                  return (
                    <tr key={e.id} className="border-t align-top">
                      <td className="py-2">
                        <code dir="ltr">{e.event}</code>
                      </td>
                      <td>{n ? `#${n}` : "—"}</td>
                      <td>
                        <span
                          className={`badge ${
                            e.status === "sent"
                              ? "bg-emerald-50 text-emerald-700"
                              : e.status === "failed"
                                ? "bg-red-50 text-red-700"
                                : "bg-amber-50 text-amber-800"
                          }`}
                        >
                          {t(EVENT_STATUS[e.status] ?? e.status)}
                        </span>
                        {e.lastError && (
                          <p dir="ltr" className="text-xs text-slate-500">
                            {e.lastError}
                          </p>
                        )}
                      </td>
                      <td>{num(e.attempts)}</td>
                      <td>{date(e.createdAt)}</td>
                      <td className="text-end">
                        {e.event !== "ping" && e.status !== "pending" && (
                          <RowAction action={resendEvent} id={e.id} label="ابعت تاني" />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </Page>
  );
}
