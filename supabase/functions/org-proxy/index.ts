import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

interface OrgProxyConfig {
  orgCode: "ORG-1" | "ORG-2" | "ORG-3";
  slug: string;
  orgKey: "org-1" | "org-2" | "org-3";
  orgName: string;
  label: string;
  urlEnv: string;
  keyEnv: string;
  siteUrlEnv: string;
}

const ORG_CONFIGS: OrgProxyConfig[] = [
  {
    orgCode: "ORG-1",
    slug: "org-1",
    orgKey: "org-1",
    orgName: "School Supplies",
    label: "ORG-1 (School Supplies)",
    urlEnv: "ORG_1_SUPABASE_URL",
    keyEnv: "ORG_1_SUPABASE_KEY",
    siteUrlEnv: "ORG_1_SITE_URL",
  },
  {
    orgCode: "ORG-2",
    slug: "org-2",
    orgKey: "org-2",
    orgName: "Appliance Marketplace",
    label: "ORG-2 (Appliance Marketplace)",
    urlEnv: "ORG_2_SUPABASE_URL",
    keyEnv: "ORG_2_SUPABASE_KEY",
    siteUrlEnv: "ORG_2_SITE_URL",
  },
  {
    orgCode: "ORG-3",
    slug: "org-3",
    orgKey: "org-3",
    orgName: "Uniforms & Fabrics",
    label: "ORG-3 (Uniforms & Fabrics)",
    urlEnv: "ORG_3_SUPABASE_URL",
    keyEnv: "ORG_3_SUPABASE_KEY",
    siteUrlEnv: "ORG_3_SITE_URL",
  },
];

const SEED_TEST_EMAILS = new Set([
  "maria@example.com",
  "juan@example.com",
  "jose@example.com",
  "org3-customer@example.com",
  "customer@example.com",
]);

function isSeedOrUnknownEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  if (!e) return true;
  if (e === "unknown@customer.local" || e === "unknown@client.local") return true;
  if (e.endsWith(".local")) return true;
  return SEED_TEST_EMAILS.has(e);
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

  // Fallback for plain-text address strings that happen to embed an email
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

function foldLookupName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

interface BuyerDirectoryLookup {
  byPhone: Map<string, { email: string; name: string }>;
  byName: Map<string, { email: string; name: string }>;
}

function buildDirectoryLookup(rows: Record<string, unknown>[]): BuyerDirectoryLookup {
  const byPhone = new Map<string, { email: string; name: string }>();
  const byName = new Map<string, { email: string; name: string }>();
  for (const c of rows) {
    const em = String(c.email ?? "").trim().toLowerCase();
    if (!em || isSeedOrUnknownEmail(em)) continue;
    const nm = String(c.full_name ?? c.name ?? "").trim();
    const ph = String(c.phone ?? "").replace(/\D/g, "");
    if (ph.length >= 6) byPhone.set(ph, { email: em, name: nm || em });
    if (nm.length >= 3) byName.set(foldLookupName(nm), { email: em, name: nm });
  }
  return { byPhone, byName };
}

function resolveBuyerWithDirectory(
  row: Record<string, unknown>,
  lookup: BuyerDirectoryLookup
): { name: string; email: string; phone: string } {
  const buyer = extractBuyer(row);
  if (buyer.email || (lookup.byPhone.size === 0 && lookup.byName.size === 0)) {
    return buyer;
  }
  const digits = buyer.phone.replace(/\D/g, "");
  const match =
    (digits.length >= 6 ? lookup.byPhone.get(digits) : undefined) ??
    (buyer.name && buyer.name !== "Customer"
      ? lookup.byName.get(foldLookupName(buyer.name))
      : undefined);
  if (!match) return buyer;
  return {
    name: !buyer.name || buyer.name === "Customer" ? match.name : buyer.name,
    email: match.email,
    phone: buyer.phone,
  };
}

function normalizeIsoDate(rawDate: unknown, createdAt: unknown): string {
  const candidates = [rawDate, createdAt];
  for (const cand of candidates) {
    if (typeof cand !== "string" || !cand.trim()) continue;
    const s = cand.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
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

function resolveProductWholesaleCost(
  rawCost: number,
  price: number,
  category: string,
  orgCode: string
): { cost: number; costSource: "store" | "category_estimate" } {
  if (Number.isFinite(rawCost) && rawCost > 0) {
    return { cost: Math.round(rawCost * 100) / 100, costSource: "store" };
  }
  const ratio = getWholesaleCostRatio(category, orgCode);
  return {
    cost: Math.round((Number.isFinite(price) ? price : 0) * ratio * 100) / 100,
    costSource: "category_estimate",
  };
}

function resolveOrderWholesaleCost(
  row: Record<string, unknown>,
  orgCode: string
): { costTotal: number; costSource: "store" | "category_estimate" } {
  const dbCost = Number(row.cost_total ?? 0);
  if (Number.isFinite(dbCost) && dbCost > 0) {
    return {
      costTotal: Math.round(dbCost * 100) / 100,
      costSource:
        row.cost_source === "category_estimate" ? "category_estimate" : "store",
    };
  }
  const subtotal = resolveOrderSubtotal(row);
  const linesRaw = Array.isArray(row.lines)
    ? row.lines
    : Array.isArray(row.items)
      ? row.items
      : null;
  if (linesRaw && linesRaw.length > 0) {
    let lineRev = 0;
    let lineCost = 0;
    for (const item of linesRaw) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const qty = Math.max(1, Number(rec.qty ?? rec.quantity ?? 1) || 1);
      const unitPrice = Number(rec.price ?? rec.unit_price ?? 0);
      const itemRev =
        rec.subtotal !== undefined
          ? Number(rec.subtotal)
          : rec.total !== undefined
            ? Number(rec.total)
            : unitPrice * qty;
      if (!Number.isFinite(itemRev) || itemRev <= 0) continue;
      const cat = typeof rec.category === "string" ? rec.category : "";
      lineRev += itemRev;
      lineCost += itemRev * getWholesaleCostRatio(cat, orgCode);
    }
    if (lineRev > 0) {
      const remaining = Math.max(0, subtotal - lineRev);
      const totalEstimated =
        lineCost + remaining * getWholesaleCostRatio(null, orgCode);
      return {
        costTotal: Math.round(totalEstimated * 100) / 100,
        costSource: "category_estimate",
      };
    }
  }
  const ratio = getWholesaleCostRatio(null, orgCode);
  return {
    costTotal: Math.round(subtotal * ratio * 100) / 100,
    costSource: "category_estimate",
  };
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

function buildOrgReturns(
  cfg: OrgProxyConfig,
  returnRows: Record<string, unknown>[],
  orderRows: Record<string, unknown>[]
): Record<string, unknown>[] {
  const orderById = new Map<string, Record<string, unknown>>();
  for (const o of orderRows) {
    if (o.id !== undefined && o.id !== null) orderById.set(String(o.id), o);
    if (o.order_number !== undefined && o.order_number !== null) {
      orderById.set(String(o.order_number), o);
    }
  }

  const out: Record<string, unknown>[] = [];
  const coveredOrderKeys = new Set<string>();

  for (const r of returnRows) {
    const orderKey = String(r.order_number ?? r.order_id ?? "");
    const linkedOrder =
      orderById.get(String(r.order_id ?? "")) ?? orderById.get(orderKey);
    if (orderKey) coveredOrderKeys.add(orderKey);
    if (linkedOrder?.id) coveredOrderKeys.add(String(linkedOrder.id));
    if (linkedOrder?.order_number)
      coveredOrderKeys.add(String(linkedOrder.order_number));

    const buyer = linkedOrder ? extractBuyer(linkedOrder) : null;
    const customerName =
      (typeof r.customer_name === "string" && r.customer_name.trim()) ||
      (typeof r.full_name === "string" && r.full_name.trim()) ||
      buyer?.name ||
      `${cfg.orgName} Customer`;
    const orderNumber = String(
      r.order_number ?? linkedOrder?.order_number ?? r.order_id ?? r.id ?? ""
    );
    const reqNumber = String(r.request_number ?? r.id ?? `RET-${orderNumber}`);
    const reasonText =
      [r.product_name, r.reason, r.description]
        .filter((x) => typeof x === "string" && x.trim())
        .join(" — ") || "Return / Refund request";
    const refundAmt = Number(
      r.refund_amount ??
        r.requested_amount ??
        (linkedOrder ? resolveOrderTotal(linkedOrder) : 0)
    );

    out.push({
      org_code: cfg.orgCode,
      request_number: reqNumber,
      order_number: orderNumber || reqNumber,
      customer_name: customerName,
      reason: reasonText,
      refund_amount: Number.isFinite(refundAmt) ? refundAmt : 0,
      status: normalizeReturnStatus(r.status),
      restocked: Boolean(r.stock_restored ?? r.restock_approved ?? r.restocked ?? false),
      created_at: r.created_at ? String(r.created_at) : new Date().toISOString(),
    });
  }

  // Extract inline `orders.refund` JSON objects OR orders whose status is Return/Refund
  for (const o of orderRows) {
    const orderNum = String(o.order_number ?? o.id ?? "");
    if (!orderNum || coveredOrderKeys.has(orderNum)) continue;

    const refundObj = parseJsonObject(o.refund);
    const hasInlineRefund = Boolean(refundObj && Object.keys(refundObj).length > 0);
    const statusStr = String(o.status ?? "").trim();
    const statusLower = statusStr.toLowerCase();
    const hasReturnOrderStatus =
      statusLower.includes("return") || statusLower.includes("refund");

    if (!hasInlineRefund && !hasReturnOrderStatus) continue;

    const buyer = extractBuyer(o);
    const customerLabel =
      buyer.name === "Customer" ? `${cfg.orgName} Buyer` : buyer.name;

    if (hasInlineRefund && refundObj) {
      const refundAmt = Number(
        refundObj.amount ?? refundObj.refund_amount ?? resolveOrderTotal(o)
      );
      const payStatus = String(o.payment_status ?? "").toLowerCase();
      const rawStatus =
        refundObj.status ?? (payStatus.includes("refund") ? "Refunded" : "Requested");
      const reasonText = String(
        refundObj.reason ?? refundObj.note ?? refundObj.message ?? "Order refund request"
      );

      out.push({
        org_code: cfg.orgCode,
        request_number: `REF-${orderNum}`,
        order_number: orderNum,
        customer_name: customerLabel,
        reason: reasonText,
        refund_amount: Number.isFinite(refundAmt) ? refundAmt : 0,
        status: normalizeReturnStatus(rawStatus),
        restocked: Boolean(refundObj.restocked ?? false),
        created_at: o.created_at ? String(o.created_at) : new Date().toISOString(),
      });
    } else {
      out.push({
        org_code: cfg.orgCode,
        request_number: `RET-${orderNum}`,
        order_number: orderNum,
        customer_name: customerLabel,
        reason: `Order marked ${statusStr} in store`,
        refund_amount: resolveOrderTotal(o),
        status:
          statusLower.includes("refunded") && !statusLower.includes("return/")
            ? "Refunded"
            : "Requested",
        restocked: false,
        created_at: o.created_at ? String(o.created_at) : new Date().toISOString(),
      });
    }
    coveredOrderKeys.add(orderNum);
  }

  return out;
}

function resolveImageUrl(
  raw: string,
  orgUrl: string,
  siteUrl?: string
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:"))
    return trimmed;
  const cleanOrgUrl = orgUrl.replace(/\/$/, "");
  if (trimmed.startsWith("/storage/v1/")) return `${cleanOrgUrl}${trimmed}`;
  if (trimmed.startsWith("storage/v1/")) return `${cleanOrgUrl}/${trimmed}`;
  if (trimmed.startsWith("/")) {
    if (siteUrl) return `${siteUrl.replace(/\/$/, "")}${trimmed}`;
    return trimmed;
  }
  if (
    trimmed.includes("/") &&
    /\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(trimmed)
  ) {
    return `${cleanOrgUrl}/storage/v1/object/public/${trimmed}`;
  }
  return trimmed;
}

function extractImageUrl(
  row: Record<string, unknown>,
  orgUrl: string,
  siteUrl?: string
): string | null {
  const keys = [
    "image_url",
    "image",
    "imageUrl",
    "photo_url",
    "photo",
    "cover_image",
    "thumbnail",
    "thumbnail_url",
    "img_url",
    "img",
    "picture",
    "media_url",
  ];
  for (const key of keys) {
    const val = row[key];
    if (typeof val === "string" && val.trim()) {
      return resolveImageUrl(val, orgUrl, siteUrl);
    }
  }
  if (Array.isArray(row.images) && typeof row.images[0] === "string") {
    return resolveImageUrl(row.images[0], orgUrl, siteUrl);
  }
  return null;
}

function normalizeGenericProduct(
  row: Record<string, unknown>,
  cfg: OrgProxyConfig,
  tableName: string,
  orgUrl: string,
  siteUrl?: string
): Record<string, unknown> {
  const rawId = String(row.id ?? row.product_id ?? row.item_id ?? "");
  const name = String(
    row.name ??
      row.title ??
      row.product_name ??
      row.item_name ??
      row.description ??
      `Item #${rawId}`
  );
  const skuRaw = row.sku ?? row.code ?? row.item_code ?? row.barcode;
  const sku =
    skuRaw && String(skuRaw).trim()
      ? String(skuRaw).trim()
      : `${cfg.orgCode}-${tableName.slice(0, 4).toUpperCase()}-${rawId}`;
  const price = Number(
    row.price ?? row.unit_price ?? row.selling_price ?? row.amount ?? 0
  );
  const stock = Number(
    row.stock ??
      row.stock_quantity ??
      row.stock_qty ??
      row.quantity ??
      row.qty ??
      row.available_stock ??
      0
  );
  const category = String(
    row.category ?? row.product_type ?? row.type ?? row.brand ?? "General"
  );
  const resolvedCost = resolveProductWholesaleCost(
    Number(row.cost ?? row.cost_price ?? row.unit_cost ?? 0),
    price,
    category,
    cfg.orgCode
  );

  return {
    ...row,
    id: row.id ?? `${cfg.slug}-${rawId}`,
    name,
    sku,
    price: Number.isFinite(price) ? price : 0,
    cost: resolvedCost.cost,
    cost_source: resolvedCost.costSource,
    stock: Number.isFinite(stock) ? stock : 0,
    category,
    organization: cfg.orgName,
    org_code: cfg.orgCode,
    image_url: extractImageUrl(row, orgUrl, siteUrl),
    org_slug: cfg.slug,
    source: "federated",
    created_at: row.created_at ?? row.updated_at ?? null,
  };
}

function normalizePropertyAsProduct(
  row: Record<string, unknown>,
  cfg: OrgProxyConfig,
  orgUrl: string,
  siteUrl?: string
): Record<string, unknown> {
  const statusStr = String(row.status ?? "available").toLowerCase();
  const isSold =
    statusStr.includes("sold") ||
    statusStr.includes("rented") ||
    statusStr.includes("unavailable") ||
    statusStr.includes("closed");
  const rawId = String(row.id ?? "");
  return {
    id: `prop-${rawId}`,
    name: String(row.title ?? row.name ?? row.address ?? `Item #${rawId}`),
    sku: `ORG3-${rawId}`,
    price: Number(row.price ?? row.amount ?? 0),
    cost: Number(row.cost ?? 0),
    stock: isSold ? 0 : 1,
    category: String(
      row.property_type ??
        row.listing_type ??
        row.type ??
        row.category ??
        "Uniforms & Fabrics"
    ),
    organization: cfg.orgName,
    org_code: cfg.orgCode,
    image_url: extractImageUrl(row, orgUrl, siteUrl),
    org_slug: cfg.slug,
    source: "federated",
    created_at: row.created_at ?? null,
  };
}

function normalizeInquiryAsOrder(
  row: Record<string, unknown>,
  cfg: OrgProxyConfig
): Record<string, unknown> {
  const rawId = String(row.id ?? "");
  const linkedProp =
    row.properties && typeof row.properties === "object"
      ? (row.properties as Record<string, unknown>)
      : null;
  const dealTotal = Number(
    linkedProp?.price ?? row.price ?? row.budget ?? row.total ?? 0
  );
  const rawStatus = String(row.status ?? "Processing").toLowerCase();
  const mappedStatus =
    rawStatus.includes("close") ||
    rawStatus.includes("sold") ||
    rawStatus.includes("complete") ||
    rawStatus.includes("resolved")
      ? "Delivered"
      : rawStatus.includes("cancel") || rawStatus.includes("reject")
        ? "Cancelled"
        : "Processing";

  return {
    id: `inq-${rawId}`,
    order_number: `INQ-${rawId}`,
    customer_name: String(row.full_name ?? row.name ?? "Client"),
    customer_email: String(row.email ?? ""),
    phone: row.phone ? String(row.phone) : null,
    total: dealTotal,
    cost_total: 0,
    status: mappedStatus,
    organization: cfg.orgName,
    org_code: cfg.orgCode,
    date: normalizeIsoDate(row.created_at, row.created_at),
    notes: [row.inquiry_type, row.message].filter(Boolean).join(" — ") || null,
    org_slug: cfg.slug,
    source: "federated",
    created_at: row.created_at ?? null,
  };
}

async function fetchRest(
  orgUrl: string,
  orgKey: string,
  path: string,
  signal: AbortSignal
) {
  const base = `${orgUrl.replace(/\/$/, "")}/rest/v1/${path}`;
  const sep = path.includes("?") ? "&" : "?";
  const PAGE = 1000;
  const MAX_ROWS = 50000;
  const all: Record<string, unknown>[] = [];
  let complete = false;

  for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
    const res = await fetch(`${base}${sep}limit=${PAGE}&offset=${offset}`, {
      method: "GET",
      headers: {
        apikey: orgKey,
        Authorization: `Bearer ${orgKey}`,
        Accept: "application/json",
      },
      signal,
    });

    if (!res.ok) {
      if (offset === 0) {
        const text = await res.text().catch(() => "");
        return { ok: false, status: res.status, data: [], complete: false, text };
      }
      break;
    }

    const json = await res.json();
    const batch = Array.isArray(json) ? (json as Record<string, unknown>[]) : [];
    all.push(...batch);
    if (batch.length < PAGE) {
      complete = true;
      break;
    }
  }

  return { ok: true, status: 200, data: all, complete };
}

async function fetchTableSmart(
  orgUrl: string,
  orgKey: string,
  table: string,
  signal: AbortSignal,
  selectClause = "*"
) {
  const ordered = await fetchRest(
    orgUrl,
    orgKey,
    `${table}?select=${selectClause}&order=created_at.desc,id.desc`,
    signal
  );
  if (
    ordered.ok ||
    ordered.status === 404 ||
    ordered.status === 401 ||
    ordered.status === 403
  )
    return ordered;
  return await fetchRest(
    orgUrl,
    orgKey,
    `${table}?select=${selectClause}`,
    signal
  );
}

interface OpenApiAudit {
  tables: Record<string, { columns: Record<string, string> }>;
  tableNames: string[];
}

async function inspectOpenApiSpec(
  orgUrl: string,
  orgKey: string,
  signal: AbortSignal
): Promise<OpenApiAudit> {
  try {
    const endpoint = `${orgUrl.replace(/\/$/, "")}/rest/v1/`;
    const res = await fetch(endpoint, {
      method: "GET",
      headers: {
        apikey: orgKey,
        Authorization: `Bearer ${orgKey}`,
        Accept: "application/openapi+json",
      },
      signal,
    });
    if (!res.ok) return { tables: {}, tableNames: [] };
    const spec = (await res.json()) as {
      paths?: Record<string, unknown>;
      definitions?: Record<
        string,
        { properties?: Record<string, { type?: string; format?: string }> }
      >;
    };
    const tableNames =
      spec?.paths && typeof spec.paths === "object"
        ? Object.keys(spec.paths)
            .filter(
              (p) => p.startsWith("/") && !p.startsWith("/rpc/") && p !== "/"
            )
            .map((p) => p.slice(1))
        : [];
    const tables: Record<string, { columns: Record<string, string> }> = {};
    for (const t of tableNames) {
      const props = spec?.definitions?.[t]?.properties ?? {};
      const cols: Record<string, string> = {};
      for (const [colName, colDef] of Object.entries(props)) {
        cols[colName] = String(colDef?.format ?? colDef?.type ?? "unknown");
      }
      tables[t] = { columns: cols };
    }
    return { tables, tableNames };
  } catch {
    return { tables: {}, tableNames: [] };
  }
}

async function discoverPublicTables(
  orgUrl: string,
  orgKey: string,
  signal: AbortSignal
): Promise<string[]> {
  const audit = await inspectOpenApiSpec(orgUrl, orgKey, signal);
  return audit.tableNames;
}

const PRODUCT_TABLE_CANDIDATES = [
  "products",
  "properties",
  "inventory",
  "items",
  "menu_items",
  "catalog",
  "stock",
  "supplies",
  "goods",
  "books",
  "services",
  "listings",
  "product",
];

function sanitizeSampleRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const kl = k.toLowerCase();
    if (kl.includes("password") || kl.includes("secret") || kl.includes("token")) {
      continue;
    }
    if (
      kl.includes("email") ||
      kl.includes("phone") ||
      kl.includes("name") ||
      kl === "address" ||
      kl === "shipping_address"
    ) {
      if (v && typeof v === "object") {
        out[k] = { _keys: Object.keys(v as Record<string, unknown>) };
      } else {
        out[k] = v ? `<present:${typeof v}>` : null;
      }
    } else {
      out[k] = v;
    }
  }
  return out;
}

async function auditOrg(cfg: OrgProxyConfig) {
  const orgUrl = Deno.env.get(cfg.urlEnv)?.trim();
  const orgKey = Deno.env.get(cfg.keyEnv)?.trim();
  if (!orgUrl || !orgKey) {
    return { orgCode: cfg.orgCode, orgName: cfg.orgName, configured: false };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const specAudit = await inspectOpenApiSpec(orgUrl, orgKey, controller.signal);

    const tableRowCounts: Record<string, number | string> = {};
    for (const tbl of specAudit.tableNames) {
      const r = await fetchTableSmart(orgUrl, orgKey, tbl, controller.signal);
      tableRowCounts[tbl] = r.ok ? r.data.length : `HTTP ${r.status}`;
    }

    let authUsersTotal: number | string = "unavailable";
    const authUsersSampleRoles: Record<string, number> = {};
    try {
      const allUsers: Record<string, unknown>[] = [];
      for (let page = 1; page <= 20; page++) {
        const res = await fetch(
          `${orgUrl.replace(/\/$/, "")}/auth/v1/admin/users?per_page=1000&page=${page}`,
          {
            method: "GET",
            headers: {
              apikey: orgKey,
              Authorization: `Bearer ${orgKey}`,
              Accept: "application/json",
            },
            signal: controller.signal,
          }
        );
        if (!res.ok) {
          authUsersTotal = `HTTP ${res.status}`;
          break;
        }
        const json = (await res.json()) as { users?: Record<string, unknown>[] };
        const users = Array.isArray(json?.users) ? json.users : [];
        allUsers.push(...users);
        if (users.length < 1000) {
          authUsersTotal = allUsers.length;
          break;
        }
      }
      for (const u of allUsers) {
        const meta = (u.app_metadata as Record<string, unknown> | undefined) ?? {};
        const role = String(meta.role ?? u.role ?? "authenticated");
        authUsersSampleRoles[role] = (authUsersSampleRoles[role] ?? 0) + 1;
      }
    } catch {
      authUsersTotal = "error";
    }

    const prodRes = await fetchTableSmart(orgUrl, orgKey, "products", controller.signal);
    const prodRows = prodRes.ok ? prodRes.data : [];
    const prodSummary = {
      count: prodRows.length,
      distinctNames: new Set(prodRows.map((r) => String(r.name ?? "").trim().toLowerCase())).size,
      distinctSkus: new Set(prodRows.map((r) => String(r.sku ?? "").trim().toLowerCase()).filter(Boolean)).size,
      missingImageCount: prodRows.filter((r) => !extractImageUrl(r, orgUrl, Deno.env.get(cfg.siteUrlEnv)?.trim())).length,
      sampleRow: prodRows[0] ? sanitizeSampleRow(prodRows[0]) : null,
    };

    const ordRes = await fetchTableSmart(orgUrl, orgKey, "orders", controller.signal);
    const ordRows = ordRes.ok ? ordRes.data : [];
    const statusBreakdown: Record<
      string,
      {
        count: number;
        sumTotal: number;
        sumTotalAmount: number;
        sumSubtotal: number;
        sumAmount: number;
        sumDeliveryFee: number;
        sumShippingFee: number;
        sumDiscount: number;
      }
    > = {};

    let withEmail = 0;
    let withoutEmail = 0;
    let withUserId = 0;
    const distinctEmails = new Set<string>();
    const emailSourceCounts = { direct: 0, addressJson: 0, none: 0 };

    for (const o of ordRows) {
      const st = String(o.status ?? "null").trim().toLowerCase();
      if (!statusBreakdown[st]) {
        statusBreakdown[st] = {
          count: 0,
          sumTotal: 0,
          sumTotalAmount: 0,
          sumSubtotal: 0,
          sumAmount: 0,
          sumDeliveryFee: 0,
          sumShippingFee: 0,
          sumDiscount: 0,
        };
      }
      const b = statusBreakdown[st];
      b.count += 1;
      b.sumTotal += resolveOrderTotal(o);
      b.sumTotalAmount += Number(o.total_amount ?? 0) || 0;
      b.sumSubtotal += Number(o.subtotal ?? 0) || 0;
      b.sumAmount += Number(o.amount ?? 0) || 0;
      b.sumDeliveryFee += Number(o.delivery_fee ?? o.fee ?? 0) || 0;
      b.sumShippingFee += Number(o.shipping_fee ?? 0) || 0;
      b.sumDiscount += Number(o.discount ?? o.discount_amount ?? 0) || 0;

      if (o.user_id || o.customer_id) withUserId += 1;

      const directEmail = String(o.customer_email ?? o.email ?? "").trim().toLowerCase();
      const buyer = extractBuyer(o);
      if (buyer.email) {
        withEmail += 1;
        distinctEmails.add(buyer.email);
        if (directEmail) emailSourceCounts.direct += 1;
        else emailSourceCounts.addressJson += 1;
      } else {
        withoutEmail += 1;
        emailSourceCounts.none += 1;
      }
    }

    const custRes = await fetchTableSmart(orgUrl, orgKey, "customers", controller.signal);
    const custProfRes = await fetchTableSmart(orgUrl, orgKey, "customer_profiles", controller.signal);
    const profRes = await fetchTableSmart(orgUrl, orgKey, "profiles", controller.signal);
    const distinctOrderUserIds = new Set(
      ordRows.map((o) => String(o.user_id ?? o.customer_id ?? "").trim()).filter(Boolean)
    ).size;

    return {
      orgCode: cfg.orgCode,
      orgName: cfg.orgName,
      configured: true,
      tables: specAudit.tables,
      tableRowCounts,
      authUsersTotal,
      authUsersSampleRoles,
      products: prodSummary,
      orders: {
        count: ordRows.length,
        withEmail,
        withoutEmail,
        withUserId,
        distinctOrderUserIds,
        distinctOrderEmails: distinctEmails.size,
        emailSourceCounts,
        statusBreakdown,
        sampleRows: ordRows.slice(0, 3).map(sanitizeSampleRow),
      },
      customersTable: {
        ok: custRes.ok,
        status: custRes.status,
        count: custRes.data.length,
        sampleRow: custRes.data[0] ? sanitizeSampleRow(custRes.data[0]) : null,
      },
      customerProfilesTable: {
        ok: custProfRes.ok,
        status: custProfRes.status,
        count: custProfRes.data.length,
        sampleRow: custProfRes.data[0] ? sanitizeSampleRow(custProfRes.data[0]) : null,
      },
      profilesTable: {
        ok: profRes.ok,
        status: profRes.status,
        count: profRes.data.length,
        roleCounts: profRes.data.reduce((acc: Record<string, number>, p) => {
          const r = String(p.role ?? (p.is_admin ? "admin" : "customer")).toLowerCase();
          acc[r] = (acc[r] ?? 0) + 1;
          return acc;
        }, {}),
        sampleRow: profRes.data[0] ? sanitizeSampleRow(profRes.data[0]) : null,
      },
    };
  } catch (err) {
    return {
      orgCode: cfg.orgCode,
      orgName: cfg.orgName,
      configured: true,
      error: err instanceof Error ? err.message : "Audit failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function auditOrgStaff(cfg: OrgProxyConfig) {
  const orgUrl = Deno.env.get(cfg.urlEnv)?.trim();
  const orgKey = Deno.env.get(cfg.keyEnv)?.trim();
  if (!orgUrl || !orgKey) {
    return { orgCode: cfg.orgCode, orgName: cfg.orgName, configured: false };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const spec = await inspectOpenApiSpec(orgUrl, orgKey, controller.signal);
    const profRes = await fetchTableSmart(orgUrl, orgKey, "profiles", controller.signal);
    const staffTblCandidates = spec.tableNames.filter((t) =>
      /staff|admin|employee|member|user|account|role|seller|agent/i.test(t)
    );
    const extraTables: Record<string, unknown[]> = {};
    for (const t of staffTblCandidates) {
      if (t === "profiles") continue;
      const r = await fetchTableSmart(orgUrl, orgKey, t, controller.signal);
      if (r.ok) {
        extraTables[t] = r.data.slice(0, 30).map((row) => {
          const clean: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(row)) {
            if (/password|secret|token|hash/i.test(k)) continue;
            clean[k] = v;
          }
          return clean;
        });
      }
    }

    const profileRows = profRes.ok
      ? profRes.data.filter((p) => {
          const r = String(p.role ?? "").toLowerCase();
          return (
            profRes.data.length <= 20 ||
            r !== "customer" ||
            Boolean(p.is_admin) ||
            Boolean(p.is_super_admin)
          );
        })
      : [];
    const profileAdminIds = new Set(profileRows.map((p) => String(p.id ?? "")));

    const authAdmins: Record<string, unknown>[] = [];
    let authTotal = 0;
    const res = await fetch(
      `${orgUrl.replace(/\/$/, "")}/auth/v1/admin/users?per_page=1000&page=1`,
      {
        method: "GET",
        headers: {
          apikey: orgKey,
          Authorization: `Bearer ${orgKey}`,
          Accept: "application/json",
        },
        signal: controller.signal,
      }
    );
    if (res.ok) {
      const json = (await res.json()) as { users?: Record<string, unknown>[] };
      const users = Array.isArray(json?.users) ? json.users : [];
      authTotal = users.length;
      for (const u of users) {
        const appMeta = (u.app_metadata as Record<string, unknown> | undefined) ?? {};
        const userMeta = (u.user_metadata as Record<string, unknown> | undefined) ?? {};
        const role = String(
          userMeta.role ?? appMeta.role ?? (userMeta.is_admin ? "admin" : "") ?? ""
        ).toLowerCase();
        if (
          authTotal <= 20 ||
          profileAdminIds.has(String(u.id ?? "")) ||
          role.includes("admin") ||
          role.includes("staff") ||
          role.includes("super") ||
          userMeta.is_admin === true ||
          appMeta.is_admin === true ||
          String(u.email ?? "").includes("local") ||
          String(u.email ?? "").includes("admin") ||
          String(u.email ?? "").includes("janelle") ||
          String(u.email ?? "").includes("precious") ||
          String(u.email ?? "").includes("axel") ||
          String(u.email ?? "").includes("abigail")
        ) {
          authAdmins.push({
            id: u.id,
            email: u.email,
            user_metadata: userMeta,
            app_metadata: appMeta,
            last_sign_in_at: u.last_sign_in_at ?? null,
            created_at: u.created_at ?? null,
          });
        }
      }
    }

    return {
      orgCode: cfg.orgCode,
      orgName: cfg.orgName,
      configured: true,
      tableNames: spec.tableNames,
      profilesColumns: spec.tables?.profiles?.columns ?? null,
      profilesCount: profRes.ok ? profRes.data.length : `HTTP ${profRes.status}`,
      nonCustomerProfiles: profileRows,
      extraStaffTables: extraTables,
      authUsersTotal: authTotal,
      authAdminOrStaffUsers: authAdmins,
    };
  } catch (err) {
    return {
      orgCode: cfg.orgCode,
      orgName: cfg.orgName,
      configured: true,
      error: err instanceof Error ? err.message : "Failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function syncStaffAcrossOrgs(
  admin: ReturnType<typeof createClient>
) {
  const { data: centralStaff } = await admin
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });
  const profilesList = (centralStaff ?? []) as Record<string, unknown>[];
  const nowIso = new Date().toISOString();

  const summary: {
    orgCode: string;
    orgName: string;
    connectedCount: number;
    matchedEmails: string[];
    provisionedEmails: string[];
    error?: string;
  }[] = [];

  for (const cfg of ORG_CONFIGS) {
    const orgUrl = Deno.env.get(cfg.urlEnv)?.trim();
    const orgKey = Deno.env.get(cfg.keyEnv)?.trim();
    if (!orgUrl || !orgKey) {
      summary.push({
        orgCode: cfg.orgCode,
        orgName: cfg.orgName,
        connectedCount: 0,
        matchedEmails: [],
        provisionedEmails: [],
        error: "Unconfigured",
      });
      continue;
    }

    const cleanUrl = orgUrl.replace(/\/$/, "");
    const headers = {
      apikey: orgKey,
      Authorization: `Bearer ${orgKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    const matchedEmails: string[] = [];
    const provisionedEmails: string[] = [];

    try {
      const orgClient = createClient(cleanUrl, orgKey);
      const { data: authData, error: authErr } = await orgClient.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      if (authErr) throw authErr;
      const storeUsers = authData?.users ?? [];
      const storeByEmail = new Map(
        storeUsers
          .filter((u) => typeof u.email === "string" && u.email)
          .map((u) => [String(u.email).trim().toLowerCase(), u])
      );

      // 1. Discover any store admins in ORG-1 admin_users or ORG-3 profiles not yet in Central
      const discoveredStoreAdmins: {
        email: string;
        fullName: string;
        role: "org_admin" | "staff";
        storeUserId: string;
        lastSignInAt: string | null;
      }[] = [];

      if (cfg.orgCode === "ORG-1") {
        const admRes = await fetch(`${cleanUrl}/rest/v1/admin_users?select=*`, {
          headers,
        });
        if (admRes.ok) {
          const rows = (await admRes.json()) as Record<string, unknown>[];
          for (const r of rows) {
            const em = String(r.email ?? "").trim().toLowerCase();
            if (!em) continue;
            const authMatch = storeByEmail.get(em);
            if (authMatch) {
              const meta = (authMatch.user_metadata ?? {}) as Record<string, unknown>;
              discoveredStoreAdmins.push({
                email: em,
                fullName: String(meta.full_name ?? em.split("@")[0]),
                role: "org_admin",
                storeUserId: authMatch.id,
                lastSignInAt: authMatch.last_sign_in_at ?? null,
              });
            }
          }
        }
      } else if (cfg.orgCode === "ORG-3") {
        const pRes = await fetch(`${cleanUrl}/rest/v1/profiles?select=*`, {
          headers,
        });
        if (pRes.ok) {
          const rows = (await pRes.json()) as Record<string, unknown>[];
          for (const r of rows) {
            const roleStr = String(r.role ?? "").toLowerCase();
            if (roleStr !== "admin" && roleStr !== "org_admin" && roleStr !== "staff") {
              continue;
            }
            const em = String(r.email ?? "").trim().toLowerCase();
            if (!em) continue;
            const authMatch = storeByEmail.get(em);
            discoveredStoreAdmins.push({
              email: em,
              fullName: String(r.full_name ?? em.split("@")[0]),
              role: roleStr === "staff" ? "staff" : "org_admin",
              storeUserId: String(authMatch?.id ?? r.id ?? ""),
              lastSignInAt: authMatch?.last_sign_in_at ?? null,
            });
          }
        }
      }

      // Ensure discovered real store admins exist in Central auth + public.profiles
      const { data: orgRow } = await admin
        .from("organizations")
        .select("id")
        .eq("org_code", cfg.orgCode)
        .maybeSingle();
      const orgId = orgRow?.id ? String(orgRow.id) : null;

      for (const sa of discoveredStoreAdmins) {
        const existingCentral = profilesList.find(
          (p) => String(p.email ?? "").trim().toLowerCase() === sa.email
        );
        if (!existingCentral) {
          const { data: created } = await admin.auth.admin.createUser({
            email: sa.email,
            password: `StoreSync#${Date.now().toString(36)}!`,
            email_confirm: true,
            user_metadata: {
              full_name: sa.fullName,
              username: sa.email.split("@")[0],
              role: sa.role,
              org_code: cfg.orgCode,
              organization_id: orgId,
              is_super_admin: false,
              status: "Active",
            },
          });
          if (created?.user?.id) {
            const { data: insProf } = await admin
              .from("profiles")
              .upsert({
                id: created.user.id,
                email: sa.email,
                full_name: sa.fullName,
                username: sa.email.split("@")[0],
                role: sa.role,
                is_super_admin: false,
                org_code: cfg.orgCode,
                organization_id: orgId,
                status: "Active",
                store_user_id: sa.storeUserId,
                store_synced_at: nowIso,
                store_last_sign_in_at: sa.lastSignInAt,
              })
              .select("*")
              .maybeSingle();
            if (insProf) profilesList.push(insProf as Record<string, unknown>);
          }
        }
      }

      // 2. Push/Match all Central org staff assigned to cfg.orgCode into this org's Supabase
      const assignedStaff = profilesList.filter(
        (p) => !p.is_super_admin && String(p.org_code ?? "").toUpperCase() === cfg.orgCode
      );

      for (const emp of assignedStaff) {
        const em = String(emp.email ?? "").trim().toLowerCase();
        if (!em) continue;
        const empName = String(emp.full_name ?? emp.username ?? em);
        const empRole = String(emp.role ?? "org_admin").toLowerCase();
        const empStatus = String(emp.status ?? "Active");

        let storeUser = storeByEmail.get(em);
        if (!storeUser) {
          const { data: createdStoreUser, error: createStoreErr } =
            await orgClient.auth.admin.createUser({
              email: em,
              password: `SariOrg#${Date.now().toString(36)}!`,
              email_confirm: true,
              user_metadata: {
                full_name: empName,
                username: String(emp.username ?? em.split("@")[0]),
                role: empRole,
                org_code: cfg.orgCode,
                status: empStatus,
                synced_from_central: true,
              },
            });
          if (!createStoreErr && createdStoreUser?.user) {
            storeUser = createdStoreUser.user;
            storeByEmail.set(em, storeUser);
            provisionedEmails.push(em);
          }
        } else {
          matchedEmails.push(em);
        }

        if (storeUser) {
          // Ensure org role tables mirror Central assignment cleanly
          if (cfg.orgCode === "ORG-1" && empRole === "org_admin") {
            const checkAdm = await fetch(
              `${cleanUrl}/rest/v1/admin_users?email=eq.${encodeURIComponent(em)}&select=email`,
              { headers }
            );
            if (checkAdm.ok) {
              const existingRows = (await checkAdm.json()) as unknown[];
              if (existingRows.length === 0) {
                await fetch(`${cleanUrl}/rest/v1/admin_users`, {
                  method: "POST",
                  headers,
                  body: JSON.stringify({ email: em }),
                });
              }
            }
          } else if (cfg.orgCode === "ORG-3") {
            await fetch(`${cleanUrl}/rest/v1/profiles`, {
              method: "POST",
              headers: { ...headers, Prefer: "resolution=merge-duplicates" },
              body: JSON.stringify({
                id: storeUser.id,
                email: em,
                full_name: empName,
                role: empRole === "staff" ? "staff" : "admin",
              }),
            });
          }

          await admin
            .from("profiles")
            .update({
              store_user_id: storeUser.id,
              store_synced_at: nowIso,
              store_last_sign_in_at: storeUser.last_sign_in_at ?? null,
            })
            .eq("id", String(emp.id));
        }
      }

      summary.push({
        orgCode: cfg.orgCode,
        orgName: cfg.orgName,
        connectedCount: matchedEmails.length + provisionedEmails.length,
        matchedEmails,
        provisionedEmails,
      });
    } catch (err) {
      summary.push({
        orgCode: cfg.orgCode,
        orgName: cfg.orgName,
        connectedCount: 0,
        matchedEmails,
        provisionedEmails,
        error: err instanceof Error ? err.message : "Sync failed",
      });
    }
  }

  // Stamp Super Admin's global sync timestamp
  await admin
    .from("profiles")
    .update({ store_synced_at: nowIso })
    .eq("is_super_admin", true);

  return summary;
}

async function fetchOrgResource(
  cfg: OrgProxyConfig,
  resource: "products" | "orders" | "customers" | "returns"
) {
  const orgUrl = Deno.env.get(cfg.urlEnv)?.trim();
  const orgKey = Deno.env.get(cfg.keyEnv)?.trim();
  const siteUrl = Deno.env.get(cfg.siteUrlEnv)?.trim();

  if (!orgUrl || !orgKey)
    return {
      orgCode: cfg.orgCode,
      slug: cfg.slug,
      label: cfg.label,
      orgName: cfg.orgName,
      status: "unconfigured",
      complete: false,
      authoritativeCustomers: false,
      rows: [],
    };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    if (resource === "products") {
      const prodRes = await fetchTableSmart(
        orgUrl,
        orgKey,
        "products",
        controller.signal
      );
      if (prodRes.ok) {
        return {
          orgCode: cfg.orgCode,
          slug: cfg.slug,
          label: cfg.label,
          orgName: cfg.orgName,
          status: "online",
          complete: prodRes.complete,
          authoritativeCustomers: false,
          rows: prodRes.data.map((row) =>
            normalizeGenericProduct(row, cfg, "products", orgUrl, siteUrl)
          ),
        };
      }

      if (prodRes.status === 404) {
        const discovered = await discoverPublicTables(
          orgUrl,
          orgKey,
          controller.signal
        );
        const preferredOrder = PRODUCT_TABLE_CANDIDATES.filter((c) =>
          discovered.length > 0
            ? discovered.includes(c)
            : c === "properties" || c === "inventory" || c === "items"
        );
        const fuzzyMatches = discovered.filter(
          (t) =>
            !preferredOrder.includes(t) &&
            /(product|item|invent|stock|catalog|menu|propert|listing|book|paper|supply|good|merch)/i.test(
              t
            ) &&
            !/(order_item|cart_item)/i.test(t)
        );
        const toTry = [...preferredOrder, ...fuzzyMatches];

        for (const candidate of toTry) {
          const candRes = await fetchTableSmart(
            orgUrl,
            orgKey,
            candidate,
            controller.signal
          );
          if (candRes.ok) {
            const rows =
              candidate === "properties"
                ? candRes.data.map((row) =>
                    normalizePropertyAsProduct(row, cfg, orgUrl, siteUrl)
                  )
                : candRes.data.map((row) =>
                    normalizeGenericProduct(row, cfg, candidate, orgUrl, siteUrl)
                  );
            return {
              orgCode: cfg.orgCode,
              slug: cfg.slug,
              label: cfg.label,
              orgName: cfg.orgName,
              status: "online",
              complete: candRes.complete,
              authoritativeCustomers: false,
              rows,
            };
          }
        }
        return {
          orgCode: cfg.orgCode,
          slug: cfg.slug,
          label: cfg.label,
          orgName: cfg.orgName,
          status: "offline",
          complete: false,
          authoritativeCustomers: false,
          error: "No products table",
          rows: [],
        };
      }
      return {
        orgCode: cfg.orgCode,
        slug: cfg.slug,
        label: cfg.label,
        orgName: cfg.orgName,
        status: "offline",
        complete: false,
        authoritativeCustomers: false,
        error: `HTTP ${prodRes.status}`,
        rows: [],
      };
    }

    if (resource === "orders") {
      const ordRes = await fetchTableSmart(
        orgUrl,
        orgKey,
        "orders",
        controller.signal
      );
      if (ordRes.ok) {
        const needsLookup = ordRes.data.some((row) => !extractBuyer(row).email);
        let lookup: BuyerDirectoryLookup = {
          byPhone: new Map(),
          byName: new Map(),
        };
        if (needsLookup) {
          const cpRes = await fetchTableSmart(
            orgUrl,
            orgKey,
            "customer_profiles",
            controller.signal
          );
          if (cpRes.ok && cpRes.data.length > 0) {
            lookup = buildDirectoryLookup(cpRes.data);
          } else {
            const cRes = await fetchTableSmart(
              orgUrl,
              orgKey,
              "customers",
              controller.signal
            );
            if (cRes.ok && cRes.data.length > 0) {
              lookup = buildDirectoryLookup(cRes.data);
            }
          }
        }
        return {
          orgCode: cfg.orgCode,
          slug: cfg.slug,
          label: cfg.label,
          orgName: cfg.orgName,
          status: "online",
          complete: ordRes.complete,
          authoritativeCustomers: false,
          rows: ordRes.data.map((row) => {
            const buyer = resolveBuyerWithDirectory(row, lookup);
            const total = resolveOrderTotal(row);
            const resolvedCost = resolveOrderWholesaleCost(row, cfg.orgCode);
            return {
              ...row,
              order_number: String(
                row.order_number ?? row.id ?? `ORD-${Date.now()}`
              ),
              customer_name: buyer.name,
              customer_email: buyer.email,
              total,
              subtotal: resolveOrderSubtotal(row),
              delivery_fee: resolveOrderDeliveryFee(row),
              discount_amount: resolveOrderDiscount(row),
              payment_status: resolveOrderPaymentStatus(row),
              payment_method: resolveOrderPaymentMethod(row),
              notes: typeof row.notes === "string" && row.notes.trim() ? row.notes.trim() : null,
              cost_total: resolvedCost.costTotal,
              cost_source: resolvedCost.costSource,
              date: normalizeIsoDate(row.date, row.created_at),
              organization: cfg.orgName,
              org_code: cfg.orgCode,
              org_slug: cfg.slug,
              source: "federated",
            };
          }),
        };
      }

      if (ordRes.status === 404) {
        let inqRes = await fetchTableSmart(
          orgUrl,
          orgKey,
          "inquiries",
          controller.signal,
          "*,properties(*)"
        );
        if (!inqRes.ok)
          inqRes = await fetchTableSmart(
            orgUrl,
            orgKey,
            "inquiries",
            controller.signal
          );
        if (inqRes.ok) {
          return {
            orgCode: cfg.orgCode,
            slug: cfg.slug,
            label: cfg.label,
            orgName: cfg.orgName,
            status: "online",
            complete: inqRes.complete,
            authoritativeCustomers: false,
            rows: inqRes.data.map((row) => normalizeInquiryAsOrder(row, cfg)),
          };
        }
        return {
          orgCode: cfg.orgCode,
          slug: cfg.slug,
          label: cfg.label,
          orgName: cfg.orgName,
          status: "offline",
          complete: false,
          authoritativeCustomers: false,
          error: `HTTP ${inqRes.status}`,
          rows: [],
        };
      }
      return {
        orgCode: cfg.orgCode,
        slug: cfg.slug,
        label: cfg.label,
        orgName: cfg.orgName,
        status: "offline",
        complete: false,
        authoritativeCustomers: false,
        error: `HTTP ${ordRes.status}`,
        rows: [],
      };
    }

    // Resource === "customers":
    // Prefer dedicated customers table, then customer_profiles, then registered profiles with email+role.
    if (resource === "returns") {
      for (const candidateTable of [
        "return_requests",
        "returns",
        "refund_requests",
        "refunds",
      ]) {
        const retRes = await fetchTableSmart(
          orgUrl,
          orgKey,
          candidateTable,
          controller.signal
        );
        if (retRes.ok) {
          return {
            orgCode: cfg.orgCode,
            slug: cfg.slug,
            label: cfg.label,
            orgName: cfg.orgName,
            status: "online",
            complete: retRes.complete,
            authoritativeCustomers: false,
            rows: retRes.data,
          };
        }
        if (retRes.status !== 404) {
          return {
            orgCode: cfg.orgCode,
            slug: cfg.slug,
            label: cfg.label,
            orgName: cfg.orgName,
            status: "offline",
            complete: false,
            authoritativeCustomers: false,
            error: `HTTP ${retRes.status}`,
            rows: [],
          };
        }
      }
      return {
        orgCode: cfg.orgCode,
        slug: cfg.slug,
        label: cfg.label,
        orgName: cfg.orgName,
        status: "online",
        complete: true,
        authoritativeCustomers: false,
        rows: [],
      };
    }

    const custRes = await fetchTableSmart(
      orgUrl,
      orgKey,
      "customers",
      controller.signal
    );
    if (custRes.ok) {
      return {
        orgCode: cfg.orgCode,
        slug: cfg.slug,
        label: cfg.label,
        orgName: cfg.orgName,
        status: "online",
        complete: custRes.complete,
        authoritativeCustomers: true,
        rows: custRes.data.filter(
          (c) =>
            typeof c.email === "string" &&
            !isSeedOrUnknownEmail(c.email)
        ),
      };
    }

    const custProfRes = await fetchTableSmart(
      orgUrl,
      orgKey,
      "customer_profiles",
      controller.signal
    );
    if (custProfRes.ok) {
      return {
        orgCode: cfg.orgCode,
        slug: cfg.slug,
        label: cfg.label,
        orgName: cfg.orgName,
        status: "online",
        complete: custProfRes.complete,
        authoritativeCustomers: true,
        rows: custProfRes.data.filter(
          (c) =>
            typeof c.email === "string" &&
            !isSeedOrUnknownEmail(c.email)
        ),
      };
    }

    const profRes = await fetchTableSmart(
      orgUrl,
      orgKey,
      "profiles",
      controller.signal
    );
    if (profRes.ok) {
      // Only treat `profiles` as an authoritative customer directory if rows carry email + role
      const hasEmailCol = profRes.data.some(
        (p) => typeof p.email === "string" && p.email.trim() !== ""
      );
      if (hasEmailCol) {
        const customerProfiles = profRes.data.filter((p) => {
          const role = String(p.role ?? "customer").toLowerCase();
          const email = String(p.email ?? "").trim().toLowerCase();
          return (
            email !== "" &&
            !isSeedOrUnknownEmail(email) &&
            role !== "admin" &&
            role !== "superadmin" &&
            role !== "staff"
          );
        });
        return {
          orgCode: cfg.orgCode,
          slug: cfg.slug,
          label: cfg.label,
          orgName: cfg.orgName,
          status: "online",
          complete: profRes.complete,
          authoritativeCustomers: true,
          rows: customerProfiles,
        };
      }
    }

    return {
      orgCode: cfg.orgCode,
      slug: cfg.slug,
      label: cfg.label,
      orgName: cfg.orgName,
      status: "online",
      complete: true,
      authoritativeCustomers: false,
      rows: [],
    };
  } catch (err) {
    return {
      orgCode: cfg.orgCode,
      slug: cfg.slug,
      label: cfg.label,
      orgName: cfg.orgName,
      status: "offline",
      complete: false,
      authoritativeCustomers: false,
      error: err instanceof Error ? err.message : "Connection failed",
      rows: [],
    };
  } finally {
    clearTimeout(timeout);
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader)
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user)
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });

    const { data: profile } = await supabase
      .from("profiles")
      .select("is_super_admin")
      .eq("id", user.id)
      .maybeSingle();
    if (!profile?.is_super_admin)
      return new Response(
        JSON.stringify({ error: "Super Admin access required" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );

    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "";

    if (action === "audit") {
      const orgFilter = (url.searchParams.get("org") ?? "all").toLowerCase();
      const targets = ORG_CONFIGS.filter(
        (c) =>
          orgFilter === "all" ||
          c.slug === orgFilter ||
          c.orgKey === orgFilter ||
          c.orgCode.toLowerCase() === orgFilter ||
          (c.orgCode === "ORG-1" && orgFilter === "org-a") ||
          (c.orgCode === "ORG-2" && orgFilter === "org-b") ||
          (c.orgCode === "ORG-3" && orgFilter === "org-c")
      );
      const orgAudits = await Promise.all(targets.map(auditOrg));
      return new Response(
        JSON.stringify({
          ok: true,
          auditedAt: new Date().toISOString(),
          orgs: orgAudits,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (action === "audit_staff") {
      const staffAudits = await Promise.all(ORG_CONFIGS.map(auditOrgStaff));
      return new Response(
        JSON.stringify({ ok: true, orgs: staffAudits }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (req.method === "POST" && action === "sync_staff") {
      const admin = createClient(supabaseUrl, serviceRoleKey);
      const orgs = await syncStaffAcrossOrgs(admin);
      return new Response(
        JSON.stringify({ ok: true, syncedAt: new Date().toISOString(), orgs }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (req.method === "POST" && action === "sync") {
      const admin = createClient(supabaseUrl, serviceRoleKey);
      let syncedProducts = 0;
      let syncedOrders = 0;
      let syncedCustomers = 0;
      let syncedReturns = 0;

      const [prodResults, ordResults, custResults, retResults] = await Promise.all([
        Promise.all(ORG_CONFIGS.map((c) => fetchOrgResource(c, "products"))),
        Promise.all(ORG_CONFIGS.map((c) => fetchOrgResource(c, "orders"))),
        Promise.all(ORG_CONFIGS.map((c) => fetchOrgResource(c, "customers"))),
        Promise.all(ORG_CONFIGS.map((c) => fetchOrgResource(c, "returns"))),
      ]);

      // 1. Products (idempotent upsert by id or (org_code, sku) + orphan prune)
      for (const res of prodResults) {
        if (res.status !== "online" || res.rows.length === 0) continue;
        const uuidRows: Record<string, unknown>[] = [];
        const nonUuidRows: Record<string, unknown>[] = [];
        const liveSkus = new Set<string>();

        for (const p of res.rows) {
          const skuVal =
            p.sku && String(p.sku).trim()
              ? String(p.sku).trim()
              : `${res.orgCode}-${String(p.id ?? p.name ?? Date.now())}`;
          liveSkus.add(skuVal);
          const base = {
            name: String(p.name ?? "Unnamed Product"),
            sku: skuVal,
            price: Number(p.price ?? 0),
            cost: Number(p.cost ?? 0),
            cost_source:
              p.cost_source === "category_estimate" ? "category_estimate" : "store",
            stock: Number(p.stock ?? 0),
            category: p.category ? String(p.category) : "General",
            organization: String(p.organization ?? res.orgName),
            org_code: res.orgCode,
            image_url: p.image_url ? String(p.image_url) : null,
          };
          if (typeof p.id === "string" && UUID_REGEX.test(p.id))
            uuidRows.push({ id: p.id, ...base });
          else nonUuidRows.push(base);
        }

        if (uuidRows.length > 0) {
          const { error } = await admin.from("products").upsert(uuidRows);
          if (!error) syncedProducts += uuidRows.length;
        }

        for (const row of nonUuidRows) {
          const { data: existing } = await admin
            .from("products")
            .select("id")
            .eq("org_code", res.orgCode)
            .eq("sku", row.sku)
            .maybeSingle();
          if (existing?.id) {
            const { error } = await admin
              .from("products")
              .update(row)
              .eq("id", existing.id);
            if (!error) syncedProducts += 1;
          } else {
            const { error } = await admin.from("products").insert(row);
            if (!error) syncedProducts += 1;
          }
        }

        if (res.complete) {
          const { data: centralProds } = await admin
            .from("products")
            .select("id, sku")
            .eq("org_code", res.orgCode);
          const staleIds = (centralProds ?? [])
            .filter((cp) => !cp.sku || !liveSkus.has(String(cp.sku)))
            .map((cp) => cp.id);
          if (staleIds.length > 0) {
            await admin.from("products").delete().in("id", staleIds);
          }
        }
      }

      // 2. Orders (upserted in batches on order_number, preserving source total & date)
      const custDirByOrg = new Map(custResults.map((c) => [c.orgCode, c]));
      const ordersWithoutEmail: Record<string, number> = {};

      for (const res of ordResults) {
        if (res.status !== "online" || res.rows.length === 0) continue;
        let missingEmailCount = 0;

        const custDir = custDirByOrg.get(res.orgCode);
        const lookup = buildDirectoryLookup(custDir?.rows ?? []);

        const rows = res.rows.map((o) => {
          const buyer = resolveBuyerWithDirectory(o, lookup);
          const resolvedCost = resolveOrderWholesaleCost(o, res.orgCode);
          if (!buyer.email) missingEmailCount += 1;
          return {
            order_number: String(
              o.order_number ?? o.id ?? `ORD-${Date.now()}`
            ),
            customer_name: buyer.name,
            customer_email: buyer.email || "unknown@customer.local",
            total: resolveOrderTotal(o),
            subtotal: resolveOrderSubtotal(o),
            delivery_fee: resolveOrderDeliveryFee(o),
            discount_amount: resolveOrderDiscount(o),
            payment_status: resolveOrderPaymentStatus(o),
            payment_method: resolveOrderPaymentMethod(o),
            notes: typeof o.notes === "string" && o.notes.trim() ? o.notes.trim() : null,
            cost_total: resolvedCost.costTotal,
            cost_source: resolvedCost.costSource,
            status: String(o.status ?? "Processing"),
            organization: String(o.organization ?? res.orgName),
            org_code: res.orgCode,
            date: normalizeIsoDate(o.date, o.created_at),
            ...(o.created_at ? { created_at: String(o.created_at) } : {}),
          };
        });
        ordersWithoutEmail[res.orgCode] = missingEmailCount;

        for (let i = 0; i < rows.length; i += 500) {
          const batch = rows.slice(i, i + 500);
          const { error } = await admin
            .from("orders")
            .upsert(batch, { onConflict: "order_number" });
          if (!error) syncedOrders += batch.length;
        }

        // Only derive customers from orders for orgs that lack an authoritative customer/profile directory (e.g. ORG-1)
        if (!custDir?.authoritativeCustomers) {
          const orderCustMap = new Map<string, Record<string, unknown>>();
          for (const o of res.rows) {
            const buyer = extractBuyer(o);
            const email = buyer.email;
            if (email && !isSeedOrUnknownEmail(email)) {
              orderCustMap.set(email, {
                org_code: res.orgCode,
                full_name: buyer.name || email,
                email,
                phone: buyer.phone || (o.phone ? String(o.phone) : null),
                organization: String(o.organization ?? res.orgName),
              });
            }
          }
          if (orderCustMap.size > 0) {
            const { error: cErr } = await admin
              .from("customers")
              .upsert(Array.from(orderCustMap.values()), {
                onConflict: "org_code,email",
              });
            if (!cErr) syncedCustomers += orderCustMap.size;
          }
        }
      }

      // 3. Authoritative Registered Customers (e.g. ORG-3 profiles / ORG-2 customer_profiles)
      for (const res of custResults) {
        if (res.status !== "online" || !res.authoritativeCustomers) continue;
        const rows = res.rows
          .filter((c) => typeof c.email === "string" && !isSeedOrUnknownEmail(c.email))
          .map((c) => ({
            org_code: res.orgCode,
            full_name: String(c.full_name ?? c.name ?? c.email),
            email: String(c.email).trim().toLowerCase(),
            phone: c.phone ? String(c.phone) : null,
            address: c.address ? String(c.address) : null,
            organization: String(c.organization ?? res.orgName),
          }));
        if (rows.length > 0) {
          const { error } = await admin
            .from("customers")
            .upsert(rows, { onConflict: "org_code,email" });
          if (!error) syncedCustomers += rows.length;
        }
      }

      const ordRowsByOrg = new Map(ordResults.map((o) => [o.orgCode, o.rows]));
      const retRowsByOrg = new Map(retResults.map((r) => [r.orgCode, r]));

      for (const cfg of ORG_CONFIGS) {
        const retMeta = retRowsByOrg.get(cfg.orgCode);
        const ordRows = ordRowsByOrg.get(cfg.orgCode) ?? [];
        const returnRows = buildOrgReturns(
          cfg,
          retMeta?.status === "online" ? retMeta.rows : [],
          ordRows
        );
        if (returnRows.length > 0) {
          for (let i = 0; i < returnRows.length; i += 250) {
            const batch = returnRows.slice(i, i + 250);
            const { error } = await admin
              .from("returns")
              .upsert(batch, { onConflict: "org_code,request_number" });
            if (!error) syncedReturns += batch.length;
          }
        }
      }

      const staffSync = await syncStaffAcrossOrgs(admin);

      const orgHealth = prodResults.map(({ slug, label, status, error }) => ({
        slug,
        label,
        status,
        error,
      }));

      return new Response(
        JSON.stringify({
          ok: true,
          synced: {
            products: syncedProducts,
            orders: syncedOrders,
            customers: syncedCustomers,
            returns: syncedReturns,
          },
          staffSync,
          ordersWithoutEmail,
          orgHealth,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const resourceParam = url.searchParams.get("resource") ?? "products";
    const orgFilter = (url.searchParams.get("org") ?? "all").toLowerCase();

    if (resourceParam !== "products" && resourceParam !== "orders")
      return new Response(
        JSON.stringify({ error: "resource must be 'products' or 'orders'" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );

    const targets = ORG_CONFIGS.filter(
      (c) =>
        orgFilter === "all" ||
        c.slug === orgFilter ||
        c.orgKey === orgFilter ||
        c.orgCode.toLowerCase() === orgFilter ||
        (c.orgCode === "ORG-1" && orgFilter === "org-a") ||
        (c.orgCode === "ORG-2" && orgFilter === "org-b") ||
        (c.orgCode === "ORG-3" && orgFilter === "org-c")
    );
    const results = await Promise.all(
      targets.map((cfg) => fetchOrgResource(cfg, resourceParam))
    );
    const configured = results.filter((r) => r.status !== "unconfigured");
    const orgHealth = results.map(({ slug, label, status, error }) => ({
      slug,
      label,
      status,
      error,
    }));

    if (configured.length === 0)
      return new Response(
        JSON.stringify({
          source: "central",
          data: [],
          orgHealth,
          configuredCount: 0,
        }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );

    const combinedRows = results.flatMap((r) => r.rows);

    return new Response(
      JSON.stringify({
        source: "proxy",
        data: combinedRows,
        orgHealth,
        configuredCount: configured.length,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Proxy error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
