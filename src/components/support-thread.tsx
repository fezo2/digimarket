"use client";
import { useActionState, useEffect, useRef } from "react";
import { useI18n } from "@/components/i18n-provider";
import type { ActionState } from "@/components/action-form";

export type SupportLine = {
  id: string;
  mine: boolean;
  body: string;
  at: string;
  seen: boolean;
};

// Shared by the seller's support page and the admin's thread with a store.
export function SupportThread({
  lines,
  action,
  hidden,
  otherName,
}: {
  lines: SupportLine[];
  action: (state: ActionState, form: FormData) => Promise<ActionState>;
  hidden: Record<string, string>;
  otherName: string;
}) {
  const { t } = useI18n();
  const [state, submit, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.success) form.current?.reset();
  }, [state]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [lines.length]);
  return (
    <div className="card flex flex-col overflow-hidden">
      <div className="max-h-[60vh] min-h-48 space-y-3 overflow-y-auto p-4">
        {lines.map((l) => (
          <div key={l.id} className={`flex ${l.mine ? "justify-start" : "justify-end"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                l.mine ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-900"
              }`}
            >
              {!l.mine && <p className="mb-1 text-xs font-semibold text-slate-500">{otherName}</p>}
              <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{l.body}</p>
              <p className={`mt-1 text-[11px] ${l.mine ? "text-white/75" : "text-slate-500"}`}>
                {l.at}
                {l.mine && (l.seen ? t(" · اتقرت") : t(" · لسه متقرتش"))}
              </p>
            </div>
          </div>
        ))}
        {!lines.length && (
          <p className="py-10 text-center text-slate-500">{t("مفيش رسائل لسه. اكتب أول رسالة.")}</p>
        )}
        <div ref={end} />
      </div>
      <form ref={form} action={submit} className="space-y-2 border-t border-slate-200 p-4">
        {Object.entries(hidden).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <label htmlFor="support-body" className="sr-only">{t("رسالتك")}</label>
        <textarea
          id="support-body"
          name="body"
          className="input"
          rows={3}
          required
          maxLength={5000}
          placeholder={t("اكتب رسالتك…")}
        />
        {state.error && <p role="alert" className="text-sm text-red-700">{t(state.error)}</p>}
        <button className="btn-primary" disabled={pending}>
          {pending ? t("جاري الإرسال…") : t("إرسال")}
        </button>
      </form>
    </div>
  );
}
