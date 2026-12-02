import { i18n } from "@/lib/prefs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hiddenFromAdmin, requireAdmin } from "@/lib/auth";
import { communityId } from "@/lib/community-rules";
import { db } from "@/lib/db";
import { orderStatusLabels } from "@/lib/order-snapshot";
import { OrderChat } from "@/components/order-chat";
import { ActionForm } from "@/components/action-form";
import { confirmPaidAndDeliver, retryDelivery } from "../actions";

const manualStatus = {
  SUBMITTED: "مستني المراجعة",
  CONFIRMED: "اتأكد",
  REJECTED: "مرفوض",
};

// Every order opens here, whatever its status. The chat only exists once an
// order is paid, so unpaid or cancelled orders show their details alone.
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { t, money, date } = await i18n();
  const user = await requireAdmin();
  const id = communityId.safeParse((await params).id);
  if (!id.success) notFound();
  const order = await db.order.findUnique({
    where: { id: id.data },
    select: {
      id: true,
      number: true,
      status: true,
      subtotal: true,
      discount: true,
      total: true,
      paidAmount: true,
      paymentProvider: true,
      paymentRef: true,
      payFrom: true,
      payAmount: true,
      createdAt: true,
      expiresAt: true,
      paidAt: true,
      refundedAt: true,
      refundNote: true,
      buyerIp: true,
      buyerCountry: true,
      buyer: { select: { id: true, name: true, email: true } },
      coupon: { select: { code: true } },
      manualPayment: {
        select: { method: true, senderAccount: true, reference: true, status: true },
      },
      items: {
        select: {
          id: true,
          title: true,
          quantity: true,
          total: true,
          commissionAmount: true,
          deliveredAt: true,
          supplierError: true,
          seller: { select: { id: true, storeName: true } },
        },
      },
    },
  });
  if (!order || hiddenFromAdmin(user, order.createdAt)) notFound();
  const canConfirm =
    order.paymentProvider === "manual" &&
    (order.status === "PENDING_PAYMENT" || order.status === "CANCELLED");
  const undelivered =
    order.status === "PAID" &&
    (!order.items.length || order.items.some((i) => !i.deliveredAt));
  const pending =
    order.paymentRef?.startsWith("intent:") ||
    order.paymentRef?.startsWith("session:") ||
    order.paymentRef === "creating";
  const rows: [string, React.ReactNode][] = [
    [t("الحالة"), t(orderStatusLabels[order.status])],
    [t("تاريخ الطلب"), date(order.createdAt)],
    ...(order.status === "PENDING_PAYMENT"
      ? [[t("ينتهي في"), date(order.expiresAt)] as [string, React.ReactNode]]
      : []),
    ...(order.paidAt ? [[t("اتدفع في"), date(order.paidAt)] as [string, React.ReactNode]] : []),
    [
      t("المشتري"),
      <Link key="b" className="underline" href={`/admin/users/${order.buyer.id}`}>
        {order.buyer.name} <span dir="ltr">({order.buyer.email})</span>
      </Link>,
    ],
    [t("المبلغ"), money(order.total)],
    ...(order.discount
      ? [
          [
            t("الخصم"),
            `${money(order.discount)}${order.coupon ? ` (${order.coupon.code})` : ""}`,
          ] as [string, React.ReactNode],
        ]
      : []),
    [t("المدفوع:"), order.paidAmount === null ? t("غير مسجل") : money(order.paidAmount)],
    [t("البوابة"), order.paymentProvider ?? "—"],
    [
      t("مرجع الدفع"),
      pending ? t("بانتظار نتيجة الدفع") : <span dir="ltr">{order.paymentRef ?? "—"}</span>,
    ],
    ...(order.payFrom
      ? [[t("بيدفع من"), <span key="f" dir="ltr">{order.payFrom}</span>] as [string, React.ReactNode]]
      : []),
    ...(order.payAmount !== null
      ? [[t("المبلغ المطلوب تحويله"), money(order.payAmount)] as [string, React.ReactNode]]
      : []),
    ...(order.manualPayment
      ? [
          [
            t("التحويل اليدوي"),
            <Link key="m" className="underline" href="/admin/payments">
              {order.manualPayment.method} · <span dir="ltr">{order.manualPayment.reference}</span> ·{" "}
              {t(manualStatus[order.manualPayment.status])}
            </Link>,
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(order.buyerIp
      ? [
          [
            t("IP المشتري"),
            <span key="ip" dir="ltr">
              {order.buyerIp}
              {order.buyerCountry ? ` (${order.buyerCountry})` : ""}
            </span>,
          ] as [string, React.ReactNode],
        ]
      : []),
    ...(order.refundedAt
      ? [
          [
            t("اتردّت الفلوس"),
            `${date(order.refundedAt)}${order.refundNote ? ` · ${order.refundNote}` : ""}`,
          ] as [string, React.ReactNode],
        ]
      : []),
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          {t("الطلب")} #{order.number}
        </h1>
        <Link className="btn-outline" href={`/admin/orders?order=${order.id}`}>
          {t("الإجراءات")}
        </Link>
      </div>
      {canConfirm && (
        <section className="card space-y-3 border-emerald-400 p-5">
          <h2 className="text-lg font-bold">{t("الفلوس وصلتك؟")}</h2>
          <p>
            {t("لو المشتري حوّل {amount} على المحفظة أو إنستاباي وشفت التحويل بنفسك، أكّد هنا والمنتج هيتسلّم له على طول.", {
              amount: money(order.total),
            })}
          </p>
          {order.status === "CANCELLED" && (
            <p className="text-amber-700">
              {t("الطلب ده اتلغى. التأكيد هيرجّعه ويسلّمه لو المخزون لسه موجود.")}
            </p>
          )}
          <ActionForm action={confirmPaidAndDeliver} button={t("استلمت الفلوس، أكّد وسلّم")}>
            <input type="hidden" name="id" value={order.id} />
            <label className="label">
              {t("ملاحظة (اختياري، مثلاً رقم العملية)")}
              <input className="input" name="note" maxLength={500} dir="auto" />
            </label>
          </ActionForm>
        </section>
      )}
      {undelivered && (
        <section className="card space-y-3 border-red-400 p-5">
          <p className="font-bold text-red-700">{t("مدفوع من غير تسليم — محتاج مراجعة")}</p>
          <ActionForm action={retryDelivery} button={t("إعادة التسليم")}>
            <input type="hidden" name="id" value={order.id} />
          </ActionForm>
        </section>
      )}
      <section className="card p-5">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[max-content_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-slate-500">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              {[t("المنتج"), t("التاجر"), t("الكمية"), t("المبلغ"), t("العمولة"), t("التسليم")].map(
                (h) => (
                  <th key={h} className="p-3 text-start">
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {order.items.map((i) => (
              <tr key={i.id} className="border-t">
                <td className="p-3">{i.title}</td>
                <td className="p-3">
                  <Link className="underline" href={`/admin/sellers/${i.seller.id}`}>
                    {i.seller.storeName}
                  </Link>
                </td>
                <td className="p-3">{i.quantity}</td>
                <td className="p-3">{money(i.total)}</td>
                <td className="p-3">{money(i.commissionAmount)}</td>
                <td className="p-3">
                  {i.deliveredAt ? date(i.deliveredAt) : t("لسه ما اتسلمش")}
                  {i.supplierError && <p className="text-red-700">{i.supplierError}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {["PAID", "REFUNDED"].includes(order.status) ? (
        <OrderChat userId={user.id} orderId={order.id} />
      ) : (
        <p className="text-slate-500">
          {t("المحادثة بتفتح بعد ما الطلب يتدفع.")}
        </p>
      )}
    </div>
  );
}
