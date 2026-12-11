# Marketing agent

Runs on GitHub Actions (`.github/workflows/marketing-agent.yml`), free, every
Sunday and Wednesday at 07:00 Cairo time. You can also run it any time from
the repository's **Actions** tab, **Marketing agent**, **Run workflow**.

Each run:

1. `write-guide.ts` asks a language model for one new buyer guide (Arabic +
   English) on a question Egyptian buyers search for, in the same shape as
   `src/content/guides.ts`, plus a Facebook post, a Telegram post and a Reddit
   draft. Topics rotate through the store's categories.
2. The guide is checked (`guide-schema.ts`): real category slugs, new slug,
   no prices, no HTML, sane lengths. A rejected answer is retried up to 3
   times, then the run stops and nothing is published.
3. `tsc`, lint and `tests/guides.test.ts` run; then the guide is committed
   to `src/content/guides-auto.json` on `main`, and Vercel deploys it.
4. `promote.ts` waits until the page is live, pings IndexNow, posts to the
   Telegram channel and the Facebook page, and sends the Reddit draft to the
   owner on Telegram to post by hand (Reddit bans automatic link posting).

Publishing is fully automatic: no approval step. To remove a guide, delete
its entry from `src/content/guides-auto.json`.

## Settings

Repository **Settings → Secrets and variables → Actions**. Only the model key
is required; every channel without settings is skipped.

| Name | Kind | What |
| --- | --- | --- |
| `GEMINI_API_KEY` | secret | Free key from https://aistudio.google.com/apikey |
| `ANTHROPIC_API_KEY` | secret | Optional, paid. Used instead of Gemini when set; better Arabic. |
| `TELEGRAM_BOT_TOKEN` | secret | From @BotFather. Add the bot as an admin of the channel. |
| `TELEGRAM_CHANNEL_ID` | variable | `@channel_username` or the numeric id |
| `TELEGRAM_OWNER_CHAT_ID` | variable | Your own chat id, for Reddit drafts (message the bot, then read it from `getUpdates`) |
| `FACEBOOK_PAGE_ID` | variable | The page's id (Page → About → Page transparency) |
| `FACEBOOK_PAGE_TOKEN` | secret | A long-lived Page access token with `pages_manage_posts` |
| `MARKETING_GEMINI_MODEL` / `MARKETING_CLAUDE_MODEL` | variable | Optional model override |

## Try it locally

```bash
GEMINI_API_KEY=... npx tsx scripts/marketing/write-guide.ts   # writes the guide
git checkout src/content/guides-auto.json                     # undo it
```

`MARKETING_FAKE_ANSWER_FILE=answer.json` skips the model and uses a saved
answer, to test the pipeline without a key.
