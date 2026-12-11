import { test } from "node:test";
import assert from "node:assert/strict";
import { GUIDES } from "../src/content/guides";
import AUTO from "../src/content/guides-auto.json";
import { CATEGORY_SLUGS, guideProblems } from "../scripts/marketing/guide-schema";

test("guide slugs are unique", () => {
  const slugs = GUIDES.map((g) => g.slug);
  assert.equal(new Set(slugs).size, slugs.length);
});

test("every guide lists real categories", () => {
  for (const g of GUIDES) for (const c of g.categories) assert.ok(CATEGORY_SLUGS.has(c), `${g.slug}: ${c}`);
});

test("agent-written guides pass the publishing checks", () => {
  for (const g of AUTO as { slug: string }[]) {
    const others = new Set(GUIDES.map((x) => x.slug).filter((s) => s !== g.slug));
    assert.deepEqual(guideProblems(g, others), [], g.slug);
  }
});

test("the checks reject prices, unknown categories and taken slugs", () => {
  const good = {
    slug: "test-guide-egypt",
    title: { ar: "عنوان تجريبي طويل", en: "A long test title" },
    description: { ar: "وصف تجريبي طويل بما فيه الكفاية عشان يعدي الفحص بتاع الطول", en: "A test description that is long enough to pass the length check" },
    categories: ["chatgpt"],
    sections: [
      { heading: { ar: "أول", en: "First" }, paragraphs: [{ ar: "فقرة تجريبية فيها كلام كفاية", en: "A test paragraph with enough words" }] },
      { heading: { ar: "تاني", en: "Second" }, paragraphs: [{ ar: "فقرة تجريبية فيها كلام كفاية", en: "A test paragraph with enough words" }] },
    ],
    faqs: [
      { q: { ar: "سؤال أول؟", en: "First question?" }, a: { ar: "إجابة أولى كاملة", en: "A first full answer" } },
      { q: { ar: "سؤال تاني؟", en: "Second question?" }, a: { ar: "إجابة تانية كاملة", en: "A second full answer" } },
    ],
    published: "2026-12-11",
  };
  assert.deepEqual(guideProblems(good, new Set()), []);
  assert.ok(guideProblems(good, new Set(["test-guide-egypt"])).length);
  assert.ok(guideProblems({ ...good, categories: ["nope"] }, new Set()).length);
  const priced = { ...good, faqs: [...good.faqs, { q: { ar: "بكام؟", en: "How much?" }, a: { ar: "بـ 250 جنيه بس", en: "Only 250 EGP" } }] };
  assert.ok(guideProblems(priced, new Set()).some((p) => p.includes("price")));
});
