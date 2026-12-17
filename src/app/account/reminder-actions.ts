"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { setRemindersOff } from "@/lib/checkout-reminders";
import { setRenewalRemindersOff } from "@/lib/renewal-reminders";

export async function toggleCheckoutReminders(form: FormData) {
  const user = await requireUser("/account");
  await setRemindersOff(user.id, form.get("off") === "1");
  revalidatePath("/account");
}

export async function toggleRenewalReminders(form: FormData) {
  const user = await requireUser("/account");
  await setRenewalRemindersOff(user.id, form.get("off") === "1");
  revalidatePath("/account");
}
