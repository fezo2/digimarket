"use server";
import { revalidatePath, revalidateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { saveSupportUrl, SUPPORT_LINK_TAG } from "@/lib/support-link";
import { normalizeSupportUrl } from "@/lib/support-link-rules";
import type { ActionState } from "@/components/action-form";

export async function saveSupportLink(
  _: ActionState,
  form: FormData,
): Promise<ActionState> {
  const admin = await requireAdmin();
  const raw = String(form.get("supportUrl") ?? "").trim().slice(0, 200);
  const url = raw ? normalizeSupportUrl(raw) : null;
  if (raw && !url)
    return { error: "اكتب يوزر البوت (زي @DigiegySupportBot) أو لينك يبدأ بـ https://" };
  await saveSupportUrl(admin.id, url);
  revalidateTag(SUPPORT_LINK_TAG);
  revalidatePath("/", "layout");
  return { success: url ? "اتحفظ. زرار الدعم ظاهر للزباين دلوقتي." : "اتشال الرابط، والموقع رجع للبوت الأساسي." };
}
