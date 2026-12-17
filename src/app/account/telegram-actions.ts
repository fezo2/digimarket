"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { unlinkTelegram } from "@/lib/telegram-app";

export async function unlinkTelegramAction() {
  const user = await requireUser("/account");
  await unlinkTelegram(user.id);
  revalidatePath("/account");
}
