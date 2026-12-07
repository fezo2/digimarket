import { supportBotWebhook } from "@/lib/support-bot";

export async function POST(request: Request) {
  let status;
  try {
    status = await supportBotWebhook(
      request.headers.get("X-Telegram-Bot-Api-Secret-Token"),
      await request.json().catch(() => null),
    );
  } catch {
    console.error("Support bot webhook processing failed");
    status = 200;
  }
  return new Response(null, { status });
}
