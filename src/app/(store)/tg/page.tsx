import type { Metadata } from "next";
import { i18n } from "@/lib/prefs";
import { safeRedirectPath } from "@/lib/sites";
import { mainBotUsername } from "@/lib/telegram-app";
import { TelegramEntry } from "./telegram-entry";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await i18n()).t("متجر تليجرام"), robots: { index: false, follow: false } };
}

// Telegram opens this page as the Mini App (bot menu button, /start button,
// order links). It signs the buyer in from Telegram's data, then moves on to
// the store.
export default async function TelegramStorePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return <TelegramEntry bot={mainBotUsername()} next={safeRedirectPath(next)} />;
}
