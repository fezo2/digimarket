import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSupportUrl, supportHandle, supportUrlForOrder } from "../src/lib/support-link-rules";

test("normalizeSupportUrl accepts bot usernames and links", () => {
  assert.equal(normalizeSupportUrl("@DigiegySupportBot"), "https://t.me/DigiegySupportBot");
  assert.equal(normalizeSupportUrl("DigiegySupportBot"), "https://t.me/DigiegySupportBot");
  assert.equal(normalizeSupportUrl("t.me/DigiegySupportBot"), "https://t.me/DigiegySupportBot");
  assert.equal(normalizeSupportUrl("https://telegram.me/DigiegySupportBot/"), "https://t.me/DigiegySupportBot");
  assert.equal(normalizeSupportUrl("https://wa.me/201000000000"), "https://wa.me/201000000000");
  assert.equal(normalizeSupportUrl(""), null);
  assert.equal(normalizeSupportUrl("javascript:alert(1)"), null);
  assert.equal(normalizeSupportUrl("not a link"), null);
});

test("supportUrlForOrder passes the order number to Telegram bots only", () => {
  assert.equal(
    supportUrlForOrder("https://t.me/DigiegySupportBot", 1234),
    "https://t.me/DigiegySupportBot?start=order_1234",
  );
  assert.equal(supportUrlForOrder("https://t.me/someuser", 1234), "https://t.me/someuser");
  assert.equal(supportUrlForOrder("https://wa.me/201000000000", 1234), "https://wa.me/201000000000");
});

test("supportHandle", () => {
  assert.equal(supportHandle("https://t.me/DigiegySupportBot"), "@DigiegySupportBot");
  assert.equal(supportHandle("https://www.example.com/help"), "example.com");
});
