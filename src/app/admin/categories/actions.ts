"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/storefront";
import { requireAdmin } from "@/lib/auth";
import { catalogActionError, createCategory, deleteEmptyCategory, moveProductCategory } from "@/lib/admin-catalog";
import type { ActionState } from "@/components/action-form";

function refresh() {
  revalidatePath("/", "layout");
  revalidateTag(CATALOG_TAG);
}

export async function addCategory(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    await createCategory(admin.id, Object.fromEntries(form));
  } catch (error) {
    return catalogActionError(error);
  }
  refresh();
  return { success: "القسم اتضاف" };
}

export async function changeProductCategory(_: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  let changed;
  try {
    changed = await moveProductCategory(
      admin.id,
      String(form.get("productId") ?? ""),
      String(form.get("categoryId") ?? ""),
    );
  } catch (error) {
    return catalogActionError(error);
  }
  refresh();
  return { success: changed ? "المنتج اتنقل للقسم الجديد" : "المنتج في القسم ده أصلاً" };
}

export async function removeCategory(form: FormData) {
  const admin = await requireAdmin();
  try {
    await deleteEmptyCategory(admin.id, String(form.get("id") ?? ""));
  } catch (error) {
    // The button only shows for empty categories; a race just leaves it.
    catalogActionError(error);
    return;
  }
  refresh();
}
