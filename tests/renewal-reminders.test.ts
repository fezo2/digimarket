import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clampDaysBefore,
  parseDurationDays,
  renewalDueAt,
  renewalText,
  subscriptionDaysFor,
} from "../src/lib/subscription-duration";
import {
  unsubscribeLinks,
  unsubscribeToken,
  unsubscribeTokenValid,
} from "../src/lib/checkout-reminder-text";

test("reads plan length from product names", () => {
  const cases: [string, number | null][] = [
    ["ChatGPT Plus 1 Month", 30],
    ["اشتراك ChatGPT Plus لمدة شهر", 30],
    ["اشتراك Notion Business لمدة 3 شهور (كود تفعيل)", 90],
    ["حساب NordVPN نورد في بي إن لمدة ٣ أشهر", 90],
    ["حساب V2Ray (VLESS و Trojan) باقة 150 جيجا لمدة شهر", 30],
    ["حساب كاب كات برو CapCut Pro أسبوع + 280 كريدت", 7],
    ["لوحة أدمن Autodesk سنة تدعو 250 مستخدم (AutoCAD و Revit)", 365],
    ["اشتراك شاهد VIP موبايل لمدة 7 شهور (حساب خاص)", 210],
    ["Microsoft Office 365 Plus 1 Year", 365],
    ["notion-plus-12m", 360],
    ["edX Premium 12months", 360],
    ["CapCut Pro 7D 280 CRD", 7],
    ["API Claude 10M Token 1 Day", 1],
    ["API Kimi و DeepSeek رصيد 50 مليون توكن لمدة يومين", 2],
    ["Figma Pro EDU 2 yrs", 730],
    ["اشتراك سنتين", 730],
    ["Miro Lifetime panel 100 invite", 0],
    ["شحن 25 جوهرة فري فاير Free Fire بالـ ID", null],
    ["بروكسي متغيّر بريميوم 2 جيجا (HTTP و SOCKS5)", null],
    ["Microsoft Office 365", null],
    ["فنان مشهور", null],
    ["100M token API", null],
  ];
  for (const [title, days] of cases) assert.equal(parseDurationDays(title), days, title);
});

test("seller setting, chosen option and title in that order", () => {
  const title = "ChatGPT Plus 1 Month";
  assert.equal(subscriptionDaysFor({ productDays: 0, choices: [{ value: "12 months" }], title }), 0);
  assert.equal(subscriptionDaysFor({ productDays: 30, choices: [{ value: "3 شهور" }], title }), 90);
  assert.equal(subscriptionDaysFor({ productDays: 45, choices: [], title }), 45);
  assert.equal(subscriptionDaysFor({ productDays: null, choices: [], title }), 30);
  assert.equal(subscriptionDaysFor({ productDays: null, choices: [], title: "Free Fire 100" }), 0);
  // A typed-in email is never read as a duration.
  assert.equal(
    subscriptionDaysFor({ productDays: null, choices: [{ value: "ali12m@gmail.com" }], title: "Gems" }),
    0,
  );
});

test("reminder is due daysBefore the end, never for short plans", () => {
  const delivered = new Date("2026-12-01T10:00:00Z");
  assert.equal(renewalDueAt(delivered, 30, 1)?.toISOString(), "2026-12-30T10:00:00.000Z");
  assert.equal(renewalDueAt(delivered, 2, 1), null);
  assert.equal(renewalDueAt(delivered, 0, 1), null);
  assert.equal(renewalDueAt(delivered, 7, 7), null);
  assert.equal(clampDaysBefore(0), 1);
  assert.equal(clampDaysBefore(30), 7);
  assert.equal(clampDaysBefore(NaN), 1);
});

test("renewal unsubscribe token is separate from the checkout one", () => {
  const secret = "s".repeat(40);
  const token = unsubscribeToken("u1", secret, "renewal");
  assert.equal(unsubscribeTokenValid("u1", token, secret, "renewal"), true);
  assert.equal(unsubscribeTokenValid("u1", token, secret), false);
  assert.equal(unsubscribeTokenValid("u1", unsubscribeToken("u1", secret), secret, "renewal"), false);
  const links = unsubscribeLinks("https://digiegy.com", "u1", secret, "renewal");
  assert.match(links.page, /k=renewal/);
  assert.doesNotMatch(unsubscribeLinks("https://digiegy.com", "u1", secret).page, /k=/);
});

test("email lists each plan with its renew link", () => {
  const text = renewalText({
    name: "أحمد",
    items: [{ title: "ChatGPT Plus", url: "https://digiegy.com/products/x", endsAt: new Date("2026-12-31T10:00:00Z") }],
    ordersUrl: "https://digiegy.com/account",
    unsubscribeUrl: "https://digiegy.com/unsubscribe?u=1",
  });
  assert.match(text, /قرّب يخلص/);
  assert.match(text, /products\/x/);
  assert.match(text, /unsubscribe/);
});
