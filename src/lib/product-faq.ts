import type { DeliveryType } from "@prisma/client";
import type { Lang } from "@/content/policies";
import type { PaymentKind } from "@/lib/payments/config";

// Short questions and answers shown under every product and sent as
// FAQPage structured data. Search engines and AI assistants quote this kind
// of plain Q&A directly, so each answer names the product and stays true for
// any seller: it is built only from what the product row says.

type ProductFacts = {
  title: string;
  deliveryType: DeliveryType;
  storeName: string;
  holdDays: number;
  payment: PaymentKind;
};

const DELIVERY: Record<DeliveryType, Record<Lang, string>> = {
  UNIQUE_CODES: {
    ar: "الكود أو بيانات الحساب بتظهرلك فوراً بعد تأكيد الدفع",
    en: "The code or account details appear right after the payment is confirmed",
  },
  FILE: {
    ar: "رابط تحميل الملف بيظهرلك فوراً بعد تأكيد الدفع",
    en: "The download link appears right after the payment is confirmed",
  },
  TEXT: {
    ar: "التفاصيل بتظهرلك فوراً بعد تأكيد الدفع",
    en: "The details appear right after the payment is confirmed",
  },
  LINK: {
    ar: "رابط التفعيل بيظهرلك فوراً بعد تأكيد الدفع",
    en: "The activation link appears right after the payment is confirmed",
  },
};

export function productFaq(p: ProductFacts, lang: Lang) {
  const ar = lang === "ar";
  const pay = p.payment === "cards"
    ? ar
      ? "بكارت بنكي (فيزا، ماستركارد، ميزة) أو محفظة إلكترونية، والطلب بيتأكد تلقائي."
      : "With a bank card (Visa, Mastercard, Meeza) or a mobile wallet; the order is confirmed automatically."
    : p.payment === "wallets"
    ? ar
      ? "بمحفظة الموبايل (زي فودافون كاش) من صفحة الدفع، والطلب بيتأكد تلقائي أول ما الدفع ينجح."
      : "With a mobile wallet (such as Vodafone Cash) on the payment page; the order is confirmed automatically once the payment goes through."
    : ar
      ? "بتحويل إنستاباي أو محفظة إلكترونية بالجنيه المصري، وبتكتب رقم العملية والطلب بيتأكد أول ما التحويل يتراجع."
      : "By InstaPay or mobile-wallet transfer in Egyptian pounds; enter the transaction reference and the order is confirmed once it is checked.";
  return [
    {
      q: ar ? `إزاي هستلم ${p.title}؟` : `How do I receive ${p.title}?`,
      a: ar
        ? `${DELIVERY[p.deliveryType].ar} في صفحة الطلب في «مشترياتي»، من غير شحن ولا انتظار.`
        : `${DELIVERY[p.deliveryType].en}, on the order page under "My purchases". Nothing is shipped.`,
    },
    {
      q: ar ? `أدفع تمن ${p.title} إزاي؟` : `How do I pay for ${p.title}?`,
      a: pay,
    },
    {
      q: ar ? "لو المنتج مشتغلش أعمل إيه؟" : "What if it does not work?",
      a: ar
        ? `كلّم ${p.storeName} في شات الطلب، ولو المشكلة متحلّتش افتح شكوى من صفحة الطلب. فلوس التاجر بتفضل متعلّقة عندنا ${p.holdDays} أيام بعد البيع، ولو الحق معاك فلوسك بترجع.`
        : `Message ${p.storeName} in the order chat, and if that does not solve it, open a dispute from the order page. The seller's money stays on hold with us for ${p.holdDays} days after the sale, and if you are right you get it back.`,
    },
    {
      q: ar ? "البائع موثوق؟" : "Is the seller trustworthy?",
      a: ar
        ? `${p.storeName} متحقّق من هويته على ديجي مصر قبل ما يبيع، وتقدر تشوف تقييمات المشترين على المنتج وعلى صفحة المتجر.`
        : `${p.storeName} passed identity verification on Digiegy before selling, and buyer reviews are shown on the product and the store page.`,
    },
  ];
}
