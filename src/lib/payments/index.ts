import "server-only";
import { z } from "zod";
import { db } from "../db";
import { amountDue, OrderError } from "../orders";
import { checkoutMethods, kashierConfig, kashierMethods, paymentConfig, type PaymentMethod } from "./config";
import { kashierAmount, kashierApiHost } from "./kashier";

export interface PaymentProvider {
  name: PaymentMethod;
  createPayment(order: {
    id: string;
    number: number;
    total: number;
    buyer: { name: string; email: string; phone?: string | null };
  }): Promise<string>;
}

export function readPaymobIntent(value: string | null) {
  if (!value?.startsWith("intent:")) return null;
  try {
    return z
      .object({ orderId: z.string(), url: z.url() })
      .parse(JSON.parse(value.slice(7)));
  } catch {
    return null;
  }
}

// While a Kashier order awaits payment, paymentRef holds its hosted session.
export function readKashierSession(value: string | null) {
  if (!value?.startsWith("session:")) return null;
  try {
    return z
      .object({ id: z.string(), url: z.url() })
      .parse(JSON.parse(value.slice(8)));
  } catch {
    return null;
  }
}

// The main provider, or one of the other checkout methods the buyer picked
// (manual transfer next to Kashier). Anything not on offer is refused.
export function getPaymentProvider(method?: string, adminPreview = false): PaymentProvider {
  if (method && method !== paymentConfig().name) {
    if (!(checkoutMethods(process.env, adminPreview) as string[]).includes(method))
      throw new OrderError("وسيلة الدفع دي مش متاحة");
    if (method === "manual")
      return {
        name: "manual",
        async createPayment(order) {
          return `/pay/manual/${order.id}`;
        },
      };
    if (method === "kashier") return kashierProvider(kashierConfig());
  }
  const config = paymentConfig();
  if (config.name === "kashier") return kashierProvider(config);
  if (config.name === "manual")
    return {
      name: "manual",
      async createPayment(order) {
        return `/pay/manual/${order.id}`;
      },
    };
  if (config.name === "test")
    return {
      name: "test",
      async createPayment(order) {
        return `/pay/test/${order.id}`;
      },
    };
  return {
    name: "paymob",
    async createPayment(order) {
      const current = await db.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      const existing = readPaymobIntent(current.paymentRef);
      if (
        current.status !== "PENDING_PAYMENT" ||
        amountDue(current) !== order.total ||
        current.paymentProvider !== "paymob" ||
        current.expiresAt <= new Date()
      )
        throw new OrderError("الطلب مش متاح للدفع");
      if (existing) return existing.url;
      const claimed = await db.order.updateMany({
        where: {
          id: order.id,
          status: "PENDING_PAYMENT",
          paymentProvider: "paymob",
          paymentRef: null,
          total: current.total,
          walletAmount: current.walletAmount,
        },
        data: { paymentRef: "creating" },
      });
      if (!claimed.count)
        throw new OrderError("بنجهّز صفحة الدفع، جرّب تاني بعد لحظة");
      try {
        const [firstName, ...rest] = order.buyer.name.trim().split(/\s+/);
        const response = await fetch(
          "https://accept.paymob.com/v1/intention/",
          {
            method: "POST",
            headers: {
              Authorization: `Token ${config.secret}`,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(15000),
            body: JSON.stringify({
              amount: order.total,
              currency: "EGP",
              payment_methods: config.integrationIds,
              items: [
                {
                  name: `طلب #${order.number}`,
                  amount: order.total,
                  quantity: 1,
                },
              ],
              billing_data: {
                first_name: firstName || "NA",
                last_name: rest.join(" ") || "NA",
                email: order.buyer.email || "NA",
                phone_number: order.buyer.phone || "NA",
                apartment: "NA",
                street: "NA",
                building: "NA",
                floor: "NA",
                city: "NA",
                country: "NA",
                state: "NA",
              },
              special_reference: order.id,
              notification_url: `${config.appUrl}/api/payments/paymob/webhook`,
              redirection_url: `${config.appUrl}/api/payments/paymob/return`,
            }),
          },
        );
        if (!response.ok) throw new Error("Payment intention request failed");
        const intent = z
          .object({
            client_secret: z.string().min(1),
            intention_order_id: z.number().int().positive(),
          })
          .parse(await response.json());
        const url = `https://accept.paymob.com/unifiedcheckout/?${new URLSearchParams({ publicKey: config.publicKey, clientSecret: intent.client_secret })}`;
        // Bind the HMAC-signed Paymob order.id to this local order. merchant_order_id is not signed.
        const bound = await db.order.updateMany({
          where: {
            id: order.id,
            status: "PENDING_PAYMENT",
            paymentRef: "creating",
          },
          data: {
            paymentRef:
              "intent:" +
              JSON.stringify({
                orderId: String(intent.intention_order_id),
                url,
              }),
          },
        });
        if (!bound.count)
          throw new OrderError("مدة الطلب انتهت، ابدأ طلب جديد");
        return url;
      } catch {
        await db.order.updateMany({
          where: {
            id: order.id,
            status: "PENDING_PAYMENT",
            paymentRef: "creating",
          },
          data: { paymentRef: null },
        });
        throw new OrderError("مش قادرين نفتح صفحة الدفع دلوقتي، جرّب تاني");
      }
    },
  };
}

function kashierProvider(
  config: ReturnType<typeof kashierConfig>,
): PaymentProvider {
  return {
    name: "kashier",
    async createPayment(order) {
      const current = await db.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      if (
        current.status !== "PENDING_PAYMENT" ||
        amountDue(current) !== order.total ||
        current.paymentProvider !== "kashier" ||
        current.expiresAt <= new Date()
      )
        throw new OrderError("الطلب مش متاح للدفع");
      // Kashier refuses a second session for the same order reference, so a
      // retry reuses the first one.
      const existing = readKashierSession(current.paymentRef);
      if (existing) return existing.url;
      const claimed = await db.order.updateMany({
        where: {
          id: order.id,
          status: "PENDING_PAYMENT",
          paymentProvider: "kashier",
          paymentRef: null,
          total: current.total,
          walletAmount: current.walletAmount,
        },
        data: { paymentRef: "creating" },
      });
      if (!claimed.count)
        throw new OrderError("بنجهّز صفحة الدفع، جرّب تاني بعد لحظة");
      try {
        const response = await fetch(
          `${kashierApiHost(config.mode)}/v3/payment/sessions`,
          {
            method: "POST",
            headers: {
              Authorization: config.secretKey,
              "api-key": config.apiKey,
              "Content-Type": "application/json",
            },
            signal: AbortSignal.timeout(15000),
            body: JSON.stringify({
              merchantId: config.merchantId,
              order: order.id,
              amount: kashierAmount(order.total),
              currency: "EGP",
              paymentType: "credit",
              type: "one-time",
              display: "ar",
              expireAt: current.expiresAt.toISOString(),
              maxFailureAttempts: 3,
              allowedMethods: kashierMethods().join(","),
              merchantRedirect: `${config.appUrl}/api/payments/kashier/return`,
              failureRedirect: true,
              serverWebhook: `${config.appUrl}/api/payments/kashier/webhook`,
              description: `طلب #${order.number}`,
              // Required by Kashier ("customer" is required); the reference
              // ties saved cards to one buyer.
              customer: {
                email: order.buyer.email,
                reference: current.buyerId,
              },
              manualCapture: false,
              brandColor: "#6d28d9",
            }),
          },
        );
        if (!response.ok) {
          console.error("Kashier session request failed", {
            status: response.status,
            body: (await response.text()).slice(0, 500),
          });
          throw new Error("Kashier session request failed");
        }
        const text = await response.text();
        const shape = z.object({ _id: z.string().min(1), sessionUrl: z.url() });
        let json: unknown = null;
        try {
          json = JSON.parse(text);
        } catch {}
        // The docs show the session at the top level; accept a { data } wrapper too.
        const parsed = shape.safeParse(json);
        const wrapped = shape.safeParse((json as { data?: unknown } | null)?.data);
        const session = parsed.success ? parsed.data : wrapped.success ? wrapped.data : null;
        const host = session ? new URL(session.sessionUrl) : null;
        if (!session || host?.protocol !== "https:" || !(host.hostname === "kashier.io" || host.hostname.endsWith(".kashier.io"))) {
          console.error("Unexpected Kashier session response", {
            body: text.slice(0, 500),
          });
          throw new Error("Unexpected Kashier session response");
        }
        const bound = await db.order.updateMany({
          where: {
            id: order.id,
            status: "PENDING_PAYMENT",
            paymentRef: "creating",
          },
          data: {
            paymentRef:
              "session:" +
              JSON.stringify({ id: session._id, url: session.sessionUrl }),
          },
        });
        if (!bound.count)
          throw new OrderError("مدة الطلب انتهت، ابدأ طلب جديد");
        return session.sessionUrl;
      } catch (error) {
        await db.order.updateMany({
          where: {
            id: order.id,
            status: "PENDING_PAYMENT",
            paymentRef: "creating",
          },
          data: { paymentRef: null },
        });
        if (error instanceof OrderError) throw error;
        console.error("Kashier payment page could not be opened", {
          error: error instanceof Error ? `${error.name}: ${error.message}` : "Unknown",
        });
        throw new OrderError("مش قادرين نفتح صفحة الدفع دلوقتي، جرّب تاني");
      }
    },
  };
}
