import { ApiError, api, ok } from "@/lib/seller-api/http";
import { WebhookError, sendTestWebhook } from "@/lib/seller-api/webhooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = api(async (seller) => {
  try {
    const r = await sendTestWebhook(seller.id);
    return ok({ delivered: r.ok, status: r.status ?? null, error: r.ok ? null : r.error ?? null });
  } catch (error) {
    if (error instanceof WebhookError) throw new ApiError(409, "no_webhook", "Save a webhook URL in the seller panel first");
    throw error;
  }
});
