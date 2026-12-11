// Marketing agent, step 2: once the new guide is live, announce it.
//
//   npx tsx scripts/marketing/promote.ts
//
// Reads .marketing-out/latest.json (from write-guide.ts), waits until the
// page answers on the live site, then:
//  - tells Bing/Yandex via IndexNow (key read from /indexnow.txt),
//  - posts to the Telegram channel   (TELEGRAM_BOT_TOKEN + TELEGRAM_CHANNEL_ID),
//  - posts to the Facebook page      (FACEBOOK_PAGE_ID + FACEBOOK_PAGE_TOKEN),
//  - sends the Reddit draft to the owner on Telegram (TELEGRAM_OWNER_CHAT_ID),
//    because Reddit bans accounts that post links automatically.
// Every channel whose settings are missing is skipped.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Promotion } from "./write-guide";

const SITE = (process.env.MARKETING_SITE_URL || "https://digiegy.com").replace(/\/$/, "");
const GRAPH = "https://graph.facebook.com/v26.0";

const env = (k: string) => process.env[k]?.trim() || "";

async function waitForPage(url: string) {
  // Vercel usually deploys in 2-4 minutes; give it 20.
  for (let i = 0; i < 40; i++) {
    const res = await fetch(url, { redirect: "follow" }).catch(() => null);
    if (res?.ok) return;
    await new Promise((r) => setTimeout(r, 30_000));
  }
  throw new Error(`${url} is still not live after 20 minutes; nothing was posted.`);
}

async function telegram(chatId: string, text: string) {
  const res = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: false } }),
  });
  if (!res.ok) throw new Error(`Telegram ${res.status}: ${await res.text()}`);
}

async function facebook(message: string, link: string) {
  const body = new URLSearchParams({ message, link, access_token: env("FACEBOOK_PAGE_TOKEN") });
  const res = await fetch(`${GRAPH}/${env("FACEBOOK_PAGE_ID")}/feed`, { method: "POST", body });
  if (!res.ok) throw new Error(`Facebook ${res.status}: ${await res.text()}`);
}

async function indexNow(url: string) {
  const keyRes = await fetch(`${SITE}/indexnow.txt`);
  if (!keyRes.ok) return "no key on the site, skipped";
  const key = (await keyRes.text()).trim();
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: new URL(SITE).host, key, keyLocation: `${SITE}/indexnow.txt`, urlList: [url, `${SITE}/guides`] }),
  });
  if (!res.ok && res.status !== 202) throw new Error(`IndexNow ${res.status}`);
  return "posted";
}

async function main() {
  const p = JSON.parse(readFileSync(join(import.meta.dirname, "..", "..", ".marketing-out", "latest.json"), "utf8")) as Promotion;
  const url = `${SITE}/guides/${p.slug}`;
  await waitForPage(url);
  console.log(`Live: ${url}`);

  const failures: string[] = [];
  const run = async (name: string, ready: boolean, fn: () => Promise<string | void>) => {
    if (!ready) return console.log(`${name}: not configured, skipped`);
    try {
      console.log(`${name}: ${(await fn()) || "posted"}`);
    } catch (e) {
      failures.push(`${name}: ${(e as Error).message}`);
    }
  };

  await run("IndexNow", true, () => indexNow(url));
  await run("Telegram channel", !!(env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_CHANNEL_ID")), () =>
    telegram(env("TELEGRAM_CHANNEL_ID"), `${p.telegram}\n\n${url}`),
  );
  await run("Facebook page", !!(env("FACEBOOK_PAGE_ID") && env("FACEBOOK_PAGE_TOKEN")), () => facebook(p.facebook, url));
  await run("Reddit draft to owner", !!(env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_OWNER_CHAT_ID")), () =>
    telegram(
      env("TELEGRAM_OWNER_CHAT_ID"),
      [
        `📝 مقال جديد اتنشر: ${p.title}`,
        url,
        "",
        `مسودة ريديت (انشرها بإيدك في: ${p.reddit.subreddits.map((s) => `r/${s.replace(/^r\//, "")}`).join("، ")}):`,
        "",
        p.reddit.title,
        "",
        p.reddit.body.slice(0, 3000),
        "",
        url,
      ].join("\n"),
    ),
  );

  if (failures.length) {
    console.error(failures.join("\n"));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
