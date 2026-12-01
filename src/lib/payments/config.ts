export function paymentConfig(env: NodeJS.ProcessEnv = process.env) {
  const name =
    env.PAYMENT_PROVIDER ?? (env.NODE_ENV === "production" ? "paymob" : "test");
  if (
    name !== "test" &&
    name !== "paymob" &&
    name !== "manual" &&
    name !== "kashier"
  )
    throw new Error("Invalid PAYMENT_PROVIDER");
  if (name === "manual") return manualConfig(env);
  if (name === "kashier") return kashierConfig(env);
  if (name === "test") {
    if (env.NODE_ENV === "production")
      throw new Error("The test payment provider is forbidden in production");
    return { name } as const;
  }
  const {
    PAYMOB_SECRET_KEY: secret,
    PAYMOB_PUBLIC_KEY: publicKey,
    PAYMOB_HMAC_SECRET: hmacSecret,
    APP_URL: appUrl,
  } = env;
  const integrationIds = (env.PAYMOB_INTEGRATION_IDS ?? "")
    .split(",")
    .map((s) => Number(s.trim()));
  if (
    !secret ||
    !publicKey ||
    !hmacSecret ||
    !appUrl ||
    !integrationIds.length ||
    integrationIds.some((id) => !Number.isSafeInteger(id) || id <= 0)
  )
    throw new Error("Paymob configuration is incomplete");
  const url = new URL(appUrl);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (env.NODE_ENV === "production" && url.protocol !== "https:")
  )
    throw new Error("APP_URL must be HTTPS in production");
  return {
    name,
    secret,
    publicKey,
    hmacSecret,
    integrationIds,
    appUrl: url.origin,
  } as const;
}

// What Kashier may offer on its payment page. Kashier approved this account
// for mobile wallets only, so the default is "wallet"; set
// KASHIER_METHODS=card,wallet once cards are enabled on the account.
export type GatewayMethod = "card" | "wallet";
export function kashierMethods(env: NodeJS.ProcessEnv = process.env): GatewayMethod[] {
  const list = (env.KASHIER_METHODS ?? "wallet")
    .split(",")
    .map((m) => m.trim().toLowerCase())
    .filter((m): m is GatewayMethod => m === "card" || m === "wallet");
  return list.length ? [...new Set(list)] : ["wallet"];
}

// How buyers pay online right now, for the words shown across the store:
// "cards" (cards and wallets), "wallets" (mobile wallets only) or "manual"
// (InstaPay / wallet transfers checked by an admin).
export type PaymentKind = "cards" | "wallets" | "manual";
// One short line on how to pay, in Arabic (pass it through t()).
export const PAY_LINE: Record<PaymentKind, string> = {
  cards: "ادفع بالكارت أو المحفظة الإلكترونية.",
  wallets: "ادفع بمحفظة الموبايل، والكود بيوصلك فورًا.",
  manual: "ادفع بإنستاباي أو المحفظة.",
};
export function paymentKind(env: NodeJS.ProcessEnv = process.env): PaymentKind {
  if (env.PAYMENT_PROVIDER === "paymob") return "cards";
  if (env.PAYMENT_PROVIDER === "kashier")
    return kashierMethods(env).includes("card") ? "cards" : "wallets";
  return "manual";
}

export type PaymentMethod = "test" | "paymob" | "manual" | "kashier";

// The ways a buyer can pay right now. With Kashier switched on, manual
// InstaPay / wallet transfers stay available as a second choice as long as
// MANUAL_INSTAPAY or MANUAL_WALLET is still set (remove both to hide it).
// adminPreview: an admin also sees Kashier while it is not switched on yet
// (keys set, PAYMENT_PROVIDER still manual), to try it with test cards
// before buyers do.
export function checkoutMethods(
  env: NodeJS.ProcessEnv = process.env,
  adminPreview = false,
): PaymentMethod[] {
  const primary = paymentConfig(env).name;
  if (primary === "kashier" && optional(() => manualConfig(env))) return ["kashier", "manual"];
  if (adminPreview && primary !== "kashier" && kashierSettings(env)) return [primary, "kashier"];
  return [primary];
}

// Who may try Kashier before it is switched on: admins, plus the accounts
// listed in KASHIER_PREVIEW_EMAILS (comma separated). The list lets the store
// owner test with an ordinary buyer account, since an admin who owns a store
// cannot buy from it.
export function kashierPreview(
  user: { role: string; email: string },
  env: NodeJS.ProcessEnv = process.env,
) {
  if (user.role === "ADMIN") return true;
  const emails = (env.KASHIER_PREVIEW_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return emails.includes(user.email.trim().toLowerCase());
}

// Kashier settings whenever they are complete, even while another provider
// is the main one, so orders already sent to Kashier still get confirmed or
// refunded after a switch back to manual.
export function kashierSettings(env: NodeJS.ProcessEnv = process.env) {
  return optional(() => kashierConfig(env));
}

function optional<T>(read: () => T): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

// Kashier: hosted payment sessions. The Payment API Key signs and verifies
// (order hash, redirects, webhooks); the Secret Key authorizes API calls.
export function kashierConfig(env: NodeJS.ProcessEnv = process.env) {
  const merchantId = env.KASHIER_MERCHANT_ID?.trim() || "";
  const apiKey = env.KASHIER_API_KEY?.trim() || "";
  const secretKey = env.KASHIER_SECRET_KEY?.trim() || "";
  const mode = (env.KASHIER_MODE?.trim() || "test") as string;
  if (!/^MID-[A-Za-z0-9]+-[A-Za-z0-9]+$/.test(merchantId))
    throw new Error("KASHIER_MERCHANT_ID must look like MID-123-456");
  if (!apiKey || !secretKey)
    throw new Error("Kashier configuration is incomplete");
  if (mode !== "test" && mode !== "live")
    throw new Error("KASHIER_MODE must be test or live");
  return {
    name: "kashier",
    merchantId,
    apiKey,
    secretKey,
    mode,
    appUrl: appOrigin(env),
  } as const;
}

function appOrigin(env: NodeJS.ProcessEnv) {
  if (!env.APP_URL) throw new Error("APP_URL is required");
  const url = new URL(env.APP_URL);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (env.NODE_ENV === "production" && url.protocol !== "https:")
  )
    throw new Error("APP_URL must be HTTPS in production");
  return url.origin;
}

// Buyers transfer by hand to these accounts; an admin confirms each transfer.
// Values are tidied first (case, spaces, +20) so a hand-typed setting works.
export function manualConfig(env: NodeJS.ProcessEnv = process.env) {
  const instapay = tidyInstapay(env.MANUAL_INSTAPAY ?? "");
  const wallet = tidyPhone(env.MANUAL_WALLET ?? "");
  if (!instapay && !wallet)
    throw new Error("Manual payments need MANUAL_INSTAPAY or MANUAL_WALLET");
  if (
    instapay &&
    !/^([a-z0-9._-]+@instapay|01[0125]\d{8}|https:\/\/ipn\.eg\/\S+)$/.test(instapay)
  )
    throw new Error(
      "Invalid MANUAL_INSTAPAY: use name@instapay, 01xxxxxxxxx or an https://ipn.eg/ link",
    );
  if (wallet && !/^01[0125]\d{8}$/.test(wallet))
    throw new Error("Invalid MANUAL_WALLET: use 01xxxxxxxxx");
  return { name: "manual", instapay, wallet } as const;
}

function tidyPhone(value: string) {
  const text = value.trim();
  if (!text) return "";
  const digits = text.replace(/[\s-]/g, "");
  const m = digits.match(/^(?:\+?20|0020)?0?(1[0125]\d{8})$/);
  return m ? "0" + m[1] : digits;
}

function tidyInstapay(value: string) {
  const text = value.trim();
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text.replace(/^http:/i, "https:");
  if (text.includes("@")) return text.replace(/\s+/g, "").toLowerCase();
  return tidyPhone(text);
}
