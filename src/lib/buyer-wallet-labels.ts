// How each wallet entry type reads in the buyer's and admin's history.
export const walletEntryLabels = {
  REFUND: "استرداد",
  PAYMENT: "دفع طلب",
  PAYMENT_RETURN: "رجوع رصيد طلب ملغي",
  ADJUSTMENT: "تعديل من الإدارة",
} as const;
