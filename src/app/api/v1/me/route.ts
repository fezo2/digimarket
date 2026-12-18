import { api, ok } from "@/lib/seller-api/http";
import { siteHref } from "@/lib/sites";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = api(async (seller) =>
  ok({
    id: seller.id,
    store_name: seller.storeName,
    slug: seller.slug,
    url: siteHref("store", `/stores/${seller.slug}`),
    sales_suspended: Boolean(seller.salesSuspendedAt),
    webhook_url: seller.webhookUrl,
  }),
);
