import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { sessionIsCurrent } from "./account-security";
import { isVerified } from "./email-verification";
import { db } from "./db";
import { siteForHost, siteOrigins, type Site } from "./sites";
import { onAdminPortal } from "./portal";
import {
  canAccess,
  sellerAccessOf,
  sellerHome,
  type SellerArea,
} from "./seller-staff";
export { onAdminPortal };
import { siteSessionVersion } from "./site-password";
import {
  SESSION_COOKIE as COOKIE,
  authSecret,
  readSessionToken,
  type Session,
} from "./session-token";

const MAX_AGE = 60 * 60 * 24 * 30;
// The admin panel signs in again every 12 hours: a forgotten or stolen admin
// cookie stops working the same day.
const ADMIN_MAX_AGE = 60 * 60 * 12;

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

// Cookie settings for a page shown inside another site's frame (the
// Telegram store on web.telegram.org): browsers only keep a cookie there when
// it is SameSite=None, Secure and Partitioned (kept apart for that site).
export function embeddedCookie(embedded: boolean) {
  return embedded && process.env.NODE_ENV === "production"
    ? { sameSite: "none" as const, secure: true, partitioned: true }
    : { sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" };
}

export async function createSession(session: Session, options: { embedded?: boolean } = {}) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: session.userId },
    select: {
      sessionVersion: true,
      storeSessionVersion: true,
      sellerSessionVersion: true,
      adminSessionVersion: true,
    },
  });
  if (
    session.sessionVersion !== undefined &&
    session.sessionVersion !== user.sessionVersion
  )
    redirect("/login");
  const site = await currentSite();
  const maxAge = site === "admin" && siteOrigins() ? ADMIN_MAX_AGE : MAX_AGE;
  const token = await new SignJWT({
    userId: session.userId,
    role: session.role,
    sessionVersion: user.sessionVersion,
    // Cookies are per host, so this cookie only ever serves this portal.
    siteVersion: siteSessionVersion(user, site),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(authSecret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    ...embeddedCookie(!!options.embedded),
    path: "/",
    maxAge,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function getSession() {
  return readSessionToken((await cookies()).get(COOKIE)?.value);
}

// Loads the user fresh from the database so role changes apply immediately.
// Cached per request: the layout, header and page all ask for it.
export const getCurrentUser = cache(async function getCurrentUser() {
  const session = await getSession();
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.userId },
    include: { seller: true, staffOf: { include: { seller: true } } },
  });
  return user &&
    !user.suspendedAt &&
    sessionIsCurrent(session.sessionVersion, user.sessionVersion) &&
    session.siteVersion === siteSessionVersion(user, await currentSite())
    ? user
    : null;
});

export async function requireUser(next = "/") {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  return user;
}

// Buying and opening a store need a confirmed email.
export async function requireVerifiedUser(next = "/") {
  const user = await requireUser(next);
  if (!isVerified(user))
    redirect(`/verify-email?next=${encodeURIComponent(next)}`);
  return user;
}

// Which portal this request is on: store, seller or admin.
export async function currentSite(): Promise<Site> {
  return siteForHost((await headers()).get("host"));
}

export async function requireAdmin() {
  const user = await requireUser("/admin");
  // On the admin host "/" is the admin panel itself, so send them to sign in.
  if (user.role !== "ADMIN" || !(await onAdminPortal()))
    redirect((await currentSite()) === "admin" ? "/login" : "/");
  return user;
}

// A staff admin (adminDataFrom set) has every admin tool but only sees
// records created on or after that date. Null means a full admin.
export function adminFrom(user: { adminDataFrom: Date | null }) {
  return user.adminDataFrom ? { gte: user.adminDataFrom } : undefined;
}

// True when a staff admin is looking at something older than their start.
export function hiddenFromAdmin(
  user: { adminDataFrom: Date | null },
  createdAt: Date,
) {
  return Boolean(user.adminDataFrom && createdAt < user.adminDataFrom);
}

// Managing admins stays with full admins, so staff can't widen their view.
export async function requireFullAdmin() {
  const user = await requireAdmin();
  if (user.adminDataFrom) redirect("/admin");
  return user;
}

// The seller office for the store's owner or one of its staff. Staff only
// get the areas the owner gave them; the default "OWNER" keeps a page owner
// only, so a new page is closed to staff until it says otherwise.
export async function requireSeller(area: SellerArea = "OWNER") {
  const user = await requireUser("/seller");
  // Same rule for the seller portal: its own host and its own password.
  if (siteOrigins() && (await currentSite()) !== "seller") redirect("/");
  const access = sellerAccessOf(user);
  if (!access) redirect("/seller/join");
  if (!canAccess(access, area)) redirect(sellerHome(access));
  return { user, seller: access.seller, staff: access.staff };
}
