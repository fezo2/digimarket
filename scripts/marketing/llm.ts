// One function to ask a language model for JSON. Uses Claude when
// ANTHROPIC_API_KEY is set, otherwise Gemini (GEMINI_API_KEY, which has a
// free tier from Google AI Studio). Model names can be overridden with
// MARKETING_CLAUDE_MODEL / MARKETING_GEMINI_MODEL.

import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";

export async function askJson(system: string, prompt: string): Promise<unknown> {
  // For trying the pipeline without a model: a file holding a canned answer.
  const fake = process.env.MARKETING_FAKE_ANSWER_FILE;
  if (fake) return parseJson(readFileSync(fake, "utf8"));
  const text = process.env.ANTHROPIC_API_KEY ? await claude(system, prompt) : await gemini(system, prompt);
  return parseJson(text);
}

async function claude(system: string, prompt: string) {
  const client = new Anthropic({ timeout: 300_000 });
  const msg = await client.messages.create({
    model: process.env.MARKETING_CLAUDE_MODEL || "claude-sonnet-5-5",
    max_tokens: 8000,
    system,
    messages: [{ role: "user", content: prompt }],
  });
  return msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

async function gemini(system: string, prompt: string) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY in the repository secrets.");
  const model = process.env.MARKETING_GEMINI_MODEL || "gemini-2.5-flash";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.8 },
    }),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 500)}`);
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error(`Model returned no JSON: ${text.slice(0, 300)}`);
  return JSON.parse(text.slice(start, end + 1));
}
