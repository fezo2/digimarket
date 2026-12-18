import { i18n } from "@/lib/prefs";
import { amountDue } from "@/lib/orders";
import Link from "next/link";
import { adminFrom, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { ActionForm } from "@/components/action-form";
import { Pager } from "@/components/pager";
import { paginate } from "@/lib/pagination";
import { handleManualPayment, saveWalletBalance, vouchNotice } from "./actions";

const statusLabels = {
  SUBMITTED: "مستني المراجعة",
  CONFIRMED: "اتأكد",
  REJECTED: "اترفض",
} as const;
const PER_PAGE = 30;
const methodLabels = { INSTAPAY: "إنستاباي", WALLET: "محفظة موبايل" } as const;

export default async function AdminManualPayments({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const { t, money, date } = await i18n();
  const admin = await requireAdmin();
  const from = adminFrom(admin);
  const query = await searchParams;
  if (query.status === "AUTO") return <AutoNotices from={from} page={query.page} />;
  const status =
    query.status === "CONFIRMED" || query.status === "REJECTED"
      ? query.status
      : "SUBMITTED";
  const where = { status: status as "SUBMITTED" | "CONFIRMED" | "REJECTED", createdAt: from };
  const info = paginate(await db.manualPayment.count({ where }), PER_PAGE, query.page);
  const payments = await db.manualPayment.findMany({
    where,
    orderBy: { createdAt: status === "SUBMITTED" ? "asc" : "desc" },
    skip: info.skip,
    take: info.take,
    include: {
      order: {
        select: {
          id: true,
          number: true,
          total: true,
      walletAmount: true,
          status: true,
          reviewReason: true,
          buyer: { select: { name: true } },
        },
      },
    },
  });
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("التحويلات اليدوية")}</h1>
      <p>
        {t("قبل التأكيد افتح تطبيق البنك أو المحفظة واتأكد إن المبلغ ورقم العملية وصلوا فعلًا. صورة الإيصال لوحدها مش دليل.")}
      </p>
      <nav className="flex gap-3">
        {Object.entries(statusLabels).map(([key, label]) => (
          <Link
            className="btn-outline"
            aria-current={key === status ? "page" : undefined}
            key={key}
            href={`?status=${key}`}
          >
            {t(label)}
          </Link>
        ))}
        <Link className="btn-outline" href="?status=AUTO">
          {t("رسايل التحويل (تلقائي)")}
        </Link>
      </nav>
      {payments.map((p) => (
        <section className="card space-y-3 p-5" key={p.id}>
          <h2 className="text-xl font-bold">
            {t("طلب #")}{p.order.number} · {money(amountDue(p.order))}
          </h2>
          <p>
            {t("المشتري: ")}{p.order.buyer.name} ·{" "}
            {date(p.createdAt)}
          </p>
          <p>
            {t(methodLabels[p.method])}{t(" من:")}{" "}
            <span dir="ltr">{p.senderAccount}</span>
          </p>
          <p>
            {t("رقم العملية:")}{" "}
            <span dir="ltr" className="font-mono font-bold">
              {p.reference}
            </span>
          </p>
          <a
            className="btn-outline"
            href={`/api/admin/files/${p.receiptKey}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("صورة الإيصال")}
          </a>
          {p.status !== "SUBMITTED" && (
            <p>
              {t(statusLabels[p.status])}
              {p.receivedAmount !== null &&
                t(" · المبلغ اللي وصل {amount}", { amount: money(p.receivedAmount) })}
              {p.reviewNote && ` · ${p.reviewNote}`}
            </p>
          )}
          {p.order.reviewReason && (
            <p className="font-bold text-red-700">
              {t("الطلب محتاج مراجعة: ")}{p.order.reviewReason}{" "}
              <Link className="underline" href="/admin/orders">
                {t("الطلبات")}
              </Link>
            </p>
          )}
          {p.status === "SUBMITTED" && (
            <div className="grid gap-5 sm:grid-cols-2">
              <ActionForm action={handleManualPayment} button={t("تأكيد الدفع")}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="decision" value="confirm" />
                <label className="label">
                  {t("المبلغ اللي وصل فعلًا بالجنيه")}
                  <input
                    className="input"
                    name="amount"
                    dir="ltr"
                    required
                    defaultValue={(amountDue(p.order) / 100).toFixed(2)}
                  />
                </label>
                <label className="label">
                  {t("ملاحظة (اختياري)")}
                  <input className="input" name="note" maxLength={500} />
                </label>
              </ActionForm>
              <ActionForm action={handleManualPayment} button={t("رفض التحويل")}>
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="decision" value="reject" />
                <label className="label">
                  {t("سبب الرفض (المشتري هيشوفه)")}
                  <textarea
                    className="input"
                    name="note"
                    required
                    maxLength={500}
                  />
                </label>
              </ActionForm>
            </div>
          )}
        </section>
      ))}
      {!payments.length && <p>{t("مفيش تحويلات بالحالة دي.")}</p>}
      <Pager {...info} params={{ status: query.status }} />
    </div>
  );
}

const noticeLabels = {
  MATCHED: "اتأكد تلقائي",
  HELD: "مستني تأكيدك",
  UNMATCHED: "مش مربوط بطلب",
  IGNORED: "اتجاهل",
} as const;

async function AutoNotices({ from, page }: { from?: { gte: Date }; page?: string }) {
  const { t, money, date } = await i18n();
  const info = paginate(await db.paymentNotice.count({ where: { createdAt: from } }), PER_PAGE, page);
  const notices = await db.paymentNotice.findMany({
    where: { createdAt: from },
    orderBy: { createdAt: "desc" },
    skip: info.skip,
    take: info.take,
  });
  const anchor = await db.paymentNotice.findFirst({
    where: { trusted: true, balance: { not: null } },
    orderBy: { createdAt: "desc" },
    select: { balance: true, createdAt: true },
  });
  const orders = await db.order.findMany({
    where: { id: { in: notices.flatMap((n) => (n.orderId ? [n.orderId] : [])) } },
    select: { id: true, number: true, status: true },
  });
  const byId = new Map(orders.map((o) => [o.id, o]));
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">{t("رسايل التحويل (تلقائي)")}</h1>
      <p>
        {t("كل رسالة تحويل وصلت من موبايلك. اللي مش مربوطة بطلب: شوف المبلغ وأكد الطلب يدوي من صفحة الطلبات أو انتظر المشتري يبعت الإيصال.")}
      </p>
      <Link className="btn-outline" href="?status=SUBMITTED">
        {t("رجوع للتحويلات اليدوية")}
      </Link>
      <section className="card space-y-3 p-5">
        <p className="font-bold">
          {anchor?.balance != null
            ? t("آخر رصيد مؤكد للمحفظة: {amount}", { amount: money(anchor.balance) })
            : t("لسه مفيش رصيد مؤكد، فكل التحويلات هتستنى تأكيدك.")}
        </p>
        <p className="text-sm">
          {t("الطلب بيتأكد لوحده بس لو رصيد الرسالة = آخر رصيد مؤكد + المبلغ، فالرسالة المزوّرة مش بتعدّي. لو صرفت من المحفظة، اكتب رصيدك الحالي هنا أو أكد أول تحويل بعدها.")}
        </p>
        <ActionForm action={saveWalletBalance} button={t("حفظ الرصيد")}>
          <label className="label">
            {t("رصيد المحفظة دلوقتي بالجنيه")}
            <input className="input" name="balance" dir="ltr" required />
          </label>
        </ActionForm>
      </section>
      {notices.map((n) => {
        const order = n.orderId ? byId.get(n.orderId) : undefined;
        return (
          <section className="card space-y-2 p-5" key={n.id}>
            <p className="font-bold">
              {t(noticeLabels[n.status])}
              {n.amount !== null && ` · ${money(n.amount)}`}
              {order && ` · ${t("طلب #")}${order.number}`}
              {` · ${date(n.createdAt)}`}
            </p>
            {n.note && <p className="text-sm">{n.note}</p>}
            {n.balance !== null && (
              <p className="text-sm">
                {t("الرصيد في الرسالة: {amount}", { amount: money(n.balance) })}
                {n.trusted && ` · ${t("مؤكد")}`}
              </p>
            )}
            {(n.status === "HELD" || (n.status === "UNMATCHED" && !n.trusted)) && (
              <ActionForm
                action={vouchNotice}
                button={
                  n.status === "HELD"
                    ? t("الفلوس وصلت فعلًا، أكد الطلب")
                    : t("الرسالة دي حقيقية")
                }
              >
                <input type="hidden" name="id" value={n.id} />
              </ActionForm>
            )}
            {n.sender && (
              <p className="text-sm" dir="ltr">
                {n.sender}
              </p>
            )}
            <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-sm">
              {n.text}
            </p>
          </section>
        );
      })}
      {!notices.length && <p>{t("لسه مفيش رسايل وصلت.")}</p>}
      <Pager {...info} params={{ status: "AUTO" }} />
    </div>
  );
}
