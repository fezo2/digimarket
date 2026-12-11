// Buyer guides (/guides/<slug>): one page per question Egyptian buyers ask
// AI assistants and search engines, e.g. "how do I pay for ChatGPT without a
// Visa card". Found by the OpenAEO audit (docs in .claude/skills/openaeo):
// AI answers quote stores that have such pages. Prices are never written
// here; each guide lists the live products of its categories instead.

import type { Lang } from "./policies";
import AUTO_GUIDES from "./guides-auto.json";

type Text = Record<Lang, string>;

export type Guide = {
  slug: string;
  title: Text;
  description: Text;
  // Category slugs whose cheapest listed products the page shows.
  categories: string[];
  sections: { heading: Text; paragraphs: Text[] }[];
  faqs: { q: Text; a: Text }[];
  // For sellers instead of buyers: links to seller sign-up, no products.
  forSellers?: boolean;
  // Day the marketing agent published it (YYYY-MM-DD); hand-written guides
  // have none and use HAND_UPDATED.
  published?: string;
};

const HAND_UPDATED = "2026-12-10";

// The facts every buyer guide repeats, kept in one place.
const PAY: Text = {
  ar: "بتدفع بالجنيه المصري من محفظتك الإلكترونية (زي فودافون كاش) أو بـ InstaPay، من غير فيزا ولا كارت بنكي دولي.",
  en: "You pay in Egyptian pounds from your mobile wallet (such as Vodafone Cash) or by InstaPay, with no Visa or international bank card.",
};
const SAFE: Text = {
  ar: "كل تاجر على ديجي مصر متحقّق من هويته، وفلوسه بتفضل متعلّقة عندنا فترة الضمان. لو المنتج مش شغّال زي الوصف، تفتح شكوى من صفحة الطلب وتسترد فلوسك.",
  en: "Every seller on Digiegy is identity-verified, and their money stays on hold with us during the warranty period. If the product does not work as described, open a dispute from the order page and get your money back.",
};
const DELIVERY: Text = {
  ar: "أغلب المنتجات بتتسلّم تلقائياً أول ما الدفع يتأكد: الكود أو بيانات الحساب بتظهر في صفحة الطلب وبتوصلك على الإيميل.",
  en: "Most products are delivered automatically once payment is confirmed: the code or account details appear on the order page and are emailed to you.",
};
const READ: Text = {
  ar: "اقرا وصف المنتج قبل الشراء: نوع الحساب (خاص بيك ولا مشترك)، المدة، فترة الضمان، وهل بيتفعّل على إيميلك ولا بتستلم حساب جاهز.",
  en: "Read the product description before buying: account type (private or shared), duration, warranty period, and whether it activates on your own email or comes as a ready account.",
};

const howToBuy = { heading: { ar: "الخطوات", en: "Steps" }, paragraphs: [
  { ar: "١. اختار المنتج المناسب من القايمة تحت وقارن بين التجار بالسعر والمبيعات والتقييمات.", en: "1. Pick a product from the list below and compare sellers by price, sales and reviews." },
  { ar: "٢. اضغط اشتري وادفع بالمحفظة أو InstaPay.", en: "2. Tap Buy and pay by mobile wallet or InstaPay." },
  DELIVERY,
] };

const payFaq = {
  q: { ar: "ينفع أدفع بفودافون كاش؟", en: "Can I pay with Vodafone Cash?" },
  a: PAY,
};
const safeFaq = {
  q: { ar: "إيه اللي يضمن حقي لو المنتج مش شغّال؟", en: "What protects me if the product does not work?" },
  a: SAFE,
};

const HAND_GUIDES: Guide[] = [
  {
    slug: "chatgpt-egypt-without-visa",
    title: {
      ar: "ازاي تشترك في ChatGPT من مصر من غير فيزا",
      en: "How to get ChatGPT Plus or Go in Egypt without a Visa card",
    },
    description: {
      ar: "اشتراك ChatGPT Plus وGo في مصر بالجنيه المصري، والدفع بفودافون كاش أو InstaPay من غير كارت بنكي دولي، مع تسليم فوري وضمان.",
      en: "ChatGPT Plus and Go in Egypt priced in EGP, paid by Vodafone Cash or InstaPay without an international card, with instant delivery and a warranty.",
    },
    categories: ["chatgpt"],
    sections: [
      { heading: { ar: "المشكلة", en: "The problem" }, paragraphs: [
        { ar: "الاشتراك الرسمي في ChatGPT بيتدفع بكارت بنكي يقبل الدفع الدولي والاشتراكات المتكررة، وكتير من الناس في مصر معندهمش كارت زي ده، أو الكارت بيترفض.", en: "The official ChatGPT subscription needs a bank card that accepts international recurring payments. Many people in Egypt do not have one, or their card is declined." },
      ] },
      { heading: { ar: "الحل على ديجي مصر", en: "The Digiegy way" }, paragraphs: [PAY, READ] },
      howToBuy,
    ],
    faqs: [
      payFaq,
      { q: { ar: "الفرق بين ChatGPT Go وPlus إيه؟", en: "What is the difference between ChatGPT Go and Plus?" }, a: { ar: "Go باقة أرخص بحدود استخدام أقل، وPlus فيها حدود أعلى وأحدث الموديلات والمزايا. شوف دليل المقارنة بينهم.", en: "Go is a cheaper plan with lower usage limits; Plus has higher limits and the newest models and features. See our Go vs Plus guide." } },
      safeFaq,
    ],
  },
  {
    slug: "chatgpt-go-vs-plus-egypt",
    title: { ar: "ChatGPT Go ولا Plus: أنهي أنسب ليك في مصر؟", en: "ChatGPT Go vs Plus: which one to get in Egypt" },
    description: {
      ar: "مقارنة بين ChatGPT Go وChatGPT Plus للمستخدم في مصر: الحدود، الموديلات، ولمين كل باقة، مع أسعار بالجنيه ودفع بالمحفظة.",
      en: "ChatGPT Go vs ChatGPT Plus for users in Egypt: limits, models and who each plan suits, with EGP prices and wallet payment.",
    },
    categories: ["chatgpt"],
    sections: [
      { heading: { ar: "ChatGPT Go", en: "ChatGPT Go" }, paragraphs: [
        { ar: "باقة اقتصادية من OpenAI: حدود رسائل ورفع ملفات وصور أعلى من المجاني، بسعر أقل بكتير من Plus. مناسبة للطالب أو اللي بيستخدمه كل يوم في شغل عادي.", en: "OpenAI's budget plan: higher message, upload and image limits than Free at a much lower price than Plus. Good for students and everyday use." },
      ] },
      { heading: { ar: "ChatGPT Plus", en: "ChatGPT Plus" }, paragraphs: [
        { ar: "حدود أعلى، وأولوية في أحدث الموديلات والمزايا زي الوكيل والبحث العميق. مناسبة للمبرمج والفريلانسر وصانع المحتوى اللي بيعتمد عليه طول اليوم.", en: "Higher limits and priority access to the newest models and features such as agent mode and deep research. Suits developers, freelancers and creators who rely on it all day." },
      ] },
      { heading: { ar: "تشتري منين", en: "Where to buy" }, paragraphs: [PAY, READ] },
    ],
    faqs: [
      { q: { ar: "أبدأ بأنهي واحدة؟", en: "Which should I start with?" }, a: { ar: "لو مش متأكد ابدأ بـ Go، ولو قابلت الحدود كتير انقل لـ Plus.", en: "If unsure, start with Go and move to Plus if you keep hitting the limits." } },
      payFaq,
      safeFaq,
    ],
  },
  {
    slug: "claude-pro-egypt",
    title: { ar: "اشتراك Claude Pro في مصر بفودافون كاش", en: "Claude Pro in Egypt with Vodafone Cash" },
    description: {
      ar: "ازاي تشترك في Claude Pro من Anthropic وانت في مصر، بالجنيه المصري والدفع بالمحفظة أو InstaPay، من تجار موثّقين وبضمان.",
      en: "How to get Anthropic's Claude Pro in Egypt, priced in EGP and paid by wallet or InstaPay, from verified sellers with a warranty.",
    },
    categories: ["claude-ai"],
    sections: [
      { heading: { ar: "ليه Claude", en: "Why Claude" }, paragraphs: [
        { ar: "Claude من أقوى المساعدين في الكتابة الطويلة، والبرمجة، وتحليل الملفات. باقة Pro بتديك حدود استخدام أعلى بكتير من المجاني وأحدث الموديلات.", en: "Claude is one of the strongest assistants for long-form writing, coding and file analysis. Pro gives much higher usage limits than Free and the latest models." },
      ] },
      { heading: { ar: "الدفع من مصر", en: "Paying from Egypt" }, paragraphs: [
        { ar: "Anthropic بتقبل الكروت البنكية بس. على ديجي مصر تقدر تشتريه بالجنيه.", en: "Anthropic only takes bank cards. On Digiegy you can buy it in Egyptian pounds." },
        PAY, READ,
      ] },
      howToBuy,
    ],
    faqs: [payFaq, safeFaq],
  },
  {
    slug: "gemini-pro-egypt",
    title: { ar: "اشتراك Gemini Pro (Google AI Pro) في مصر", en: "Gemini Pro (Google AI Pro) in Egypt" },
    description: {
      ar: "اشتراك Google AI Pro وGemini في مصر بالجنيه، والدفع بالمحفظة أو InstaPay، مع مقارنة سريعة بباقي أدوات الذكاء الاصطناعي.",
      en: "Google AI Pro and Gemini in Egypt in EGP, paid by wallet or InstaPay, with a quick comparison to other AI tools.",
    },
    categories: ["gemini", "ai"],
    sections: [
      { heading: { ar: "إيه اللي بتاخده", en: "What you get" }, paragraphs: [
        { ar: "Google AI Pro بيفتح أقوى موديلات Gemini، ومعاه غالباً مساحة تخزين على Google Drive ومزايا في Gmail وDocs.", en: "Google AI Pro unlocks Gemini's strongest models and usually comes with Google Drive storage and features in Gmail and Docs." },
      ] },
      { heading: { ar: "تشتري منين", en: "Where to buy" }, paragraphs: [PAY, READ] },
      howToBuy,
    ],
    faqs: [payFaq, safeFaq],
  },
  {
    slug: "netflix-shahid-egypt",
    title: { ar: "اشتراك نتفليكس وشاهد بالجنيه المصري", en: "Netflix and Shahid subscriptions in Egyptian pounds" },
    description: {
      ar: "اشتري اشتراك Netflix أو Shahid VIP أو Prime Video بالجنيه المصري، والدفع بفودافون كاش أو InstaPay، مع تسليم فوري وضمان.",
      en: "Buy Netflix, Shahid VIP or Prime Video in Egyptian pounds, paid by Vodafone Cash or InstaPay, with instant delivery and a warranty.",
    },
    categories: ["netflix", "shahid", "prime-video", "streaming"],
    sections: [
      { heading: { ar: "خاص ولا مشترك", en: "Private or shared" }, paragraphs: [
        { ar: "فيه اشتراكات بتتفعّل على حسابك انت، وفيه بروفايل في حساب مشترك بسعر أقل. الاتنين بيبقوا مكتوبين في وصف المنتج، فاختار اللي يناسبك.", en: "Some subscriptions activate on your own account; others are a profile on a shared account for less. The product description says which, so choose what suits you." },
        READ,
      ] },
      { heading: { ar: "الدفع والتسليم", en: "Payment and delivery" }, paragraphs: [PAY, DELIVERY] },
    ],
    faqs: [payFaq, safeFaq],
  },
  {
    slug: "spotify-youtube-premium-egypt",
    title: { ar: "اشتراك سبوتيفاي ويوتيوب بريميوم بفودافون كاش", en: "Spotify and YouTube Premium with Vodafone Cash" },
    description: {
      ar: "اشتراك Spotify Premium وYouTube Premium وأنغامي في مصر بالجنيه، والدفع بالمحفظة أو InstaPay من غير كارت.",
      en: "Spotify Premium, YouTube Premium and Anghami in Egypt in EGP, paid by wallet or InstaPay without a card.",
    },
    categories: ["spotify", "youtube-premium", "anghami"],
    sections: [
      { heading: { ar: "تشتري ازاي", en: "How to buy" }, paragraphs: [PAY, READ] },
      howToBuy,
    ],
    faqs: [payFaq, safeFaq],
  },
  {
    slug: "game-topup-egypt",
    title: { ar: "شحن شدات ببجي وجواهر فري فاير في مصر", en: "PUBG UC and Free Fire diamonds top-up in Egypt" },
    description: {
      ar: "اشحن شدات PUBG Mobile وجواهر Free Fire وكروت الألعاب في مصر بالجنيه، والدفع بفودافون كاش أو InstaPay، من تجار موثّقين.",
      en: "Top up PUBG Mobile UC, Free Fire diamonds and game cards in Egypt in EGP, paid by Vodafone Cash or InstaPay, from verified sellers.",
    },
    categories: ["pubg-uc", "free-fire-diamonds", "game-topup"],
    sections: [
      { heading: { ar: "الشحن بالـ ID", en: "Top-up by player ID" }, paragraphs: [
        { ar: "أغلب الشحن بيتم برقم اللاعب (ID) بس. عمرك ما تدي حد الباسورد أو كود التحقق بتاع حسابك.", en: "Most top-ups need only your player ID. Never give anyone your password or verification code." },
        PAY,
      ] },
      howToBuy,
    ],
    faqs: [payFaq, safeFaq],
  },
  {
    slug: "canva-adobe-capcut-egypt",
    title: { ar: "اشتراك كانفا برو وأدوبي وكاب كات في مصر", en: "Canva Pro, Adobe and CapCut Pro in Egypt" },
    description: {
      ar: "اشتراكات أدوات التصميم والمونتاج: Canva Pro وAdobe وCapCut Pro في مصر بالجنيه، والدفع بالمحفظة أو InstaPay.",
      en: "Design and video tools: Canva Pro, Adobe and CapCut Pro in Egypt in EGP, paid by wallet or InstaPay.",
    },
    categories: ["canva", "adobe", "capcut", "design"],
    sections: [
      { heading: { ar: "قبل ما تشتري", en: "Before you buy" }, paragraphs: [READ, PAY] },
      howToBuy,
    ],
    faqs: [payFaq, safeFaq],
  },
  {
    slug: "windows-office-keys-egypt",
    title: { ar: "مفتاح ويندوز وأوفيس أصلي في مصر", en: "Genuine Windows and Office keys in Egypt" },
    description: {
      ar: "مفاتيح تفعيل Windows 11 وMicrosoft Office وMicrosoft 365 في مصر بالجنيه، تسليم فوري للكود والدفع بالمحفظة أو InstaPay.",
      en: "Windows 11, Microsoft Office and Microsoft 365 activation keys in Egypt in EGP, instant code delivery, paid by wallet or InstaPay.",
    },
    categories: ["windows", "microsoft-office", "productivity"],
    sections: [
      { heading: { ar: "أنواع المفاتيح", en: "Key types" }, paragraphs: [
        { ar: "فيه مفاتيح لجهاز واحد ومدى الحياة، وفيه اشتراكات Microsoft 365 سنوية. وصف كل منتج بيوضح النوع وعدد الأجهزة.", en: "Some keys are lifetime for one device; others are yearly Microsoft 365 subscriptions. Each product says which and for how many devices." },
        DELIVERY,
      ] },
      { heading: { ar: "الدفع", en: "Payment" }, paragraphs: [PAY] },
    ],
    faqs: [payFaq, safeFaq],
  },
  {
    slug: "sell-digital-products-egypt",
    title: { ar: "ازاي تبيع اشتراكات وأكواد أونلاين في مصر", en: "How to sell subscriptions and codes online in Egypt" },
    description: {
      ar: "افتح متجرك على ديجي مصر وبيع الاشتراكات ومفاتيح البرامج وكروت الشحن لمشترين في مصر، بتسليم تلقائي وتحويل أرباحك على المحفظة.",
      en: "Open a store on Digiegy and sell subscriptions, software keys and gift cards to buyers in Egypt, with automatic delivery and payouts to your wallet.",
    },
    categories: [],
    forSellers: true,
    sections: [
      { heading: { ar: "ليه تبيع على ديجي مصر", en: "Why sell on Digiegy" }, paragraphs: [
        { ar: "بتعرض منتجاتك قدام مشترين بيدوروا عليها، والمنصة بتستلم الدفع وبتسلّم الأكواد تلقائياً من المخزون، وبتحوّل أرباحك على محفظتك بعد فترة الضمان.", en: "Your products reach buyers already looking for them. The platform takes payment, delivers codes automatically from your stock and pays your earnings to your wallet after the warranty period." },
      ] },
      { heading: { ar: "تبدأ ازاي", en: "Getting started" }, paragraphs: [
        { ar: "١. سجّل كتاجر وكمّل التحقق من الهوية.", en: "1. Sign up as a seller and complete identity verification." },
        { ar: "٢. ضيف منتجاتك وارفع الأكواد أو بيانات الحسابات في المخزون.", en: "2. Add your products and upload codes or account details to stock." },
        { ar: "٣. اربط حسابك بتليجرام عشان يوصلك تنبيه مع كل طلب.", en: "3. Link Telegram to get an alert with every order." },
      ] },
    ],
    faqs: [
      { q: { ar: "العمولة كام؟", en: "What is the commission?" }, a: { ar: "العمولة نسبة من كل بيعة وبتختلف حسب القسم، وبتظهر لك قبل ما تنشر المنتج.", en: "A percentage of each sale that depends on the category; you see it before publishing a product." } },
    ],
  },
];

// Guides written by the marketing agent (scripts/marketing, run weekly by
// .github/workflows/marketing-agent.yml). Hand-written ones stay above.
export const GUIDES: Guide[] = [...HAND_GUIDES, ...(AUTO_GUIDES as Guide[])];

export const GUIDES_UPDATED = GUIDES.reduce(
  (latest, g) => (g.published && g.published > latest ? g.published : latest),
  HAND_UPDATED,
);

export const guideFor = (slug: string) => GUIDES.find((g) => g.slug === slug);
