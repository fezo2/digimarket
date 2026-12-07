import "server-only";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import { db } from "./db";
import { normalizeSupportUrl } from "./support-link-rules";

export const SITE_SETTINGS_ID = "default";
export const SUPPORT_LINK_TAG = "support-link";
// Used when neither the admin setting nor SUPPORT_TELEGRAM is set.
const DEFAULT_SUPPORT = "@digiegysupportbot";

const loadSaved = unstable_cache(
  async () => {
    const row = await db.siteSettings.findUnique({
      where: { id: SITE_SETTINGS_ID },
      select: { supportUrl: true },
    });
    return row?.supportUrl ?? null;
  },
  ["support-link"],
  { tags: [SUPPORT_LINK_TAG], revalidate: 3600 },
);

// The buyer support link: admin setting, else SUPPORT_TELEGRAM, else the
// default bot. SUPPORT_TELEGRAM=off hides it when nothing is saved.
// Never throws: it is shown on every page, including prerendered ones.
export const supportLink = cache(async (): Promise<string | null> => {
  let saved: string | null = null;
  try {
    saved = await loadSaved();
  } catch {
    saved = null;
  }
  const env = process.env.SUPPORT_TELEGRAM?.trim();
  if (env === "off") return normalizeSupportUrl(saved);
  return normalizeSupportUrl(saved) ?? normalizeSupportUrl(env) ?? normalizeSupportUrl(DEFAULT_SUPPORT);
});

export async function savedSupportUrl() {
  const row = await db.siteSettings.findUnique({
    where: { id: SITE_SETTINGS_ID },
    select: { supportUrl: true },
  });
  return row?.supportUrl ?? "";
}

export async function saveSupportUrl(actorId: string, supportUrl: string | null) {
  await db.$transaction([
    db.siteSettings.upsert({
      where: { id: SITE_SETTINGS_ID },
      create: { id: SITE_SETTINGS_ID, supportUrl },
      update: { supportUrl },
    }),
    db.auditLog.create({
      data: {
        actorId,
        action: "site.support_url",
        targetId: SITE_SETTINGS_ID,
        data: JSON.stringify({ supportUrl }),
      },
    }),
  ]);
}
