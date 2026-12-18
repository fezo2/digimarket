"use client";

import { useActionState, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { ApiState } from "./actions";

type Action = (state: ApiState, form: FormData) => Promise<ApiState>;

function Result({ state }: { state: ApiState }) {
  const { t } = useI18n();
  if (!state?.error && !state?.message) return null;
  return (
    <p role={state.error ? "alert" : "status"} className={`text-sm ${state.error ? "text-red-700" : "text-emerald-700"}`}>
      {t(state.error ?? state.message ?? "")}
      {state.detail && (
        <>
          {" "}
          <code dir="ltr" className="text-xs">{state.detail}</code>
        </>
      )}
    </p>
  );
}

// A one-button form for row actions (revoke, resend, toggle).
export function RowAction({
  action,
  id,
  label,
  className = "btn-outline",
}: {
  action: Action;
  id: string;
  label: string;
  className?: string;
}) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className="inline-flex flex-col items-start gap-1">
      <input type="hidden" name="id" value={id} />
      <button className={`${className} px-3 py-1 text-xs`} disabled={pending}>
        {t(label)}
      </button>
      <Result state={state} />
    </form>
  );
}

export function NewKeyForm({ action }: { action: Action }) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(action, undefined);
  const [copied, setCopied] = useState(false);
  return (
    <form action={run} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1">
          <span className="label">{t("اسم المفتاح")}</span>
          <input name="name" className="input" maxLength={60} placeholder={t("مثلاً: سيرفر التسليم")} />
        </label>
        <button className="btn-primary" disabled={pending}>
          {t("مفتاح جديد")}
        </button>
      </div>
      {state?.key && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-900">
          <p className="text-sm font-semibold">{t("المفتاح اتعمل. انسخه دلوقتي، مش هيظهر تاني.")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code dir="ltr" className="break-all rounded bg-white px-2 py-1 text-sm">{state.key}</code>
            <button
              type="button"
              className="btn-outline px-3 py-1 text-xs"
              onClick={() => {
                navigator.clipboard?.writeText(state.key!).then(() => setCopied(true));
              }}
            >
              {copied ? t("اتنسخ") : t("نسخ")}
            </button>
          </div>
        </div>
      )}
      {!state?.key && <Result state={state} />}
    </form>
  );
}

export function WebhookForm({
  action,
  url,
  secret,
}: {
  action: Action;
  url: string;
  secret: string | null;
}) {
  const { t } = useI18n();
  const [state, run, pending] = useActionState(action, undefined);
  const [show, setShow] = useState(false);
  return (
    <form action={run} className="space-y-3">
      <label className="block">
        <span className="label">{t("رابط الـ Webhook (https)")}</span>
        <input
          name="url"
          className="input"
          dir="ltr"
          defaultValue={url}
          placeholder="https://example.com/digiegy/webhook"
          maxLength={500}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary" name="operation" value="save" disabled={pending}>
          {t("حفظ")}
        </button>
        {url && (
          <button className="btn-outline" name="operation" value="test" disabled={pending}>
            {t("ابعت حدث تجريبي")}
          </button>
        )}
      </div>
      {secret && (
        <div className="space-y-2 text-sm">
          <p className="font-semibold">{t("مفتاح التوقيع (Signing secret)")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code dir="ltr" className="break-all rounded bg-slate-100 px-2 py-1">
              {show ? secret : `${secret.slice(0, 10)}••••••••`}
            </code>
            <button type="button" className="btn-outline px-3 py-1 text-xs" onClick={() => setShow((s) => !s)}>
              {show ? t("إخفاء") : t("إظهار")}
            </button>
            <button className="btn-outline px-3 py-1 text-xs" name="operation" value="rotate" disabled={pending}>
              {t("مفتاح توقيع جديد")}
            </button>
          </div>
        </div>
      )}
      <Result state={state} />
    </form>
  );
}
