import { supabase } from "@/lib/supabase";
import {
  buildOrderMilestones,
  getInitials,
  normalizeOrderStatus,
  normalizeOrgKey,
  ORG_META,
  orgCodeToKey,
  orgKeyToCode,
  resolveOrderCost,
  resolveProductCost,
  type AppNotification,
  type AppSettings,
  type AuditLog,
  type CostSource,
  type Customer,
  type CustomerTier,
  type DataSource,
  type LedgerPaymentMethod,
  type LedgerStatus,
  type LedgerTransaction,
  type LedgerTxnType,
  type Order,
  type Organization,
  type OrgCode,
  type OrgKey,
  type OrgLedgerSummary,
  type Product,
  type ProfileUser,
  type PromoCode,
  type PurchaseOrder,
  type ReturnRequest,
  type StaffRole,
  type StaffStatus,
  type Supplier,
} from "@/types/erp";

const PLACEHOLDER_IMAGE =
  "https://placehold.co/120x120/1c1c2e/a78bfa?text=Item";

function inferOrgKeyForOrg(
  org: {
    org_key?: string | null;
    org_code?: string | null;
    slug?: string | null;
    name?: string | null;
    fdw_schema?: string | null;
  },
  index: number
): OrgKey {
  if (org.org_key === "org-1" || org.org_key === "org-2" || org.org_key === "org-3") {
    return org.org_key;
  }
  if (org.org_code) {
    return orgCodeToKey(org.org_code);
  }
  const combined = `${org.slug ?? ""} ${org.name ?? ""} ${org.fdw_schema ?? ""}`.toLowerCase();
  if (
    combined.includes("appliance") ||
    combined.includes("org-b") ||
    combined.includes("org_2") ||
    combined.includes("org-2")
  ) {
    return "org-2";
  }
  if (
    combined.includes("uniform") ||
    combined.includes("fabric") ||
    combined.includes("org-c") ||
    combined.includes("org_3") ||
    combined.includes("org-3")
  ) {
    return "org-3";
  }
  if (
    combined.includes("school") ||
    combined.includes("org-a") ||
    combined.includes("org_1") ||
    combined.includes("org-1")
  ) {
    return "org-1";
  }
  const fallbackOrder: OrgKey[] = ["org-1", "org-2", "org-3"];
  return fallbackOrder[index % fallbackOrder.length];
}

function normalizeOrgCodeValue(raw: unknown, fallbackKey: OrgKey): OrgCode {
  const s = String(raw ?? "").toUpperCase().trim();
  if (s === "ORG-1" || s === "ORG-2" || s === "ORG-3") return s;
  return orgKeyToCode(fallbackKey);
}

function mapProductRow(
  row: Record<string, unknown>,
  fallbackSource: DataSource
): Product {
  const orgKey = normalizeOrgKey(
    (row.org_code as string | undefined) ||
      (row.organization as string | undefined) ||
      (row.org_slug as string | undefined)
  );
  const orgCode = normalizeOrgCodeValue(row.org_code, orgKey);
  const id = String(row.id ?? "");
  const price = Number(row.price ?? 0);
  const category = row.category ? String(row.category) : "General";
  const resolved = resolveProductCost({
    cost: Number(row.cost ?? 0),
    price,
    category,
    orgCode,
    costSource:
      row.cost_source === "category_estimate" || row.cost_source === "store"
        ? (row.cost_source as CostSource)
        : undefined,
  });
  return {
    id,
    name: String(row.name ?? "Unnamed Product"),
    sku: row.sku ? String(row.sku) : `SKU-${id.slice(0, 6).toUpperCase()}`,
    price,
    cost: resolved.cost,
    costSource: resolved.costSource,
    stock: Number(row.stock ?? 0),
    reorderLevel: Number(row.reorder_level ?? 10),
    warehouse: row.warehouse
      ? String(row.warehouse)
      : `${ORG_META[orgKey].shortLabel} Hub`,
    category,
    organization: row.organization
      ? String(row.organization)
      : ORG_META[orgKey].shortLabel,
    orgKey,
    orgCode,
    image: row.image_url ? String(row.image_url) : PLACEHOLDER_IMAGE,
    orgSlug: row.org_slug ? String(row.org_slug) : undefined,
    source:
      row.source === "federated" || row.source === "central"
        ? row.source
        : fallbackSource,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapOrderRow(
  row: Record<string, unknown>,
  fallbackSource: DataSource
): Order {
  const orgKey = normalizeOrgKey(
    (row.org_code as string | undefined) ||
      (row.organization as string | undefined) ||
      (row.org_slug as string | undefined)
  );
  const orgCode = normalizeOrgCodeValue(row.org_code, orgKey);
  const id = String(row.id ?? "");
  const orderNumber = String(row.order_number ?? id);
  const status = normalizeOrderStatus(row.status as string | undefined);
  const date = String(
    row.order_date ??
      row.date ??
      (row.created_at
        ? String(row.created_at).slice(0, 10)
        : new Date().toISOString().slice(0, 10))
  );

  const total = Number(row.total ?? row.total_amount ?? row.subtotal ?? 0);
  const subtotal =
    row.subtotal !== undefined && row.subtotal !== null
      ? Number(row.subtotal)
      : undefined;
  const resolvedCost = resolveOrderCost({
    costTotal: Number(row.cost_total ?? 0),
    total,
    subtotal,
    orgCode,
    costSource:
      row.cost_source === "category_estimate" || row.cost_source === "store"
        ? (row.cost_source as CostSource)
        : undefined,
  });

  return {
    id,
    orderNumber,
    customerName: String(row.customer_name ?? "Unknown Customer"),
    customerEmail: String(row.customer_email ?? ""),
    total,
    subtotal,
    deliveryFee:
      row.delivery_fee !== undefined && row.delivery_fee !== null
        ? Number(row.delivery_fee)
        : row.shipping_fee !== undefined && row.shipping_fee !== null
          ? Number(row.shipping_fee)
          : undefined,
    discountAmount:
      row.discount_amount !== undefined && row.discount_amount !== null
        ? Number(row.discount_amount)
        : row.discount !== undefined && row.discount !== null
          ? Number(row.discount)
          : undefined,
    paymentStatus:
      typeof row.payment_status === "string" && row.payment_status.trim()
        ? row.payment_status.trim()
        : typeof row.paymentStatus === "string" && row.paymentStatus.trim()
          ? row.paymentStatus.trim()
          : row.is_paid === true
            ? "paid"
            : row.is_paid === false
              ? "unpaid"
              : undefined,
    paymentMethod:
      typeof row.payment_method === "string" && row.payment_method.trim()
        ? row.payment_method.trim()
        : typeof row.paymentMethod === "string" && row.paymentMethod.trim()
          ? row.paymentMethod.trim()
          : undefined,
    costTotal: resolvedCost.cost,
    costSource: resolvedCost.costSource,
    status,
    organization: row.organization
      ? String(row.organization)
      : ORG_META[orgKey].shortLabel,
    orgKey,
    orgCode,
    date,
    orgSlug: row.org_slug ? String(row.org_slug) : undefined,
    source:
      row.source === "federated" || row.source === "central"
        ? row.source
        : fallbackSource,
    milestones: buildOrderMilestones(status, date),
    notes: row.notes ? String(row.notes) : undefined,
    trackingNumber: row.tracking_number ? String(row.tracking_number) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapProfileRow(
  row: Record<string, unknown>,
  fallbackEmail?: string
): ProfileUser {
  const email = String(row.email ?? fallbackEmail ?? "");
  const isSuperAdmin = Boolean(row.is_super_admin) || row.role === "superadmin";
  const rawRole = String(row.role ?? (isSuperAdmin ? "superadmin" : "org_admin")).toLowerCase();
  const role: StaffRole = isSuperAdmin
    ? "superadmin"
    : rawRole === "staff"
      ? "staff"
      : "org_admin";
  const rawFullName =
    typeof row.full_name === "string" ? row.full_name.trim() : "";
  const rawUsername =
    typeof row.username === "string" ? row.username.trim() : "";
  const username = rawUsername || email.split("@")[0] || "staff";
  const name: string =
    rawFullName ||
    username ||
    (isSuperAdmin ? "Super Admin" : "Organization Admin");
  const orgCodeRaw = row.org_code ? String(row.org_code).toUpperCase() : "";
  const orgCode: OrgCode | null = isSuperAdmin
    ? null
    : orgCodeRaw === "ORG-1" || orgCodeRaw === "ORG-2" || orgCodeRaw === "ORG-3"
      ? orgCodeRaw
      : "ORG-1";
  const orgKey = orgCode ? orgCodeToKey(orgCode) : undefined;
  const status: StaffStatus = row.status === "Suspended" ? "Suspended" : "Active";

  return {
    id: String(row.id),
    email,
    name,
    username,
    role,
    isSuperAdmin,
    orgKey,
    orgCode,
    organizationId: row.organization_id ? String(row.organization_id) : null,
    status,
    avatar: getInitials(name),
    twoFactorEnabled: Boolean(row.two_factor_enabled),
    storeUserId: row.store_user_id ? String(row.store_user_id) : null,
    storeSyncedAt: row.store_synced_at ? String(row.store_synced_at) : null,
    storeLastSignInAt: row.store_last_sign_in_at
      ? String(row.store_last_sign_in_at)
      : null,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapCustomerRow(r: Record<string, unknown>): Customer {
  const orgStr = r.organization ? String(r.organization) : undefined;
  const fallbackKey = orgStr ? normalizeOrgKey(orgStr) : "org-1";
  const tierRaw = String(r.tier_status ?? "Active");
  const tierStatus: CustomerTier =
    tierRaw === "VIP" || tierRaw === "Inactive" || tierRaw === "Flagged"
      ? tierRaw
      : "Active";

  return {
    id: String(r.id),
    customerCode: r.customer_code ? String(r.customer_code) : undefined,
    orgCode: normalizeOrgCodeValue(r.org_code, fallbackKey),
    name: String(r.full_name ?? "Unnamed Customer"),
    email: String(r.email ?? ""),
    phone: r.phone ? String(r.phone) : undefined,
    address: r.address ? String(r.address) : undefined,
    organization: orgStr,
    organizationId: r.organization_id ? String(r.organization_id) : null,
    tierStatus,
    accountBalance: Number(r.account_balance ?? 0),
    notes: r.notes ? String(r.notes) : undefined,
    totalSpent: 0,
    orderCount: 0,
    orgKeys: orgStr ? [fallbackKey] : [],
    createdAt: r.created_at ? String(r.created_at) : undefined,
  };
}

function mapLedgerTransactionRow(r: Record<string, unknown>): LedgerTransaction {
  const orgRaw = String(r.org_code ?? "ORG-1").toUpperCase();
  const orgCode: OrgCode =
    orgRaw === "ORG-2" || orgRaw === "ORG-3" ? orgRaw : "ORG-1";
  const typeRaw = String(r.type ?? "Sale");
  const type: LedgerTxnType =
    typeRaw === "Payment" ||
    typeRaw === "Refund" ||
    typeRaw === "Credit" ||
    typeRaw === "Adjustment" ||
    typeRaw === "Subscription"
      ? typeRaw
      : "Sale";
  const methodRaw = String(r.payment_method ?? "Other");
  const paymentMethod: LedgerPaymentMethod =
    methodRaw === "Cash" ||
    methodRaw === "Bank Transfer" ||
    methodRaw === "Credit Card" ||
    methodRaw === "E-Wallet"
      ? methodRaw
      : "Other";
  const statusRaw = String(r.status ?? "Completed");
  const status: LedgerStatus =
    statusRaw === "Pending" || statusRaw === "Failed" || statusRaw === "Disputed"
      ? statusRaw
      : "Completed";

  return {
    id: String(r.id),
    transactionCode: String(r.transaction_code ?? ""),
    occurredAt: String(r.occurred_at ?? r.created_at ?? new Date().toISOString()),
    organizationId: String(r.organization_id ?? ""),
    orgCode,
    customerId: String(r.customer_id ?? ""),
    customerCode: String(r.customer_code ?? ""),
    customerName: String(r.customer_name ?? ""),
    type,
    description: String(r.description ?? ""),
    amount: Number(r.amount ?? 0),
    currency: r.currency === "USD" ? "USD" : "PHP",
    paymentMethod,
    status,
    referenceNo: r.reference_no ? String(r.reference_no) : undefined,
    relatedTransactionId: r.related_transaction_id
      ? String(r.related_transaction_id)
      : undefined,
    notes: r.notes ? String(r.notes) : undefined,
    createdAt: r.created_at ? String(r.created_at) : undefined,
  };
}

// =============================================================================
// PROFILES & ORGANIZATIONS
// =============================================================================

export async function fetchUserProfile(
  userId: string,
  fallbackEmail?: string
): Promise<{ profile: ProfileUser | null; error?: string }> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) return { profile: null, error: error.message };
  if (!data) {
    return {
      profile: null,
      error:
        "Signed into Supabase Auth, but no matching row exists in public.profiles.",
    };
  }

  const profile = mapProfileRow(data as Record<string, unknown>, fallbackEmail);
  if (!profile.isSuperAdmin) {
    return {
      profile: null,
      error:
        "Access denied. Only Super Admin accounts (is_super_admin = true in public.profiles) can access this dashboard.",
    };
  }

  return { profile };
}

export async function fetchStaffProfiles(): Promise<ProfileUser[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: true });

  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map((row) => mapProfileRow(row));
}

export async function createStaffProfileDb(input: {
  fullName: string;
  username: string;
  email: string;
  role: StaffRole;
  orgCode?: OrgCode | null;
  password?: string;
  sendInvite?: boolean;
}): Promise<{ profile?: ProfileUser; error?: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return { error: "Please sign in again before managing staff." };
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const res = await fetch(`${baseUrl}/functions/v1/manage-staff`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  const json = (await res.json().catch(() => ({}))) as {
    profile?: Record<string, unknown>;
    error?: string;
  };
  if (!res.ok || !json.profile) {
    return { error: json.error ?? `Failed to create staff (${res.status})` };
  }
  return { profile: mapProfileRow(json.profile) };
}

export async function updateStaffProfileDb(input: {
  id: string;
  fullName: string;
  username: string;
  email: string;
  role: StaffRole;
  orgCode?: OrgCode | null;
  status: StaffStatus;
}): Promise<{ profile?: ProfileUser; error?: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return { error: "Please sign in again before updating staff." };
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const res = await fetch(`${baseUrl}/functions/v1/manage-staff`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });

  const json = (await res.json().catch(() => ({}))) as {
    profile?: Record<string, unknown>;
    error?: string;
  };
  if (res.ok && json.profile) {
    return { profile: mapProfileRow(json.profile) };
  }

  // Fallback: direct RLS-verified UPDATE on public.profiles
  const isSuper = input.role === "superadmin";
  const resolvedOrgCode = isSuper ? null : input.orgCode ?? "ORG-1";
  let orgId: string | null = null;
  if (resolvedOrgCode) {
    const { data: orgRow } = await supabase
      .from("organizations")
      .select("id")
      .eq("org_code", resolvedOrgCode)
      .maybeSingle();
    orgId = orgRow?.id ? String(orgRow.id) : null;
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({
      full_name: input.fullName.trim(),
      username: input.username.trim(),
      email: input.email.trim().toLowerCase(),
      role: input.role,
      is_super_admin: isSuper,
      org_code: resolvedOrgCode,
      organization_id: orgId,
      status: input.status,
    })
    .eq("id", input.id)
    .select("*")
    .single();

  if (error || !data) {
    return { error: json.error ?? error?.message ?? "Failed to update staff profile." };
  }
  return { profile: mapProfileRow(data as Record<string, unknown>) };
}

export interface OrgStaffSyncEntry {
  orgCode: OrgCode;
  orgName: string;
  connectedCount: number;
  matchedEmails: string[];
  provisionedEmails: string[];
  error?: string;
}

export async function syncOrgStaffAccounts(): Promise<{
  ok: boolean;
  orgs: OrgStaffSyncEntry[];
  syncedAt?: string;
  error?: string;
}> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return { ok: false, orgs: [], error: "Please sign in again." };
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const res = await fetch(`${baseUrl}/functions/v1/org-proxy?action=sync_staff`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: anonKey,
      "Content-Type": "application/json",
    },
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, orgs: [], error: json.error ?? `HTTP ${res.status}` };
  }
  return {
    ok: true,
    orgs: Array.isArray(json.orgs) ? (json.orgs as OrgStaffSyncEntry[]) : [],
    syncedAt: typeof json.syncedAt === "string" ? json.syncedAt : undefined,
  };
}

export async function updateProfileTwoFactor(
  profileId: string,
  enabled: boolean
): Promise<{ error?: string }> {
  const { error } = await supabase
    .from("profiles")
    .update({ two_factor_enabled: enabled })
    .eq("id", profileId);

  return error ? { error: error.message } : {};
}

export async function fetchOrganizations(): Promise<{
  organizations: Organization[];
  error?: string;
}> {
  const { data, error } = await supabase
    .from("organizations")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) return { organizations: [], error: error.message };

  const organizations: Organization[] = (data ?? []).map((row, idx) => {
    const r = row as Record<string, unknown>;
    const orgKey = inferOrgKeyForOrg(
      {
        org_key: r.org_key as string | null | undefined,
        org_code: r.org_code as string | null | undefined,
        slug: r.slug as string | null | undefined,
        name: r.name as string | null | undefined,
        fdw_schema: r.fdw_schema as string | null | undefined,
      },
      idx
    );
    return {
      id: String(r.id),
      orgCode: normalizeOrgCodeValue(r.org_code, orgKey),
      name: String(r.name ?? `Organization ${idx + 1}`),
      slug: String(r.slug ?? `org-${idx + 1}`),
      orgKey,
      fdwSchema: r.fdw_schema
        ? String(r.fdw_schema)
        : ORG_META[orgKey].defaultSchema,
      description: r.description ? String(r.description) : undefined,
      createdAt: r.created_at ? String(r.created_at) : undefined,
    };
  });

  return { organizations };
}

export async function createOrganization(input: {
  name: string;
  slug: string;
  orgKey: OrgKey;
  fdwSchema?: string;
}): Promise<{ organization?: Organization; error?: string }> {
  const cleanSlug = input.slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-|-$/g, "");

  const res = await supabase
    .from("organizations")
    .insert({
      name: input.name.trim(),
      slug: cleanSlug || `org-${Date.now()}`,
      org_key: input.orgKey,
      org_code: orgKeyToCode(input.orgKey),
      fdw_schema:
        input.fdwSchema?.trim() || ORG_META[input.orgKey].defaultSchema,
    })
    .select("*")
    .single();

  if (res.error || !res.data) {
    return { error: res.error?.message ?? "Failed to create organization" };
  }

  const r = res.data as Record<string, unknown>;
  return {
    organization: {
      id: String(r.id),
      orgCode: normalizeOrgCodeValue(r.org_code, input.orgKey),
      name: String(r.name),
      slug: String(r.slug),
      orgKey: input.orgKey,
      fdwSchema: r.fdw_schema ? String(r.fdw_schema) : input.fdwSchema,
      createdAt: r.created_at ? String(r.created_at) : undefined,
    },
  };
}

// =============================================================================
// SECURE EDGE FUNCTION PROXY (org-proxy) + CENTRAL FALLBACK (READ-ONLY)
// =============================================================================

export interface OrgHealthStatus {
  slug: string;
  label: string;
  status: "online" | "offline" | "unconfigured";
  error?: string;
}

async function callOrgProxy(
  resource: "products" | "orders",
  orgSlug: string
): Promise<{
  usedProxy: boolean;
  rows: Record<string, unknown>[];
  orgHealth: OrgHealthStatus[];
}> {
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) {
      return { usedProxy: false, rows: [], orgHealth: [] };
    }

    const baseUrl = import.meta.env.VITE_SUPABASE_URL as string;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
   const res = await fetch(
  `${baseUrl}/functions/v1/org-proxy?resource=${resource}&org=${encodeURIComponent(orgSlug)}&limit=10000`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          apikey: anonKey,
        },
      }
    );

    if (!res.ok) return { usedProxy: false, rows: [], orgHealth: [] };
    const json = (await res.json()) as {
      source?: string;
      data?: Record<string, unknown>[];
      orgHealth?: OrgHealthStatus[];
      configuredCount?: number;
    };

    const orgHealth = Array.isArray(json.orgHealth) ? json.orgHealth : [];
    if (json.source === "proxy" && (json.configuredCount ?? 0) > 0) {
      return {
        usedProxy: true,
        rows: Array.isArray(json.data) ? json.data : [],
        orgHealth,
      };
    }

    return { usedProxy: false, rows: [], orgHealth };
  } catch {
    return { usedProxy: false, rows: [], orgHealth: [] };
  }
}

// Supabase returns at most 1000 rows per request, so read the central table in pages.
async function fetchAllCentralRows(
  table: "orders" | "products" | "customers"
): Promise<{ rows: Record<string, unknown>[]; error?: string }> {
  const PAGE = 1000;
  const MAX_ROWS = 50000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error) return { rows, error: error.message };
    const batch = (data ?? []) as Record<string, unknown>[];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return { rows };
}

export async function fetchFederatedProducts(
  orgSlug: string = "all",
  orgs: Organization[] = []
): Promise<{
  products: Product[];
  source: DataSource;
  orgHealth: OrgHealthStatus[];
  error?: string;
}> {
  // 1. Try secure encrypted Edge Function proxy first (no plaintext DB passwords!)
  const proxyRes = await callOrgProxy("products", orgSlug);
  if (proxyRes.usedProxy) {
    const liveProducts = proxyRes.rows.map((r) => mapProductRow(r, "federated"));
    const coveredKeys = new Set<OrgKey>([
      ...liveProducts.map((p) => p.orgKey),
      ...proxyRes.orgHealth
        .filter((h) => h.status === "online")
        .map((h) => normalizeOrgKey(h.slug)),
    ]);

    // Orgs the proxy could not reach (not configured or offline) fall back to the
    // synced central table, so the "All Organizations" view never drops an org.
    const { rows: centralRows } = await fetchAllCentralRows("products");

    let centralExtra = centralRows
      .map((row) => mapProductRow(row, "central"))
      .filter((p) => !coveredKeys.has(p.orgKey));

    if (orgSlug !== "all") {
      const targetOrg = orgs.find(
        (o) =>
          o.slug === orgSlug ||
          o.orgKey === orgSlug ||
          o.orgCode.toLowerCase() === orgSlug.toLowerCase()
      );
      const targetKey = targetOrg?.orgKey ?? normalizeOrgKey(orgSlug);
      centralExtra = centralExtra.filter(
        (p) => p.orgSlug === orgSlug || p.orgKey === targetKey
      );
    }

    return {
      products: [...liveProducts, ...centralExtra],
      source: "federated",
      orgHealth: proxyRes.orgHealth,
    };
  }

  // 2. Central Supabase fallback (synced in real time via org-webhook, fully paginated)
  const { rows: allRows, error } = await fetchAllCentralRows("products");

  if (error && allRows.length === 0) {
    return {
      products: [],
      source: "central",
      orgHealth: proxyRes.orgHealth,
      error,
    };
  }

  let mapped = allRows.map((row) => mapProductRow(row, "central"));

  if (orgSlug !== "all") {
    const targetOrg = orgs.find(
      (o) =>
        o.slug === orgSlug ||
        o.orgKey === orgSlug ||
        o.orgCode.toLowerCase() === orgSlug.toLowerCase()
    );
    const targetKey = targetOrg?.orgKey ?? normalizeOrgKey(orgSlug);
    mapped = mapped.filter(
      (p) => p.orgSlug === orgSlug || p.orgKey === targetKey
    );
  }

  return { products: mapped, source: "central", orgHealth: proxyRes.orgHealth };
}

export async function fetchFederatedOrders(
  orgSlug: string = "all",
  orgs: Organization[] = []
): Promise<{
  orders: Order[];
  source: DataSource;
  orgHealth: OrgHealthStatus[];
  error?: string;
}> {
  const proxyRes = await callOrgProxy("orders", orgSlug);
  if (proxyRes.usedProxy) {
    const liveOrders = proxyRes.rows.map((r) => mapOrderRow(r, "federated"));
    const coveredKeys = new Set<OrgKey>([
      ...liveOrders.map((o) => o.orgKey),
      ...proxyRes.orgHealth
        .filter((h) => h.status === "online")
        .map((h) => normalizeOrgKey(h.slug)),
    ]);

    // Same fallback as products: fill in any org the proxy did not return.
    const { rows: centralRows } = await fetchAllCentralRows("orders");

    let centralExtra = centralRows
      .map((row) => mapOrderRow(row, "central"))
      .filter((o) => !coveredKeys.has(o.orgKey));

    if (orgSlug !== "all") {
      const targetOrg = orgs.find(
        (o) =>
          o.slug === orgSlug ||
          o.orgKey === orgSlug ||
          o.orgCode.toLowerCase() === orgSlug.toLowerCase()
      );
      const targetKey = targetOrg?.orgKey ?? normalizeOrgKey(orgSlug);
      centralExtra = centralExtra.filter(
        (o) => o.orgSlug === orgSlug || o.orgKey === targetKey
      );
    }

    return {
      orders: [...liveOrders, ...centralExtra],
      source: "federated",
      orgHealth: proxyRes.orgHealth,
    };
  }

  const { rows: allRows, error } = await fetchAllCentralRows("orders");

  if (error && allRows.length === 0) {
    return {
      orders: [],
      source: "central",
      orgHealth: proxyRes.orgHealth,
      error,
    };
  }

  let mapped = allRows.map((row) => mapOrderRow(row, "central"));

  if (orgSlug !== "all") {
    const targetOrg = orgs.find(
      (o) =>
        o.slug === orgSlug ||
        o.orgKey === orgSlug ||
        o.orgCode.toLowerCase() === orgSlug.toLowerCase()
    );
    const targetKey = targetOrg?.orgKey ?? normalizeOrgKey(orgSlug);
    mapped = mapped.filter(
      (o) => o.orgSlug === orgSlug || o.orgKey === targetKey
    );
  }

  return { orders: mapped, source: "central", orgHealth: proxyRes.orgHealth };
}

export async function syncExternalOrgs(): Promise<{
  synced?: { products: number; orders: number; customers: number; returns?: number };
  orgHealth?: OrgHealthStatus[];
  error?: string;
}> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return { error: "Please sign in again before syncing." };
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

  const res = await fetch(`${baseUrl}/functions/v1/org-proxy?action=sync`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: anonKey,
      "Content-Type": "application/json",
    },
  });

  if (!res.ok) {
    let msg = `Sync failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) msg = String(json.error);
    } catch {
      // ignore
    }
    return { error: msg };
  }

  const json = (await res.json()) as {
    synced?: { products: number; orders: number; customers: number; returns?: number };
    orgHealth?: OrgHealthStatus[];
  };

  return { synced: json.synced, orgHealth: json.orgHealth };
}

export async function auditExternalOrgs(orgFilter = "all"): Promise<{
  ok?: boolean;
  auditedAt?: string;
  orgs?: unknown[];
  error?: string;
}> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return { error: "Please sign in again before auditing." };
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

  const res = await fetch(
    `${baseUrl}/functions/v1/org-proxy?action=audit&org=${encodeURIComponent(orgFilter)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: anonKey,
      },
    }
  );

  if (!res.ok) {
    let msg = `Audit failed (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) msg = String(json.error);
    } catch {
      // ignore
    }
    return { error: msg };
  }

  return (await res.json()) as {
    ok?: boolean;
    auditedAt?: string;
    orgs?: unknown[];
  };
}

// =============================================================================
// REAL CUSTOMERS TABLE (public.customers)
// =============================================================================

export async function fetchCustomers(): Promise<Customer[]> {
  const { rows, error } = await fetchAllCentralRows("customers");
  if (error && rows.length === 0) return [];
  return rows.map(mapCustomerRow);
}

export async function createCustomerDb(input: {
  name: string;
  email: string;
  phone?: string;
  address?: string;
  organization?: string;
  orgCode?: OrgCode;
  tierStatus?: CustomerTier;
  notes?: string;
}): Promise<{ customer?: Customer; error?: string }> {
  const { data, error } = await supabase
    .from("customers")
    .insert({
      full_name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      organization: input.organization?.trim() || null,
      org_code: input.orgCode || null,
      tier_status: input.tierStatus || "Active",
      notes: input.notes?.trim() || null,
    })
    .select("*")
    .single();
  if (error) return { error: error.message };
  return { customer: mapCustomerRow(data as Record<string, unknown>) };
}

export async function updateCustomerCrmDb(
  id: string,
  input: { tierStatus?: CustomerTier; notes?: string }
): Promise<{ error?: string }> {
  const payload: Record<string, unknown> = {};
  if (input.tierStatus) payload.tier_status = input.tierStatus;
  if (input.notes !== undefined) payload.notes = input.notes.trim() || null;

  const { error } = await supabase.from("customers").update(payload).eq("id", id);
  return error ? { error: error.message } : {};
}

// =============================================================================
// IMMUTABLE MULTI-ORG TRANSACTION LEDGER (public.transactions + summary view)
// =============================================================================

export async function fetchLedgerTransactions(
  orgCode?: OrgCode | "all"
): Promise<LedgerTransaction[]> {
  let query = supabase
    .from("transactions")
    .select("*")
    .order("occurred_at", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);

  if (orgCode && orgCode !== "all") {
    query = query.eq("org_code", orgCode);
  }

  const { data, error } = await query;
  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map(mapLedgerTransactionRow);
}

export async function fetchOrgLedgerSummaries(): Promise<OrgLedgerSummary[]> {
  const { data, error } = await supabase
    .from("v_org_ledger_summary")
    .select("*")
    .order("org_code", { ascending: true });

  if (error || !data) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
    orgCode: normalizeOrgCodeValue(r.org_code, "org-1"),
    organizationName: String(r.organization_name ?? ""),
    slug: String(r.slug ?? ""),
    customerCount: Number(r.customer_count ?? 0),
    transactionCount: Number(r.transaction_count ?? 0),
    completedRevenue: Number(r.completed_revenue ?? 0),
    completedRefundsOutflows: Number(r.completed_refunds_outflows ?? 0),
    netRunningTotal: Number(r.net_running_total ?? 0),
    pendingTotal: Number(r.pending_total ?? 0),
    disputedTotal: Number(r.disputed_total ?? 0),
    failedCount: Number(r.failed_count ?? 0),
  }));
}

export async function createLedgerTransactionDb(input: {
  orgCode: OrgCode;
  customerId: string;
  type: LedgerTxnType;
  description: string;
  amount: number;
  paymentMethod: LedgerPaymentMethod;
  status: LedgerStatus;
  referenceNo?: string;
  relatedTransactionId?: string;
  notes?: string;
  occurredAt?: string;
}): Promise<{ transaction?: LedgerTransaction; error?: string }> {
  const roundedAmount = Math.round(input.amount * 100) / 100;
  const finalAmount =
    input.type === "Refund" && roundedAmount > 0 ? -roundedAmount : roundedAmount;

  const { data, error } = await supabase
    .from("transactions")
    .insert({
      org_code: input.orgCode,
      customer_id: input.customerId,
      type: input.type,
      description: input.description.trim(),
      amount: finalAmount,
      currency: "PHP",
      payment_method: input.paymentMethod,
      status: input.status,
      reference_no: input.referenceNo?.trim() || null,
      related_transaction_id: input.relatedTransactionId || null,
      notes: input.notes?.trim() || null,
      occurred_at: input.occurredAt || new Date().toISOString(),
    })
    .select("*")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Failed to log transaction." };
  }
  return { transaction: mapLedgerTransactionRow(data as Record<string, unknown>) };
}

// =============================================================================
// NOTIFICATIONS (public.notifications)
// =============================================================================

export async function fetchNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error || !data) return [];

  return (data as Record<string, unknown>[]).map((r) => {
    const rawType = String(r.type ?? "system");
    const type: AppNotification["type"] =
      rawType === "order" || rawType === "inventory" || rawType === "return"
        ? rawType
        : "system";
    const rawOrgCode =
      typeof r.org_code === "string" && r.org_code.trim()
        ? r.org_code.trim()
        : undefined;
    const orgKey = rawOrgCode ? normalizeOrgKey(rawOrgCode) : undefined;
    const orgCode = orgKey ? ORG_META[orgKey].code : undefined;
    const organization =
      typeof r.organization === "string" && r.organization.trim()
        ? r.organization.trim()
        : orgKey
          ? ORG_META[orgKey].shortLabel
          : undefined;
    return {
      id: String(r.id),
      title: String(r.title ?? "Notification"),
      message: String(r.message ?? ""),
      type,
      read: Boolean(r.read),
      orgKey,
      orgCode,
      organization,
      orgSlug: orgKey,
      createdAt: r.created_at
        ? String(r.created_at)
        : new Date().toISOString(),
    };
  });
}

export async function createNotificationDb(input: {
  title: string;
  message: string;
  type?: AppNotification["type"];
  orgKey?: OrgKey;
}): Promise<{ error?: string }> {
  const orgMeta = input.orgKey ? ORG_META[input.orgKey] : null;
  const { error } = await supabase.from("notifications").insert({
    title: input.title,
    message: input.message,
    type: input.type ?? "system",
    org_code: orgMeta?.code ?? null,
    organization: orgMeta?.shortLabel ?? null,
    read: false,
  });
  return error ? { error: error.message } : {};
}

export async function markNotificationReadDb(id: string): Promise<void> {
  await supabase.from("notifications").update({ read: true }).eq("id", id);
}

export async function markAllNotificationsReadDb(orgCode?: string): Promise<void> {
  let q = supabase.from("notifications").update({ read: true }).eq("read", false);
  if (orgCode) q = q.eq("org_code", orgCode);
  await q;
}

export async function clearNotificationsDb(orgCode?: string): Promise<void> {
  let q = supabase.from("notifications").delete().not("id", "is", null);
  if (orgCode) q = q.eq("org_code", orgCode);
  await q;
}

export async function clearReadNotificationsDb(): Promise<{ error?: string }> {
  const { error } = await supabase.from("notifications").delete().eq("read", true);
  return error ? { error: error.message } : {};
}

export async function updateAdminPasswordDb(
  newPassword: string
): Promise<{ error?: string }> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  return error ? { error: error.message } : {};
}

export async function signOutGlobalDb(): Promise<{ error?: string }> {
  const { error } = await supabase.auth.signOut({ scope: "global" });
  return error ? { error: error.message } : {};
}

// =============================================================================
// PROMOTIONS (public.promotions)
// =============================================================================

export async function fetchPromotions(): Promise<PromoCode[]> {
  const { data, error } = await supabase
    .from("promotions")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return (data as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    code: String(r.code ?? ""),
    label: String(r.label ?? ""),
    type: r.type === "flat" ? "flat" : "percent",
    value: Number(r.value ?? 0),
  }));
}

export async function createPromotionDb(
  promo: PromoCode
): Promise<{ error?: string }> {
  const { error } = await supabase.from("promotions").insert({
    code: promo.code.trim().toUpperCase(),
    label: promo.label,
    type: promo.type,
    value: promo.value,
  });
  return error ? { error: error.message } : {};
}

export async function deletePromotionDb(code: string): Promise<void> {
  await supabase
    .from("promotions")
    .delete()
    .eq("code", code.trim().toUpperCase());
}

// =============================================================================
// RETURNS (public.returns)
// =============================================================================

export async function fetchReturns(): Promise<ReturnRequest[]> {
  const PAGE = 1000;
  const MAX_ROWS = 20000;
  const all: Record<string, unknown>[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabase
      .from("returns")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + PAGE - 1);
    if (error || !data) break;
    all.push(...(data as Record<string, unknown>[]));
    if (data.length < PAGE) break;
  }

  return all.map((r) => {
    const rawStatus = String(r.status ?? "Requested");
    const status: ReturnRequest["status"] =
      rawStatus === "Approved" ||
      rawStatus === "Refunded" ||
      rawStatus === "Rejected"
        ? rawStatus
        : "Requested";
    const orgCode = r.org_code
      ? normalizeOrgCodeValue(r.org_code, "org-1")
      : undefined;
    return {
      id: String(r.id),
      requestNumber: r.request_number ? String(r.request_number) : undefined,
      orderId: String(r.order_number ?? ""),
      customerName: String(r.customer_name ?? ""),
      reason: String(r.reason ?? ""),
      refundAmount: Number(r.refund_amount ?? 0),
      status,
      restocked: Boolean(r.restocked),
      orgCode,
      orgKey: orgCode ? orgCodeToKey(orgCode) : undefined,
      date: r.created_at
        ? String(r.created_at).slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    };
  });
}

export async function createReturnDb(
  request: Omit<ReturnRequest, "id" | "date">
): Promise<{ error?: string }> {
  const orgCode =
    request.orgCode ?? (request.orgKey ? orgKeyToCode(request.orgKey) : "ORG-1");
  const { error } = await supabase.from("returns").insert({
    org_code: orgCode,
    request_number: `MAN-${Date.now()}`,
    order_number: request.orderId,
    customer_name: request.customerName,
    reason: request.reason,
    refund_amount: request.refundAmount,
    status: request.status,
    restocked: request.restocked,
  });
  return error ? { error: error.message } : {};
}

export async function updateReturnStatusDb(
  id: string,
  status: ReturnRequest["status"]
): Promise<void> {
  await supabase.from("returns").update({ status }).eq("id", id);
}

export async function updateReturnRestockDb(
  id: string,
  restocked: boolean
): Promise<void> {
  await supabase.from("returns").update({ restocked }).eq("id", id);
}

// =============================================================================
// SUPPLIERS & PURCHASE ORDERS (public.suppliers, public.purchase_orders)
// =============================================================================

export async function fetchSuppliers(): Promise<Supplier[]> {
  const { data, error } = await supabase
    .from("suppliers")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return (data as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    name: String(r.name ?? ""),
    contact: String(r.contact ?? "—"),
    email: String(r.email ?? "—"),
    phone: String(r.phone ?? "—"),
    address: String(r.address ?? "—"),
    leadTimeDays: Number(r.lead_time_days ?? 3),
    status: r.status === "Inactive" ? "Inactive" : "Active",
  }));
}

export async function createSupplierDb(
  supplier: Omit<Supplier, "id">
): Promise<{ error?: string }> {
  const { error } = await supabase.from("suppliers").insert({
    name: supplier.name,
    contact: supplier.contact,
    email: supplier.email,
    phone: supplier.phone,
    address: supplier.address,
    lead_time_days: supplier.leadTimeDays,
    status: supplier.status,
  });
  return error ? { error: error.message } : {};
}

export async function fetchPurchaseOrders(): Promise<PurchaseOrder[]> {
  const { data, error } = await supabase
    .from("purchase_orders")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return (data as Record<string, unknown>[]).map((r) => {
    const rawStatus = String(r.status ?? "Draft");
    const status: PurchaseOrder["status"] =
      rawStatus === "Ordered" ||
      rawStatus === "Received" ||
      rawStatus === "Cancelled"
        ? rawStatus
        : "Draft";
    return {
      id: String(r.id),
      poNumber: r.po_number ? String(r.po_number) : undefined,
      supplierId: String(r.supplier_id ?? ""),
      supplierName: String(r.supplier_name ?? ""),
      date: r.date
        ? String(r.date)
        : r.created_at
          ? String(r.created_at).slice(0, 10)
          : new Date().toISOString().slice(0, 10),
      status,
      total: Number(r.total ?? 0),
      items: Array.isArray(r.items)
        ? (r.items as PurchaseOrder["items"])
        : [],
    };
  });
}

export async function createPurchaseOrderDb(
  po: Omit<PurchaseOrder, "id" | "date">
): Promise<{ error?: string }> {
  const poNumber = `PO-${Date.now()}`;
  const { error } = await supabase.from("purchase_orders").insert({
    po_number: poNumber,
    supplier_id: po.supplierId,
    supplier_name: po.supplierName,
    date: new Date().toISOString().slice(0, 10),
    status: po.status,
    total: po.total,
    items: po.items,
  });
  return error ? { error: error.message } : {};
}

export async function updatePurchaseOrderStatusDb(
  id: string,
  status: PurchaseOrder["status"]
): Promise<void> {
  await supabase.from("purchase_orders").update({ status }).eq("id", id);
}

// =============================================================================
// AUDIT LOGS (public.audit_logs)
// =============================================================================

export async function fetchAuditLogs(): Promise<AuditLog[]> {
  const { data, error } = await supabase
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error || !data) return [];

  return (data as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    timestamp: r.created_at
      ? new Date(String(r.created_at)).toLocaleString()
      : new Date().toLocaleString(),
    actor: String(r.actor ?? "Super Admin"),
    action: String(r.action ?? ""),
    entity: String(r.entity ?? ""),
    details: String(r.details ?? ""),
  }));
}

export async function createAuditLogDb(input: {
  actor: string;
  action: string;
  entity: string;
  details: string;
}): Promise<void> {
  await supabase.from("audit_logs").insert({
    actor: input.actor,
    action: input.action,
    entity: input.entity,
    details: input.details,
  });
}

// =============================================================================
// SETTINGS (public.settings)
// =============================================================================

export async function fetchAppSettings(): Promise<AppSettings | null> {
  const { data, error } = await supabase
    .from("settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  return {
    businessName: String(r.business_name ?? "Sari-Smart"),
    tagline: String(r.tagline ?? "Multi-Tenant ERP"),
    supportEmail: String(r.support_email ?? "support@sarismart.local"),
    currency: String(r.currency ?? "PHP (₱)"),
    timezone: String(r.timezone ?? "Asia/Manila (UTC+8)"),
    taxRate: Number(r.tax_rate ?? 0),
    freeShippingMinimum: Number(r.free_shipping_minimum ?? 1000),
    allowGuestCheckout: Boolean(r.allow_guest_checkout ?? true),
    allowPromoCodes: Boolean(r.allow_promo_codes ?? true),
    twoFactor: Boolean(r.two_factor ?? false),
    sessionTimeout: String(r.session_timeout ?? "30 minutes"),
    storeOrg1: Boolean(r.store_org1 ?? true),
    storeOrg2: Boolean(r.store_org2 ?? true),
    storeOrg3: Boolean(r.store_org3 ?? true),
    orderAlerts: Boolean(r.order_alerts ?? true),
    lowStockAlerts: Boolean(r.low_stock_alerts ?? true),
    returnAlerts: Boolean(r.return_alerts ?? true),
    employeeActivityAlerts: Boolean(r.employee_activity_alerts ?? true),
    compactLayout: Boolean(r.compact_layout ?? false),
    showStoreBadges: Boolean(r.show_store_badges ?? true),
    lowStockThreshold: Number(r.low_stock_threshold ?? 5) || 5,
    defaultDateRange:
      r.default_date_range === "7d" ||
      r.default_date_range === "30d" ||
      r.default_date_range === "90d" ||
      r.default_date_range === "this_month"
        ? r.default_date_range
        : "all",
  };
}

export async function saveAppSettingsDb(
  settings: AppSettings
): Promise<{ error?: string }> {
  const { error } = await supabase
    .from("settings")
    .update({
      business_name: settings.businessName,
      tagline: settings.tagline,
      support_email: settings.supportEmail,
      currency: settings.currency,
      timezone: settings.timezone,
      tax_rate: settings.taxRate,
      free_shipping_minimum: settings.freeShippingMinimum,
      allow_guest_checkout: settings.allowGuestCheckout,
      allow_promo_codes: settings.allowPromoCodes,
      two_factor: settings.twoFactor,
      session_timeout: settings.sessionTimeout,
      store_org1: settings.storeOrg1,
      store_org2: settings.storeOrg2,
      store_org3: settings.storeOrg3,
      order_alerts: settings.orderAlerts,
      low_stock_alerts: settings.lowStockAlerts,
      return_alerts: settings.returnAlerts,
      employee_activity_alerts: settings.employeeActivityAlerts,
      compact_layout: settings.compactLayout,
      show_store_badges: settings.showStoreBadges,
      low_stock_threshold: Math.max(1, Math.round(settings.lowStockThreshold || 5)),
      default_date_range: settings.defaultDateRange,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);

  return error ? { error: error.message } : {};
}

// =============================================================================
// SERVER-SIDE SUPABASE FULL-TEXT SEARCH (.textSearch() across ALL orgs)
// =============================================================================

export interface GlobalSearchResults {
  products: Product[];
  orders: Order[];
  customers: Customer[];
}

export async function globalSearchSupabase(
  rawQuery: string
): Promise<GlobalSearchResults> {
  const q = rawQuery.trim();
  if (!q) return { products: [], orders: [], customers: [] };

  // 1. Primary: PostgreSQL GIN-indexed full-text search via .textSearch()
  const [prodFts, ordFts, custFts] = await Promise.all([
    supabase
      .from("products")
      .select("*")
      .textSearch("fts", q, { type: "websearch", config: "english" })
      .limit(5),
    supabase
      .from("orders")
      .select("*")
      .textSearch("fts", q, { type: "websearch", config: "english" })
      .limit(5),
    supabase
      .from("customers")
      .select("*")
      .textSearch("fts", q, { type: "websearch", config: "english" })
      .limit(5),
  ]);

  let prodRows = (prodFts.data ?? []) as Record<string, unknown>[];
  let ordRows = (ordFts.data ?? []) as Record<string, unknown>[];
  let custRows = (custFts.data ?? []) as Record<string, unknown>[];

  // 2. Prefix fallback for partial words (e.g. "mar" matching "Maria")
  const likePattern = `%${q.replace(/[%_,()]/g, "")}%`;
  const [prodLike, ordLike, custLike] = await Promise.all([
    prodRows.length === 0
      ? supabase
          .from("products")
          .select("*")
          .or(
            `name.ilike.${likePattern},sku.ilike.${likePattern},category.ilike.${likePattern},organization.ilike.${likePattern},org_code.ilike.${likePattern}`
          )
          .limit(5)
      : Promise.resolve({ data: null }),
    ordRows.length === 0
      ? supabase
          .from("orders")
          .select("*")
          .or(
            `order_number.ilike.${likePattern},customer_name.ilike.${likePattern},customer_email.ilike.${likePattern},status.ilike.${likePattern}`
          )
          .limit(5)
      : Promise.resolve({ data: null }),
    custRows.length === 0
      ? supabase
          .from("customers")
          .select("*")
          .or(
            `full_name.ilike.${likePattern},email.ilike.${likePattern},phone.ilike.${likePattern},address.ilike.${likePattern}`
          )
          .limit(5)
      : Promise.resolve({ data: null }),
  ]);

  if (prodRows.length === 0 && prodLike.data) {
    prodRows = prodLike.data as Record<string, unknown>[];
  }
  if (ordRows.length === 0 && ordLike.data) {
    ordRows = ordLike.data as Record<string, unknown>[];
  }
  if (custRows.length === 0 && custLike.data) {
    custRows = custLike.data as Record<string, unknown>[];
  }

  return {
    products: prodRows.map((r) => mapProductRow(r, "central")),
    orders: ordRows.map((r) => mapOrderRow(r, "central")),
    customers: custRows.map(mapCustomerRow),
  };
}

// =============================================================================
// SERVER-SIDE STREAMING CSV EXPORT (Supabase Edge Function: export-csv)
// =============================================================================

export type CsvExportType =
  | "orders"
  | "products"
  | "customers"
  | "purchase_orders"
  | "transactions";

export async function downloadServerCsv(
  type: CsvExportType,
  options?: { orgSlug?: string; from?: string; to?: string }
): Promise<{ error?: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return { error: "Please sign in again before exporting." };
  }

  const baseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
  const params = new URLSearchParams({ type });
  if (options?.orgSlug && options.orgSlug !== "all") {
    params.set("org", options.orgSlug);
  }
  if (options?.from) params.set("from", options.from);
  if (options?.to) params.set("to", options.to);

  const response = await fetch(
    `${baseUrl}/functions/v1/export-csv?${params.toString()}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: anonKey,
      },
    }
  );

  if (!response.ok) {
    let msg = `Export failed (${response.status})`;
    try {
      const json = await response.json();
      if (json?.error) msg = String(json.error);
    } catch {
      // ignore
    }
    return { error: msg };
  }

  const blob = await response.blob();
  const downloadUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = downloadUrl;
  const today = new Date().toISOString().slice(0, 10);
  a.download = `sari-smart-${type}-${today}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(downloadUrl);
  return {};
}
export async function fetchGlobalStats(orgSlug: string) {
  let schema = "public";
  if (orgSlug === "org-1") schema = "org_1_data";
  else if (orgSlug === "org-2") schema = "org_2_data";
  else if (orgSlug === "org-3") schema = "org_3_data";

  const { data, error } = await supabase.rpc('get_global_stats', { target_schema: schema });
  if (error) {
    console.error(error);
    return null;
  }
  return data as {
    total_revenue: number;
    total_orders: number;
    delivered_orders: number;
    active_orders: number;
    cancelled_orders: number;
  };
}

export async function fetchDailyChart(orgSlug: string) {
  let schema = "public";
  if (orgSlug === "org-1") schema = "org_1_data";
  else if (orgSlug === "org-2") schema = "org_2_data";
  else if (orgSlug === "org-3") schema = "org_3_data";

  const { data, error } = await supabase.rpc('get_daily_chart', { target_schema: schema });
  if (error) {
    console.error(error);
    return [];
  }
  return data as { date_str: string; daily_revenue: number; daily_orders: number }[];
}
export interface AccurateOrgTotals {
  total_revenue: number;
  total_orders: number;
  delivered_orders: number;
  active_orders: number;
  pending_orders: number;
  cancelled_orders: number;
  total_products: number;
  inventory_value: number;
  low_stock_count: number;
  out_of_stock_count: number;
  total_customers: number;
  net_merchandise_sales: number;
  active_excl_pending_orders: number;
}

export interface OrgChartTotalRow {
  org_code: OrgCode;
  total_revenue: number;
  total_orders: number;
  delivered_orders: number;
  active_orders: number;
  pending_orders: number;
  cancelled_orders: number;
  total_products: number;
  total_customers: number;
  net_merchandise_sales: number;
  active_excl_pending_orders: number;
}

export interface DailySalesTotalRow {
  date: string;
  label: string;
  revenue: number;
  profit: number;
  orderCount: number;
}

export async function fetchAccurateTotals(
  orgSlug: string
): Promise<AccurateOrgTotals | null> {
  const orgFilter = orgSlug === "all" ? "all" : orgSlug.toUpperCase();

  const { data, error } = await supabase.rpc("get_org_totals", {
    org_filter: orgFilter,
  });

  if (error || !data) {
    console.error("get_org_totals failed", error);
    return null;
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    total_revenue: Number(row?.total_revenue ?? 0),
    total_orders: Number(row?.total_orders ?? 0),
    delivered_orders: Number(row?.delivered_orders ?? 0),
    active_orders: Number(row?.active_orders ?? 0),
    pending_orders: Number(row?.pending_orders ?? 0),
    cancelled_orders: Number(row?.cancelled_orders ?? 0),
    total_products: Number(row?.total_products ?? 0),
    inventory_value: Number(row?.inventory_value ?? 0),
    low_stock_count: Number(row?.low_stock_count ?? 0),
    out_of_stock_count: Number(row?.out_of_stock_count ?? 0),
    total_customers: Number(row?.total_customers ?? 0),
    net_merchandise_sales: Number(row?.net_merchandise_sales ?? 0),
    active_excl_pending_orders: Number(row?.active_excl_pending_orders ?? 0),
  };
}

export async function fetchOrgChartTotals(): Promise<OrgChartTotalRow[]> {
  const { data, error } = await supabase.rpc("get_org_chart_totals");
  if (error || !data) {
    console.error("get_org_chart_totals failed", error);
    return [];
  }
  return (data as Record<string, unknown>[]).map((r) => ({
    org_code: normalizeOrgCodeValue(r.org_code, "org-1"),
    total_revenue: Number(r.total_revenue ?? 0),
    total_orders: Number(r.total_orders ?? 0),
    delivered_orders: Number(r.delivered_orders ?? 0),
    active_orders: Number(r.active_orders ?? 0),
    pending_orders: Number(r.pending_orders ?? 0),
    cancelled_orders: Number(r.cancelled_orders ?? 0),
    total_products: Number(r.total_products ?? 0),
    total_customers: Number(r.total_customers ?? 0),
    net_merchandise_sales: Number(r.net_merchandise_sales ?? 0),
    active_excl_pending_orders: Number(r.active_excl_pending_orders ?? 0),
  }));
}

export async function fetchDailySalesTotals(
  orgSlug: string
): Promise<DailySalesTotalRow[]> {
  const orgFilter = orgSlug === "all" ? "all" : orgSlug.toUpperCase();
  const PAGE = 1000;
  const MAX_ROWS = 20000;
  const rows: Record<string, unknown>[] = [];

  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await supabase
      .rpc("get_daily_sales_totals", { org_filter: orgFilter })
      .order("sale_date", { ascending: true })
      .range(from, from + PAGE - 1);

    if (error || !data) {
      if (from === 0) {
        console.error("get_daily_sales_totals failed", error);
        return [];
      }
      break;
    }

    const batch = data as Record<string, unknown>[];
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }

  return rows.map((r) => {
    const date = String(r.sale_date ?? "");
    const parsed = new Date(`${date}T00:00:00`);
    const label = Number.isNaN(parsed.getTime())
      ? date.slice(5)
      : parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return {
      date,
      label,
      revenue: Number(r.revenue ?? 0),
      profit: Number(r.profit ?? 0),
      orderCount: Number(r.order_count ?? 0),
    };
  });
}
  