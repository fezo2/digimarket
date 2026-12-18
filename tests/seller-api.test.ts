import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import {
  bearerKey,
  cleanCodes,
  codesFromResponse,
  isPrivateAddress,
  nextRetryAt,
  signPayload,
  webhookUrlError,
} from "../src/lib/seller-api/rules";

test("API keys come from the Bearer header or X-Api-Key", () => {
  assert.equal(bearerKey(new Headers({ authorization: "Bearer dgy_abc" })), "dgy_abc");
  assert.equal(bearerKey(new Headers({ "x-api-key": "dgy_xyz" })), "dgy_xyz");
  assert.equal(bearerKey(new Headers({ authorization: "Bearer sk_other" })), null);
  assert.equal(bearerKey(new Headers()), null);
});

test("webhook URLs must be public https", () => {
  assert.equal(webhookUrlError("https://hooks.example.com/digiegy"), null);
  for (const bad of [
    "http://example.com/x",
    "https://localhost/x",
    "https://127.0.0.1/x",
    "https://10.0.0.5/x",
    "https://169.254.169.254/latest",
    "https://[::1]/x",
    "https://user:pw@example.com/x",
    "https://intranet/x",
    "https://db.internal/x",
    "not a url",
  ])
    assert.ok(webhookUrlError(bad), bad);
});

test("private addresses are refused after DNS", () => {
  for (const ip of ["10.1.2.3", "172.20.0.1", "192.168.1.1", "127.0.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"])
    assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ["8.8.8.8", "104.16.1.1", "2606:4700::1111"])
    assert.ok(!isPrivateAddress(ip), ip);
});

test("signatures are HMAC-SHA256 of time.body", () => {
  const sig = signPayload("whsec_x", '{"a":1}', 1700000000);
  const v1 = createHmac("sha256", "whsec_x").update('1700000000.{"a":1}').digest("hex");
  assert.equal(sig, `t=1700000000,v1=${v1}`);
});

test("retries back off and then stop", () => {
  const now = new Date(0);
  assert.equal(nextRetryAt(1, now)?.getTime(), 60000);
  assert.equal(nextRetryAt(2, now)?.getTime(), 300000);
  assert.equal(nextRetryAt(8, now), null);
});

test("codes in a webhook answer must match the quantity", () => {
  assert.deepEqual(codesFromResponse('{"codes":[" A ","B"]}', 2), ["A", "B"]);
  assert.deepEqual(codesFromResponse('{"content":"K"}', 1), ["K"]);
  assert.equal(codesFromResponse('{"codes":["A"]}', 2), null);
  assert.equal(codesFromResponse("ok", 1), null);
  assert.equal(codesFromResponse('{"codes":["", "B"]}', 2), null);
  assert.equal(cleanCodes([]), null);
  assert.equal(cleanCodes("A"), null);
});
