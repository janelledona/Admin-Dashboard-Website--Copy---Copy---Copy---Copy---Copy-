export type OrgKey = "org-1" | "org-2" | "org-3";
export type OrgCode = "ORG-1" | "ORG-2" | "ORG-3";
export type DataSource = "federated" | "central";

export type OrderStatus =
  | "Placed"
  | "Processing"
  | "Packed"
  | "Picked Up"
  | "In Transit"
  | "Out for Delivery"
  | "Delivered"
  | "Cancelled";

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
  createdAt?: string;
}

export interface Product {
  id: string;
  name: string;
  sku: string;
  price: number;
  cost: number;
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
  costTotal: number;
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
  orderId: string;
  customerName: string;
  date: string;
  reason: string;
  refundAmount: number;
  status: "Requested" | "Approved" | "Refunded" | "Rejected";
  restocked: boolean;
  orgKey?: OrgKey;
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
    if (o.status === "Cancelled") return;
    const d = (o.date || o.createdAt?.slice(0, 10) || "").slice(0, 10);
    if (!d) return;
    const rev = Number(o.total) || 0;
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
  orgSlug?: string;
}

export function mergeCustomersWithOrders(
  dbCustomers: Customer[],
  orders: Order[]
): Customer[] {
  const map = new Map<string, Customer>();

  dbCustomers.forEach((c) => {
    const codeKey =
      c.orgCode ??
      (c.organization ? orgKeyToCode(normalizeOrgKey(c.organization)) : "ORG-1");
    const key = `${codeKey}::${c.email.trim().toLowerCase() || c.id}`;
    map.set(key, {
      ...c,
      orgCode: codeKey,
      totalSpent: 0,
      orderCount: 0,
      orgKeys: c.organization ? [normalizeOrgKey(c.organization)] : [...c.orgKeys],
    });
  });

  orders.forEach((order) => {
    const email = (order.customerEmail || "").trim().toLowerCase();
    const name = (order.customerName || "Unknown Customer").trim();
    const codeKey = order.orgCode || orgKeyToCode(order.orgKey);
    const key = `${codeKey}::${email || name.toLowerCase()}`;

    const existing = map.get(key);
    const countsTowardSpend = order.status !== "Cancelled";

    // Attach order spend/counts only to real/synced customers in public.customers;
    // do not invent synthetic customers from unverified/seeded order emails.
    if (existing) {
      if (countsTowardSpend) {
        existing.totalSpent += Number(order.total) || 0;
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
  if (status === "Cancelled") {
    return [
      { stage: "Placed", timestamp: cleanDate },
      { stage: "Cancelled", timestamp: cleanDate },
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
  const matched = [...ORDER_STAGES, "Cancelled" as OrderStatus].find(
    (s) => s.toLowerCase() === value
  );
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
