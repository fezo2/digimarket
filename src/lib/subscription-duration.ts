// Pure helpers for "your subscription ends soon" reminders, kept free of the
// database so unit tests can load them.

export const MONTH_DAYS = 30;
export const YEAR_DAYS = 365;
// Shorter plans (1 or 2 day API keys) are used up before a reminder helps.
export const MIN_SUBSCRIPTION_DAYS = 3;
export const MAX_SUBSCRIPTION_DAYS = 3 * YEAR_DAYS;

const AR = "\u0600-\u06FF";
// Not preceded by an Arabic letter, apart from the usual glued prefixes
// (ل / ال / لل / ب / و), so "مشهور" never reads as a month.
const arStart = `(?<![${AR}])(?:و?(?:ال|لل|ل|ب))?`;
const arEnd = `(?![${AR}])`;
const num = "(\\d+(?:\\.\\d+)?)";

function normalize(text: string) {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[إأآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ـ/g, "")
    .toLowerCase();
}

// [pattern, days per unit or fixed days]; the first pattern that matches wins,
// so the explicit forms come before the "12m" shorthand.
const rules: [RegExp, (n: number) => number][] = [
  [new RegExp(`${num}\\s*-?\\s*(?:days?|ايام|يوم)`, "i"), (n) => n],
  [new RegExp(`${num}\\s*-?\\s*(?:weeks?|wks?|اسابيع|اسبوع)`, "i"), (n) => n * 7],
  [new RegExp(`${num}\\s*-?\\s*(?:months?|mos?|شهور|اشهر|شهر)`, "i"), (n) => n * MONTH_DAYS],
  [new RegExp(`${num}\\s*-?\\s*(?:years?|yrs?|سنوات|سنين|سنه|عام|اعوام)`, "i"), (n) => n * YEAR_DAYS],
  [new RegExp(`${arStart}يومين${arEnd}`), () => 2],
  [new RegExp(`${arStart}(?:اسبوعين)${arEnd}`), () => 14],
  [new RegExp(`${arStart}(?:اسبوع|اسبوعي)${arEnd}`), () => 7],
  [new RegExp(`${arStart}شهرين${arEnd}`), () => 2 * MONTH_DAYS],
  [new RegExp(`${arStart}(?:شهر|شهري)${arEnd}`), () => MONTH_DAYS],
  [new RegExp(`${arStart}(?:سنتين|عامين)${arEnd}`), () => 2 * YEAR_DAYS],
  [new RegExp(`${arStart}(?:سنه|سنوي|عام)${arEnd}`), () => YEAR_DAYS],
  [/\b(?:monthly|a month|one month)\b/, () => MONTH_DAYS],
  [/\b(?:yearly|annual|a year|one year)\b/, () => YEAR_DAYS],
  [/\bweekly\b/, () => 7],
  // "12m" / "3m": months, unless it is a token count ("100m token").
  [/(?<![\d.])(\d{1,2})\s*-?\s*m\b(?!\s*-?\s*(?:tokens?|tok|credits?|crd))/, (n) => n * MONTH_DAYS],
  [/(?<![\d.])(\d{1,2})\s*-?\s*y\b/, (n) => n * YEAR_DAYS],
  [/(?<![\d.])(\d{1,3})\s*-?\s*d\b/, (n) => n],
];

const lifetime = /lifetime|life\s*time|forever|permanent|مدي الحياه|لايف ?تايم|دائم|مدي العمر/;

// Days a plan lasts, read from its name or a chosen option ("1 month",
// "اشتراك سنة", "notion-plus-12m"). 0 for lifetime plans, null when the text
// names no duration.
export function parseDurationDays(text: string | null | undefined): number | null {
  if (!text) return null;
  const s = normalize(text);
  if (lifetime.test(s)) return 0;
  for (const [pattern, days] of rules) {
    const m = s.match(pattern);
    if (!m) continue;
    const n = m[1] === undefined ? 1 : Number(m[1]);
    const d = Math.round(days(n));
    if (d > 0 && d <= MAX_SUBSCRIPTION_DAYS) return d;
  }
  return null;
}

// The length copied onto an order item at checkout. The seller's own setting
// wins when it says "not a subscription" (0); otherwise a duration chosen in
// the options ("12 months") beats the product's default, which beats a guess
// from the title. 0 means no renewal reminder.
export function subscriptionDaysFor(v: {
  productDays: number | null;
  choices: { value: string }[];
  title: string;
}) {
  if (v.productDays === 0) return 0;
  for (const c of v.choices) {
    // Typed-in answers (an email to upgrade, a link) are not durations.
    if (c.value.length > 40 || /[@/]/.test(c.value)) continue;
    const d = parseDurationDays(c.value);
    if (d !== null) return d;
  }
  if (v.productDays !== null) return v.productDays;
  return parseDurationDays(v.title) ?? 0;
}

// When to remind: `daysBefore` days before the plan ends, counted from
// delivery. Null when the plan is too short or lifetime.
export function renewalDueAt(deliveredAt: Date, days: number, daysBefore: number) {
  if (days < MIN_SUBSCRIPTION_DAYS || days <= daysBefore) return null;
  return new Date(deliveredAt.getTime() + (days - daysBefore) * 86400000);
}

export const RENEWAL_DEFAULTS = { enabled: true, daysBefore: 1 };
export const MAX_DAYS_BEFORE = 7;

export function clampDaysBefore(days: number) {
  if (!Number.isFinite(days)) return RENEWAL_DEFAULTS.daysBefore;
  return Math.min(MAX_DAYS_BEFORE, Math.max(1, Math.round(days)));
}

export function renewalText(v: {
  name: string;
  items: { title: string; url: string; endsAt: Date }[];
  ordersUrl: string;
  unsubscribeUrl?: string;
}) {
  const fmt = (d: Date) =>
    d.toLocaleDateString("ar-EG", {
      day: "numeric",
      month: "long",
      timeZone: "Africa/Cairo",
    });
  const lines = [
    `أهلاً ${v.name}،`,
    "",
    v.items.length > 1
      ? "تنبيه سريع: الاشتراكات دي اللي اشتريتها من ديجي مصر قرّبت تخلص:"
      : "تنبيه سريع: الاشتراك اللي اشتريته من ديجي مصر قرّب يخلص:",
    ...v.items.map((i) => `• ${i.title} (بيخلص حوالي ${fmt(i.endsAt)})\n  جدّده من هنا: ${i.url}`),
    "",
    "عشان متتقطعش الخدمة، اطلبها تاني قبل ما تخلص. طلباتك كلها هنا:",
    v.ordersUrl,
  ];
  if (v.unsubscribeUrl)
    lines.push("", "مش عايز تنبيهات انتهاء الاشتراك؟ اقفلها من هنا:", v.unsubscribeUrl);
  return lines.join("\n");
}
