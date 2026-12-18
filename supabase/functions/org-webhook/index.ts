import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-webhook-secret, x-org-slug",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

function parseJsonObject(v: unknown): Record<string, unknown> | null {
  if (typeof v === "string") {
    try {
      const parsed = JSON.parse(v);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function extractBuyer(row: Record<string, unknown>): {
  name: string;
  email: string;
  phone: string;
} {
  const addr =
    parseJsonObject(row.address) ??
    parseJsonObject(row.shipping_address) ??
    parseJsonObject(row.customer) ??
    parseJsonObject(row.buyer) ??
    {};
  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const v = row[k] ?? addr[k];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    return "";
  };
  let email = pick(
    "customer_email",
    "email",
    "buyer_email",
    "user_email",
    "contact_email"
  ).toLowerCase();
  if (!email && typeof row.address === "string") {
    const match = row.address.match(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/
    );
    if (match) email = match[0].toLowerCase();
  }
  let parsedAddrName = "";
  let parsedAddrPhone = "";
  if (typeof row.address === "string") {
    const addrMatch = row.address
      .trim()
      .match(/^([^()\n\r·|]+?)\s*\(\s*([+\d][\d\s-]{5,})\s*\)(?:\s*[·•|\-:,]|$)/);
    if (addrMatch) {
      parsedAddrName = addrMatch[1].trim();
      parsedAddrPhone = addrMatch[2].replace(/\s+/g, "").trim();
    }
  }
  const first = pick("firstName", "first_name");
  const last = pick("lastName", "last_name");
  const name =
    pick(
      "customer_name",
      "buyer_name",
      "fullName",
      "full_name",
      "name",
      "recipient",
      "recipientName",
      "recipient_name",
      "receiver"
    ) ||
    [first, last].filter(Boolean).join(" ") ||
    parsedAddrName ||
    (email ? email.split("@")[0] : "Customer");
  const phone =
    pick("phone", "customer_phone", "contact", "mobile", "phone_number") ||
    parsedAddrPhone;
  return { name, email, phone };
}

function normalizeIsoDate(rawDate: unknown, createdAt: unknown): string {
  for (const cand of [rawDate, createdAt]) {
    if (typeof cand !== "string" || !cand.trim()) continue;
    const s = cand.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function resolveOrderTotal(row: Record<string, unknown>): number {
  const raw =
    row.total ?? row.total_amount ?? row.grand_total ?? row.subtotal ?? row.amount ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function resolveOrderDeliveryFee(row: Record<string, unknown>): number {
  const raw = row.delivery_fee ?? row.shipping_fee ?? row.fee ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function resolveOrderSubtotal(row: Record<string, unknown>): number {
  if (row.subtotal !== undefined && row.subtotal !== null) {
    const sub = Number(row.subtotal);
    if (Number.isFinite(sub)) return sub;
  }
  const total = resolveOrderTotal(row);
  const fee = resolveOrderDeliveryFee(row);
  return Math.max(0, Math.round((total - fee) * 100) / 100);
}

function resolveOrderDiscount(row: Record<string, unknown>): number {
  const raw =
    row.discount_amount ??
    row.discount ??
    row.voucher_discount ??
    row.promo_discount ??
    0;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : 0;
}

function resolveOrderPaymentStatus(row: Record<string, unknown>): string | null {
  for (const key of ["payment_status", "paymentStatus", "pay_status"]) {
    const val = row[key];
    if (typeof val === "string" && val.trim()) return val.trim().toLowerCase();
  }
  if (row.is_paid === true) return "paid";
  if (row.is_paid === false) return "unpaid";
  return null;
}

function normalizeAlignedPaymentMethod(raw: unknown): string | null {
  let text = "";
  if (typeof raw === "string") {
    text = raw.trim();
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const candidate = obj.method ?? obj.type ?? obj.label ?? obj.name;
    if (typeof candidate === "string") text = candidate.trim();
  }
  if (!text) return null;

  const s = text.toLowerCase();
  if (
    s === "cod" ||
    s === "cash" ||
    s === "cash_on_delivery" ||
    s.includes("cash on delivery") ||
    s.includes("(cod)")
  ) {
    return "COD";
  }
  if (s.includes("gcash") || s === "g-cash") {
    return "GCash";
  }
  if (s.includes("maya")) {
    return "Maya";
  }
  if (
    s.includes("card") ||
    s === "credit" ||
    s === "debit" ||
    s === "visa" ||
    s === "mastercard"
  ) {
    return "Credit / Debit Card";
  }
  if (s.includes("bank") || s === "bdo" || s === "bpi" || s === "unionbank") {
    return "Bank Transfer";
  }
  return text;
}

function resolveOrderPaymentMethod(row: Record<string, unknown>): string | null {
  for (const key of [
    "payment_method",
    "paymentMethod",
    "payment",
    "payment_type",
    "paymentType",
    "payment_channel",
    "method",
    "gateway",
  ]) {
    const normalized = normalizeAlignedPaymentMethod(row[key]);
    if (normalized) return normalized;
  }
  return null;
}

function getWholesaleCostRatio(
  category?: string | null,
  orgCode?: string | null
): number {
  const cat = (category ?? "").trim().toLowerCase();
  const code = (orgCode ?? "").trim().toUpperCase();
  if (cat.includes("television") || cat === "tv") return 0.78;
  if (cat.includes("air condition") || cat.includes("aircon")) return 0.76;
  if (cat.includes("refrigerator") || cat.includes("fridge")) return 0.75;
  if (cat.includes("washing")) return 0.74;
  if (cat.includes("kitchen")) return 0.68;
  if (cat.includes("fan")) return 0.65;
  if (cat.includes("paper")) return 0.62;
  if (cat.includes("bind")) return 0.6;
  if (cat.includes("notebook")) return 0.58;
  if (cat.includes("desk") || cat.includes("tool")) return 0.56;
  if (cat.includes("art") || cat.includes("craft")) return 0.55;
  if (cat.includes("folder")) return 0.54;
  if (cat.includes("writ") || cat.includes("pen")) return 0.52;
  if (cat.includes("note") || cat.includes("tab")) return 0.5;
  if (code === "ORG-2") return 0.74;
  if (code === "ORG-1") return 0.57;
  return 0.6;
}

function normalizeReturnStatus(
  raw: unknown
): "Requested" | "Approved" | "Refunded" | "Rejected" {
  const s = String(raw ?? "").trim().toLowerCase();
  if (
    s.includes("refund") ||
    s.includes("complet") ||
    s.includes("resolv") ||
    s.includes("closed") ||
    s === "done"
  ) {
    return "Refunded";
  }
  if (
    s.includes("reject") ||
    s.includes("declin") ||
    s.includes("cancel") ||
    s.includes("denied")
  ) {
    return "Rejected";
  }
  if (s.includes("approv") || s.includes("accept")) {
    return "Approved";
  }
  return "Requested";
}

const ORG_NAME_MAP: Record<string, string> = {
  "org-a": "School Supplies",
  "org-1": "School Supplies",
  "org-b": "Appliance Marketplace",
  "org-2": "Appliance Marketplace",
  "org-c": "Uniforms & Fabrics",
  "org-3": "Uniforms & Fabrics",
};

const ORG_CODE_MAP: Record<string, "ORG-1" | "ORG-2" | "ORG-3"> = {
  "org-a": "ORG-1",
  "org-1": "ORG-1",
  "org-b": "ORG-2",
  "org-2": "ORG-2",
  "org-c": "ORG-3",
  "org-3": "ORG-3",
};

const SEED_TEST_EMAILS = new Set([
  "maria@example.com",
  "juan@example.com",
  "jose@example.com",
  "org3-customer@example.com",
  "customer@example.com",
]);

function isSeedOrUnknownEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return (
    !e ||
    e === "unknown@customer.local" ||
    e === "unknown@client.local" ||
    e.endsWith(".local") ||
    SEED_TEST_EMAILS.has(e)
  );
}

const SETTINGS_CACHE_TTL_MS = 60_000;
let cachedSettings: {
  orderAlertsEnabled: boolean;
  lowStockAlertsEnabled: boolean;
  returnAlertsEnabled: boolean;
  lowStockThreshold: number;
  expiresAt: number;
} | null = null;
let pendingSettingsFetch: Promise<{
  orderAlertsEnabled: boolean;
  lowStockAlertsEnabled: boolean;
  returnAlertsEnabled: boolean;
  lowStockThreshold: number;
}> | null = null;

async function getAlertSettings(admin: ReturnType<typeof createClient>) {
  const now = Date.now();
  if (cachedSettings && now < cachedSettings.expiresAt) {
    return cachedSettings;
  }
  if (!pendingSettingsFetch) {
    pendingSettingsFetch = (async () => {
      try {
        const { data: settingsRow } = await admin
          .from("settings")
          .select("order_alerts, low_stock_alerts, return_alerts, low_stock_threshold")
          .eq("id", 1)
          .maybeSingle();
        const resolved = {
          orderAlertsEnabled: settingsRow?.order_alerts ?? true,
          lowStockAlertsEnabled: settingsRow?.low_stock_alerts ?? true,
          returnAlertsEnabled: settingsRow?.return_alerts ?? true,
          lowStockThreshold: Number(settingsRow?.low_stock_threshold ?? 5) || 5,
          expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
        };
        cachedSettings = resolved;
        return resolved;
      } catch {
        return {
          orderAlertsEnabled: true,
          lowStockAlertsEnabled: true,
          returnAlertsEnabled: true,
          lowStockThreshold: 5,
        };
      } finally {
        pendingSettingsFetch = null;
      }
    })();
  }
  return pendingSettingsFetch;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const expectedSecret = Deno.env.get("ORG_WEBHOOK_SECRET")?.trim();
    const providedSecret = req.headers.get("x-webhook-secret")?.trim() ?? "";

    if (!expectedSecret) {
      return new Response(
        JSON.stringify({
          error:
            "ORG_WEBHOOK_SECRET is not configured in Edge Function Secrets yet.",
        }),
        {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
      return new Response(JSON.stringify({ error: "Invalid webhook secret" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const payload = await req.json();
    const eventType = String(payload?.type ?? "INSERT").toUpperCase();
    const table = String(payload?.table ?? "").toLowerCase();
    const record = (payload?.record ?? {}) as Record<string, unknown>;
    const oldRecord = (payload?.old_record ?? {}) as Record<string, unknown>;

    const url = new URL(req.url);
    const orgSlug = (
      url.searchParams.get("org") ??
      req.headers.get("x-org-slug") ??
      String(payload?.org_slug ?? "")
    )
      .toLowerCase()
      .trim();

    const orgName = ORG_NAME_MAP[orgSlug] ?? "School Supplies";
    const orgCode = ORG_CODE_MAP[orgSlug] ?? "ORG-1";

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const admin = createClient(supabaseUrl, serviceKey);

    const {
      orderAlertsEnabled,
      lowStockAlertsEnabled,
      returnAlertsEnabled,
      lowStockThreshold,
    } = await getAlertSettings(admin);

    if (table === "orders") {
      const orderNumber = String(
        record.order_number ?? record.id ?? `ORD-${Date.now()}`
      );
      const buyer = extractBuyer(record);
      const customerName = buyer.name;
      let customerEmail = buyer.email;
      if (!customerEmail && (buyer.phone || (customerName && customerName !== "Customer"))) {
        const { data: orgCusts } = await admin
          .from("customers")
          .select("email, full_name, phone")
          .eq("org_code", orgCode);
        const foldName = (s: string) =>
          s
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim()
            .toLowerCase();
        const targetDigits = buyer.phone.replace(/\D/g, "");
        const matchedCust = (orgCusts ?? []).find((c) => {
          const ph = String(c.phone ?? "").replace(/\D/g, "");
          if (targetDigits.length >= 6 && ph === targetDigits) return true;
          const nm = foldName(String(c.full_name ?? ""));
          return customerName !== "Customer" && nm === foldName(customerName);
        });
        if (matchedCust?.email) {
          customerEmail = String(matchedCust.email).trim().toLowerCase();
        }
      }
      const total = resolveOrderTotal(record);
      const subtotal = resolveOrderSubtotal(record);
      const deliveryFee = resolveOrderDeliveryFee(record);
      const discountAmount = resolveOrderDiscount(record);
      const paymentStatus = resolveOrderPaymentStatus(record);
      const paymentMethod = resolveOrderPaymentMethod(record);
      const rawCostTotal = Number(record.cost_total ?? 0);
      const hasStoreCost = Number.isFinite(rawCostTotal) && rawCostTotal > 0;
      const costTotal = hasStoreCost
        ? Math.round(rawCostTotal * 100) / 100
        : Math.round(subtotal * getWholesaleCostRatio(null, orgCode) * 100) / 100;
      const costSource = hasStoreCost ? "store" : "category_estimate";
      const status = String(record.status ?? "Processing");
      const date = normalizeIsoDate(record.date, record.created_at);

      const { error: upsertErr } = await admin.from("orders").upsert(
        {
          order_number: orderNumber,
          customer_name: customerName,
          customer_email: customerEmail || "unknown@customer.local",
          total,
          subtotal,
          delivery_fee: deliveryFee,
          discount_amount: discountAmount,
          payment_status: paymentStatus,
          payment_method: paymentMethod,
          notes: typeof record.notes === "string" && record.notes.trim() ? record.notes.trim() : null,
          cost_total: costTotal,
          cost_source: costSource,
          status,
          organization: orgName,
          org_code: orgCode,
          date,
          ...(record.created_at ? { created_at: String(record.created_at) } : {}),
        },
        { onConflict: "order_number" }
      );
      if (upsertErr) throw upsertErr;

      // ORG-3 manages registered customers in `profiles` (`role = 'customer'`), not derived orders.
      if (orgCode !== "ORG-3" && !isSeedOrUnknownEmail(customerEmail)) {
        await admin.from("customers").upsert(
          {
            org_code: orgCode,
            full_name: customerName,
            email: customerEmail,
            phone: buyer.phone || null,
            organization: orgName,
          },
          { onConflict: "org_code,email" }
        );
      }

      const oldStatus = String(oldRecord.status ?? "").trim().toLowerCase();
      const newStatusLower = status.trim().toLowerCase();
      const shouldNotifyOrder =
        eventType === "INSERT" ||
        (eventType === "UPDATE" &&
          oldStatus !== newStatusLower &&
          (newStatusLower === "cancelled" ||
            newStatusLower === "canceled" ||
            newStatusLower === "refunded"));

      if (orderAlertsEnabled && shouldNotifyOrder) {
        await admin.from("notifications").insert({
          title:
            eventType === "INSERT"
              ? `New Order ${orderNumber} (${orgName})`
              : `Order ${orderNumber} ${status} (${orgName})`,
          message: `${customerName} · ₱${total.toLocaleString()} · ${status}`,
          type: "order",
          read: false,
          org_code: orgCode,
          organization: orgName,
        });
      }

      const inlineRefund = parseJsonObject(record.refund);
      const statusLower = status.trim().toLowerCase();
      const hasReturnOrderStatus =
        statusLower.includes("return") || statusLower.includes("refund");

      if (inlineRefund && Object.keys(inlineRefund).length > 0) {
        const payStatus = String(record.payment_status ?? "").toLowerCase();
        const refAmt = Number(
          inlineRefund.amount ?? inlineRefund.refund_amount ?? total
        );
        await admin.from("returns").upsert(
          {
            org_code: orgCode,
            request_number: `REF-${orderNumber}`,
            order_number: orderNumber,
            customer_name: customerName,
            reason: String(
              inlineRefund.reason ?? inlineRefund.note ?? "Order refund request"
            ),
            refund_amount: Number.isFinite(refAmt) ? refAmt : 0,
            status: normalizeReturnStatus(
              inlineRefund.status ?? (payStatus.includes("refund") ? "Refunded" : "Requested")
            ),
            restocked: Boolean(inlineRefund.restocked ?? false),
            created_at: record.created_at
              ? String(record.created_at)
              : new Date().toISOString(),
          },
          { onConflict: "org_code,request_number" }
        );
      } else if (hasReturnOrderStatus) {
        const { data: existingReturn } = await admin
          .from("returns")
          .select("id")
          .eq("org_code", orgCode)
          .eq("order_number", orderNumber)
          .maybeSingle();
        if (!existingReturn?.id) {
          const derivedReturnStatus =
            statusLower.includes("refunded") && !statusLower.includes("return/")
              ? "Refunded"
              : "Requested";
          await admin.from("returns").upsert(
            {
              org_code: orgCode,
              request_number: `RET-${orderNumber}`,
              order_number: orderNumber,
              customer_name: customerName || `${orgName} Customer`,
              reason: `Order marked ${status} in store`,
              refund_amount: total,
              status: derivedReturnStatus,
              restocked: false,
              created_at: record.created_at
                ? String(record.created_at)
                : new Date().toISOString(),
            },
            { onConflict: "org_code,request_number" }
          );
          if (returnAlertsEnabled && oldStatus !== newStatusLower) {
            await admin.from("notifications").insert({
              title: `Return ${orderNumber} (${orgName})`,
              message: `${customerName || orderNumber} · ${derivedReturnStatus} · ₱${total.toLocaleString()}`,
              type: "return",
              read: false,
              org_code: orgCode,
              organization: orgName,
            });
          }
        }
      }

      return new Response(
        JSON.stringify({ ok: true, synced: "orders", order_number: orderNumber }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (
      table === "return_requests" ||
      table === "returns" ||
      table === "refund_requests" ||
      table === "refunds"
    ) {
      const orderNumber = String(
        record.order_number ?? record.order_id ?? record.id ?? ""
      );
      const reqNumber = String(
        record.request_number ?? record.id ?? `RET-${orderNumber}`
      );
      let customerName = String(
        record.customer_name ?? record.full_name ?? ""
      ).trim();
      let refundAmt = Number(
        record.refund_amount ?? record.requested_amount ?? 0
      );

      if ((!customerName || refundAmt === 0) && orderNumber) {
        const { data: ordMatch } = await admin
          .from("orders")
          .select("customer_name, total")
          .eq("order_number", orderNumber)
          .maybeSingle();
        if (ordMatch) {
          if (!customerName && ordMatch.customer_name) {
            customerName = String(ordMatch.customer_name);
          }
          if (refundAmt === 0 && ordMatch.total) {
            refundAmt = Number(ordMatch.total);
          }
        }
      }

      const reasonText =
        [record.product_name, record.reason, record.description]
          .filter((x) => typeof x === "string" && x.trim())
          .join(" — ") || "Return / Refund request";
      const retStatus = normalizeReturnStatus(record.status);

      const { error } = await admin.from("returns").upsert(
        {
          org_code: orgCode,
          request_number: reqNumber,
          order_number: orderNumber || reqNumber,
          customer_name: customerName || `${orgName} Customer`,
          reason: reasonText,
          refund_amount: Number.isFinite(refundAmt) ? refundAmt : 0,
          status: retStatus,
          restocked: Boolean(
            record.stock_restored ?? record.restock_approved ?? record.restocked ?? false
          ),
          created_at: record.created_at
            ? String(record.created_at)
            : new Date().toISOString(),
        },
        { onConflict: "org_code,request_number" }
      );
      if (error) throw error;

      const oldRetStatus = oldRecord.status ? normalizeReturnStatus(oldRecord.status) : null;
      if (returnAlertsEnabled && (eventType === "INSERT" || oldRetStatus !== retStatus)) {
        await admin.from("notifications").insert({
          title: `Return ${reqNumber} (${orgName})`,
          message: `${customerName || orderNumber} · ${retStatus} · ₱${(Number.isFinite(refundAmt) ? refundAmt : 0).toLocaleString()}`,
          type: "return",
          read: false,
          org_code: orgCode,
          organization: orgName,
        });
      }

      return new Response(
        JSON.stringify({ ok: true, synced: "return_requests", request_number: reqNumber }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (table === "profiles" || table === "customers" || table === "customer_profiles") {
      const email = String(record.email ?? "").trim().toLowerCase();
      const role = String(record.role ?? "customer").toLowerCase();
      if (
        isSeedOrUnknownEmail(email) ||
        role === "admin" ||
        role === "superadmin" ||
        role === "staff"
      ) {
        return new Response(
          JSON.stringify({ ok: true, ignored: true, reason: "Non-customer profile" }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const { error } = await admin.from("customers").upsert(
        {
          org_code: orgCode,
          full_name: String(record.full_name ?? record.name ?? email),
          email,
          phone: record.phone ? String(record.phone) : null,
          address: record.address ? String(record.address) : null,
          organization: orgName,
        },
        { onConflict: "org_code,email" }
      );
      if (error) throw error;

      return new Response(
        JSON.stringify({ ok: true, synced: table, email }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (table === "products") {
      const rawId = String(record.id ?? "");
      const name = String(record.name ?? "Unnamed Product");
      const sku = record.sku
        ? String(record.sku).trim()
        : `${orgCode}-PROD-${rawId || Date.now()}`;
      const price = Number(record.price ?? 0);
      const rawCost = Number(record.cost ?? 0);
      const stock = Number(record.stock ?? record.stock_quantity ?? 0);
      const category = String(record.category ?? record.category_slug ?? "General");
      const hasStoreCost = Number.isFinite(rawCost) && rawCost > 0;
      const cost = hasStoreCost
        ? Math.round(rawCost * 100) / 100
        : Math.round(price * getWholesaleCostRatio(category, orgCode) * 100) / 100;
      const costSource = hasStoreCost ? "store" : "category_estimate";
      const imageUrl = record.image_url
        ? String(record.image_url)
        : record.image
          ? String(record.image)
          : null;

      const UUID_REGEX =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const row = {
        name,
        sku,
        price,
        cost,
        cost_source: costSource,
        stock,
        category,
        organization: orgName,
        org_code: orgCode,
        image_url: imageUrl,
      };

      if (UUID_REGEX.test(rawId)) {
        const { error } = await admin.from("products").upsert({ id: rawId, ...row });
        if (error) throw error;
      } else {
        const { data: existing } = await admin
          .from("products")
          .select("id")
          .eq("org_code", orgCode)
          .eq("sku", sku)
          .maybeSingle();
        if (existing?.id) {
          const { error } = await admin
            .from("products")
            .update(row)
            .eq("id", existing.id);
          if (error) throw error;
        } else {
          const { error } = await admin.from("products").insert(row);
          if (error) throw error;
        }
      }

      const rawOldStock = oldRecord.stock ?? oldRecord.stock_quantity;
      const oldStock = rawOldStock !== undefined ? Number(rawOldStock) : 999;
      if (
        lowStockAlertsEnabled &&
        stock <= lowStockThreshold &&
        (eventType === "INSERT" ||
          oldStock > lowStockThreshold ||
          (stock === 0 && oldStock !== 0))
      ) {
        await admin.from("notifications").insert({
          title: stock === 0 ? `Out of Stock: ${name}` : `Low Stock: ${name}`,
          message: `${orgName} · ${stock} unit(s) remaining in inventory.`,
          type: "inventory",
          read: false,
          org_code: orgCode,
          organization: orgName,
        });
      }

      return new Response(
        JSON.stringify({ ok: true, synced: "products", name }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        ignored: true,
        reason: `Unsupported table '${table}'.`,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Webhook sync failed",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
