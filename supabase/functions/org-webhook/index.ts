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
    (email ? email.split("@")[0] : "Customer");
  const phone = pick("phone", "customer_phone", "contact", "mobile", "phone_number");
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

    if (table === "orders") {
      const orderNumber = String(
        record.order_number ?? record.id ?? `ORD-${Date.now()}`
      );
      const buyer = extractBuyer(record);
      const customerName = buyer.name;
      const customerEmail = buyer.email;
      const total = resolveOrderTotal(record);
      const subtotal = resolveOrderSubtotal(record);
      const deliveryFee = resolveOrderDeliveryFee(record);
      const costTotal = Number(record.cost_total ?? 0);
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
          cost_total: Number.isFinite(costTotal) ? costTotal : 0,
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

      await admin.from("notifications").insert({
        title:
          eventType === "INSERT"
            ? `New Order ${orderNumber} (${orgName})`
            : `Order ${orderNumber} Updated (${status})`,
        message: `${customerName} · ₱${total.toLocaleString()} · Synced via webhook`,
        type: "order",
        read: false,
      });

      return new Response(
        JSON.stringify({ ok: true, synced: "orders", order_number: orderNumber }),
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
      const cost = Number(record.cost ?? 0);
      const stock = Number(record.stock ?? record.stock_quantity ?? 0);
      const category = String(record.category ?? record.category_slug ?? "General");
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

      if (stock <= 5) {
        await admin.from("notifications").insert({
          title: stock === 0 ? `Out of Stock: ${name}` : `Low Stock: ${name}`,
          message: `${orgName} reported ${stock} unit(s) remaining via webhook.`,
          type: "inventory",
          read: false,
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
