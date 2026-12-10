import assert from "node:assert/strict";
import { test } from "node:test";
import { aiSourceOf, normalizeAiSource } from "../src/lib/ai-referral";

test("AI assistant visits are recognised by referrer or utm_source", () => {
  assert.equal(aiSourceOf("https://chatgpt.com/", null), "chatgpt");
  assert.equal(aiSourceOf("https://chat.openai.com/c/1", null), "chatgpt");
  assert.equal(aiSourceOf("https://www.perplexity.ai/search?q=x", null), "perplexity");
  assert.equal(aiSourceOf("https://gemini.google.com/app", null), "gemini");
  assert.equal(aiSourceOf("https://copilot.microsoft.com/", null), "copilot");
  assert.equal(aiSourceOf("https://claude.ai/chat/1", null), "claude");
  assert.equal(aiSourceOf(null, "chatgpt.com"), "chatgpt");
  assert.equal(aiSourceOf(null, "openai"), "chatgpt");
  assert.equal(aiSourceOf("https://www.google.com/", null), null);
  assert.equal(aiSourceOf("https://evilchatgpt.com/", null), null);
  assert.equal(aiSourceOf("https://google.com/", "newsletter"), null);
  assert.equal(aiSourceOf("not a url", null), null);
});

test("only known sources are saved on orders", () => {
  assert.equal(normalizeAiSource("perplexity"), "perplexity");
  assert.equal(normalizeAiSource("<script>"), undefined);
  assert.equal(normalizeAiSource(undefined), undefined);
});
