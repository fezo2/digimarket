"use client";
import { useActionState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { productPause } from "../control-actions";

// One-click admin switch for a product (used on the list and detail pages).
export function PauseForm({
  id,
  paused,
  withReason = false,
}: {
  id: string;
  paused: boolean;
  withReason?: boolean;
}) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(productPause, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="productId" value={id} />
      <input type="hidden" name="pause" value={paused ? "false" : "true"} />
      {withReason && !paused && (
        <label className="label">
          {t("السبب (اختياري، بيوصل للتاجر)")}
          <textarea className="input" name="reason" maxLength={500} />
        </label>
      )}
      <button
        className={paused ? "btn-primary" : "btn-danger"}
        disabled={pending}
      >
        {pending ? t("جاري التنفيذ…") : paused ? t("شغّل المنتج") : t("أوقف المنتج")}
      </button>
      {state.error && (
        <p role="alert" className="text-sm text-red-700">{t(state.error)}</p>
      )}
      {state.success && (
        <p role="status" className="text-sm text-green-700">{t(state.success)}</p>
      )}
    </form>
  );
}
