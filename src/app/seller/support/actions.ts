"use server";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth";
import { sellerSendSupport, supportActionError } from "@/lib/support";
import type { ActionState } from "@/components/action-form";

export async function sendSupport(_: ActionState, form: FormData): Promise<ActionState> {
  const { user, seller } = await requireSeller("MESSAGES");
  try {
    await sellerSendSupport(user.id, seller.id, String(form.get("body") ?? ""));
  } catch (error) {
    return supportActionError(error);
  }
  revalidatePath("/seller", "layout");
  return { success: "اتبعتت" };
}
