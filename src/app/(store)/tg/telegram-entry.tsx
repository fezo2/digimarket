"use client";

import Script from "next/script";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { TELEGRAM_SCRIPT, telegramApp } from "@/components/telegram-bridge";

type State =
  | { step: "loading" }
  | { step: "outside" }
  | { step: "error"; suspended?: boolean; twoFactor?: boolean }
  | { step: "welcome"; name: string; to: string };

// Telegram also puts the signed data in the page's hash, so sign in still
// works if its script is slow or blocked.
function initDataFromHash() {
  try {
    return new URLSearchParams(window.location.hash.slice(1)).get("tgWebAppData") ?? "";
  } catch {
    return "";
  }
}

export function TelegramEntry({ bot, next }: { bot: string | null; next: string | null }) {
  const { t } = useI18n();
  const [state, setState] = useState<State>({ step: "loading" });
  const started = useRef(false);

  const signIn = useCallback(async () => {
    if (started.current) return;
    const app = telegramApp();
    const initData = app?.initData || initDataFromHash();
    if (!initData) {
      setState({ step: "outside" });
      return;
    }
    started.current = true;
    app?.ready();
    app?.expand();
    app?.setHeaderColor?.("#4c1d95");
    try {
      const res = await fetch("/api/tg/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ initData, next, embedded: window.top !== window.self }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        to?: string;
        created?: boolean;
        name?: string;
        error?: string;
      };
      if (!res.ok || !body.to) {
        started.current = false;
        setState({
          step: "error",
          suspended: body.error === "suspended",
          twoFactor: body.error === "two-factor-embedded",
        });
        return;
      }
      if (body.created) setState({ step: "welcome", name: body.name ?? "", to: body.to });
      else window.location.replace(body.to);
    } catch {
      started.current = false;
      setState({ step: "error" });
    }
  }, [next]);

  // Outside Telegram nothing ever loads the script; give it a moment.
  useEffect(() => {
    const timer = setTimeout(() => void signIn(), 2500);
    return () => clearTimeout(timer);
  }, [signIn]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <Script src={TELEGRAM_SCRIPT} strategy="afterInteractive" onReady={() => void signIn()} />
      {state.step === "loading" && (
        <>
          <span className="size-10 animate-spin rounded-full border-4 border-brand-200 border-t-brand-600" aria-hidden />
          <p className="text-slate-600">{t("بنجهّز المتجر…")}</p>
        </>
      )}
      {state.step === "outside" && (
        <>
          <h1 className="text-xl font-bold">{t("الصفحة دي بتفتح من جوه تليجرام")}</h1>
          <p className="text-slate-600">
            {t("افتح بوت ديجي مصر في تليجرام واضغط زرار المتجر، أو كمّل تسوق من الموقع.")}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {bot && (
              <a href={`https://t.me/${bot}`} className="btn-primary">
                {t("افتح البوت")}
              </a>
            )}
            <Link href="/" className="btn-outline">
              {t("كمّل على الموقع")}
            </Link>
          </div>
        </>
      )}
      {state.step === "error" && (
        <>
          <h1 className="text-xl font-bold">
            {state.suspended ? t("الحساب ده موقوف") : t("معرفناش ندخّلك")}
          </h1>
          <p className="text-slate-600">
            {state.suspended
              ? t("كلّم الدعم لو شايف إن في غلط.")
              : state.twoFactor
                ? t("حسابك عليه التحقق بخطوتين. افتح المتجر من تطبيق تليجرام على الموبايل أو الكمبيوتر عشان تكتب الكود.")
                : t("اقفل المتجر وافتحه تاني من البوت. لو المشكلة فضلت كلّم الدعم.")}
          </p>
          {!state.suspended && !state.twoFactor && (
            <button type="button" className="btn-primary" onClick={() => void signIn()}>
              {t("حاول تاني")}
            </button>
          )}
        </>
      )}
      {state.step === "welcome" && (
        <>
          <h1 className="text-xl font-bold">{t("أهلاً {name}", { name: state.name })}</h1>
          <p className="text-slate-600">
            {t("عملنالك حساب بتليجرام بتاعك، تقدر تشتري وتستلم طلباتك من هنا على طول.")}
          </p>
          <button type="button" className="btn-primary w-full" onClick={() => window.location.replace(state.to)}>
            {t("ابدأ التسوق")}
          </button>
          <div className="card w-full p-4 text-start text-sm text-slate-600">
            <p className="font-semibold text-slate-800">{t("عندك حساب على digiegy.com؟")}</p>
            <p className="mt-1">
              {t("ادخل حسابك على الموقع، وافتح صفحة «حسابي» واضغط «اربط تليجرام». طلباتك القديمة هتظهر هنا.")}
            </p>
          </div>
        </>
      )}
    </div>
  );
}
