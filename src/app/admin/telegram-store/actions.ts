"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { connectMiniApp } from "@/lib/telegram-app";
import type { ActionState } from "@/components/action-form";

export async function connectStore(): Promise<ActionState> {
  await requireAdmin();
  const res = await connectMiniApp();
  revalidatePath("/admin/telegram-store");
  return res.ok
    ? { success: "زرار «المتجر» ظهر في البوت ✅ افتح البوت من موبايلك وجرّب." }
    : { error: `الربط فشل: ${res.error}` };
}
