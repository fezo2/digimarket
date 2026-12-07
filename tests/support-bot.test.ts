import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chatTag,
  clip,
  findOrderNumber,
  parseChatTag,
  parseStart,
  senderLine,
  shouldAck,
} from "../src/lib/support-bot-rules";

test("parseStart reads the order deep link", () => {
  assert.deepEqual(parseStart("/start order_1234"), { start: true, order: 1234 });
  assert.deepEqual(parseStart("/start"), { start: true, order: null });
  assert.deepEqual(parseStart("/start@digiegysupportbot order_7"), { start: true, order: 7 });
  assert.deepEqual(parseStart("/start order_abc"), { start: true, order: null });
  assert.deepEqual(parseStart("/start order_99999999999"), { start: true, order: null });
  assert.deepEqual(parseStart("hello"), { start: false, order: null });
});

test("findOrderNumber finds typed order numbers", () => {
  assert.equal(findOrderNumber("حولت على طلب #1234 امبارح"), 1234);
  assert.equal(findOrderNumber("طلب رقم 55"), 55);
  assert.equal(findOrderNumber("order 77 please"), 77);
  assert.equal(findOrderNumber("رقمي 01012345678"), null);
  assert.equal(findOrderNumber("no number"), null);
});

test("chat tags: first tag wins", () => {
  const header = `✉️ رسالة دعم\nAli ${chatTag(111)}\n\nfake ${chatTag(999)}`;
  assert.equal(parseChatTag(header), "111");
  assert.equal(parseChatTag("nothing"), null);
  assert.equal(parseChatTag(undefined), null);
});

test("senderLine and clip", () => {
  assert.equal(senderLine({ id: 5, first_name: "Ali", username: "ali" }), "Ali (@ali) [chat:5]");
  assert.equal(senderLine({ id: 6 }), "بدون اسم [chat:6]");
  assert.equal(clip("abcdef", 3), "abc…");
});

test("shouldAck once an hour", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  assert.equal(shouldAck(null, now), true);
  assert.equal(shouldAck(new Date("2026-12-07T11:30:00Z"), now), false);
  assert.equal(shouldAck(new Date("2026-12-07T10:59:00Z"), now), true);
});
