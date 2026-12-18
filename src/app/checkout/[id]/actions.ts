"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PricingError } from "@/lib/pricing";
import { requireUser, requireVerifiedUser } from "@/lib/auth";
import { applyCoupon, cancelPendingOrder, markOrderPaid, preparePayment, OrderError } from "@/lib/orders";
import { getPaymentProvider } from "@/lib/payments";
import { kashierPreview } from "@/lib/payments/config";
import { withinLimit } from "@/lib/account-security";

export async function changeCoupon(
  id: string,
  _: { error?: string } | undefined,
  form: FormData,
) {
  const user = await requireUser(`/checkout/${id}`);
  const code = z.string().trim().max(100).safeParse(form.get("code"));
  if (!code.success) return { error: "اكتب كود صحيح" };
  // Stops guessing sellers' promo codes by trying them one after another.
  if (code.data && !(await withinLimit("coupon:" + user.id, 15, 3600000)))
    return { error: "محاولات كتير، جرّب بعد شوية" };
  try {
    await applyCoupon(id, user.id, code.data);
  } catch (error) {
    if (error instanceof OrderError || error instanceof PricingError)
      return { error: error.message };
    throw error;
  }
  revalidatePath(`/checkout/${id}`);
  return {};
}

export async function payNow(
  id: string,
  previousState: { error?: string } | undefined,
  form?: FormData,
) {
  const user = await requireVerifiedUser(`/checkout/${id}`);
  void previousState;
  const parsed = z.string().min(1).max(100).safeParse(id);
  if (!parsed.success) return { error: "الطلب مش صحيح" };
  let url: string;
  try {
    const method = form?.get("method");
    // The site wallet pays first: all of the order (method "wallet") or part
    // of it, with the chosen method asked for the rest.
    const useWallet = method === "wallet" || form?.get("wallet") === "1";
    const provider =
      method === "wallet"
        ? null
        : getPaymentProvider(typeof method === "string" ? method : undefined, kashierPreview(user));
    const order = await preparePayment(id, user.id, provider?.name ?? "wallet", useWallet);
    if (order.walletPaid) {
      await markOrderPaid(id, { provider: "wallet", reference: "wallet:" + id, amount: 0 });
      url = `/account/orders/${id}`;
    } else {
      if (!provider) throw new OrderError("رصيدك مش كفاية لدفع الطلب كله");
      url = await provider.createPayment(order);
    }
  } catch (error) {
    if (error instanceof OrderError || error instanceof PricingError)
      return { error: error.message };
    throw error;
  }
  redirect(url);
}

export async function cancelOrder(
  id: string,
  previousState: { error?: string } | undefined,
) {
  const user = await requireUser(`/account/orders/${id}`);
  void previousState;
  try {
    await cancelPendingOrder(id, user.id);
  } catch (error) {
    if (error instanceof OrderError) return { error: error.message };
    throw error;
  }
  redirect(`/account/orders/${id}`);
}
