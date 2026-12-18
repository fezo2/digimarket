import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import {
  accountLinkCode,
  isPlaceholderEmail,
  readAccountLinkCode,
  startTarget,
  telegramSignInStep,
  telegramDisplayName,
  telegramEmail,
  verifyInitData,
} from "../src/lib/telegram-webapp";

const TOKEN = "123456:TEST-token";
const NOW = 1_800_000_000_000;

function sign(fields: Record<string, string>, token = TOKEN) {
  const check = Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  return new URLSearchParams({ ...fields, hash }).toString();
}

const user = JSON.stringify({ id: 42, first_name: "Mona", last_name: "Ali", username: "mona", language_code: "ar" });
const fields = { auth_date: String(NOW / 1000 - 60), query_id: "AAE", user, start_param: "p_ckabcdefghij12" };

test("accepts initData signed by one of our bots", () => {
  const data = verifyInitData(sign(fields), ["other:token", TOKEN], NOW);
  assert.ok(data);
  assert.equal(data.user.id, 42);
  assert.equal(data.user.username, "mona");
  assert.equal(data.startParam, "p_ckabcdefghij12");
});

test("rejects a wrong signature, tampering, old data and missing tokens", () => {
  assert.equal(verifyInitData(sign(fields, "999:other"), [TOKEN], NOW), null);
  const tampered = sign(fields).replace("Mona", "Evil");
  assert.equal(verifyInitData(tampered, [TOKEN], NOW), null);
  const old = sign({ ...fields, auth_date: String(NOW / 1000 - 2 * 86400) });
  assert.equal(verifyInitData(old, [TOKEN], NOW), null);
  assert.equal(verifyInitData(sign(fields), [], NOW), null);
  assert.equal(verifyInitData(sign(fields), [""], NOW), null);
  assert.equal(verifyInitData("", [TOKEN], NOW), null);
  assert.equal(verifyInitData(null, [TOKEN], NOW), null);
});

test("rejects bots and missing users", () => {
  const bot = JSON.stringify({ id: 7, first_name: "B", is_bot: true });
  assert.equal(verifyInitData(sign({ ...fields, user: bot }), [TOKEN], NOW), null);
  const noUser: Record<string, string> = { ...fields };
  delete noUser.user;
  assert.equal(verifyInitData(sign(noUser), [TOKEN], NOW), null);
});

test("placeholder emails and names", () => {
  assert.equal(telegramEmail(42), "tg42@telegram.invalid");
  assert.ok(isPlaceholderEmail("tg42@telegram.invalid"));
  assert.ok(!isPlaceholderEmail("a@digiegy.com"));
  assert.equal(
    telegramDisplayName({ id: 1, firstName: "Mona", lastName: "Ali", username: null, languageCode: null }),
    "Mona Ali",
  );
  assert.equal(
    telegramDisplayName({ id: 1, firstName: "", lastName: null, username: "mm", languageCode: null }),
    "mm",
  );
});

test("account link codes are signed, expire and fit Telegram's /start limit", () => {
  const code = accountLinkCode("clx1abcdefghijklmnopqrstu", "secret", NOW)!;
  assert.ok(code.length <= 64, code);
  assert.match(code, /^[A-Za-z0-9_-]+$/);
  assert.equal(readAccountLinkCode(code, "secret", NOW), "clx1abcdefghijklmnopqrstu");
  assert.equal(readAccountLinkCode(code, "other", NOW), null);
  assert.equal(readAccountLinkCode(code, "secret", NOW + 2 * 3600000), null);
  const forged = code.replace("clx1a", "clx1b");
  assert.equal(readAccountLinkCode(forged, "secret", NOW), null);
});

test("start params open an order or a product", () => {
  assert.deepEqual(startTarget("o_clx1abcdefghij"), { kind: "order", id: "clx1abcdefghij" });
  assert.deepEqual(startTarget("p_clx1abcdefghij"), { kind: "product", id: "clx1abcdefghij" });
  assert.equal(startTarget("x_clx1abcdefghij"), null);
  assert.equal(startTarget(null), null);
});

test("only the Telegram store may be framed, and only by Telegram Web", async () => {
  const { contentSecurityPolicy } = await import("../src/lib/csp");
  const env = { NODE_ENV: "production" } as NodeJS.ProcessEnv;
  assert.match(contentSecurityPolicy("n", env), /frame-ancestors 'none'/);
  assert.match(
    contentSecurityPolicy("n", env, { telegram: true }),
    /frame-ancestors https:\/\/web\.telegram\.org(;|$)/,
  );
});

test("accounts with two-step sign in still need their code", () => {
  assert.equal(telegramSignInStep({ twoFactorEnabledAt: null }, false), "session");
  assert.equal(telegramSignInStep({ twoFactorEnabledAt: null }, true), "session");
  assert.equal(telegramSignInStep({ twoFactorEnabledAt: new Date() }, false), "two-factor");
  assert.equal(telegramSignInStep({ twoFactorEnabledAt: new Date() }, true), "two-factor-embedded");
});
