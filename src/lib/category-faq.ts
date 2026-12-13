import type { Lang } from "@/content/policies";
import type { PaymentKind } from "@/lib/payments/config";

// The short answer block and FAQ shown on every category page and sent as
// FAQPage structured data. Search engines and AI assistants quote this kind
// of plain, self-contained Q&A ("how much is ChatGPT in Egypt?"), so every
// answer names the category and is built only from live catalog numbers and
// facts that hold for any seller. Nothing here promises a fixed price.

export type CategoryFacts = {
  slug: string;
  name: string;
  // Listed offers, their cheapest and dearest price (piasters), and how many
  // verified stores sell them.
  count: number;
  minPrice: number;
  maxPrice: number;
  sellers: number;
  payment: PaymentKind;
};

// One plain line on what the product is, for the brands people ask about
// most. Kept general on purpose: plans and prices change, these don't.
const ABOUT: Record<string, Record<Lang, string>> = {
  chatgpt: {
    ar: "ChatGPT هو مساعد الذكاء الاصطناعي من OpenAI، والاشتراك المدفوع بيفتح موديلات أقوى وحدود استخدام أعلى من النسخة المجانية.",
    en: "ChatGPT is the AI assistant from OpenAI; a paid plan unlocks stronger models and higher usage limits than the free version.",
  },
  "claude-ai": {
    ar: "Claude هو مساعد الذكاء الاصطناعي من Anthropic، والاشتراك المدفوع أو رصيد الـ API بيدّيك استخدام أكتر للكتابة والبرمجة والتحليل.",
    en: "Claude is the AI assistant from Anthropic; a paid plan or API credit gives you more usage for writing, coding and analysis.",
  },
  gemini: {
    ar: "Gemini هو مساعد الذكاء الاصطناعي من جوجل، والاشتراك المدفوع بيفتح الموديلات الأقوى ومساحة تخزين إضافية.",
    en: "Gemini is Google's AI assistant; a paid plan unlocks the stronger models and extra storage.",
  },
  spotify: {
    ar: "Spotify Premium بيشغّل الأغاني والبودكاست من غير إعلانات، وبيسمح بالتحميل والاستماع من غير إنترنت.",
    en: "Spotify Premium plays music and podcasts with no ads and lets you download them to listen offline.",
  },
  "youtube-premium": {
    ar: "YouTube Premium بيشيل الإعلانات من يوتيوب، وبيسمح بتشغيل الفيديو في الخلفية والتحميل، ومعاه YouTube Music.",
    en: "YouTube Premium removes ads from YouTube, allows background play and downloads, and includes YouTube Music.",
  },
  shahid: {
    ar: "شاهد VIP هو اشتراك منصة MBC للمسلسلات والأفلام العربية والبرامج، من غير إعلانات.",
    en: "Shahid VIP is the MBC platform's subscription for Arabic series, films and shows, without ads.",
  },
  netflix: {
    ar: "Netflix منصة أفلام ومسلسلات، والاشتراك بيختلف حسب الجودة وعدد الشاشات.",
    en: "Netflix is a film and series platform; plans differ by video quality and number of screens.",
  },
  "prime-video": {
    ar: "Prime Video هي منصة أمازون للأفلام والمسلسلات.",
    en: "Prime Video is Amazon's film and series platform.",
  },
  "telegram-premium": {
    ar: "Telegram Premium بيزوّد حدود رفع الملفات وعدد القنوات، وبيضيف مميزات زي تحويل الرسايل الصوتية لنص.",
    en: "Telegram Premium raises file upload and channel limits and adds features such as voice-to-text.",
  },
  nordvpn: {
    ar: "NordVPN خدمة VPN بتشفّر اتصالك بالإنترنت وبتغيّر موقعك الظاهر.",
    en: "NordVPN is a VPN service that encrypts your connection and changes your visible location.",
  },
  expressvpn: {
    ar: "ExpressVPN خدمة VPN بتشفّر اتصالك بالإنترنت وبتغيّر موقعك الظاهر.",
    en: "ExpressVPN is a VPN service that encrypts your connection and changes your visible location.",
  },
  "microsoft-office": {
    ar: "Microsoft Office هو Word وExcel وPowerPoint وباقي برامج مايكروسوفت للمكاتب، كمفتاح تفعيل أو اشتراك Microsoft 365.",
    en: "Microsoft Office is Word, Excel, PowerPoint and Microsoft's other office apps, as a license key or a Microsoft 365 plan.",
  },
  windows: {
    ar: "مفاتيح تفعيل ويندوز بتحوّل نسختك لنسخة أصلية متفعّلة.",
    en: "Windows license keys turn your copy into an activated genuine one.",
  },
  adobe: {
    ar: "برامج Adobe زي Photoshop وIllustrator وPremiere Pro وAcrobat، كاشتراك Creative Cloud أو برنامج واحد.",
    en: "Adobe apps such as Photoshop, Illustrator, Premiere Pro and Acrobat, as a Creative Cloud plan or a single app.",
  },
  canva: {
    ar: "Canva Pro بيفتح كل القوالب والصور والعناصر المدفوعة وأدوات زي إزالة الخلفية.",
    en: "Canva Pro unlocks every premium template, photo and element, and tools such as background removal.",
  },
  capcut: {
    ar: "CapCut Pro بيفتح أدوات وتأثيرات المونتاج المدفوعة في برنامج CapCut.",
    en: "CapCut Pro unlocks the paid editing tools and effects in CapCut.",
  },
  "free-fire-diamonds": {
    ar: "جواهر فري فاير هي العملة اللي بتشتري بيها السكنات والعناصر جوه اللعبة، وبتتشحن على الـ ID بتاعك.",
    en: "Free Fire diamonds are the in-game currency for skins and items, topped up to your player ID.",
  },
  "pubg-uc": {
    ar: "شدات ببجي (UC) هي عملة ببجي موبايل اللي بتشتري بيها الرويال باس والسكنات، وبتتشحن على الـ ID بتاعك.",
    en: "PUBG Mobile UC is the in-game currency for the Royale Pass and skins, topped up to your player ID.",
  },
};

const PAY: Record<PaymentKind, Record<Lang, string>> = {
  cards: {
    ar: "بكارت بنكي (فيزا، ماستركارد، ميزة) أو محفظة إلكترونية زي فودافون كاش، بالجنيه المصري، والطلب بيتأكد تلقائي.",
    en: "With a bank card (Visa, Mastercard, Meeza) or a mobile wallet such as Vodafone Cash, in Egyptian pounds; the order is confirmed automatically.",
  },
  wallets: {
    ar: "بمحفظة الموبايل زي فودافون كاش، بالجنيه المصري ومن غير فيزا، والطلب بيتأكد تلقائي أول ما الدفع ينجح.",
    en: "With a mobile wallet such as Vodafone Cash, in Egyptian pounds and with no Visa card; the order is confirmed as soon as the payment goes through.",
  },
  manual: {
    ar: "بتحويل InstaPay أو محفظة إلكترونية زي فودافون كاش، بالجنيه المصري ومن غير فيزا، والطلب بيتأكد أول ما التحويل يتراجع.",
    en: "By InstaPay or mobile-wallet transfer (such as Vodafone Cash), in Egyptian pounds and with no Visa card; the order is confirmed once the transfer is checked.",
  },
};

export function categoryAbout(slug: string, lang: Lang) {
  return ABOUT[slug]?.[lang];
}

// One sentence with the live offer: how many, from whom, at what prices.
export function categoryOffer(f: CategoryFacts, lang: Lang, money: (p: number) => string) {
  const ar = lang === "ar";
  const range =
    f.minPrice === f.maxPrice
      ? ar ? `بسعر ${money(f.minPrice)}` : `at ${money(f.minPrice)}`
      : ar ? `بأسعار من ${money(f.minPrice)} لحد ${money(f.maxPrice)}` : `priced from ${money(f.minPrice)} to ${money(f.maxPrice)}`;
  return ar
    ? `على ديجي مصر فيه ${f.count} عرض لـ ${f.name} من ${f.sellers} ${f.sellers === 1 ? "تاجر موثّق" : "تجار موثّقين"}، ${range}، والتسليم فوري بعد الدفع.`
    : `Digiegy lists ${f.count} ${f.name} ${f.count === 1 ? "offer" : "offers"} from ${f.sellers} verified ${f.sellers === 1 ? "seller" : "sellers"}, ${range}, delivered instantly after payment.`;
}

// The one-paragraph answer under the category heading.
export function categorySummary(f: CategoryFacts, lang: Lang, money: (p: number) => string) {
  const about = categoryAbout(f.slug, lang);
  const offer = categoryOffer(f, lang, money);
  return about ? `${about} ${offer}` : offer;
}

export function categoryFaq(f: CategoryFacts, lang: Lang, money: (p: number) => string) {
  const ar = lang === "ar";
  return [
    {
      q: ar ? `سعر ${f.name} في مصر كام؟` : `How much is ${f.name} in Egypt?`,
      a: ar
        ? `على ديجي مصر أسعار ${f.name} بتبدأ من ${money(f.minPrice)}${f.maxPrice > f.minPrice ? ` ولحد ${money(f.maxPrice)}` : ""} النهارده، والسعر بيختلف حسب المدة ونوع الحساب (خاص بيك ولا مشترك). رتّب العروض من «الأرخص» عشان تقارن بين التجار.`
        : `On Digiegy, ${f.name} starts at ${money(f.minPrice)}${f.maxPrice > f.minPrice ? ` and goes up to ${money(f.maxPrice)}` : ""} today; the price depends on the duration and whether the account is private or shared. Sort by "Cheapest" to compare sellers.`,
    },
    {
      q: ar ? `أشتري ${f.name} في مصر إزاي من غير فيزا؟` : `How do I buy ${f.name} in Egypt without a Visa card?`,
      a: ar
        ? `اختار العرض المناسب، اضغط اشتري، وادفع ${PAY[f.payment].ar}`
        : `Pick an offer, tap Buy and pay ${PAY[f.payment].en.charAt(0).toLowerCase()}${PAY[f.payment].en.slice(1)}`,
    },
    {
      q: ar ? `${f.name} بيوصلني إمتى؟` : `When do I get ${f.name}?`,
      a: ar
        ? `فوراً بعد تأكيد الدفع: الكود أو بيانات الحساب أو رابط التفعيل بيظهر في صفحة الطلب في «مشترياتي» وبيوصلك على الإيميل، من غير شحن.`
        : `Right after the payment is confirmed: the code, account details or activation link appear on the order page under "My purchases" and are emailed to you. Nothing is shipped.`,
    },
    {
      q: ar ? `لو ${f.name} مشتغلش أعمل إيه؟` : `What if ${f.name} does not work?`,
      a: ar
        ? `كلّم التاجر في شات الطلب، ولو المشكلة متحلّتش افتح شكوى من صفحة الطلب خلال فترة الضمان. فلوس التاجر بتفضل متعلّقة عند ديجي مصر لحد ما الضمان يخلص، ولو الحق معاك فلوسك بترجع.`
        : `Message the seller in the order chat, and if that does not solve it, open a dispute from the order page within the warranty period. The seller's money stays on hold with Digiegy until then, and if you are right you get your money back.`,
    },
  ];
}
