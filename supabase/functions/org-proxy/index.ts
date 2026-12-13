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
  const cost = Number(row.cost ?? row.cost_price ?? row.unit_cost ?? 0);
  const stockRaw =
    row.stock ??
    row.quantity ??
    row.qty ??
    row.stock_quantity ??
    row.stock_qty ??
    row.inventory_count ??
    row.available_stock ??
    row.count;
  const stock =
    stockRaw !== undefined && stockRaw !== null ? Number(stockRaw) : 0;

  return {
    ...row,
    id: row.id ?? `${cfg.slug}-${rawId}`,
    name,
    sku,
    price: Number.isFinite(price) ? price : 0,
    cost: Number.isFinite(cost) ? cost : 0,
    stock: Number.isFinite(stock) ? stock : 0,
    category: String(
      row.category ?? row.product_type ?? row.type ?? row.brand ?? "General"
    ),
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
    const profRes = await fetchTableSmart(orgUrl, orgKey, "profiles", controller.signal);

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
        distinctOrderEmails: distinctEmails.size,
        emailSourceCounts,
        statusBreakdown,
        sampleRows: ordRows.slice(0, 2).map(sanitizeSampleRow),
      },
      customersTable: {
        ok: custRes.ok,
        status: custRes.status,
        count: custRes.data.length,
        sampleRow: custRes.data[0] ? sanitizeSampleRow(custRes.data[0]) : null,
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

async function fetchOrgResource(
  cfg: OrgProxyConfig,
  resource: "products" | "orders" | "customers"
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
        return {
          orgCode: cfg.orgCode,
          slug: cfg.slug,
          label: cfg.label,
          orgName: cfg.orgName,
          status: "online",
          complete: ordRes.complete,
          authoritativeCustomers: false,
          rows: ordRes.data.map((row) => {
            const buyer = extractBuyer(row);
            const total = resolveOrderTotal(row);
            return {
              ...row,
              order_number: String(
                row.order_number ?? row.id ?? `ORD-${Date.now()}`
              ),
              customer_name: buyer.name,
              customer_email: buyer.email,
              total,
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

    if (req.method === "POST" && action === "sync") {
      const admin = createClient(supabaseUrl, serviceRoleKey);
      let syncedProducts = 0;
      let syncedOrders = 0;
      let syncedCustomers = 0;

      const [prodResults, ordResults, custResults] = await Promise.all([
        Promise.all(ORG_CONFIGS.map((c) => fetchOrgResource(c, "products"))),
        Promise.all(ORG_CONFIGS.map((c) => fetchOrgResource(c, "orders"))),
        Promise.all(ORG_CONFIGS.map((c) => fetchOrgResource(c, "customers"))),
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

        const rows = res.rows.map((o) => {
          const buyer = extractBuyer(o);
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
            cost_total: Number(o.cost_total ?? 0),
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
        const custDir = custDirByOrg.get(res.orgCode);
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
          },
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
