"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adminSendSupport, supportActionError } from "@/lib/support";
import type { ActionState } from "@/components/action-form";

export async function sendSupportToSeller(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    await adminSendSupport(admin.id, String(form.get("sellerId") ?? ""), String(form.get("body") ?? ""));
  } catch (error) {
    return supportActionError(error);
  }
  revalidatePath("/admin", "layout");
  return { success: "اتبعتت" };
}
