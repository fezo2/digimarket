import Link from "next/link";
import { i18n } from "@/lib/prefs";
import { requireSeller } from "@/lib/auth";
import { siteOrigins } from "@/lib/sites";
import { LATE_DELIVERY_MINUTES, MAX_KEYS, RETRY_MINUTES } from "@/lib/seller-api/rules";
import { Page, PageTitle, Panel } from "../../ui";

export async function generateMetadata() {
  return { title: (await i18n()).t("توثيق الـ API") };
}

// Developer docs for the seller API. Prose comes in both languages side by
// side (it's long, so it lives here rather than in the t() dictionary).
type Text = { ar: string; en: string };

function Code({ children }: { children: string }) {
  return (
    <pre dir="ltr" className="overflow-x-auto rounded-xl bg-slate-900 p-4 text-start text-xs leading-relaxed text-slate-100">
      <code>{children.trim()}</code>
    </pre>
  );
}

export default async function ApiDocsPage() {
  const { t, lang } = await i18n();
  await requireSeller("ANY");
  const tx = (s: Text) => (lang === "en" ? s.en : s.ar);
  // Every host serves /api; the seller portal's address reads best in docs.
  const origin = siteOrigins()?.seller ?? (process.env.APP_URL || "").replace(/\/$/, "");
  const base = `${origin}/api/v1`;

  const endpoints: { method: string; path: string; what: Text }[] = [
    { method: "GET", path: "/me", what: { ar: "بيانات متجرك", en: "Your store" } },
    { method: "GET", path: "/products?page=1&per_page=50", what: { ar: "كل منتجاتك", en: "All your products" } },
    { method: "GET", path: "/products/{id}", what: { ar: "منتج واحد", en: "One product" } },
    {
      method: "PATCH",
      path: "/products/{id}",
      what: {
        ar: "تغيير السعر، السعر قبل الخصم، تشغيل/إيقاف البيع، والتسليم من نظامك",
        en: "Change price, compare-at price, selling on/off and external delivery",
      },
    },
    { method: "GET", path: "/products/{id}/stock", what: { ar: "عدد الأكواد (متاح / محجوز / مباع)", en: "Code counts (available / reserved / sold)" } },
    { method: "POST", path: "/products/{id}/stock", what: { ar: "إضافة أكواد (المكرر بيتشال لوحده)", en: "Add codes (duplicates are skipped)" } },
    { method: "DELETE", path: "/products/{id}/stock", what: { ar: "حذف أكواد متاحة بنصها", en: "Remove available codes by their text" } },
    {
      method: "GET",
      path: "/orders?status=&since=&page=",
      what: {
        ar: "الطلبات المدفوعة، الأحدث الأول. status: paid, awaiting_delivery, awaiting_external, delivered, refunded",
        en: "Paid orders, newest first. status: paid, awaiting_delivery, awaiting_external, delivered, refunded",
      },
    },
    { method: "GET", path: "/orders/{number}", what: { ar: "طلب واحد بالأكواد اللي اتسلّمت", en: "One order, with the delivered codes" } },
    { method: "POST", path: "/orders/{number}/deliver", what: { ar: "تسليم أكواد طلب منتظر من نظامك", en: "Deliver the codes of an order waiting for your system" } },
    { method: "POST", path: "/webhook/test", what: { ar: "ابعت حدث ping تجريبي لرابطك", en: "Send a test ping to your webhook" } },
  ];

  return (
    <Page wide={false}>
      <PageTitle title={t("توثيق الـ API")}>
        <Link href="/seller/api" className="btn-outline">
          {t("المفاتيح والـ Webhook")}
        </Link>
      </PageTitle>

      <Panel className="space-y-3">
        <h2 className="text-lg font-bold">{tx({ ar: "البداية", en: "Getting started" })}</h2>
        <p>
          {tx({
            ar: `اعمل مفتاح من صفحة "الربط بالـ API" (لحد ${MAX_KEYS} مفاتيح)، وابعته في كل طلب في الهيدر Authorization. كل الطلبات والردود JSON.`,
            en: `Create a key on the "API" page (up to ${MAX_KEYS} keys) and send it with every request in the Authorization header. Requests and responses are JSON.`,
          })}
        </p>
        <Code>{`
curl ${base}/me \\
  -H "Authorization: Bearer dgy_your_key"
`}</Code>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li>
            {tx({
              ar: "كل المبالغ بالقرش (عدد صحيح): 15000 = 150 جنيه.",
              en: "All amounts are integer piasters: 15000 = EGP 150.",
            })}
          </li>
          <li>
            {tx({
              ar: "التواريخ ISO 8601 بتوقيت UTC.",
              en: "Dates are ISO 8601 in UTC.",
            })}
          </li>
          <li>
            {tx({
              ar: "المفتاح بيقف لو اتلغى، أو لو الحساب اتوقف أو التوثيق اتشال.",
              en: "A key stops working once revoked, or if the account is suspended or loses verification.",
            })}
          </li>
          <li>
            {tx({
              ar: "الطلب بيرجع خطأ بالشكل ده، مع كود HTTP مناسب (401، 404، 409، 422):",
              en: "Errors look like this, with a matching HTTP status (401, 404, 409, 422):",
            })}
          </li>
        </ul>
        <Code>{`{ "error": { "code": "invalid_price", "message": "price is in piasters: an integer from 100 (1 EGP) up" } }`}</Code>
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-lg font-bold">{tx({ ar: "العناوين", en: "Endpoints" })}</h2>
        <p className="text-sm text-slate-600">
          {tx({ ar: "العنوان الأساسي:", en: "Base URL:" })} <code dir="ltr">{base}</code>
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <tbody>
              {endpoints.map((e) => (
                <tr key={e.method + e.path} className="border-t align-top">
                  <td className="py-2 pe-3 font-mono text-xs font-bold" dir="ltr">{e.method}</td>
                  <td className="pe-3 font-mono text-xs" dir="ltr">{e.path}</td>
                  <td>{tx(e.what)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-lg font-bold">{tx({ ar: "المنتجات والأسعار", en: "Products and prices" })}</h2>
        <p>
          {tx({
            ar: "تغيير السعر من الـ API بيتطبّق على طول من غير مراجعة، عشان تقدر تزامن أسعارك تلقائي. لو السعر الجديد بقى أكبر من أو يساوي \"السعر قبل الخصم\"، الخصم بيتشال. العنوان والوصف والصور بيتعدّلوا من لوحة التاجر بس (وبيروحوا للمراجعة).",
            en: "A price change through the API applies at once, without review, so you can sync prices automatically. If the new price reaches the compare-at price, the strike-through is dropped. Title, description and images are edited in the seller panel only (and go to review).",
          })}
        </p>
        <Code>{`
curl -X PATCH ${base}/products/PRODUCT_ID \\
  -H "Authorization: Bearer dgy_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{ "price": 24900, "compare_at_price": 29900, "sales_enabled": true }'
`}</Code>
        <p>{tx({ ar: "إضافة أكواد (لحد 10000 في المرة):", en: "Adding codes (up to 10,000 per call):" })}</p>
        <Code>{`
curl -X POST ${base}/products/PRODUCT_ID/stock \\
  -H "Authorization: Bearer dgy_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{ "codes": ["AAAA-BBBB-CCCC", "user@mail.com:pass123"] }'

→ 201 { "added": 2, "duplicates": 0 }
`}</Code>
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-lg font-bold">{tx({ ar: "الـ Webhook", en: "Webhooks" })}</h2>
        <p>
          {tx({
            ar: "حط رابط https لسيرفرك في صفحة الربط. بنبعت POST بالأحداث دي:",
            en: "Save an https URL of your server on the API page. We POST these events:",
          })}
        </p>
        <ul className="list-disc space-y-1 ps-5 text-sm">
          <li>
            <code dir="ltr">order.paid</code>{" "}
            {tx({ ar: "طلب اتدفع لمنتج من منتجاتك.", en: "An order for one of your products was paid." })}
          </li>
          <li>
            <code dir="ltr">order.refunded</code>{" "}
            {tx({ ar: "الفلوس اترجعت للمشتري.", en: "The buyer was refunded." })}
          </li>
          <li>
            <code dir="ltr">ping</code> {tx({ ar: "حدث تجريبي من زرار الاختبار.", en: "A test from the test button." })}
          </li>
        </ul>
        <Code>{`
POST https://your-server.com/digiegy/webhook
X-Digiegy-Event: order.paid
X-Digiegy-Delivery: cmj1x...           (event id, same on retries)
X-Digiegy-Signature: t=1734451200,v1=5f2c...

{
  "id": "cmj1x...",
  "event": "order.paid",
  "created_at": "2026-12-17T16:20:00.000Z",
  "data": {
    "order": {
      "number": 1042,
      "status": "paid",
      "paid_at": "2026-12-17T16:19:58.000Z",
      "buyer": { "email": "buyer@mail.com", "country": "EG" },
      "product": { "id": "cmabc...", "title": "ChatGPT Plus - 1 month" },
      "quantity": 1,
      "options": [{ "name": "Account email", "value": "buyer@mail.com" }],
      "unit_price": 45000, "total": 45000,
      "commission": 4500, "seller_net": 40500, "currency": "EGP",
      "delivery": { "mode": "external", "status": "awaiting", "delivered_at": null }
    }
  }
}
`}</Code>
        <p>
          {tx({
            ar: `رد بأي كود 2xx خلال 10 ثواني. لو سيرفرك مردش أو رد بخطأ بنعيد المحاولة بعد ${RETRY_MINUTES.join("، ")} دقيقة، وبعدها الحدث بيتعلّم "فشل" وتقدر تبعته تاني من سجل الأحداث. الحدث ممكن يوصل أكتر من مرة، فاستخدم id عشان متكررش الشغل.`,
            en: `Answer with any 2xx within 10 seconds. Otherwise we retry after ${RETRY_MINUTES.join(", ")} minutes; then the event is marked failed and you can resend it from the event log. An event may arrive more than once, so use its id to skip repeats.`,
          })}
        </p>
        <h3 className="font-bold">{tx({ ar: "التأكد من التوقيع", en: "Verifying the signature" })}</h3>
        <p className="text-sm">
          {tx({
            ar: "v1 هو HMAC-SHA256 بمفتاح التوقيع (whsec_...) للنص: الوقت t ثم نقطة ثم جسم الطلب كما هو. ارفض الطلب لو التوقيع مختلف أو الوقت أقدم من 5 دقايق.",
            en: "v1 is the HMAC-SHA256, keyed with your signing secret (whsec_...), of: the time t, a dot, then the raw request body. Reject the request if the signature differs or t is over 5 minutes old.",
          })}
        </p>
        <Code>{`
// Node.js (Express): use the RAW body, before JSON parsing
const crypto = require("crypto");

function verify(rawBody, header, secret) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=")));
  const expected = crypto
    .createHmac("sha256", secret)
    .update(parts.t + "." + rawBody)
    .digest("hex");
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;
  return fresh && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(parts.v1 || ""));
}
`}</Code>
        <Code>{`
<?php // PHP
$raw = file_get_contents('php://input');
parse_str(str_replace(',', '&', $_SERVER['HTTP_X_DIGIEGY_SIGNATURE']), $sig);
$expected = hash_hmac('sha256', $sig['t'] . '.' . $raw, getenv('DIGIEGY_WEBHOOK_SECRET'));
if (!hash_equals($expected, $sig['v1'] ?? '') || abs(time() - (int)$sig['t']) > 300) {
  http_response_code(400); exit;
}
$event = json_decode($raw, true);
`}</Code>
      </Panel>

      <Panel className="space-y-3">
        <h2 className="text-lg font-bold">{tx({ ar: "التسليم التلقائي من نظامك", en: "Automatic delivery from your system" })}</h2>
        <p>
          {tx({
            ar: "لمنتجات الأكواد اللي مش عايز تخزّن أكوادها عندنا (بتشتريها لحظة البيع من مورد، أو بتعملها بنفسك): شغّل \"سلّمه من نظامي\" من صفحة الربط، أو ابعت external_delivery: true في PATCH. المنتج بيفضل متاح للبيع من غير مخزون، وأول ما المشتري يدفع بنبعتلك order.paid وdelivery.mode = \"external\". عندك طريقتين:",
            en: "For code products whose codes you don't keep here (bought from a supplier at sale time, or generated by you): turn on \"Deliver from my system\" on the API page, or send external_delivery: true in a PATCH. The product stays on sale without stock, and once the buyer pays we send you order.paid with delivery.mode = \"external\". Two ways to deliver:",
          })}
        </p>
        <ol className="list-decimal space-y-1 ps-5 text-sm">
          <li>
            {tx({
              ar: "رد على الـ Webhook نفسه بالأكواد (2xx خلال 10 ثواني)، وعددها لازم يساوي quantity:",
              en: "Answer the webhook itself with the codes (2xx within 10 seconds), exactly quantity of them:",
            })}
          </li>
        </ol>
        <Code>{`
HTTP/1.1 200 OK
Content-Type: application/json

{ "codes": ["XXXX-YYYY-ZZZZ"] }
`}</Code>
        <ol start={2} className="list-decimal space-y-1 ps-5 text-sm">
          <li>
            {tx({
              ar: "أو رد بـ 200 فاضي، وبعدين ابعت الأكواد لما تجهز:",
              en: "Or answer with an empty 200, then send the codes once they are ready:",
            })}
          </li>
        </ol>
        <Code>{`
curl -X POST ${base}/orders/1042/deliver \\
  -H "Authorization: Bearer dgy_your_key" \\
  -H "Content-Type: application/json" \\
  -d '{ "codes": ["XXXX-YYYY-ZZZZ"] }'
`}</Code>
        <p className="text-sm">
          {tx({
            ar: `المشتري بيشوف الأكواد في صفحة طلبه فورًا، وأرباحك بتتسجّل زي أي بيعة. لو الطلب فضل مستني أكتر من ${LATE_DELIVERY_MINUTES} دقيقة الإدارة بتتنبّه للمراجعة. الطلبات المنتظرة تقدر تجيبها بـ GET /orders?status=awaiting_external.`,
            en: `The buyer sees the codes on their order page at once and your earnings are recorded like any sale. An order still waiting after ${LATE_DELIVERY_MINUTES} minutes is flagged to the admin. List waiting orders with GET /orders?status=awaiting_external.`,
          })}
        </p>
      </Panel>
    </Page>
  );
}
