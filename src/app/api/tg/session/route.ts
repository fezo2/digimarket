import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createSession, currentSite, embeddedCookie } from "@/lib/auth";
import { db } from "@/lib/db";
import { safeRedirectPath } from "@/lib/sites";
import { startTarget, telegramSignInStep, verifyInitData } from "@/lib/telegram-webapp";
import { issueTwoFactorTicket } from "@/lib/two-factor";
import {
  TG_MODE_COOKIE,
  TelegramSignInError,
  miniAppTokens,
  userForTelegram,
} from "@/lib/telegram-app";

// Signs in a buyer who opened the store inside Telegram. The page at /tg
// posts Telegram's signed initData here; we check the signature against our
// bot tokens, find or make the account, and set the session cookie.
export async function POST(req: NextRequest) {
  if ((await currentSite()) !== "store")
    return NextResponse.json({ error: "not-found" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as {
    initData?: unknown;
    embedded?: unknown;
    next?: unknown;
  } | null;
  const data = verifyInitData(body?.initData, miniAppTokens());
  if (!data) return NextResponse.json({ error: "invalid" }, { status: 401 });

  let result;
  try {
    result = await userForTelegram(data.user);
  } catch (e) {
    if (e instanceof TelegramSignInError)
      return NextResponse.json({ error: e.code }, { status: 403 });
    console.error("Telegram store sign in failed", e instanceof Error ? e.name : "unknown");
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }

  const embedded = body?.embedded === true;
  const step = telegramSignInStep(result.user, embedded);
  if (step === "two-factor-embedded")
    return NextResponse.json({ error: "two-factor-embedded" }, { status: 403 });
  const to = await landing(safeRedirectPath(body?.next), data.startParam);
  const session = {
    userId: result.user.id,
    role: result.user.role,
    sessionVersion: result.user.sessionVersion,
  };
  // Two-step sign in turned on: the code page finishes the sign in.
  if (step === "two-factor") await issueTwoFactorTicket({ ...session, next: to });
  else await createSession(session, { embedded });
  (await cookies()).set(TG_MODE_COOKIE, "1", {
    httpOnly: true,
    ...embeddedCookie(embedded),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return NextResponse.json({
    to: step === "two-factor" ? "/login/2fa" : to,
    created: result.created,
    name: result.user.name,
  });
}

async function landing(next: string | null, startParam: string | null) {
  if (next && next !== "/tg" && !next.startsWith("/tg?")) return next;
  const target = startTarget(startParam);
  if (target?.kind === "order") return `/account/orders/${target.id}`;
  if (target?.kind === "product") {
    const product = await db.product.findUnique({ where: { id: target.id }, select: { slug: true } });
    if (product) return `/products/${encodeURIComponent(product.slug)}`;
  }
  return "/";
}
