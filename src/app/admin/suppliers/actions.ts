"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/storefront";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  SupplierImportError,
  autoImportNewProducts,
  importSupplierProducts,
  recategorizeSupplierProducts,
  saveAiKey,
  saveSupplierKey,
  saveSupplierSettings,
  syncSupplierProducts,
} from "@/lib/supplier";
import { SupplierError } from "@/lib/suppliers/prodseller";
import type { ActionState } from "@/components/action-form";

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

function fail(error: unknown): ActionState {
  if (error instanceof SupplierImportError || error instanceof SupplierError)
    return { error: error.message };
  if (error instanceof z.ZodError)
    return { error: error.issues[0]?.message ?? "راجع البيانات" };
  console.error("Supplier action failed", error);
  return { error: "حصل خطأ، جرّب تاني" };
}

export async function saveSettings(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    await saveSupplierSettings(admin.id, {
      sellerId: text(form, "sellerId"),
      usdRate: text(form, "usdRate"),
      multiplier: text(form, "multiplier"),
      autoImport: form.get("autoImport") === "on",
    });
    revalidatePath("/", "layout");
    revalidateTag(CATALOG_TAG);
    return { success: "الإعدادات اتحفظت والأسعار اتحدثت" };
  } catch (error) {
    return fail(error);
  }
}

export async function saveKey(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    const key = text(form, "apiKey");
    await saveSupplierKey(admin.id, key);
    revalidatePath("/", "layout");
    revalidateTag(CATALOG_TAG);
    return { success: key.trim() ? "المفتاح اتحفظ" : "المفتاح اتمسح" };
  } catch (error) {
    return fail(error);
  }
}

export async function importProducts(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    const picks = form
      .getAll("pick")
      .map(String)
      .map((id) => ({ id, categoryId: text(form, `cat_${id}`) }));
    const count = await importSupplierProducts(admin.id, picks);
    revalidatePath("/", "layout");
    revalidateTag(CATALOG_TAG);
    return { success: `اتضاف ${count} منتج للمتجر` };
  } catch (error) {
    return fail(error);
  }
}

export async function syncNow(): Promise<ActionState> {
  await requireAdmin();
  try {
    const changed = await syncSupplierProducts();
    revalidatePath("/", "layout");
    revalidateTag(CATALOG_TAG);
    return { success: `اتحدّث ${changed} منتج` };
  } catch (error) {
    return fail(error);
  }
}

export async function recategorize(): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    const changed = await recategorizeSupplierProducts(admin.id);
    revalidatePath("/", "layout");
    revalidateTag(CATALOG_TAG);
    return { success: `اتنقل ${changed} منتج لقسمه الصح` };
  } catch (error) {
    return fail(error);
  }
}

export async function saveClaudeKey(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  try {
    const key = text(form, "aiKey");
    await saveAiKey(admin.id, key);
    return { success: key.trim() ? "مفتاح Claude اتحفظ" : "مفتاح Claude اتمسح" };
  } catch (error) {
    return fail(error);
  }
}

export async function autoImportNow(): Promise<ActionState> {
  await requireAdmin();
  try {
    const count = await autoImportNewProducts();
    revalidatePath("/", "layout");
    revalidateTag(CATALOG_TAG);
    return {
      success: count
        ? `اتضاف ${count} منتج جديد`
        : "مفيش منتجات جديدة دلوقتي",
    };
  } catch (error) {
    return fail(error);
  }
}
