import { i18n } from "@/lib/prefs";
import { adminFrom, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PortalNav } from "@/components/portal-nav";
import { adminSupportUnread } from "@/lib/support";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = await i18n();
  const admin = await requireAdmin();
  const from = adminFrom(admin);
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const [kyc, products, payments, payouts, disputes, flagged, repay, affiliatePayouts, support] = await Promise.all([
    db.kycSubmission.count({ where: { status: "PENDING", submittedAt: from } }),
    db.product.count({ where: { status: "PENDING_REVIEW" } }),
    db.manualPayment.count({ where: { status: "SUBMITTED", createdAt: from } }),
    db.payout.count({ where: { status: "REQUESTED", createdAt: from } }),
    db.dispute.count({ where: { status: "OPEN", createdAt: from } }),
    db.message.count({
      where: {
        flagged: true,
        createdAt: { gte: from && from.gte > weekAgo ? from.gte : weekAgo },
      },
    }),
    db.order.count({
      where: { status: "REFUNDED", refundPaidAt: null, createdAt: from },
    }),
    db.affiliatePayout.count({ where: { status: "REQUESTED", createdAt: from } }),
    adminSupportUnread(),
  ]);
  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col lg:flex-row">
      <PortalNav
        groups={[
          {
            items: [
              { href: "/admin", label: t("نظرة عامة"), icon: "dashboard", exact: true },
              { href: "/admin/analytics", label: t("تحليلات المنتجات"), icon: "chart" },
            ],
          },
          {
            title: t("الفلوس"),
            items: [
              { href: "/admin/payments", label: t("التحويلات اليدوية"), icon: "finance", count: payments },
              { href: "/admin/gateway", label: t("بوابة الدفع"), icon: "bank" },
              { href: "/admin/payouts", label: t("طلبات السحب"), icon: "send", count: payouts },
              { href: "/admin/orders", label: t("الطلبات"), icon: "receipt" },
              { href: "/admin/orders?repay=1", label: t("مرتجعات للتحويل"), icon: "undo", count: repay },
              { href: "/admin/affiliates", label: t("برنامج الإحالة"), icon: "link", count: affiliatePayouts },
            ],
          },
          {
            title: t("الناس"),
            items: [
              { href: "/admin/users", label: t("المستخدمين"), icon: "user" },
              { href: "/admin/sellers", label: t("التجار"), icon: "store" },
              { href: "/admin/kyc", label: t("طلبات التوثيق"), icon: "idcard", count: kyc },
              { href: "/admin/support", label: t("دعم التجار"), icon: "support", count: support },
              { href: "/admin/buyer-support", label: t("دعم الزباين"), icon: "support" },
              { href: "/admin/telegram-store", label: t("متجر تليجرام"), icon: "send" },
            ],
          },
          {
            title: t("المراجعة"),
            items: [
              { href: "/admin/disputes", label: t("الشكاوى"), icon: "disputes", count: disputes },
              { href: "/admin/products", label: t("المنتجات"), icon: "orders", count: products },
              { href: "/admin/reviews", label: t("التقييمات"), icon: "reviews" },
              { href: "/admin/messages", label: t("الرسائل"), icon: "chats", count: flagged },
            ],
          },
          {
            title: t("المنصة"),
            items: [
              { href: "/admin/categories", label: t("الأقسام والعمولات"), icon: "folder" },
              { href: "/admin/news", label: t("إعلانات للتجار"), icon: "megaphone" },
              { href: "/admin/reminders", label: t("تذكير الدفع"), icon: "bell" },
              { href: "/admin/suppliers", label: t("ProdSeller"), icon: "bolt" },
              { href: "/admin/audit", label: t("سجل الإجراءات"), icon: "list" },
              ...(admin.adminDataFrom
                ? []
                : [{ href: "/admin/admins", label: t("حسابات الأدمن"), icon: "key" as const }]),
              { href: "/admin/security", label: t("أمان حسابي"), icon: "lock" },
            ],
          },
        ]}
      />
      <div className="min-w-0 flex-1 px-4 py-6 lg:px-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </div>
    </div>
  );
}
