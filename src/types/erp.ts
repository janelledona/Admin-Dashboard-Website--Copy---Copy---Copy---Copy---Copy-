export type OrgKey = "org-1" | "org-2" | "org-3";
export type OrgCode = "ORG-1" | "ORG-2" | "ORG-3";
export type DataSource = "federated" | "central";
export type CostSource = "store" | "category_estimate";

export const WHOLESALE_COST_RULES: {
  label: string;
  orgCode: OrgCode;
  ratio: number;
}[] = [
  { label: "Paper", orgCode: "ORG-1", ratio: 0.62 },
  { label: "Binding", orgCode: "ORG-1", ratio: 0.6 },
  { label: "Notebooks", orgCode: "ORG-1", ratio: 0.58 },
  { label: "Desk Tools", orgCode: "ORG-1", ratio: 0.56 },
  { label: "Art & Craft", orgCode: "ORG-1", ratio: 0.55 },
  { label: "Folders", orgCode: "ORG-1", ratio: 0.54 },
  { label: "Writing", orgCode: "ORG-1", ratio: 0.52 },
  { label: "Notes & Tabs", orgCode: "ORG-1", ratio: 0.5 },
  { label: "Televisions", orgCode: "ORG-2", ratio: 0.78 },
  { label: "Air Conditioners", orgCode: "ORG-2", ratio: 0.76 },
  { label: "Refrigerators", orgCode: "ORG-2", ratio: 0.75 },
  { label: "Washing Machines", orgCode: "ORG-2", ratio: 0.74 },
  { label: "Kitchen Appliances", orgCode: "ORG-2", ratio: 0.68 },
  { label: "Electric Fans", orgCode: "ORG-2", ratio: 0.65 },
  { label: "Uniforms & Fabrics", orgCode: "ORG-3", ratio: 0.6 },
];

export function getWholesaleCostRatio(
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

export function resolveProductCost(product: {
  cost?: number | null;
  price?: number | null;
  category?: string | null;
  orgCode?: string | null;
  costSource?: CostSource;
}): { cost: number; costSource: CostSource } {
  const rawCost = Number(product.cost ?? 0);
  if (rawCost > 0) {
    return {
      cost: Math.round(rawCost * 100) / 100,
      costSource: product.costSource ?? "store",
    };
  }
  const price = Number(product.price ?? 0);
  const ratio = getWholesaleCostRatio(product.category, product.orgCode);
  return {
    cost: Math.round(price * ratio * 100) / 100,
    costSource: "category_estimate",
  };
}

export function resolveOrderCost(order: {
  costTotal?: number | null;
  total?: number | null;
  subtotal?: number | null;
  orgCode?: string | null;
  costSource?: CostSource;
}): { cost: number; costSource: CostSource } {
  const rawCost = Number(order.costTotal ?? 0);
  if (rawCost > 0) {
    return {
      cost: Math.round(rawCost * 100) / 100,
      costSource: order.costSource ?? "store",
    };
  }
  const basis =
    order.subtotal !== undefined && order.subtotal !== null
      ? Number(order.subtotal)
      : Number(order.total ?? 0);
  const ratio = getWholesaleCostRatio(null, order.orgCode);
  return {
    cost: Math.round(basis * ratio * 100) / 100,
    costSource: "category_estimate",
  };
}

export type OrderStatus =
  | "Placed"
  | "Processing"
  | "Packed"
  | "Picked Up"
  | "In Transit"
  | "Out for Delivery"
  | "Delivered"
  | "Returned / Refunded"
  | "Cancelled";

export function isRevenueExcludedStatus(
  status?: OrderStatus | string | null
): boolean {
  const s = (status ?? "").trim().toLowerCase();
  return (
    s === "cancelled" ||
    s === "canceled" ||
    s === "returned / refunded" ||
    s.includes("return") ||
    s.includes("refund")
  );
}

export function isOrderCountedForRevenue(order: {
  orgCode?: OrgCode | string | null;
  status?: OrderStatus | string | null;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  orderNumber?: string | null;
  date?: string | null;
  notes?: string | null;
}): boolean {
  if (isRevenueExcludedStatus(order.status)) return false;
  if (String(order.orgCode ?? "").toUpperCase() !== "ORG-3") return true;

  const statusLower = String(order.status ?? "").trim().toLowerCase();
  if (
    statusLower === "placed" ||
    statusLower === "pending" ||
    statusLower === "to pay" ||
    statusLower === "unpaid"
  ) {
    return false;
  }

  const payStatus = String(order.paymentStatus ?? "").trim().toLowerCase();
  const payMethod = String(order.paymentMethod ?? "").trim().toLowerCase();
  if (!payStatus && !payMethod) return true;

  const noteLower = String(order.notes ?? "").trim().toLowerCase();
  const ordNum = String(order.orderNumber ?? "");
  if (
    noteLower.startsWith("synthetic record") ||
    (!order.notes && ordNum.startsWith("ORD-"))
  ) {
    const yr = Number(String(order.date ?? "").slice(0, 4)) || 0;
    return yr >= 2023 && yr <= 2025 && payStatus === "paid";
  }

  if (
    payStatus === "paid" ||
    payStatus === "verified" ||
    payStatus === "payment verified" ||
    payStatus === "payment_verified" ||
    payStatus === "payment-verified" ||
    payStatus === "settled" ||
    payStatus === "completed" ||
    payStatus === "succeeded"
  ) {
    return true;
  }

  if (
    !payStatus &&
    payMethod &&
    payMethod !== "cod" &&
    payMethod !== "cash on delivery" &&
    payMethod !== "cash_on_delivery"
  ) {
    return true;
  }

  return false;
}

export function getOrderRevenueAmount(order: {
  orgCode?: OrgCode | string | null;
  total?: number | null;
  subtotal?: number | null;
  deliveryFee?: number | null;
  discountAmount?: number | null;
}): number {
  const total = Number(order.total ?? 0) || 0;
  if (String(order.orgCode ?? "").toUpperCase() === "ORG-3") {
    if (total > 0) {
      return Math.max(0, total - (Number(order.deliveryFee ?? 0) || 0));
    }
    const sub = Number(order.subtotal ?? 0) || 0;
    const disc = Number(order.discountAmount ?? 0) || 0;
    return Math.max(0, sub - disc);
  }
  return total;
}

/**
 * Canonical aligned payment method labels across ORG-1, ORG-2, and ORG-3.
 * Maps org-specific variants (e.g. "Cash on delivery", "PayMaya", "Credit Card",
 * and ORG-2's `orders.payment` values) into one consistent vocabulary.
 */
export const ALIGNED_PAYMENT_METHODS = [
  "COD",
  "GCash",
  "Maya",
  "Credit / Debit Card",
] as const;

export type AlignedOrderPaymentMethod =
  (typeof ALIGNED_PAYMENT_METHODS)[number];

export function normalizeOrderPaymentMethod(
  raw?: unknown
): string | undefined {
  let text = "";
  if (typeof raw === "string") {
    text = raw.trim();
  } else if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const candidate = obj.method ?? obj.type ?? obj.label ?? obj.name;
    if (typeof candidate === "string") text = candidate.trim();
  }
  if (!text) return undefined;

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

export function extractOrderPaymentMethod(
  row: Record<string, unknown>
): string | undefined {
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
    const normalized = normalizeOrderPaymentMethod(row[key]);
    if (normalized) return normalized;
  }
  return undefined;
}

export function formatPaymentStatusLabel(raw?: string | null): string {
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return "";
  if (s === "pay on delivery") return "Pay on Delivery";
  if (s === "pending cod") return "Pending COD";
  if (s === "payment verified" || s === "payment_verified" || s === "payment-verified") {
    return "Payment Verified";
  }
  if (s === "paid") return "Paid";
  if (s === "pending") return "Pending";
  if (s === "unpaid") return "Unpaid";
  if (s === "failed") return "Failed";
  if (s === "cancelled" || s === "canceled") return "Cancelled";
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getPaymentMethodStyle(method?: string | null): {
  bg: string;
  color: string;
  border: string;
} {
  const normalized = normalizeOrderPaymentMethod(method) ?? "";
  if (normalized === "COD") {
    return { bg: "#f59e0b1f", color: "#fbbf24", border: "#f59e0b44" };
  }
  if (normalized === "GCash") {
    return { bg: "#38bdf81f", color: "#38bdf8", border: "#38bdf844" };
  }
  if (normalized === "Maya") {
    return { bg: "#10b9811f", color: "#34d399", border: "#10b98144" };
  }
  if (normalized === "Credit / Debit Card") {
    return { bg: "#8b5cf61f", color: "#c4b5fd", border: "#8b5cf644" };
  }
  return { bg: "#2e2e4a88", color: "#cbd5e1", border: "#3e3e60" };
}

export const ORDER_STAGES: OrderStatus[] = [
  "Placed",
  "Processing",
  "Packed",
  "Picked Up",
  "In Transit",
  "Out for Delivery",
  "Delivered",
];

export const ORG_META: Record<
  OrgKey,
  {
    code: OrgCode;
    label: string;
    shortLabel: string;
    description: string;
    color: string;
    bg: string;
    lightBg: string;
    adminTitle: string;
    defaultSchema: string;
  }
> = {
  "org-1": {
    code: "ORG-1",
    label: "School Supplies",
    shortLabel: "School Supplies",
    description: "School supplies, stationery, and educational retail",
    color: "#8b5cf6",
    bg: "#8b5cf620",
    lightBg: "#f5f3ff",
    adminTitle: "School Supplies Admin",
    defaultSchema: "org_1_data",
  },
  "org-2": {
    code: "ORG-2",
    label: "Appliance Marketplace",
    shortLabel: "Appliance Marketplace",
    description: "Home and commercial appliance marketplace",
    color: "#14b8a6",
    bg: "#14b8a620",
    lightBg: "#f0fdfa",
    adminTitle: "Appliance Marketplace Admin",
    defaultSchema: "org_2_data",
  },
  "org-3": {
    code: "ORG-3",
    label: "Uniforms & Fabrics",
    shortLabel: "Uniforms & Fabrics",
    description: "School uniforms, workwear, and textile fabrics",
    color: "#f59e0b",
    bg: "#f59e0b20",
    lightBg: "#fffbeb",
    adminTitle: "Uniforms & Fabrics Admin",
    defaultSchema: "org_3_data",
  },
};

export function normalizeOrgKey(raw?: string | null): OrgKey {
  const value = (raw ?? "").toLowerCase().trim();
  if (
    value.includes("appliance") ||
    value.includes("market") ||
    value.includes("paper") ||
    value.includes("bind") ||
    value === "org-b" ||
    value === "org-2" ||
    value === "org_2" ||
    value === "org_2_data" ||
    value === "2"
  ) {
    return "org-2";
  }
  if (
    value.includes("uniform") ||
    value.includes("fabric") ||
    value.includes("writ") ||
    value.includes("haven") ||
    value.includes("realty") ||
    value === "org-c" ||
    value === "org-3" ||
    value === "org_3" ||
    value === "org_3_data" ||
    value === "3"
  ) {
    return "org-3";
  }
  return "org-1";
}

export function orgKeyToCode(orgKey: OrgKey): OrgCode {
  if (orgKey === "org-2") return "ORG-2";
  if (orgKey === "org-3") return "ORG-3";
  return "ORG-1";
}

export function orgCodeToKey(orgCode?: string | null): OrgKey {
  const code = (orgCode ?? "").toUpperCase().trim();
  if (code === "ORG-2") return "org-2";
  if (code === "ORG-3") return "org-3";
  return "org-1";
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export type CustomerTier = "Active" | "VIP" | "Inactive" | "Flagged";
export type LedgerTxnType =
  | "Sale"
  | "Payment"
  | "Refund"
  | "Credit"
  | "Adjustment"
  | "Subscription";
export type LedgerPaymentMethod =
  | "Cash"
  | "Bank Transfer"
  | "Credit Card"
  | "E-Wallet"
  | "Other";
export type LedgerStatus = "Completed" | "Pending" | "Failed" | "Disputed";
export type StaffRole = "superadmin" | "org_admin" | "staff";
export type StaffStatus = "Active" | "Suspended";

export interface Organization {
  id: string;
  orgCode: OrgCode;
  name: string;
  slug: string;
  orgKey: OrgKey;
  fdwSchema?: string | null;
  description?: string | null;
  createdAt?: string;
}

export interface ProfileUser {
  id: string;
  email: string;
  name: string;
  username: string;
  role: StaffRole;
  isSuperAdmin: boolean;
  orgKey?: OrgKey;
  orgCode?: OrgCode | null;
  organizationId?: string | null;
  status: StaffStatus;
  avatar: string;
  twoFactorEnabled?: boolean;
  storeUserId?: string | null;
  storeSyncedAt?: string | null;
  storeLastSignInAt?: string | null;
  createdAt?: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  price: number;
  cost: number;
  costSource?: CostSource;
  stock: number;
  reorderLevel: number;
  warehouse: string;
  category: string;
  organization: string;
  orgKey: OrgKey;
  orgCode: OrgCode;
  image: string;
  orgSlug?: string;
  source?: DataSource;
  createdAt?: string;
}

export interface OrderMilestone {
  stage: OrderStatus;
  timestamp: string;
  note?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  total: number;
  subtotal?: number;
  deliveryFee?: number;
  discountAmount?: number;
  paymentStatus?: string;
  paymentMethod?: string;
  costTotal: number;
  costSource?: CostSource;
  status: OrderStatus;
  organization: string;
  orgKey: OrgKey;
  orgCode: OrgCode;
  date: string;
  orgSlug?: string;
  source?: DataSource;
  milestones: OrderMilestone[];
  notes?: string;
  trackingNumber?: string;
  createdAt?: string;
}

export interface Customer {
  id: string;
  customerCode?: string;
  orgCode?: OrgCode;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  organization?: string;
  organizationId?: string | null;
  tierStatus?: CustomerTier;
  accountBalance?: number;
  notes?: string;
  totalSpent: number;
  orderCount: number;
  orgKeys: OrgKey[];
  createdAt?: string;
}

export interface LedgerTransaction {
  id: string;
  transactionCode: string;
  occurredAt: string;
  organizationId: string;
  orgCode: OrgCode;
  customerId: string;
  customerCode: string;
  customerName: string;
  type: LedgerTxnType;
  description: string;
  amount: number;
  currency: "PHP" | "USD";
  paymentMethod: LedgerPaymentMethod;
  status: LedgerStatus;
  referenceNo?: string;
  relatedTransactionId?: string;
  notes?: string;
  createdAt?: string;
}

export interface OrgLedgerSummary {
  orgCode: OrgCode;
  organizationName: string;
  slug: string;
  customerCount: number;
  transactionCount: number;
  completedRevenue: number;
  completedRefundsOutflows: number;
  netRunningTotal: number;
  pendingTotal: number;
  disputedTotal: number;
  failedCount: number;
}

export interface Supplier {
  id: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  address: string;
  leadTimeDays: number;
  status: "Active" | "Inactive";
}

export interface PurchaseOrder {
  id: string;
  poNumber?: string;
  supplierId: string;
  supplierName: string;
  date: string;
  status: "Draft" | "Ordered" | "Received" | "Cancelled";
  total: number;
  items: {
    productId: string;
    productName: string;
    qty: number;
    unitCost: number;
  }[];
}

export interface ReturnRequest {
  id: string;
  requestNumber?: string;
  orderId: string;
  customerName: string;
  date: string;
  reason: string;
  refundAmount: number;
  status: "Requested" | "Approved" | "Refunded" | "Rejected";
  restocked: boolean;
  orgKey?: OrgKey;
  orgCode?: OrgCode;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  entity: string;
  details: string;
}

export interface PromoCode {
  id?: string;
  code: string;
  type: "percent" | "flat";
  value: number;
  label: string;
}

export interface AppSettings {
  businessName: string;
  tagline: string;
  supportEmail: string;
  currency: string;
  timezone: string;
  taxRate: number;
  freeShippingMinimum: number;
  allowGuestCheckout: boolean;
  allowPromoCodes: boolean;
  twoFactor: boolean;
  sessionTimeout: string;
  storeOrg1: boolean;
  storeOrg2: boolean;
  storeOrg3: boolean;
  orderAlerts: boolean;
  lowStockAlerts: boolean;
  returnAlerts: boolean;
  employeeActivityAlerts: boolean;
  compactLayout: boolean;
  showStoreBadges: boolean;
  lowStockThreshold: number;
  defaultDateRange: DateRangePreset;
}

export type DateRangePreset =
  | "all"
  | "7d"
  | "30d"
  | "90d"
  | "this_month"
  | "custom";

function formatYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function resolveDateBounds(
  preset: DateRangePreset,
  customFrom: string,
  customTo: string
): { from: string; to: string } {
  if (preset === "all") return { from: "", to: "" };
  if (preset === "custom") return { from: customFrom, to: customTo };

  const today = new Date();
  const to = formatYmd(today);

  if (preset === "this_month") {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    return { from: formatYmd(first), to };
  }

  const days = preset === "7d" ? 6 : preset === "30d" ? 29 : 89;
  const start = new Date(today);
  start.setDate(today.getDate() - days);
  return { from: formatYmd(start), to };
}

export function filterOrdersByDateRange(
  orders: Order[],
  from: string,
  to: string
): Order[] {
  if (!from && !to) return orders;
  return orders.filter((o) => {
    const d = (o.date || o.createdAt?.slice(0, 10) || "").slice(0, 10);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  });
}

export function getDailySalesSeries(
  orders: Order[]
): { date: string; label: string; revenue: number; profit: number }[] {
  const map = new Map<string, { revenue: number; profit: number }>();

  orders.forEach((o) => {
    if (!isOrderCountedForRevenue(o)) return;
    const d = (o.date || o.createdAt?.slice(0, 10) || "").slice(0, 10);
    if (!d) return;
    const rev = getOrderRevenueAmount(o);
    const cost = Number(o.costTotal) || 0;
    const cur = map.get(d) ?? { revenue: 0, profit: 0 };
    cur.revenue += rev;
    cur.profit += rev - cost;
    map.set(d, cur);
  });

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => {
      const parsed = new Date(`${date}T00:00:00`);
      const label = Number.isNaN(parsed.getTime())
        ? date.slice(5)
        : parsed.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          });
      return {
        date,
        label,
        revenue: Math.round(vals.revenue * 100) / 100,
        profit: Math.round(vals.profit * 100) / 100,
      };
    });
}

export interface AppNotification {
  id: string;
  type: "order" | "inventory" | "return" | "system";
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  orgKey?: OrgKey;
  orgCode?: OrgCode;
  organization?: string;
  orgSlug?: string;
}

/**
 * Filter notifications by selected organization slug; global alerts (no orgKey) remain visible.
 */
export function filterNotificationsByOrg(
  items: AppNotification[],
  orgFilter: string
): AppNotification[] {
  const trimmed = orgFilter.trim().toLowerCase();
  if (!trimmed || trimmed === "all") return items;
  const targetKey = normalizeOrgKey(trimmed);
  return items.filter((n) => !n.orgKey || n.orgKey === targetKey);
}

export function mergeCustomersWithOrders(
  dbCustomers: Customer[],
  orders: Order[]
): Customer[] {
  const fold = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();

  const map = new Map<string, Customer>();
  const nameMap = new Map<string, Customer>();

  dbCustomers.forEach((c) => {
    const codeKey =
      c.orgCode ??
      (c.organization ? orgKeyToCode(normalizeOrgKey(c.organization)) : "ORG-1");
    const key = `${codeKey}::${c.email.trim().toLowerCase() || c.id}`;
    const entry: Customer = {
      ...c,
      orgCode: codeKey,
      totalSpent: 0,
      orderCount: 0,
      orgKeys: c.organization ? [normalizeOrgKey(c.organization)] : [...c.orgKeys],
    };
    map.set(key, entry);
    const nm = fold(c.name || "");
    if (nm.length >= 3) {
      nameMap.set(`${codeKey}::${nm}`, entry);
    }
  });

  orders.forEach((order) => {
    const email = (order.customerEmail || "").trim().toLowerCase();
    const name = (order.customerName || "Unknown Customer").trim();
    const codeKey = order.orgCode || orgKeyToCode(order.orgKey);
    const key = `${codeKey}::${email || name.toLowerCase()}`;

    const existing =
      map.get(key) ??
      (name && name !== "Customer" && name !== "Unknown Customer"
        ? nameMap.get(`${codeKey}::${fold(name)}`)
        : undefined);
    const countsTowardSpend = isOrderCountedForRevenue(order);

    // Attach order spend/counts only to real/synced customers in public.customers;
    // do not invent synthetic customers from unverified/seeded order emails.
    if (existing) {
      if (countsTowardSpend) {
        existing.totalSpent += getOrderRevenueAmount(order);
        existing.orderCount += 1;
      }
      if (!existing.orgKeys.includes(order.orgKey)) {
        existing.orgKeys.push(order.orgKey);
      }
    }
  });

  return Array.from(map.values()).sort(
    (a, b) =>
      Math.max(b.accountBalance ?? 0, b.totalSpent) -
      Math.max(a.accountBalance ?? 0, a.totalSpent)
  );
}

export function buildOrderMilestones(
  status: OrderStatus,
  date: string
): OrderMilestone[] {
  const cleanDate = date || new Date().toISOString().slice(0, 10);
  if (status === "Cancelled" || status === "Returned / Refunded") {
    return [
      { stage: "Placed", timestamp: cleanDate },
      { stage: status, timestamp: cleanDate },
    ];
  }
  const idx = ORDER_STAGES.indexOf(status);
  const end = idx >= 0 ? idx : 1;
  return ORDER_STAGES.slice(0, end + 1).map((stage) => ({
    stage,
    timestamp: cleanDate,
  }));
}

export function normalizeOrderStatus(raw?: string | null): OrderStatus {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "cancelled" || value === "canceled") return "Cancelled";
  if (value.includes("return") || value.includes("refund")) {
    return "Returned / Refunded";
  }
  const matched = [
    ...ORDER_STAGES,
    "Returned / Refunded" as OrderStatus,
    "Cancelled" as OrderStatus,
  ].find((s) => s.toLowerCase() === value);
  if (matched) return matched;
  if (value === "completed" || value === "complete" || value === "delivered") {
    return "Delivered";
  }
  if (value === "pending" || value === "to pay" || value === "unpaid" || value === "placed") {
    return "Placed";
  }
  if (value === "confirmed" || value === "paid" || value === "to ship" || value === "packed") {
    return "Packed";
  }
  if (value === "shipped" || value === "to receive" || value === "in transit") {
    return "In Transit";
  }
  return "Processing";
}
