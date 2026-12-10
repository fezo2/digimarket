import { db } from "@/lib/db";
import { i18n } from "@/lib/prefs";
import { AI_SOURCE_LABELS, normalizeAiSource } from "@/lib/ai-referral";
import { parsePeriod } from "@/lib/seller-period";
import { Panel } from "@/app/seller/ui";

const DAY = 86400000;

// Paid orders whose buyer came from an AI assistant's answer in the 30 days
// before ordering, for the period picked above (OpenAEO "Measure" step).
export async function AiSources({
  params,
  since,
}: {
  params: Record<string, string | undefined>;
  since?: Date | null;
}) {
  const { t, num, money } = await i18n();
  const period = parsePeriod(params, "7d");
  const clamp = (d: Date | null) => (since && (!d || d < since) ? since : d);
  const from = clamp(period.from) ?? new Date(period.to.getTime() - 30 * DAY);
  const paidAt = { gte: from, lt: period.to };
  const [rows, all] = await Promise.all([
    db.order.groupBy({
      by: ["aiSource"],
      where: { paidAt, aiSource: { not: null } },
      _count: { _all: true },
      _sum: { total: true },
    }),
    db.order.count({ where: { paidAt } }),
  ]);
  const sources = rows
    .map((r) => ({ source: normalizeAiSource(r.aiSource), orders: r._count._all, revenue: r._sum.total ?? 0 }))
    .filter((r) => r.source)
    .sort((a, b) => b.orders - a.orders);
  const aiOrders = sources.reduce((n, r) => n + r.orders, 0);

  return (
    <Panel className="space-y-3">
      <h2 className="text-lg font-bold">{t("مبيعات جاية من الذكاء الاصطناعي")}</h2>
      <p className="text-sm text-slate-500">
        {t("طلبات مدفوعة لزوار دخلوا من إجابة ChatGPT أو Perplexity أو Gemini أو Copilot أو Claude خلال ٣٠ يوم قبل الطلب.")}
      </p>
      {sources.length === 0 ? (
        <p className="text-sm text-slate-500">{t("لسه مفيش طلبات من مساعدات الذكاء الاصطناعي في الفترة دي.")}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-start text-slate-500">
            <tr>
              <th className="px-3 py-2 text-start font-semibold">{t("المصدر")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("طلبات مدفوعة")}</th>
              <th className="px-3 py-2 text-start font-semibold">{t("الإيراد")}</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((r) => (
              <tr key={r.source} className="border-t border-slate-100">
                <td className="px-3 py-2 font-semibold" dir="ltr">{AI_SOURCE_LABELS[r.source!]}</td>
                <td className="px-3 py-2">{num(r.orders)}</td>
                <td className="px-3 py-2">{money(r.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-slate-400">
        {t("{ai} من {all} طلب مدفوع. كتير من زيارات الذكاء الاصطناعي بتوصل من غير مصدر، فالرقم الحقيقي غالباً أكبر.", {
          ai: num(aiOrders),
          all: num(all),
        })}
      </p>
    </Panel>
  );
}
