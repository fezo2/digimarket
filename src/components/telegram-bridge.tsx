"use client";

import Script from "next/script";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

// The parts of Telegram's Mini App script we use.
type BackButton = { show(): void; hide(): void; onClick(cb: () => void): void; offClick(cb: () => void): void };
export type TelegramWebApp = {
  initData: string;
  ready(): void;
  expand(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  openLink?(url: string): void;
  openTelegramLink?(url: string): void;
  BackButton?: BackButton;
  HapticFeedback?: { notificationOccurred(type: "success" | "error" | "warning"): void };
};

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export const TELEGRAM_SCRIPT = "https://telegram.org/js/telegram-web-app.js";

export function telegramApp() {
  return typeof window === "undefined" ? undefined : window.Telegram?.WebApp;
}

// Loads Telegram's script and keeps the Mini App chrome in step with the
// store: full height, brand colour, and Telegram's own back button instead
// of the browser one (there is none inside Telegram).
export function TelegramBridge() {
  const [app, setApp] = useState<TelegramWebApp | undefined>(undefined);
  const path = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!app) return;
    app.ready();
    app.expand();
    app.setHeaderColor?.("#4c1d95");
  }, [app]);

  useEffect(() => {
    const back = app?.BackButton;
    if (!back) return;
    if (path === "/") {
      back.hide();
      return;
    }
    const go = () => (window.history.length > 1 ? router.back() : router.push("/"));
    back.show();
    back.onClick(go);
    return () => back.offClick(go);
  }, [app, path, router]);

  // Links to other sites open in Telegram's browser, not inside the store.
  useEffect(() => {
    if (!app?.openLink) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a");
      if (!a || !a.href) return;
      const url = new URL(a.href, location.href);
      if (url.origin === location.origin || !/^https?:$/.test(url.protocol)) return;
      e.preventDefault();
      if (url.hostname === "t.me" && app.openTelegramLink) app.openTelegramLink(url.href);
      else app.openLink!(url.href);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [app]);

  return (
    <Script
      src={TELEGRAM_SCRIPT}
      strategy="afterInteractive"
      onReady={() => setApp(window.Telegram?.WebApp)}
    />
  );
}
