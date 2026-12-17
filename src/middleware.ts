import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, readSessionToken } from "@/lib/session-token";
import { LANG_HEADER, PATH_HEADER, TG_MODE_COOKIE, siteForHost, siteForPath, siteOrigins } from "@/lib/sites";
import { contentSecurityPolicy } from "@/lib/csp";
import { corsVerdict } from "@/lib/cors";
import { AFFILIATE_COOKIE, AFFILIATE_COOKIE_DAYS, normalizeRefCode } from "@/lib/affiliate-rules";
import { AI_COOKIE, AI_COOKIE_DAYS, aiSourceOf } from "@/lib/ai-referral";

const PROTECTED = ["/account", "/seller", "/admin"];

export async function middleware(req: NextRequest) {
  const origins = siteOrigins();
  const cors = corsVerdict(
    req.method,
    req.nextUrl.pathname,
    req.headers.get("origin"),
    origins ? Object.values(origins) : [req.nextUrl.origin],
  );
  if (cors === "preflight") return new NextResponse(null, { status: 204 });
  if (cors === "forbidden")
    return new NextResponse("Forbidden", { status: 403 });
  const csp = contentSecurityPolicy(btoa(crypto.randomUUID()), process.env, {
    telegram: telegramFramed(req),
  });
  const res = await route(req, csp);
  res.headers.set("Content-Security-Policy", csp);
  // The seller and admin portals stay out of search engines, files included.
  if (siteOrigins() && siteForHost(req.headers.get("host")) !== "store")
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
  // A ?lang= link also remembers the choice for the visitor's next pages.
  const lang = urlLang(req);
  if (lang && req.cookies.get(LANG_COOKIE)?.value !== lang)
    res.cookies.set(LANG_COOKIE, lang, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });
  rememberReferral(req, res);
  rememberAiSource(req, res);
  return res;
}

const LANG_COOKIE = "dm_lang";

// Store pages Telegram Web may show in its frame: the Mini App entry, and
// every store page once the visitor came in through it (TG_MODE_COOKIE).
function telegramFramed(req: NextRequest) {
  if (siteForHost(req.headers.get("host")) !== "store") return false;
  const path = req.nextUrl.pathname;
  return path === "/tg" || req.cookies.get(TG_MODE_COOKIE)?.value === "1";
}

function urlLang(req: NextRequest) {
  const value = req.nextUrl.searchParams.get("lang");
  return value === "en" || value === "ar" ? value : null;
}

// A store link carrying ?ref=<code> credits that affiliate for purchases in
// the next 30 days (the last link clicked wins). Checked at checkout.
function rememberReferral(req: NextRequest, res: NextResponse) {
  const code = normalizeRefCode(req.nextUrl.searchParams.get("ref"));
  if (!code || siteForHost(req.headers.get("host")) !== "store") return;
  res.cookies.set(AFFILIATE_COOKIE, code, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: AFFILIATE_COOKIE_DAYS * 86400,
  });
}

// A visit from an AI assistant (ChatGPT, Perplexity, ...) is remembered for
// 30 days and saved on the buyer's next orders; see lib/ai-referral.
function rememberAiSource(req: NextRequest, res: NextResponse) {
  if (siteForHost(req.headers.get("host")) !== "store") return;
  const source = aiSourceOf(req.headers.get("referer"), req.nextUrl.searchParams.get("utm_source"));
  if (!source || req.cookies.get(AI_COOKIE)?.value === source) return;
  res.cookies.set(AI_COOKIE, source, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
    path: "/",
    maxAge: AI_COOKIE_DAYS * 86400,
  });
}

async function route(req: NextRequest, csp: string) {
  const { pathname, search } = req.nextUrl;
  // Next reads the nonce from the request's CSP and stamps its scripts.
  const request = { headers: new Headers(req.headers) };
  request.headers.set("Content-Security-Policy", csp);
  // Lets the root layout drop the store header inside the seller portal.
  request.headers.set(PATH_HEADER, pathname);
  // Never trust a language header sent by the client; only the URL sets it.
  request.headers.delete(LANG_HEADER);
  const lang = urlLang(req);
  if (lang) request.headers.set(LANG_HEADER, lang);
  const origins = siteOrigins();
  // Build redirects from the configured origin, not the internal request URL.
  const base = origins
    ? origins[siteForHost(req.headers.get("host"))]
    : req.url;

  if (origins) {
    const site = siteForHost(req.headers.get("host"));
    // Each portal's root is its dashboard.
    if (site !== "store" && pathname === "/") {
      const url = req.nextUrl.clone();
      url.pathname = "/" + site;
      request.headers.set(PATH_HEADER, url.pathname);
      return guard(req, base, url.pathname, search, NextResponse.rewrite(url, { request }));
    }
    const owner = siteForPath(pathname);
    if (owner && owner !== site)
      return NextResponse.redirect(origins[owner] + pathname + search);
  }

  return guard(req, base, pathname, search, NextResponse.next({ request }));
}

async function guard(
  req: NextRequest,
  base: string,
  pathname: string,
  search: string,
  pass: NextResponse,
) {
  if (!PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`)))
    return pass;
  const session = await readSessionToken(
    req.cookies.get(SESSION_COOKIE)?.value,
  );
  if (!session) {
    const url = new URL("/login", base);
    url.searchParams.set("next", req.nextUrl.pathname + search);
    return NextResponse.redirect(url);
  }
  if (pathname.startsWith("/admin") && session.role !== "ADMIN")
    return NextResponse.redirect(
      new URL(siteOrigins() ? "/login" : "/", base),
    );
  return pass;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
