"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { adjustBuyerWallet, buyerWalletActionError } from "@/lib/buyer-wallet";
import { adjustmentSchema, idSchema, noteSchema, passwordSchema } from "@/lib/wallet-validation";
import type { ActionState } from "@/components/action-form";

export async function buyerWalletAdjustment(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const actor = await requireAdmin();
  try {
    const userId = idSchema.parse(form.get("userId"));
    await adjustBuyerWallet(
      actor.id,
      userId,
      adjustmentSchema.parse(form.get("amount")),
      noteSchema.parse(form.get("note")),
      passwordSchema.parse(form.get("password")),
    );
    revalidatePath(`/admin/users/${userId}`);
    revalidatePath("/account/wallet");
    return { success: "رصيد المشتري اتعدّل" };
  } catch (error) {
    return buyerWalletActionError(error);
  }
}
