"use server";

import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { requireSeller } from "@/lib/auth";
import { db } from "@/lib/db";
import { CATALOG_TAG } from "@/lib/storefront";
import { ApiKeyError, createApiKey, revokeApiKey } from "@/lib/seller-api/keys";
import { SELLER_API } from "@/lib/seller-api/rules";
import {
  WebhookError,
  resendWebhookEvent,
  rotateWebhookSecret,
  saveWebhookUrl,
  sendTestWebhook,
} from "@/lib/seller-api/webhooks";

export type ApiState =
  | { error?: string; message?: string; key?: string; detail?: string }
  | undefined;

const id = z.string().min(1).max(100);

function known(error: unknown): ApiState {
  if (error instanceof ApiKeyError || error instanceof WebhookError)
    return { error: error.message };
  throw error;
}

async function owner() {
  const { seller } = await requireSeller("OWNER");
  if (seller.kycStatus !== "APPROVED") throw new WebhookError("لازم توثّق حسابك الأول");
  return seller;
}

export async function createKey(_: ApiState, form: FormData): Promise<ApiState> {
  try {
    const seller = await owner();
    const key = await createApiKey(seller.id, String(form.get("name") ?? ""));
    revalidatePath("/seller/api");
    return { key, message: "المفتاح اتعمل. انسخه دلوقتي، مش هيظهر تاني." };
  } catch (error) {
    return known(error);
  }
}

export async function revokeKey(_: ApiState, form: FormData): Promise<ApiState> {
  try {
    const seller = await owner();
    const keyId = id.safeParse(form.get("id"));
    if (!keyId.success || !(await revokeApiKey(seller.id, keyId.data)))
      return { error: "المفتاح مش موجود" };
    revalidatePath("/seller/api");
    return { message: "المفتاح اتلغى" };
  } catch (error) {
    return known(error);
  }
}

export async function webhookSettings(_: ApiState, form: FormData): Promise<ApiState> {
  try {
    const seller = await owner();
    const op = String(form.get("operation") ?? "");
    if (op === "save") {
      await saveWebhookUrl(seller.id, String(form.get("url") ?? "").slice(0, 600));
      revalidatePath("/seller/api");
      return { message: "اتحفظ" };
    }
    if (op === "rotate") {
      await rotateWebhookSecret(seller.id);
      revalidatePath("/seller/api");
      return { message: "اتعمل مفتاح توقيع جديد، حدّثه في سيرفرك" };
    }
    if (op === "test") {
      const r = await sendTestWebhook(seller.id);
      revalidatePath("/seller/api");
      return r.ok
        ? { message: "الحدث التجريبي وصل لسيرفرك", detail: `HTTP ${r.status}` }
        : { error: "الحدث التجريبي موصلش", detail: r.error };
    }
    return { error: "طلب غير صحيح" };
  } catch (error) {
    return known(error);
  }
}

export async function resendEvent(_: ApiState, form: FormData): Promise<ApiState> {
  try {
    const seller = await owner();
    const eventId = id.safeParse(form.get("id"));
    if (!eventId.success) return { error: "الحدث مش موجود" };
    await resendWebhookEvent(seller.id, eventId.data);
    revalidatePath("/seller/api");
    return { message: "اتبعت تاني" };
  } catch (error) {
    return known(error);
  }
}

// Turns "deliver from my system" on or off for one code product.
export async function toggleExternal(_: ApiState, form: FormData): Promise<ApiState> {
  try {
    const seller = await owner();
    const productId = id.safeParse(form.get("id"));
    if (!productId.success) return { error: "المنتج غير موجود" };
    const p = await db.product.findFirst({
      where: { id: productId.data, sellerId: seller.id, deliveryType: "UNIQUE_CODES" },
      select: { id: true, supplier: true },
    });
    if (!p || (p.supplier && p.supplier !== SELLER_API))
      return { error: "المنتج غير موجود أو مش بيستخدم أكواد" };
    const on = p.supplier !== SELLER_API;
    if (on && !seller.webhookUrl)
      return { error: "احفظ رابط الـ Webhook الأول" };
    await db.product.update({
      where: { id: p.id },
      data: { supplier: on ? SELLER_API : null },
    });
    revalidatePath("/seller/api");
    revalidatePath("/seller/products");
    revalidateTag(CATALOG_TAG);
    return { message: on ? "المنتج بقى بيتسلّم من نظامك" : "المنتج رجع يتسلّم من الأكواد المخزنة" };
  } catch (error) {
    return known(error);
  }
}
