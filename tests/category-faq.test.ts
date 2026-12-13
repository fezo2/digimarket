import assert from "node:assert/strict";
import test from "node:test";
import { categoryFaq, categoryOffer, categorySummary } from "../src/lib/category-faq";

const egp = (p: number) => `${p / 100} EGP`;
const facts = {
  slug: "chatgpt",
  name: "ChatGPT",
  count: 5,
  minPrice: 5400,
  maxPrice: 90000,
  sellers: 2,
  payment: "manual" as const,
};

test("the offer line quotes the live count, sellers and price range", () => {
  const ar = categoryOffer(facts, "ar", egp);
  assert.match(ar, /5 عرض لـ ChatGPT من 2 تجار موثّقين/);
  assert.match(ar, /من 54 EGP لحد 900 EGP/);
  assert.equal(
    categoryOffer({ ...facts, count: 1, sellers: 1, maxPrice: 5400 }, "en", egp),
    "Digiegy lists 1 ChatGPT offer from 1 verified seller, at 54 EGP, delivered instantly after payment.",
  );
});

test("known brands get a line on what they are; others only the offer", () => {
  assert.match(categorySummary(facts, "en", egp), /^ChatGPT is the AI assistant from OpenAI/);
  const other = { ...facts, slug: "some-new-category", name: "Something" };
  assert.equal(categorySummary(other, "en", egp), categoryOffer(other, "en", egp));
});

test("the FAQ names the category in every question and answers the price", () => {
  for (const lang of ["ar", "en"] as const) {
    const faq = categoryFaq(facts, lang, egp);
    assert.equal(faq.length, 4);
    for (const f of faq) assert.ok(f.q.includes("ChatGPT"), f.q);
    assert.ok(faq[0].a.includes("54 EGP"));
  }
  assert.match(categoryFaq(facts, "ar", egp)[1].a, /وادفع بتحويل InstaPay/);
  assert.match(categoryFaq({ ...facts, payment: "cards" }, "en", egp)[1].a, /pay with a bank card/);
});
