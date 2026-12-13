import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import AdminQuickTools from "@/components/AdminQuickTools";
import ErrorBoundary from "@/components/ErrorBoundary";
import ModalForm from "@/components/ModalForm";
import Pagination from "@/components/Pagination";
import { useToast } from "@/components/ToastProvider";
import {
  auditExternalOrgs,
  fetchAccurateTotals,
  fetchDailySalesTotals,
  fetchOrgChartTotals,
  type AccurateOrgTotals,
  type DailySalesTotalRow,
  type OrgChartTotalRow,
} from "@/lib/federatedApi";
import {
  ChartsSkeletonRow,
  KpiSkeletonGrid,
  OrgCardsSkeleton,
  TableSkeleton,
} from "@/components/Skeletons";
import { useApp } from "@/context/useApp";
import {
  getDailySalesSeries,
  getInitials,
  ORDER_STAGES,
  ORG_META,
  orgCodeToKey,
  orgKeyToCode,
  type AppSettings,
  type Customer,
  type CustomerTier,
  type DateRangePreset,
  type LedgerTransaction,
  type Order,
  type OrderStatus,
  type OrgCode,
  type OrgKey,
} from "@/types/erp";

const OverviewCharts = lazy(() => import("@/components/OverviewCharts"));
const AdminTools = lazy(() => import("@/pages/AdminTools"));
const TransactionLedgerSection = lazy(
  () => import("@/components/TransactionLedgerSection")
);
const StaffAccountsSection = lazy(
  () => import("@/components/StaffAccountsSection")
);

const PHP = String.fromCharCode(0x20b1);

// ── Order Timeline (Super Admin) ──────────────────────────────────────────────

function OrderTimeline({
  order,
  onClose,
}: {
  order: Order;
  onClose: () => void;
}) {
  const stages = ORDER_STAGES;
  const currentIdx = stages.indexOf(order.status);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="relative w-full max-w-lg rounded-2xl p-6 z-10 overflow-y-auto max-h-[90vh]"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="font-semibold text-white">{order.orderNumber}</div>
            <div className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
              {order.customerName} · {order.date} · {order.organization}
            </div>
          </div>
          <button onClick={onClose} style={{ color: "#8888aa" }}>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {order.trackingNumber && (
          <div
            className="flex items-center justify-between px-3 py-2 rounded-xl mb-4"
            style={{ background: "#13131f" }}
          >
            <span className="text-xs" style={{ color: "#8888aa" }}>
              Tracking
            </span>
            <span
              className="font-mono text-xs font-semibold"
              style={{ color: "#8b5cf6" }}
            >
              {order.trackingNumber}
            </span>
          </div>
        )}

        <div className="flex flex-col gap-0 mb-5">
          {stages.map((stage, i) => {
            const milestone = order.milestones.find((m) => m.stage === stage);
            const isDone = order.status !== "Cancelled" && currentIdx >= i;
            const isCurrent = order.status === stage;
            if (order.status === "Cancelled" && !milestone) return null;
            return (
              <div key={stage} className="flex items-start gap-3">
                <div className="flex flex-col items-center">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-xs font-bold ${
                      isDone
                        ? "bg-emerald-500 text-white"
                        : "bg-white/10 text-white/30"
                    } ${isCurrent ? "ring-2 ring-emerald-400 ring-offset-1" : ""}`}
                  >
                    {isDone ? (
                      "✓"
                    ) : (
                      <span className="w-2 h-2 rounded-full bg-current opacity-40" />
                    )}
                  </div>
                  {i < stages.length - 1 && (
                    <div
                      className="w-0.5 h-6 mt-1"
                      style={{
                        background:
                          isDone && currentIdx > i ? "#34d399" : "#2e2e4a",
                      }}
                    />
                  )}
                </div>
                <div className="pb-2">
                  <div
                    className={`text-sm font-medium ${isDone ? "text-white" : ""}`}
                    style={isDone ? {} : { color: "#8888aa" }}
                  >
                    {stage}
                  </div>
                  {milestone && (
                    <div
                      className="text-xs mt-0.5"
                      style={{ color: "#8888aa" }}
                    >
                      {milestone.timestamp}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {order.status === "Cancelled" && (
            <div className="flex items-start gap-3">
              <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 bg-red-500/20 text-red-400">
                ✕
              </div>
              <div className="pb-2">
                <div className="text-sm font-semibold text-red-400">
                  Cancelled
                </div>
                <div className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
                  {order.date}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl p-3 mb-4" style={{ background: "#13131f" }}>
          <div className="flex justify-between text-xs mb-2">
            <span style={{ color: "#8888aa" }}>Customer Email</span>
            <span style={{ color: "#e8e8f0" }}>
              {order.customerEmail || "—"}
            </span>
          </div>
          <div className="flex justify-between text-xs mb-2">
            <span style={{ color: "#8888aa" }}>Source</span>
            <span className="uppercase font-mono text-[11px]" style={{ color: "#a78bfa" }}>
              {order.source ?? "central"}
            </span>
          </div>
          <div
            className="flex justify-between text-sm font-bold mt-2 pt-2"
            style={{ borderTop: "1px solid #2e2e4a" }}
          >
            <span className="text-white">Total</span>
            <span style={{ color: "#8b5cf6" }}>
              {PHP}
              {order.total.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="text-[11px] text-center" style={{ color: "#8888aa" }}>
          Read-only order tracking view
        </div>
      </div>
    </div>
  );
}

// ── Customer Profile Modal (CRM + Immutable Ledger History) ───────────────────

function CustomerProfileModal({
  customerName,
  customers,
  orders,
  transactions,
  onSaveCrm,
  onClose,
}: {
  customerName: string;
  customers: Customer[];
  orders: Order[];
  transactions: LedgerTransaction[];
  onSaveCrm: (
    id: string,
    input: { tierStatus?: CustomerTier; notes?: string }
  ) => Promise<{ error?: string }>;
  onClose: () => void;
}) {
  const toast = useToast();
  const profile =
    customers.find(
      (c) =>
        c.id === customerName ||
        c.name.toLowerCase() === customerName.toLowerCase()
    ) ?? null;

  const displayName = profile?.name ?? customerName;
  const [tierStatus, setTierStatus] = useState<CustomerTier>(
    profile?.tierStatus ?? "Active"
  );
  const [notes, setNotes] = useState<string>(profile?.notes ?? "");
  const [saving, setSaving] = useState(false);

  const custOrders = orders.filter(
    (o) =>
      o.customerName.toLowerCase() === displayName.toLowerCase() &&
      (!profile?.orgCode || o.orgCode === profile.orgCode)
  );
  const custTxns = transactions.filter(
    (t) =>
      (profile?.id && t.customerId === profile.id) ||
      t.customerName.toLowerCase() === displayName.toLowerCase()
  );

  const totalSpent = custOrders
    .filter((o) => o.status !== "Cancelled")
    .reduce((s, o) => s + o.total, 0);

  const orgBreakdown = (["org-1", "org-2", "org-3"] as OrgKey[])
    .map((k) => ({
      orgKey: k,
      spent: custOrders
        .filter((o) => o.orgKey === k && o.status !== "Cancelled")
        .reduce((s, o) => s + o.total, 0),
    }))
    .filter((d) => d.spent > 0);

  const STATUS_C: Record<string, string> = {
    Placed: "text-slate-400",
    Processing: "text-blue-400",
    Packed: "text-indigo-400",
    "Picked Up": "text-violet-400",
    "In Transit": "text-orange-400",
    "Out for Delivery": "text-amber-400",
    Delivered: "text-emerald-400",
    Cancelled: "text-red-400",
  };

  async function handleSaveCrm() {
    if (!profile || profile.id.startsWith("cust-")) return;
    setSaving(true);
    const res = await onSaveCrm(profile.id, { tierStatus, notes });
    setSaving(false);
    if (res.error) toast.error(res.error);
    else toast.success(`Saved CRM profile for ${displayName}.`);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div
        className="relative w-full max-w-lg rounded-2xl p-6 z-10 overflow-y-auto max-h-[90vh]"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <h3 className="font-semibold text-white">Customer CRM Profile</h3>
            {profile?.customerCode && (
              <div className="font-mono text-[11px] text-purple-300 mt-0.5">
                {profile.customerCode} · {profile.orgCode}
              </div>
            )}
          </div>
          <button onClick={onClose} style={{ color: "#8888aa" }}>
            ✕
          </button>
        </div>

        <div className="flex items-center gap-3 mb-5">
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-bold text-white"
            style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
          >
            {getInitials(displayName)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-white truncate">
              {displayName}
            </div>
            <div className="text-xs truncate" style={{ color: "#8888aa" }}>
              {profile?.email || custOrders[0]?.customerEmail || "—"}
              {profile?.phone ? ` · ${profile.phone}` : ""}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mb-4">
          <div
            className="rounded-xl p-3 text-center"
            style={{ background: "#13131f" }}
          >
            <div className="text-base font-bold font-mono text-emerald-400">
              {PHP}
              {(profile?.accountBalance ?? 0).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: "#8888aa" }}>
              Ledger Balance
            </div>
          </div>
          <div
            className="rounded-xl p-3 text-center"
            style={{ background: "#13131f" }}
          >
            <div
              className="text-base font-bold font-mono"
              style={{ color: "#8b5cf6" }}
            >
              {PHP}
              {totalSpent.toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: "#8888aa" }}>
              Order Volume
            </div>
          </div>
          <div
            className="rounded-xl p-3 text-center"
            style={{ background: "#13131f" }}
          >
            <div className="text-base font-bold" style={{ color: "#14b8a6" }}>
              {custTxns.length} / {custOrders.length}
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: "#8888aa" }}>
              Txns / Orders
            </div>
          </div>
        </div>

        {profile && !profile.id.startsWith("cust-") && (
          <div
            className="rounded-xl p-3.5 mb-4 flex flex-col gap-2.5"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                CRM Tier &amp; Notes
              </span>
              <select
                value={tierStatus}
                onChange={(e) => setTierStatus(e.target.value as CustomerTier)}
                className="px-2.5 py-1 rounded-lg text-xs text-white outline-none"
                style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
              >
                {["Active", "VIP", "Inactive", "Flagged"].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Customer preferences or CRM notes..."
              className="w-full px-3 py-2 rounded-lg text-xs text-white outline-none resize-none"
              style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveCrm()}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50"
                style={{ background: "#8b5cf6" }}
              >
                {saving ? "Saving…" : "Save CRM Info"}
              </button>
            </div>
          </div>
        )}

        {orgBreakdown.length > 0 && (
          <div className="flex gap-2 mb-4">
            {orgBreakdown.map(({ orgKey, spent }) => (
              <div
                key={orgKey}
                className="flex-1 rounded-xl p-2.5 text-center"
                style={{ background: `${ORG_META[orgKey].color}20` }}
              >
                <div
                  className="text-sm font-bold"
                  style={{ color: ORG_META[orgKey].color }}
                >
                  {PHP}
                  {spent.toLocaleString()}
                </div>
                <div className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
                  {ORG_META[orgKey].shortLabel}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="font-medium text-xs mb-2" style={{ color: "#8888aa" }}>
          IMMUTABLE LEDGER HISTORY ({custTxns.length})
        </div>
        <div className="flex flex-col gap-2 mb-4 max-h-40 overflow-y-auto">
          {custTxns.length === 0 ? (
            <div className="text-xs py-2" style={{ color: "#8888aa" }}>
              No ledger transactions logged yet.
            </div>
          ) : (
            custTxns.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl"
                style={{ background: "#13131f" }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-mono text-purple-300 truncate">
                    {t.transactionCode}
                  </div>
                  <div className="text-[11px] truncate text-white">
                    {t.type} · {t.description}
                  </div>
                </div>
                <div className="text-right shrink-0 ml-2">
                  <div
                    className={`font-mono text-xs font-bold ${
                      t.amount < 0 ? "text-red-400" : "text-emerald-400"
                    }`}
                  >
                    {t.amount < 0 ? `-${PHP}` : PHP}
                    {Math.abs(t.amount).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                  <div className="text-[10px]" style={{ color: "#8888aa" }}>
                    {t.status}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="font-medium text-xs mb-2" style={{ color: "#8888aa" }}>
          ORDER HISTORY ({custOrders.length})
        </div>
        <div className="flex flex-col gap-2">
          {custOrders.map((o) => (
            <div
              key={o.id}
              className="flex items-center justify-between px-3 py-2.5 rounded-xl"
              style={{ background: "#13131f" }}
            >
              <div>
                <div className="text-xs font-mono" style={{ color: "#8888aa" }}>
                  {o.orderNumber}
                </div>
                <div className="text-xs mt-0.5 text-white">{o.date}</div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className="font-mono text-xs font-semibold"
                  style={{ color: "#8b5cf6" }}
                >
                  {PHP}
                  {o.total.toLocaleString()}
                </span>
                <span className={`text-xs ${STATUS_C[o.status] ?? "text-white"}`}>
                  {o.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const NAV = [
  {
    id: "overview",
    label: "Overview",
    icon: "M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  },
  {
    id: "organizations",
    label: "Organizations",
    icon: "M3 21h18M3 7v14M21 7v14M6 7V3h12v4M6 11h3m-3 4h3m6-4h3m-3 4h3",
  },
  {
    id: "inventory",
    label: "Inventory",
    icon: "M4 7h16M6 7v13h12V7M9 7V4h6v3M9 12h6M9 16h6",
  },
  {
    id: "procurement",
    label: "Procurement",
    icon: "M3 7h18M5 7l1-3h12l1 3M6 10v10h12V10",
  },
  {
    id: "orders",
    label: "All Orders",
    icon: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0",
  },
  {
    id: "returns",
    label: "Returns & Refunds",
    icon: "M4 12a8 8 0 1 0 3-6M4 5v7h7",
  },
  {
    id: "customers",
    label: "Customer Accounts",
    icon: "M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  },
  {
    id: "finance",
    label: "Finance & Reports",
    icon: "M4 19V5M4 19h17M8 16v-4M12 16V8M16 16v-6",
  },
  
  {
    id: "employees",
    label: "Staff Accounts",
    icon: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  },
  {
    id: "security",
    label: "Security & Audit",
    icon: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  },
  {
    id: "notifications",
    label: "Notifications",
    icon: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
  },
  {
    id: "settings",
    label: "Settings",
    icon: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 1.7-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V20h-2.4v-.2a1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.88.34l-.06.06-1.7-1.7.06-.06A1.7 1.7 0 0 0 8.46 15a1.7 1.7 0 0 0-1.56-1.03H6v-2.4h.9A1.7 1.7 0 0 0 8.46 10a1.7 1.7 0 0 0-.34-1.88l-.06-.06 1.7-1.7.06.06a1.7 1.7 0 0 0 1.88.34A1.7 1.7 0 0 0 12.73 5.2V5h2.4v.2a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.06-.06 1.7 1.7-.06.06A1.7 1.7 0 0 0 19.4 10c.25.62.85 1.03 1.52 1.03H21v2.4h-.08c-.67 0-1.27.41-1.52 1.03z",
  },
];

// ── Icons & Nav ───────────────────────────────────────────────────────────────

const Icon = ({ d, size = 16 }: { d: string; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d={d} />
  </svg>
);

function ProductThumbnail({
  src,
  name,
  color,
  sizeClass = "w-9 h-9",
}: {
  src?: string;
  name: string;
  color: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const trimmed = (src ?? "").trim();
  const isUrlLike =
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("/");
  const isEmoji = !isUrlLike && trimmed.length > 0 && trimmed.length <= 6;

  if (isEmoji) {
    return (
      <div
        className={`${sizeClass} rounded-lg flex items-center justify-center text-base shrink-0`}
        style={{ background: `${color}22`, border: `1px solid ${color}40` }}
        title={name}
      >
        {trimmed}
      </div>
    );
  }

  if (!trimmed || !isUrlLike || failed) {
    return (
      <div
        className={`${sizeClass} rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0`}
        style={{
          background: `${color}22`,
          border: `1px solid ${color}40`,
          color,
        }}
        title={name}
      >
        {getInitials(name)}
      </div>
    );
  }

  return (
    <img
      src={trimmed}
      alt={name}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-lg object-cover shrink-0`}
    />
  );
}



// ── Main Component ────────────────────────────────────────────────────────────

export default function SuperAdmin() {
  const {
    currentUser,
    logout,
    organizations,
    selectedOrgSlug,
    setSelectedOrgSlug,
    createOrg,
    products,
    orders: allOrders,
    dateFilteredOrders: orders,
    customers,
    transactions,
    addCustomer,
    updateCustomerCrm,
    staffProfiles,
    dataSource,
    dataLoading,
    dataError,
    orgHealth,
    realtimeConnected,
    lastSyncedAt,
    syncingOrgs,
    syncOrgsNow,
    refreshData,
    datePreset,
    setDatePreset,
    customFrom,
    setCustomFrom,
    customTo,
    setCustomTo,
    notifications,
    addNotification,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    appSettings,
    saveAppSettings,
  } = useApp();

  const toast = useToast();
  const navigate = useNavigate();
  const [activeNav, setActiveNav] = useState("overview");
  const [trackingOrderId, setTrackingOrderId] = useState<string | null>(null);
  const [profileCustomer, setProfileCustomer] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<null | "customer" | "alert">(
    null
  );

  // Pagination state per table
  const [invPage, setInvPage] = useState(1);
  const [invPageSize, setInvPageSize] = useState(25);
  const [ordPage, setOrdPage] = useState(1);
  const [ordPageSize, setOrdPageSize] = useState(25);
  const [custPage, setCustPage] = useState(1);
  const [custPageSize, setCustPageSize] = useState(25);

  // Organizations tab create form
  const [showAddOrg, setShowAddOrg] = useState(false);
  const [orgFormError, setOrgFormError] = useState("");
  const [orgSaving, setOrgSaving] = useState(false);

  // Filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatus, setOrderStatus] = useState<"all" | OrderStatus>("all");
  const [orderSort, setOrderSort] = useState<
    "newest" | "oldest" | "highest" | "lowest"
  >("newest");

  const [inventorySearch, setInventorySearch] = useState("");
  const [inventoryOrgKey, setInventoryOrgKey] = useState<"all" | OrgKey>("all");
  const [inventoryStock, setInventoryStock] = useState<"all" | "low" | "out">(
    "all"
  );

  const [customerSearch, setCustomerSearch] = useState("");
  const [customerSort, setCustomerSort] = useState<
    "balance" | "spending" | "orders" | "name"
  >("balance");

  // Settings (persisted directly to Supabase public.settings via AppContext)
  const [settingsTab, setSettingsTab] = useState<
    "general" | "stores" | "notifications" | "security" | "appearance" | "commerce"
  >("general");
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(appSettings);

  const [realTotals, setRealTotals] = useState<AccurateOrgTotals | null>(null);
  const [orgChartTotals, setOrgChartTotals] = useState<OrgChartTotalRow[]>([]);
  const [dbDailySeries, setDbDailySeries] = useState<DailySalesTotalRow[]>([]);
  const [sourceAuditLoading, setSourceAuditLoading] = useState(false);
  const [sourceAuditResult, setSourceAuditResult] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadTotals() {
      const [totals, chartRows, dailyRows] = await Promise.all([
        fetchAccurateTotals(selectedOrgSlug),
        fetchOrgChartTotals(),
        fetchDailySalesTotals(selectedOrgSlug),
      ]);
      if (cancelled) return;
      if (totals) setRealTotals(totals);
      if (chartRows.length > 0) setOrgChartTotals(chartRows);
      setDbDailySeries(dailyRows);
    }
    void loadTotals();
    return () => {
      cancelled = true;
    };
  }, [selectedOrgSlug, lastSyncedAt, orders.length, products.length]);

  useEffect(() => {
    setSettings(appSettings);
  }, [appSettings]);

  function updateSetting<K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setSettingsSaved(false);
  }

  async function saveSettings() {
    const { error } = await saveAppSettings(settings);
    if (!error) {
      setSettingsSaved(true);
      toast.success("Settings saved to Supabase.");
      window.setTimeout(() => setSettingsSaved(false), 2500);
    } else {
      toast.error(`Failed to save settings: ${error}`);
    }
  }

  async function handleSyncOrgs() {
    const res = await syncOrgsNow();
    if (res.error) {
      toast.error(res.error);
    } else {
      toast.success(
        `Synced ${res.synced?.products ?? 0} products, ${res.synced?.orders ?? 0} orders, and ${res.synced?.customers ?? 0} customers.`
      );
    }
  }

  async function handleCreateOrg(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setOrgFormError("");
    setOrgSaving(true);
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") || "").trim();
    const slug = String(fd.get("slug") || name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const orgKey = (fd.get("orgKey") as OrgKey) || "org-1";
    const fdwSchema = String(fd.get("fdwSchema") || "").trim();

    const { error } = await createOrg({ name, slug, orgKey, fdwSchema });
    setOrgSaving(false);

    if (error) {
      setOrgFormError(error);
      return;
    }
    setShowAddOrg(false);
  }

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  if (!currentUser || currentUser.role !== "superadmin") {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: "#13131f" }}
      >
        <div className="text-center">
          <p className="text-white mb-4">Access denied.</p>
          <Link to="/login" className="text-purple-400 underline">
            Go to login
          </Link>
        </div>
      </div>
    );
  }

  const activeOrg = organizations.find((o) => o.slug === selectedOrgSlug);
  const trackingOrder = trackingOrderId
    ? orders.find((o) => o.id === trackingOrderId) ?? null
    : null;

  const useDbOverview = datePreset === "all" && realTotals !== null;
  const fallbackActiveOrders = orders.filter((o) => o.status !== "Cancelled");
  const totalRevenue = useDbOverview
    ? realTotals.total_revenue
    : fallbackActiveOrders.reduce((s, o) => s + o.total, 0);
  const totalOrders = useDbOverview ? realTotals.total_orders : orders.length;
  const deliveredOrdersCount = useDbOverview
    ? realTotals.delivered_orders
    : orders.filter((o) => o.status === "Delivered").length;
  const activeOrdersCount = useDbOverview
    ? realTotals.active_orders
    : fallbackActiveOrders.length;
  const pendingOrdersCount = useDbOverview
    ? realTotals.pending_orders
    : orders.filter((o) => o.status === "Placed").length;
  const cancelledOrders = useDbOverview
    ? realTotals.cancelled_orders
    : orders.filter((o) => o.status === "Cancelled").length;

  const totalProducts = useDbOverview ? realTotals.total_products : products.length;
  const lowStockCount = useDbOverview
    ? realTotals.low_stock_count
    : products.filter((p) => p.stock > 0 && p.stock <= p.reorderLevel).length;
  const outOfStockCount = useDbOverview
    ? realTotals.out_of_stock_count
    : products.filter((p) => p.stock === 0).length;
  const inventoryValue = useDbOverview
    ? realTotals.inventory_value
    : products.reduce((sum, p) => sum + p.price * p.stock, 0);
  const overviewCustomerCount = useDbOverview
    ? realTotals.total_customers
    : (selectedOrgSlug === "all"
        ? customers
        : customers.filter(
            (c) =>
              c.orgCode ===
              (activeOrg?.orgCode ?? orgKeyToCode(selectedOrgSlug as OrgKey))
          )
      ).length;
  const fallbackNonPendingOrders = fallbackActiveOrders.filter(
    (o) => o.status !== "Placed"
  );
  const netMerchandiseSales = useDbOverview
    ? realTotals.net_merchandise_sales
    : fallbackNonPendingOrders.reduce(
        (s, o) =>
          s +
          (o.subtotal !== undefined
            ? o.subtotal
            : Math.max(0, o.total - (o.deliveryFee ?? 0))),
        0
      );
  const activeExclPendingOrders = useDbOverview
    ? realTotals.active_excl_pending_orders
    : fallbackNonPendingOrders.length;
  const averageOrderValue = activeOrdersCount
    ? totalRevenue / activeOrdersCount
    : 0;

  const orgRevenue = (["org-1", "org-2", "org-3"] as OrgKey[]).map((k) => {
    const matchedOrg = organizations.find((o) => o.orgKey === k);
    const code = matchedOrg?.orgCode ?? orgKeyToCode(k);
    const sqlRow =
      datePreset === "all"
        ? orgChartTotals.find((r) => r.org_code === code)
        : undefined;
    const orgOrders = orders.filter((o) => o.orgKey === k);
    const rev = sqlRow
      ? sqlRow.total_revenue
      : orgOrders
          .filter((o) => o.status !== "Cancelled")
          .reduce((s, o) => s + o.total, 0);
    const netSales = sqlRow
      ? sqlRow.net_merchandise_sales
      : orgOrders
          .filter((o) => o.status !== "Cancelled" && o.status !== "Placed")
          .reduce(
            (s, o) =>
              s +
              (o.subtotal !== undefined
                ? o.subtotal
                : Math.max(0, o.total - (o.deliveryFee ?? 0))),
            0
          );
    const netCount = sqlRow
      ? sqlRow.active_excl_pending_orders
      : orgOrders.filter(
          (o) => o.status !== "Cancelled" && o.status !== "Placed"
        ).length;
    return {
      orgKey: k,
      label: matchedOrg?.name ?? ORG_META[k].shortLabel,
      shortLabel: ORG_META[k].shortLabel,
      code,
      color: ORG_META[k].color,
      revenue: rev,
      netSales,
      netCount,
      products: sqlRow
        ? sqlRow.total_products
        : products.filter((p) => p.orgKey === k).length,
      orders: sqlRow ? sqlRow.total_orders : orgOrders.length,
      orgSlug: matchedOrg?.slug,
    };
  });

  const dailySeries =
    datePreset === "all" && dbDailySeries.length > 0
      ? dbDailySeries
      : getDailySalesSeries(orders);

  // Live Filtered Inventory
  const filteredInventory = products.filter((product) => {
    const search = inventorySearch.toLowerCase().trim();
    const matchesSearch =
      !search ||
      product.name.toLowerCase().includes(search) ||
      product.sku.toLowerCase().includes(search) ||
      product.category.toLowerCase().includes(search) ||
      product.organization.toLowerCase().includes(search) ||
      product.orgCode.toLowerCase().includes(search);

    const matchesOrg =
      inventoryOrgKey === "all" || product.orgKey === inventoryOrgKey;

    const matchesStock =
      inventoryStock === "all" ||
      (inventoryStock === "low" &&
        product.stock > 0 &&
        product.stock <= product.reorderLevel) ||
      (inventoryStock === "out" && product.stock === 0);

    return matchesSearch && matchesOrg && matchesStock;
  });

  // Live Filtered Orders
  const filteredOrders = [...orders]
    .filter((order) => {
      const search = orderSearch.toLowerCase().trim();
      const matchesSearch =
        !search ||
        order.orderNumber.toLowerCase().includes(search) ||
        order.customerName.toLowerCase().includes(search) ||
        order.customerEmail.toLowerCase().includes(search) ||
        order.organization.toLowerCase().includes(search) ||
        order.orgCode.toLowerCase().includes(search);

      const matchesStatus =
        orderStatus === "all" || order.status === orderStatus;

      return matchesSearch && matchesStatus;
    })
    .sort((a, b) => {
      if (orderSort === "highest") return b.total - a.total;
      if (orderSort === "lowest") return a.total - b.total;
      const dateA = new Date(a.date).getTime() || 0;
      const dateB = new Date(b.date).getTime() || 0;
      return orderSort === "newest" ? dateB - dateA : dateA - dateB;
    });

  // Live Filtered Customers (respects top Organization Filter Bar)
  const scopedCustomers = activeOrg
    ? customers.filter(
        (c) =>
          (c.orgCode ?? "ORG-1") === activeOrg.orgCode ||
          c.orgKeys.includes(activeOrg.orgKey)
      )
    : customers;

  const filteredCustomers = [...scopedCustomers]
    .filter((customer) => {
      const search = customerSearch.toLowerCase().trim();
      return (
        !search ||
        customer.name.toLowerCase().includes(search) ||
        customer.email.toLowerCase().includes(search) ||
        (customer.customerCode ?? "").toLowerCase().includes(search) ||
        (customer.orgCode ?? "").toLowerCase().includes(search)
      );
    })
    .sort((a, b) => {
      if (customerSort === "orders") return b.orderCount - a.orderCount;
      if (customerSort === "name") return a.name.localeCompare(b.name);
      if (customerSort === "spending") return b.totalSpent - a.totalSpent;
      return (b.accountBalance ?? 0) - (a.accountBalance ?? 0);
    });

  const customerRevenue = scopedCustomers.reduce(
    (sum, c) => sum + c.totalSpent,
    0
  );
  const averageCustomerSpend =
    scopedCustomers.length > 0 ? customerRevenue / scopedCustomers.length : 0;
  const averageOrdersPerCustomer =
    scopedCustomers.length > 0
      ? scopedCustomers.reduce((sum, c) => sum + c.orderCount, 0) /
        scopedCustomers.length
      : 0;

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{ background: "#13131f", fontFamily: "'Inter', sans-serif" }}
    >
      {/* Mobile overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`flex flex-col w-56 shrink-0 fixed lg:static inset-y-0 left-0 z-50 transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } lg:translate-x-0`}
        style={{ background: "#1c1c2e", borderRight: "1px solid #2e2e4a" }}
      >
        <div
          className="flex items-center gap-3 px-5 py-5"
          style={{ borderBottom: "1px solid #2e2e4a" }}
        >
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold shrink-0"
            style={{ background: "linear-gradient(135deg,#8b5cf6,#14b8a6)" }}
          >
            {(appSettings.businessName || "S").slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm text-white truncate">
              {appSettings.businessName || "Sari-Smart"}
            </div>
            <div className="text-xs truncate" style={{ color: "#8888aa" }}>
              {appSettings.tagline || "Super Admin"}
            </div>
          </div>
        </div>

        <nav className="flex flex-col gap-1 p-3 flex-1 overflow-y-auto">
          {NAV.map(({ id, label, icon }) => (
            <button
              key={id}
              onClick={() => {
                setActiveNav(id);
                setSidebarOpen(false);
              }}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left"
              style={
                activeNav === id
                  ? { background: "#8b5cf622", color: "#a78bfa" }
                  : { color: "#8888aa" }
              }
            >
              <Icon d={icon} size={15} />
              {label}
            </button>
          ))}
        </nav>

        <div className="p-3" style={{ borderTop: "1px solid #2e2e4a" }}>
          <div
            className="flex items-center gap-2.5 px-3 py-2 rounded-xl mb-2"
            style={{ background: "#13131f" }}
          >
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
              style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
            >
              {currentUser.avatar}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                {currentUser.name}
              </div>
              <div className="text-xs truncate" style={{ color: "#8888aa" }}>
                {currentUser.email}
              </div>
            </div>
          </div>
          <button
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all hover:opacity-80"
            style={{ color: "#f87171", background: "#f8717115" }}
          >
            <Icon
              d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"
              size={14}
            />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header
          className="flex items-center justify-between gap-4 px-6 py-4 shrink-0"
          style={{ borderBottom: "1px solid #2e2e4a", background: "#13131f" }}
        >
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-white hover:bg-white/5"
              aria-label="Open menu"
            >
              ☰
            </button>
            <div>
              <h1 className="text-base font-semibold text-white">
                {NAV.find((n) => n.id === activeNav)?.label ?? "Dashboard"}
              </h1>
              <p className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
                {activeOrg ? `Filtered: ${activeOrg.name}` : "Global View · All Organizations"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void handleSyncOrgs()}
              disabled={syncingOrgs}
              title="Pull live products, orders & customers from Org 1–3 into central Supabase for full-text search and CSV exports"
              className="h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50"
              style={{
                background: "#14b8a620",
                border: "1px solid #14b8a640",
                color: "#2dd4bf",
              }}
            >
              <span className={syncingOrgs ? "animate-spin inline-block" : ""}>
                ⇄
              </span>
              {syncingOrgs ? "Syncing Orgs…" : "Sync Orgs"}
            </button>

            <button
              onClick={() => void refreshData()}
              disabled={dataLoading}
              className="h-9 px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:bg-white/5 disabled:opacity-50"
              style={{
                border: "1px solid #2e2e4a",
                color: "#c4b5fd",
              }}
            >
              <span className={dataLoading ? "animate-spin inline-block" : ""}>
                ↻
              </span>
              {dataLoading ? "Syncing…" : "Refresh"}
            </button>

            <AdminQuickTools
              onNavigate={setActiveNav}
              onOpenOrder={(o) => setTrackingOrderId(o.id)}
              onOpenCustomer={setProfileCustomer}
            />

            <div
              className="hidden xl:flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-xl"
              style={{
                background: realtimeConnected ? "#10b98120" : "#2e2e4a80",
                color: realtimeConnected ? "#34d399" : "#8888aa",
              }}
              title={
                lastSyncedAt
                  ? `Last synced at ${lastSyncedAt}`
                  : "Supabase Realtime channel"
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  realtimeConnected
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-slate-400"
                }`}
              />
              {realtimeConnected ? "Realtime Live" : "Connecting…"}
            </div>

            <div
              className="hidden xl:flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-xl"
              style={{
                background:
                  dataSource === "federated" ? "#10b98120" : "#8b5cf620",
                color: dataSource === "federated" ? "#34d399" : "#a78bfa",
              }}
              title={
                dataSource === "federated"
                  ? "Reading via encrypted org-proxy Edge Function"
                  : "Reading central Supabase tables (synced via org-webhook)"
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  dataSource === "federated" ? "bg-emerald-400" : "bg-purple-400"
                }`}
              />
              {dataSource === "federated" ? "Secure Proxy" : "Central DB"}
            </div>
          </div>
        </header>

        {/* Global Organization Filter Bar */}
        <div
          className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0"
          style={{ background: "#171726", borderBottom: "1px solid #2e2e4a" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider mr-1"
              style={{ color: "#8888aa" }}
            >
              Organization:
            </span>
            <button
              onClick={() => setSelectedOrgSlug("all")}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold transition-all"
              style={
                selectedOrgSlug === "all"
                  ? { background: "#8b5cf6", color: "#ffffff" }
                  : {
                      background: "#1c1c2e",
                      color: "#8888aa",
                      border: "1px solid #2e2e4a",
                    }
              }
            >
              All Organizations ({organizations.length})
            </button>
            {organizations.map((org) => {
              const active = selectedOrgSlug === org.slug;
              const color = ORG_META[org.orgKey].color;
              return (
                <button
                  key={org.id}
                  onClick={() => setSelectedOrgSlug(org.slug)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2"
                  style={
                    active
                      ? { background: color, color: "#ffffff" }
                      : {
                          background: "#1c1c2e",
                          color: "#d4d4e8",
                          border: "1px solid #2e2e4a",
                        }
                  }
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ background: active ? "#ffffff" : color }}
                  />
                  {org.name}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "#8888aa" }}
            >
              Range:
            </span>
            <select
              value={datePreset}
              onChange={(e) => {
                setDatePreset(e.target.value as DateRangePreset);
                setOrdPage(1);
              }}
              className="px-2.5 py-1.5 rounded-xl text-xs text-white outline-none"
              style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
            >
              <option value="all">All Time</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="this_month">This Month</option>
              <option value="custom">Custom Range</option>
            </select>

            {datePreset === "custom" && (
              <>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl text-xs text-white outline-none"
                  style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
                />
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl text-xs text-white outline-none"
                  style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
                />
              </>
            )}

            {activeOrg && (
              <button
                onClick={() => setSelectedOrgSlug("all")}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl hover:opacity-90"
                style={{
                  background: `${ORG_META[activeOrg.orgKey].color}25`,
                  color: ORG_META[activeOrg.orgKey].color,
                }}
              >
                {activeOrg.name} · Reset
              </button>
            )}
          </div>
        </div>

        <main
          className={`flex-1 overflow-y-auto ${appSettings.compactLayout ? "p-4" : "p-6"}`}
        >
          {orgHealth.some((h) => h.status === "offline") && (
            <div
              className="mb-5 px-4 py-3 rounded-xl text-xs flex flex-wrap items-center justify-between gap-3"
              style={{
                background: "#f59e0b20",
                border: "1px solid #f59e0b50",
                color: "#fcd34d",
              }}
            >
              <span>
                Offline organization(s):{" "}
                {orgHealth
                  .filter((h) => h.status === "offline")
                  .map((h) => `${h.label}${h.error ? ` (${h.error})` : ""}`)
                  .join(" · ")}{" "}
                — remaining organizations are still displaying normally.
              </span>
              <button
                onClick={() => void refreshData()}
                className="px-2.5 py-1 rounded-lg font-semibold bg-amber-500/20 text-amber-200"
              >
                Retry Sync
              </button>
            </div>
          )}

          {dataError && (
            <div
              className="mb-5 px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-3"
              style={{
                background: "#f8717120",
                border: "1px solid #f8717140",
                color: "#fca5a5",
              }}
            >
              <span>Supabase sync notice: {dataError}</span>
              <button
                onClick={() => void refreshData()}
                className="px-2.5 py-1 rounded-lg font-semibold bg-red-500/20 text-red-300"
              >
                Retry
              </button>
            </div>
          )}

          <ErrorBoundary
            key={activeNav}
            section={NAV.find((n) => n.id === activeNav)?.label ?? "Dashboard"}
            onRetry={() => void refreshData()}
          >
          {/* ── OVERVIEW ── */}
          {activeNav === "overview" && dataLoading && orders.length === 0 && products.length === 0 && (
            <div className="flex flex-col gap-6 w-full">
              <KpiSkeletonGrid count={4} />
              <ChartsSkeletonRow />
              <OrgCardsSkeleton />
            </div>
          )}
          {activeNav === "overview" && !(dataLoading && orders.length === 0 && products.length === 0) && (
            <div className="flex flex-col gap-6 w-full">
              <div>
                <h2 className="text-xl font-bold text-white">
                  {activeOrg ? `${activeOrg.name} Overview` : "Global Overview"}
                </h2>
                <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                  Live revenue, orders, inventory, and customer insights from
                  Supabase ({dataSource === "federated" ? "FDW federated schemas" : "central tables"}).
                </p>
              </div>

              {/* Stat cards row 1 */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  {
                    label: "Total Revenue",
                    value: `${PHP}${totalRevenue.toLocaleString()}`,
                    sub: `${deliveredOrdersCount} delivered · ${pendingOrdersCount} pending · ${activeOrdersCount} active`,
                    extra: `Excl. Pending & Delivery: ${PHP}${netMerchandiseSales.toLocaleString()} (${activeExclPendingOrders} orders)`,
                    color: "#8b5cf6",
                  },
                  {
                    label: "Total Orders",
                    value: totalOrders.toString(),
                    sub: `${deliveredOrdersCount} delivered · ${pendingOrdersCount} pending`,
                    color: "#14b8a6",
                  },
                  {
                    label: "Total Products",
                    value: totalProducts.toString(),
                    sub: activeOrg ? `in ${activeOrg.name}` : `across ${organizations.length || 3} organizations`,
                    color: "#f59e0b",
                  },
                  {
                    label: "Customers",
                    value: overviewCustomerCount.toString(),
                    sub: "synced registered & verified buyers",
                    color: "#5b8def",
                  },
                ].map(({ label, value, sub, extra, color }) => (
                  <div
                    key={label}
                    className="rounded-2xl p-5"
                    style={{
                      background: "#1c1c2e",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <div className="text-xs mb-3" style={{ color: "#8888aa" }}>
                      {label}
                    </div>
                    <div className="text-3xl font-bold" style={{ color }}>
                      {value}
                    </div>
                    <div
                      className="text-xs mt-1.5"
                      style={{ color: "#8888aa" }}
                    >
                      {sub}
                    </div>
                    {extra && (
                      <div
                        className="text-[11px] mt-1 font-medium"
                        style={{ color: "#c4b5fd" }}
                      >
                        {extra}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Stat cards row 2 */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  {
                    label: "Inventory Value",
                    value: `${PHP}${inventoryValue.toLocaleString()}`,
                    sub: `${totalProducts} SKUs`,
                    color: "#5b8def",
                  },
                  {
                    label: "Low Stock",
                    value: String(lowStockCount),
                    sub: `${outOfStockCount} out of stock`,
                    color: "#f59e0b",
                  },
                  {
                    label: "Average Order",
                    value: `${PHP}${averageOrderValue.toLocaleString(undefined, {
                      maximumFractionDigits: 0,
                    })}`,
                    sub: "active orders",
                    color: "#22c55e",
                  },
                  {
                    label: "Cancelled",
                    value: String(cancelledOrders),
                    sub: `${
                      totalOrders
                        ? ((cancelledOrders / totalOrders) * 100).toFixed(1)
                        : "0.0"
                    }% of all orders`,
                    color: "#ef4444",
                  },
                ].map(({ label, value, sub, color }) => (
                  <div
                    key={label}
                    className="rounded-2xl p-5"
                    style={{
                      background: "#1c1c2e",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <div className="text-xs mb-3" style={{ color: "#8888aa" }}>
                      {label}
                    </div>
                    <div className="text-2xl font-bold" style={{ color }}>
                      {value}
                    </div>
                    <div
                      className="text-xs mt-1.5"
                      style={{ color: "#8888aa" }}
                    >
                      {sub}
                    </div>
                  </div>
                ))}
              </div>

              {/* Charts row (lazy-loaded Recharts chunk) */}
              <Suspense fallback={<ChartsSkeletonRow />}>
                <OverviewCharts
                  dailySeries={dailySeries}
                  orgRevenue={orgRevenue}
                  scopeLabel={activeOrg ? activeOrg.name : "All Organizations"}
                />
              </Suspense>

              {/* Organization Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {orgRevenue.map(
                  ({
                    orgKey,
                    label,
                    shortLabel,
                    code,
                    color,
                    revenue,
                    netSales,
                    netCount,
                    products: prodCount,
                    orders: orderCount,
                    orgSlug,
                  }) => (
                    <div
                      key={orgKey}
                      className="rounded-2xl p-5"
                      style={{
                        background: "#1c1c2e",
                        border: "1px solid #2e2e4a",
                      }}
                    >
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <div className="text-sm font-semibold text-white">
                            {label}
                          </div>
                          <div
                            className="text-xs mt-1"
                            style={{ color: "#8888aa" }}
                          >
                            {code} · {shortLabel}
                          </div>
                        </div>
                        <span
                          className="px-2.5 py-1 rounded-xl text-[11px] font-semibold"
                          style={{ background: `${color}20`, color }}
                        >
                          Read-Only
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div
                          className="rounded-xl p-3 text-center"
                          style={{ background: "#13131f" }}
                        >
                          <div
                            className="text-base font-bold"
                            style={{ color }}
                          >
                            {PHP}
                            {revenue.toLocaleString()}
                          </div>
                          <div
                            className="text-[11px] mt-1"
                            style={{ color: "#8888aa" }}
                          >
                            Revenue
                          </div>
                          <div
                            className="text-[10px] mt-0.5 truncate"
                            style={{ color: "#a5b4fc" }}
                            title={`Excl. Pending & Delivery (${netCount} orders)`}
                          >
                            Net: {PHP}{netSales.toLocaleString()}
                          </div>
                        </div>
                        <div
                          className="rounded-xl p-3 text-center"
                          style={{ background: "#13131f" }}
                        >
                          <div
                            className="text-base font-bold"
                            style={{ color }}
                          >
                            {prodCount}
                          </div>
                          <div
                            className="text-[11px] mt-1"
                            style={{ color: "#8888aa" }}
                          >
                            Products
                          </div>
                        </div>
                        <div
                          className="rounded-xl p-3 text-center"
                          style={{ background: "#13131f" }}
                        >
                          <div
                            className="text-base font-bold"
                            style={{ color }}
                          >
                            {orderCount}
                          </div>
                          <div
                            className="text-[11px] mt-1"
                            style={{ color: "#8888aa" }}
                          >
                            Orders
                          </div>
                        </div>
                      </div>

                      {orgSlug && (
                        <button
                          onClick={() =>
                            setSelectedOrgSlug(
                              selectedOrgSlug === orgSlug ? "all" : orgSlug
                            )
                          }
                          className="w-full mt-3 py-2 rounded-xl text-xs font-medium hover:bg-white/5"
                          style={{
                            border: "1px solid #2e2e4a",
                            color: "#c4b5fd",
                          }}
                        >
                          {selectedOrgSlug === orgSlug
                            ? "Show All Organizations"
                            : `Filter Dashboard by ${label}`}
                        </button>
                      )}
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {/* ── INVENTORY ── */}
          {activeNav === "inventory" && dataLoading && products.length === 0 && (
            <div className="flex flex-col gap-6 w-full">
              <KpiSkeletonGrid count={4} />
              <TableSkeleton rows={6} />
            </div>
          )}
          {activeNav === "inventory" && !(dataLoading && products.length === 0) && (
            <div className="flex flex-col gap-6 w-full">
              <div>
                <h2 className="text-xl font-bold text-white">Inventory</h2>
                <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                  Read-only live stock monitoring across{" "}
                  {activeOrg ? activeOrg.name : "all organizations"}.
                </p>
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  {
                    label: "Total Products",
                    value: products.length,
                    color: "#8b5cf6",
                  },
                  {
                    label: "Low Stock",
                    value: lowStockCount,
                    color: "#f59e0b",
                  },
                  {
                    label: "Out of Stock",
                    value: outOfStockCount,
                    color: "#f87171",
                  },
                  {
                    label: "Stock Units",
                    value: products.reduce((sum, p) => sum + p.stock, 0),
                    color: "#14b8a6",
                  },
                ].map(({ label, value, color }) => (
                  <div
                    key={label}
                    className="rounded-2xl p-5"
                    style={{
                      background: "#1c1c2e",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <div className="text-xs mb-3" style={{ color: "#8888aa" }}>
                      {label}
                    </div>
                    <div className="text-3xl font-bold" style={{ color }}>
                      {value}
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="rounded-2xl p-5"
                style={{
                  background: "#1c1c2e",
                  border: "1px solid #2e2e4a",
                }}
              >
                <div className="flex flex-wrap gap-2 mb-5">
                  <input
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    placeholder="Search products, SKU, category..."
                    className="flex-1 min-w-[220px] px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                    style={{
                      background: "#13131f",
                      border: "1px solid #2e2e4a",
                    }}
                  />
                  <select
                    value={inventoryOrgKey}
                    onChange={(e) =>
                      setInventoryOrgKey(e.target.value as "all" | OrgKey)
                    }
                    className="px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                    style={{
                      background: "#13131f",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <option value="all">All Organizations</option>
                    <option value="org-1">ORG-1 · School Supplies</option>
                    <option value="org-2">ORG-2 · Appliance Marketplace</option>
                    <option value="org-3">ORG-3 · Uniforms &amp; Fabrics</option>
                  </select>
                  <select
                    value={inventoryStock}
                    onChange={(e) =>
                      setInventoryStock(
                        e.target.value as "all" | "low" | "out"
                      )
                    }
                    className="px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                    style={{
                      background: "#13131f",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <option value="all">All Stock</option>
                    <option value="low">Low Stock</option>
                    <option value="out">Out of Stock</option>
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="table-fixed w-full text-sm min-w-[820px]">
                    <thead>
                      <tr style={{ borderBottom: "1px solid #2e2e4a" }}>
                        {[
                          { label: "Product", width: "w-[26%]" },
                          { label: "SKU", width: "w-[12%]" },
                          { label: "Organization", width: "w-[16%]" },
                          { label: "Price", width: "w-[12%]" },
                          { label: "Stock", width: "w-[10%]" },
                          { label: "Source", width: "w-[12%]" },
                          { label: "Status", width: "w-[12%]" },
                        ].map(({ label, width }) => (
                          <th
                            key={label}
                            className={`text-left pb-3 font-medium text-xs whitespace-nowrap ${width}`}
                            style={{ color: "#8888aa" }}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInventory
                        .slice((invPage - 1) * invPageSize, invPage * invPageSize)
                        .map((product) => {
                        const isOut = product.stock === 0;
                        const isLow =
                          product.stock > 0 &&
                          product.stock <= product.reorderLevel;
                        const orgColor = ORG_META[product.orgKey].color;

                        return (
                          <tr
                            key={product.id}
                            style={{ borderBottom: "1px solid #2e2e4a1a" }}
                          >
                            <td className="py-3">
                              <div className="flex items-center gap-3">
                                <ProductThumbnail
                                  src={product.image}
                                  name={product.name}
                                  color={orgColor}
                                  sizeClass="w-9 h-9"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-white truncate max-w-44">
                                    {product.name}
                                  </div>
                                  <div
                                    className="text-xs mt-0.5"
                                    style={{ color: "#8888aa" }}
                                  >
                                    {product.category}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3">
                              <span
                                className="font-mono text-xs"
                                style={{ color: "#a78bfa" }}
                              >
                                {product.sku}
                              </span>
                            </td>
                            <td className="py-3">
                              <span
                                className="text-xs px-2 py-1 rounded-full"
                                style={{
                                  background: `${orgColor}20`,
                                  color: orgColor,
                                }}
                              >
                                {product.organization}
                              </span>
                            </td>
                            <td className="py-3 font-mono text-xs text-white">
                              <div>
                                {PHP}
                                {product.price.toLocaleString()}
                              </div>
                              <div
                                className="text-[10px]"
                                style={{ color: "#8888aa" }}
                              >
                                Cost: {PHP}
                                {product.cost.toLocaleString()}
                              </div>
                            </td>
                            <td className="py-3">
                              <span
                                className="font-bold"
                                style={{
                                  color: isOut
                                    ? "#f87171"
                                    : isLow
                                      ? "#f59e0b"
                                      : "#34d399",
                                }}
                              >
                                {product.stock}
                              </span>
                            </td>
                            <td className="py-3">
                              <span
                                className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-full"
                                style={{
                                  background:
                                    product.source === "federated"
                                      ? "#10b98120"
                                      : "#8b5cf620",
                                  color:
                                    product.source === "federated"
                                      ? "#34d399"
                                      : "#a78bfa",
                                }}
                              >
                                {product.source ?? "central"}
                              </span>
                            </td>
                            <td className="py-3">
                              <span
                                className={`text-xs px-2 py-1 rounded-full ${
                                  isOut
                                    ? "bg-red-500/20 text-red-400"
                                    : isLow
                                      ? "bg-amber-500/20 text-amber-400"
                                      : "bg-emerald-500/20 text-emerald-400"
                                }`}
                              >
                                {isOut
                                  ? "Out of Stock"
                                  : isLow
                                    ? "Low Stock"
                                    : "In Stock"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredInventory.length === 0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-10 text-center text-xs"
                            style={{ color: "#8888aa" }}
                          >
                            {dataLoading
                              ? "Loading products from Supabase…"
                              : "No products match your filters."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={invPage}
                  pageSize={invPageSize}
                  totalItems={filteredInventory.length}
                  onPageChange={setInvPage}
                  onPageSizeChange={setInvPageSize}
                />
              </div>
            </div>
          )}

          {/* ── ORGANIZATIONS ── */}
          {activeNav === "organizations" && (
            <div className="flex flex-col gap-6 w-full">
              <div className="flex flex-wrap justify-between items-end gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">Organizations</h2>
                  <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                    Connected Supabase organizations (`ORG-1`, `ORG-2`, `ORG-3`)
                    for tracking live sales, inventory, and ledgers.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      void (async () => {
                        setSourceAuditLoading(true);
                        const res = await auditExternalOrgs();
                        setSourceAuditResult(JSON.stringify(res, null, 2));
                        setSourceAuditLoading(false);
                      })();
                    }}
                    disabled={sourceAuditLoading}
                    className="px-4 py-2 rounded-xl text-sm font-bold text-white disabled:opacity-50"
                    style={{ background: "#14b8a6" }}
                  >
                    {sourceAuditLoading ? "Auditing…" : "Audit Live Sources"}
                  </button>
                  <button
                    onClick={() => setShowAddOrg(!showAddOrg)}
                    className="px-4 py-2 rounded-xl text-sm font-bold text-white"
                    style={{ background: "#8b5cf6" }}
                  >
                    + Create Organization
                  </button>
                </div>
              </div>

              {sourceAuditResult && (
                <div
                  className="p-4 rounded-2xl border flex flex-col gap-2"
                  style={{ background: "#13131f", borderColor: "#2e2e4a" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-teal-400">
                      Live Source Schema &amp; Count Audit
                    </span>
                    <button
                      onClick={() => setSourceAuditResult(null)}
                      className="text-xs text-gray-400 hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                  <pre
                    id="live-source-audit-json"
                    className="text-[11px] text-gray-200 overflow-x-auto max-h-96 whitespace-pre-wrap"
                  >
                    {sourceAuditResult}
                  </pre>
                </div>
              )}

              {showAddOrg && (
                <form
                  onSubmit={(e) => void handleCreateOrg(e)}
                  className="p-5 rounded-2xl border flex flex-col gap-3"
                  style={{ background: "#1c1c2e", borderColor: "#2e2e4a" }}
                >
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="text-xs text-gray-400">
                        Organization Name
                      </label>
                      <input
                        name="name"
                        required
                        placeholder="e.g. School Supplies"
                        className="w-full mt-1 p-2.5 rounded-xl bg-[#13131f] border border-[#2e2e4a] text-sm text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400">Slug</label>
                      <input
                        name="slug"
                        required
                        placeholder="e.g. org-a"
                        className="w-full mt-1 p-2.5 rounded-xl bg-[#13131f] border border-[#2e2e4a] text-sm text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400">
                        Organization Code
                      </label>
                      <select
                        name="orgKey"
                        className="w-full mt-1 p-2.5 rounded-xl bg-[#13131f] border border-[#2e2e4a] text-sm text-white outline-none"
                      >
                        <option value="org-1">ORG-1 · School Supplies</option>
                        <option value="org-2">ORG-2 · Appliance Marketplace</option>
                        <option value="org-3">ORG-3 · Uniforms &amp; Fabrics</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-gray-400">
                        Schema Label (optional)
                      </label>
                      <input
                        name="fdwSchema"
                        placeholder="org_1_data"
                        className="w-full mt-1 p-2.5 rounded-xl bg-[#13131f] border border-[#2e2e4a] text-sm text-white outline-none"
                      />
                    </div>
                  </div>
                  {orgFormError && (
                    <div className="text-xs text-red-400">{orgFormError}</div>
                  )}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddOrg(false)}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-300"
                      style={{ background: "#2e2e4a" }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={orgSaving}
                      className="px-4 py-2 rounded-xl bg-emerald-500 font-bold text-xs text-white disabled:opacity-50"
                    >
                      {orgSaving ? "Saving…" : "Save to Supabase"}
                    </button>
                  </div>
                </form>
              )}

              {organizations.length === 0 ? (
                <div
                  className="rounded-2xl p-8 text-center text-sm"
                  style={{
                    background: "#1c1c2e",
                    border: "1px solid #2e2e4a",
                    color: "#8888aa",
                  }}
                >
                  No rows found in <code className="text-purple-400">public.organizations</code> yet.
                  Click <strong>+ Create Organization</strong> above to add one.
                </div>
              ) : (
                organizations.map((org) => {
                  const meta = ORG_META[org.orgKey];
                  const orgProds = products.filter(
                    (p) => p.orgSlug === org.slug || p.orgKey === org.orgKey
                  );
                  const orgOrds = orders.filter(
                    (o) => o.orgSlug === org.slug || o.orgKey === org.orgKey
                  );
                  const rev = orgOrds
                    .filter((o) => o.status !== "Cancelled")
                    .reduce((s, o) => s + o.total, 0);

                  return (
                    <div
                      key={org.id}
                      className="rounded-2xl p-5"
                      style={{
                        background: "#1c1c2e",
                        border:
                          selectedOrgSlug === org.slug
                            ? `1px solid ${meta.color}`
                            : "1px solid #2e2e4a",
                      }}
                    >
                      <div className="flex items-center justify-between flex-wrap gap-4 mb-5">
                        <div className="flex items-center gap-3">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-white"
                            style={{ background: meta.color }}
                          >
                            {getInitials(org.name)}
                          </div>
                          <div>
                            <div className="text-sm font-semibold text-white">
                              {org.name}{" "}
                              <span className="font-mono text-xs text-gray-400">
                                ({org.orgCode} · {org.slug})
                              </span>
                            </div>
                            <div
                              className="text-xs mt-0.5"
                              style={{ color: meta.color }}
                            >
                              {org.description || meta.description}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              setSelectedOrgSlug(org.slug);
                              setActiveNav("overview");
                            }}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white hover:opacity-90"
                            style={{ background: meta.color }}
                          >
                            View Sales &amp; Products
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3 mb-4">
                        {[
                          { l: "Revenue", v: `${PHP}${rev.toLocaleString()}` },
                          { l: "Products", v: orgProds.length },
                          { l: "Orders", v: orgOrds.length },
                        ].map(({ l, v }) => (
                          <div
                            key={l}
                            className="rounded-xl p-3 text-center"
                            style={{ background: "#13131f" }}
                          >
                            <div
                              className="text-lg font-bold"
                              style={{ color: meta.color }}
                            >
                              {v}
                            </div>
                            <div
                              className="text-xs mt-0.5"
                              style={{ color: "#8888aa" }}
                            >
                              {l}
                            </div>
                          </div>
                        ))}
                      </div>

                      {orgProds.length > 0 && (
                        <>
                          <div
                            className="text-xs font-medium mb-2"
                            style={{ color: "#8888aa" }}
                          >
                            Sample Products ({orgProds.length})
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {orgProds.slice(0, 6).map((p) => (
                              <div
                                key={p.id}
                                className="flex items-center gap-2 px-3 py-2 rounded-xl"
                                style={{ background: "#13131f" }}
                              >
                                <ProductThumbnail
                                  src={p.image}
                                  name={p.name}
                                  color={meta.color}
                                  sizeClass="w-8 h-8"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-medium text-white truncate">
                                    {p.name}
                                  </div>
                                  <div
                                    className="text-xs"
                                    style={{ color: meta.color }}
                                  >
                                    {PHP}
                                    {p.price} · {p.stock} left
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ── ORDERS ── */}
          {activeNav === "orders" && dataLoading && orders.length === 0 && (
            <div className="flex flex-col gap-6 w-full">
              <TableSkeleton rows={6} />
            </div>
          )}
          {activeNav === "orders" && !(dataLoading && orders.length === 0) && (
            <div className="flex flex-col gap-6 w-full">
              <div>
                <h2 className="text-xl font-bold text-white">All Orders</h2>
                <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                  Search, filter, sort, and track live sales &amp; orders from
                  Supabase (read-only).
                </p>
              </div>

              <div
                className="rounded-2xl p-4"
                style={{
                  background: "#1c1c2e",
                  border: "1px solid #2e2e4a",
                }}
              >
                <div className="flex flex-wrap gap-3">
                  <input
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Search order number, customer, email..."
                    className="flex-1 min-w-[240px] px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                    style={{
                      background: "#13131f",
                      border: "1px solid #2e2e4a",
                    }}
                  />
                  <select
                    value={orderStatus}
                    onChange={(e) =>
                      setOrderStatus(e.target.value as "all" | OrderStatus)
                    }
                    className="px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                    style={{
                      background: "#13131f",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <option value="all">All Statuses</option>
                    {[...ORDER_STAGES, "Cancelled" as OrderStatus].map(
                      (stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      )
                    )}
                  </select>
                  <select
                    value={orderSort}
                    onChange={(e) =>
                      setOrderSort(
                        e.target.value as
                          | "newest"
                          | "oldest"
                          | "highest"
                          | "lowest"
                      )
                    }
                    className="px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                    style={{
                      background: "#13131f",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <option value="newest">Newest First</option>
                    <option value="oldest">Oldest First</option>
                    <option value="highest">Highest Total</option>
                    <option value="lowest">Lowest Total</option>
                  </select>
                </div>

                <div
                  className="flex items-center justify-between mt-3 text-xs"
                  style={{ color: "#8888aa" }}
                >
                  <span>
                    Showing {filteredOrders.length} of {orders.length} live
                    orders
                  </span>
                  {(orderSearch || orderStatus !== "all") && (
                    <button
                      onClick={() => {
                        setOrderSearch("");
                        setOrderStatus("all");
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium hover:opacity-80"
                      style={{ background: "#f8717115", color: "#f87171" }}
                    >
                      Clear Filters
                    </button>
                  )}
                </div>
              </div>

              <div
                className="rounded-2xl p-5"
                style={{
                  background: "#1c1c2e",
                  border: "1px solid #2e2e4a",
                }}
              >
                <div className="overflow-x-auto">
                  <table className="table-fixed w-full text-sm min-w-[780px]">
                    <thead>
                      <tr style={{ borderBottom: "1px solid #2e2e4a" }}>
                        {[
                          { label: "Order ID", width: "w-[15%]" },
                          { label: "Customer", width: "w-[20%]" },
                          { label: "Date", width: "w-[12%]" },
                          { label: "Organization", width: "w-[18%]" },
                          { label: "Total", width: "w-[12%]" },
                          { label: "Status", width: "w-[13%]" },
                          { label: "", width: "w-[10%]" },
                        ].map(({ label, width }) => (
                          <th
                            key={label || "actions"}
                            className={`text-left pb-3 font-medium text-xs whitespace-nowrap ${width}`}
                            style={{ color: "#8888aa" }}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders
                        .slice((ordPage - 1) * ordPageSize, ordPage * ordPageSize)
                        .map((o) => {
                        const orgColor = ORG_META[o.orgKey].color;
                        return (
                          <tr
                            key={o.id}
                            style={{ borderBottom: "1px solid #2e2e4a1a" }}
                          >
                            <td className="py-3">
                              <div
                                className="font-mono text-xs truncate"
                                style={{ color: "#8888aa" }}
                              >
                                {o.orderNumber}
                              </div>
                            </td>
                            <td className="py-3">
                              <div className="font-medium text-white truncate">
                                {o.customerName}
                              </div>
                              <div
                                className="text-[11px] truncate"
                                style={{ color: "#8888aa" }}
                              >
                                {o.customerEmail}
                              </div>
                            </td>
                            <td
                              className="py-3 text-xs"
                              style={{ color: "#8888aa" }}
                            >
                              {o.date}
                            </td>
                            <td className="py-3">
                              <span
                                className="text-xs px-2 py-0.5 rounded-full"
                                style={{
                                  background: `${orgColor}20`,
                                  color: orgColor,
                                }}
                              >
                                {o.organization}
                              </span>
                            </td>
                            <td
                              className="py-3 font-bold font-mono"
                              style={{ color: "#e8e8f0" }}
                            >
                              {PHP}
                              {o.total.toLocaleString()}
                            </td>
                            <td className="py-3">
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full ${
                                  o.status === "Delivered"
                                    ? "bg-emerald-500/20 text-emerald-400"
                                    : o.status === "Cancelled"
                                      ? "bg-red-500/20 text-red-400"
                                      : "bg-blue-500/20 text-blue-400"
                                }`}
                              >
                                {o.status}
                              </span>
                            </td>
                            <td className="py-3">
                              <button
                                onClick={() => setTrackingOrderId(o.id)}
                                className="text-xs px-3 py-1.5 rounded-lg font-medium hover:opacity-80"
                                style={{
                                  background: "#8b5cf620",
                                  color: "#a78bfa",
                                }}
                              >
                                Track
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredOrders.length === 0 && (
                        <tr>
                          <td
                            colSpan={7}
                            className="py-10 text-center text-xs"
                            style={{ color: "#8888aa" }}
                          >
                            {dataLoading
                              ? "Loading orders from Supabase…"
                              : "No orders match your filters."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={ordPage}
                  pageSize={ordPageSize}
                  totalItems={filteredOrders.length}
                  onPageChange={setOrdPage}
                  onPageSizeChange={setOrdPageSize}
                />
              </div>
            </div>
          )}

          {/* ── IMMUTABLE TRANSACTION LEDGER ── */}
          {activeNav === "ledger" && (
            <Suspense fallback={<TableSkeleton rows={6} />}>
              <TransactionLedgerSection />
            </Suspense>
          )}

          {/* ── CUSTOMERS (CRM + LEDGER BALANCES) ── */}
          {activeNav === "customers" && dataLoading && scopedCustomers.length === 0 && (
            <div className="flex flex-col gap-6 w-full">
              <KpiSkeletonGrid count={4} />
              <TableSkeleton rows={5} />
            </div>
          )}
          {activeNav === "customers" && !(dataLoading && scopedCustomers.length === 0) && (
            <div className="flex flex-col gap-6 w-full">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">
                    Customer Accounts
                  </h2>
                  <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                    Org-isolated CRM directory (<code className="text-purple-400">ORG#-CUST-0001</code>)
                    with tier status, running ledger balances, and order history.
                  </p>
                </div>
                <button
                  onClick={() => setActiveModal("customer")}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-white"
                  style={{ background: "#8b5cf6" }}
                >
                  + Add Customer
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: "Total Customers",
                    value: scopedCustomers.length.toLocaleString(),
                    color: "#8b5cf6",
                  },
                  {
                    label: "Customer Revenue",
                    value: `${PHP}${customerRevenue.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`,
                    color: "#14b8a6",
                  },
                  {
                    label: "Avg. Customer Spend",
                    value: `${PHP}${averageCustomerSpend.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}`,
                    color: "#f59e0b",
                  },
                  {
                    label: "Avg. Orders",
                    value: averageOrdersPerCustomer.toFixed(1),
                    color: "#5b8def",
                  },
                ].map(({ label, value, color }) => (
                  <div
                    key={label}
                    className="rounded-2xl p-5"
                    style={{
                      background: "#1c1c2e",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <div className="text-xs mb-3" style={{ color: "#8888aa" }}>
                      {label}
                    </div>
                    <div className="text-2xl font-bold" style={{ color }}>
                      {value}
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="rounded-2xl p-5"
                style={{
                  background: "#1c1c2e",
                  border: "1px solid #2e2e4a",
                }}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-5">
                  <div>
                    <div className="font-semibold text-sm text-white">
                      Customer Directory
                    </div>
                    <div
                      className="text-xs mt-1"
                      style={{ color: "#8888aa" }}
                    >
                      {filteredCustomers.length} of {scopedCustomers.length} customers
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Search ID, name, email, ORG..."
                      className="px-3 py-2.5 rounded-xl text-xs outline-none w-full sm:w-[240px]"
                      style={{
                        background: "#13131f",
                        border: "1px solid #2e2e4a",
                        color: "#e8e8f0",
                      }}
                    />
                    <select
                      value={customerSort}
                      onChange={(e) =>
                        setCustomerSort(
                          e.target.value as
                            | "balance"
                            | "spending"
                            | "orders"
                            | "name"
                        )
                      }
                      className="px-3 py-2.5 rounded-xl text-xs outline-none"
                      style={{
                        background: "#13131f",
                        border: "1px solid #2e2e4a",
                        color: "#e8e8f0",
                      }}
                    >
                      <option value="balance">Sort: Highest Balance</option>
                      <option value="spending">Sort: Highest Order Volume</option>
                      <option value="orders">Sort: Most Orders</option>
                      <option value="name">Sort: Name</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="table-fixed w-full text-sm min-w-[920px]">
                    <thead>
                      <tr style={{ borderBottom: "1px solid #2e2e4a" }}>
                        {[
                          { label: "Customer ID / Org", width: "w-[18%]" },
                          { label: "Customer / Tier", width: "w-[22%]" },
                          { label: "Contact Info", width: "w-[24%]" },
                          { label: "Ledger Balance", width: "w-[14%]" },
                          { label: "Orders / Volume", width: "w-[12%]" },
                          { label: "", width: "w-[10%]" },
                        ].map(({ label, width }) => (
                          <th
                            key={label || "actions"}
                            className={`text-left pb-3 font-medium text-xs whitespace-nowrap ${width}`}
                            style={{ color: "#8888aa" }}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCustomers
                        .slice((custPage - 1) * custPageSize, custPage * custPageSize)
                        .map((customer) => {
                          const code = customer.orgCode ?? "ORG-1";
                          const orgColor = ORG_META[orgCodeToKey(code)].color;
                          const tier = customer.tierStatus ?? "Active";
                          const tierCls =
                            tier === "VIP"
                              ? "bg-amber-500/20 text-amber-300"
                              : tier === "Flagged"
                                ? "bg-red-500/20 text-red-400"
                                : tier === "Inactive"
                                  ? "bg-slate-500/20 text-slate-400"
                                  : "bg-emerald-500/20 text-emerald-400";
                          return (
                            <tr
                              key={customer.id}
                              style={{ borderBottom: "1px solid #2e2e4a1a" }}
                            >
                              <td className="py-3 pr-2">
                                <div className="font-mono text-xs text-purple-300 truncate">
                                  {customer.customerCode ?? "—"}
                                </div>
                                <span
                                  className="inline-block mt-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded-full"
                                  style={{
                                    background: `${orgColor}20`,
                                    color: orgColor,
                                  }}
                                >
                                  {code}
                                </span>
                              </td>
                              <td className="py-3 pr-2">
                                <div className="flex items-center gap-2.5">
                                  <div
                                    className="w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0"
                                    style={{
                                      background: `${orgColor}22`,
                                      color: orgColor,
                                    }}
                                  >
                                    {getInitials(customer.name)}
                                  </div>
                                  <div className="min-w-0">
                                    <span className="font-medium text-white truncate block">
                                      {customer.name}
                                    </span>
                                    <span
                                      className={`inline-block mt-0.5 text-[10px] font-semibold px-2 py-0.5 rounded-full ${tierCls}`}
                                    >
                                      {tier}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td
                                className="py-3 pr-2 text-xs truncate"
                                style={{ color: "#8888aa" }}
                              >
                                <div className="truncate">{customer.email}</div>
                                {(customer.phone || customer.address) && (
                                  <div className="text-[10px] truncate opacity-80">
                                    {[customer.phone, customer.address]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 pr-2 font-bold font-mono text-xs text-emerald-400">
                                {PHP}
                                {(customer.accountBalance ?? 0).toLocaleString(
                                  undefined,
                                  {
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  }
                                )}
                              </td>
                              <td
                                className="py-3 pr-2 text-xs font-mono"
                                style={{ color: "#c4c4dc" }}
                              >
                                <div>{customer.orderCount} orders</div>
                                <div
                                  className="text-[10px]"
                                  style={{ color: "#8888aa" }}
                                >
                                  {PHP}
                                  {customer.totalSpent.toLocaleString()}
                                </div>
                              </td>
                              <td className="py-3 text-right">
                                <button
                                  onClick={() => setProfileCustomer(customer.id)}
                                  className="text-xs px-3 py-1.5 rounded-lg font-medium hover:opacity-80"
                                  style={{
                                    background: "#8b5cf620",
                                    color: "#a78bfa",
                                  }}
                                >
                                  CRM Profile
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      {filteredCustomers.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-10 text-center text-sm"
                            style={{ color: "#8888aa" }}
                          >
                            No customers found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={custPage}
                  pageSize={custPageSize}
                  totalItems={filteredCustomers.length}
                  onPageChange={setCustPage}
                  onPageSizeChange={setCustPageSize}
                />
              </div>
            </div>
          )}

          {/* ── STAFF ACCOUNTS (LIVE FROM public.profiles + ADD/EDIT MODALS) ── */}
          {activeNav === "employees" && (
            <Suspense fallback={<TableSkeleton rows={4} />}>
              <StaffAccountsSection />
            </Suspense>
          )}

          {/* ── NOTIFICATIONS ── */}
          {activeNav === "notifications" && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-white">Notifications</h2>
                  <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                    Persistent ERP alerts stored in Supabase{" "}
                    <code className="text-purple-400">public.notifications</code>.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setActiveModal("alert")}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-white"
                    style={{ background: "#8b5cf6" }}
                  >
                    + New Alert
                  </button>
                  <button
                    onClick={() => void markAllNotificationsRead()}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-white"
                    style={{ background: "#2e2e4a" }}
                  >
                    Mark all read
                  </button>
                  <button
                    onClick={() => void clearNotifications()}
                    className="px-3 py-2 rounded-xl text-xs font-semibold"
                    style={{ background: "#f8717115", color: "#f87171" }}
                  >
                    Clear all
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                {[
                  {
                    label: "Unread",
                    value: notifications.filter((n) => !n.read).length,
                    color: "#8b5cf6",
                  },
                  {
                    label: "Orders",
                    value: notifications.filter((n) => n.type === "order").length,
                    color: "#14b8a6",
                  },
                  {
                    label: "Inventory",
                    value: notifications.filter((n) => n.type === "inventory")
                      .length,
                    color: "#f59e0b",
                  },
                  {
                    label: "Returns",
                    value: notifications.filter((n) => n.type === "return")
                      .length,
                    color: "#ef4444",
                  },
                ].map((x) => (
                  <div
                    key={x.label}
                    className="rounded-2xl p-4"
                    style={{
                      background: "#1c1c2e",
                      border: "1px solid #2e2e4a",
                    }}
                  >
                    <div className="text-xs" style={{ color: "#8888aa" }}>
                      {x.label}
                    </div>
                    <div
                      className="text-2xl font-bold mt-2"
                      style={{ color: x.color }}
                    >
                      {x.value}
                    </div>
                  </div>
                ))}
              </div>

              <div
                className="rounded-2xl overflow-hidden"
                style={{
                  background: "#1c1c2e",
                  border: "1px solid #2e2e4a",
                }}
              >
                {notifications.length > 0 ? (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      onClick={() => void markNotificationRead(n.id)}
                      className="w-full text-left p-4 flex gap-3 hover:bg-white/[0.03]"
                      style={{
                        borderBottom: "1px solid #2e2e4a",
                        opacity: n.read ? 0.65 : 1,
                      }}
                    >
                      <div
                        className="w-9 h-9 rounded-xl shrink-0 flex items-center justify-center"
                        style={{
                          background:
                            n.type === "inventory"
                              ? "#f59e0b20"
                              : n.type === "return"
                                ? "#ef444420"
                                : "#8b5cf620",
                          color:
                            n.type === "inventory"
                              ? "#f59e0b"
                              : n.type === "return"
                                ? "#ef4444"
                                : "#a78bfa",
                        }}
                      >
                        {n.type === "inventory"
                          ? "📦"
                          : n.type === "return"
                            ? "↩"
                            : n.type === "order"
                              ? "🛒"
                              : "•"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="text-sm font-semibold text-white">
                            {n.title}
                          </span>
                          <span
                            className="text-[11px]"
                            style={{ color: "#8888aa" }}
                          >
                            {new Date(n.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p
                          className="text-xs mt-1"
                          style={{ color: "#aaaabd" }}
                        >
                          {n.message}
                        </p>
                      </div>
                      {!n.read && (
                        <span className="w-2 h-2 rounded-full bg-violet-400 mt-2 shrink-0" />
                      )}
                    </button>
                  ))
                ) : (
                  <div
                    className="p-10 text-center text-sm"
                    style={{ color: "#8888aa" }}
                  >
                    You&apos;re all caught up. No notifications yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── SHARED ADMIN TOOLS SECTIONS (lazy-loaded) ── */}
          {["procurement", "finance", "returns", "security"].includes(
            activeNav
          ) && (
            <div className="w-full">
              <Suspense fallback={<TableSkeleton rows={5} />}>
                <AdminTools section={activeNav} />
              </Suspense>
            </div>
          )}

          {/* ── SETTINGS ── */}
          {activeNav === "settings" && (
            <div className="w-full max-w-6xl">
              <div className="flex flex-col lg:flex-row gap-6">
                <div className="lg:w-56 shrink-0">
                  <h2 className="text-xl font-bold text-white">Settings</h2>
                  <p
                    className="text-xs mt-1 mb-4"
                    style={{ color: "#8888aa" }}
                  >
                    Manage your Sari-Smart system.
                  </p>
                  <div className="flex lg:flex-col gap-1 overflow-x-auto">
                    {(
                      [
                        ["general", "General"],
                        ["stores", "Stores"],
                        ["notifications", "Notifications"],
                        ["security", "Security"],
                        ["appearance", "Appearance"],
                        ["commerce", "Commerce"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => setSettingsTab(id)}
                        className="whitespace-nowrap text-left px-3 py-2.5 rounded-xl text-xs font-medium"
                        style={
                          settingsTab === id
                            ? { background: "#8b5cf622", color: "#a78bfa" }
                            : { color: "#8888aa" }
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="flex-1 rounded-2xl p-6"
                  style={{
                    background: "#1c1c2e",
                    border: "1px solid #2e2e4a",
                  }}
                >
                  {settingsTab === "general" && (
                    <div>
                      <h3 className="text-lg font-semibold text-white">
                        General Settings
                      </h3>
                      <p
                        className="text-xs mt-1 mb-6"
                        style={{ color: "#8888aa" }}
                      >
                        Basic information used throughout the admin system.
                      </p>
                      <div className="grid md:grid-cols-2 gap-4">
                        {(
                          [
                            ["businessName", "Business Name"],
                            ["tagline", "Tagline"],
                            ["supportEmail", "Support Email"],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="block">
                            <span className="text-xs font-medium text-white">
                              {label}
                            </span>
                            <input
                              value={settings[key]}
                              onChange={(e) =>
                                updateSetting(key, e.target.value)
                              }
                              className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                              style={{
                                background: "#13131f",
                                border: "1px solid #2e2e4a",
                                color: "#fff",
                              }}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {settingsTab === "stores" && (
                    <div>
                      <h3 className="text-lg font-semibold text-white">
                        Store Management
                      </h3>
                      <p
                        className="text-xs mt-1 mb-6"
                        style={{ color: "#8888aa" }}
                      >
                        Control which storefronts are active.
                      </p>
                      <div className="flex flex-col gap-3">
                        {(
                          [
                            [
                              "storeOrg1",
                              "ORG-1 · School Supplies",
                              "School supplies, stationery, and educational retail",
                              "#8b5cf6",
                            ],
                            [
                              "storeOrg2",
                              "ORG-2 · Appliance Marketplace",
                              "Home and commercial appliance marketplace",
                              "#14b8a6",
                            ],
                            [
                              "storeOrg3",
                              "ORG-3 · Uniforms & Fabrics",
                              "School uniforms, workwear, and textile fabrics",
                              "#f59e0b",
                            ],
                          ] as const
                        ).map(([key, name, desc, color]) => (
                          <div
                            key={key}
                            className="flex items-center justify-between rounded-2xl p-4"
                            style={{ background: "#13131f" }}
                          >
                            <div>
                              <div
                                className="font-semibold text-sm"
                                style={{ color }}
                              >
                                {name}
                              </div>
                              <div
                                className="text-xs mt-1"
                                style={{ color: "#8888aa" }}
                              >
                                {desc}
                              </div>
                            </div>
                            <button
                              onClick={() => updateSetting(key, !settings[key])}
                              className={`w-11 h-6 rounded-full p-1 transition-all ${
                                settings[key] ? "bg-emerald-500" : "bg-white/10"
                              }`}
                            >
                              <span
                                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                                  settings[key]
                                    ? "translate-x-5"
                                    : "translate-x-0"
                                }`}
                              />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {settingsTab === "notifications" && (
                    <div>
                      <h3 className="text-lg font-semibold text-white">
                        Notifications
                      </h3>
                      <div className="flex flex-col gap-2 mt-4">
                        {(
                          [
                            ["orderAlerts", "New order alerts"],
                            ["lowStockAlerts", "Low-stock alerts"],
                            ["returnAlerts", "Return and refund alerts"],
                            [
                              "employeeActivityAlerts",
                              "Employee activity alerts",
                            ],
                          ] as const
                        ).map(([key, label]) => (
                          <label
                            key={key}
                            className="flex items-center justify-between rounded-xl p-4 cursor-pointer"
                            style={{ background: "#13131f" }}
                          >
                            <span className="text-sm text-white">{label}</span>
                            <input
                              type="checkbox"
                              checked={settings[key]}
                              onChange={(e) =>
                                updateSetting(key, e.target.checked)
                              }
                              className="w-4 h-4 accent-purple-500"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {settingsTab === "security" && (
                    <div>
                      <h3 className="text-lg font-semibold text-white">
                        Security
                      </h3>
                      <div className="flex flex-col gap-3 mt-4">
                        <label
                          className="flex items-center justify-between rounded-xl p-4"
                          style={{ background: "#13131f" }}
                        >
                          <div>
                            <div className="text-sm text-white">
                              Two-factor authentication
                            </div>
                            <div
                              className="text-xs mt-1"
                              style={{ color: "#8888aa" }}
                            >
                              Require an additional verification step for admin
                              sign-in.
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={settings.twoFactor}
                            onChange={(e) =>
                              updateSetting("twoFactor", e.target.checked)
                            }
                            className="w-4 h-4 accent-purple-500"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {settingsTab === "appearance" && (
                    <div>
                      <h3 className="text-lg font-semibold text-white">
                        Appearance
                      </h3>
                      <div className="flex flex-col gap-2 mt-4">
                        {(
                          [
                            ["compactLayout", "Compact dashboard layout"],
                            ["showStoreBadges", "Show store status badges"],
                          ] as const
                        ).map(([key, label]) => (
                          <label
                            key={key}
                            className="flex items-center justify-between rounded-xl p-4"
                            style={{ background: "#13131f" }}
                          >
                            <span className="text-sm text-white">{label}</span>
                            <input
                              type="checkbox"
                              checked={settings[key]}
                              onChange={(e) =>
                                updateSetting(key, e.target.checked)
                              }
                              className="w-4 h-4 accent-purple-500"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  {settingsTab === "commerce" && (
                    <div>
                      <h3 className="text-lg font-semibold text-white">
                        Commerce Settings
                      </h3>
                      <div className="grid md:grid-cols-2 gap-4 mt-4">
                        <label className="block">
                          <span className="text-xs font-medium text-white">
                            Tax Rate (%)
                          </span>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={settings.taxRate}
                            onChange={(e) =>
                              updateSetting("taxRate", Number(e.target.value))
                            }
                            className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm"
                            style={{
                              background: "#13131f",
                              border: "1px solid #2e2e4a",
                              color: "#fff",
                            }}
                          />
                        </label>
                        <label className="block">
                          <span className="text-xs font-medium text-white">
                            Free Shipping Minimum (₱)
                          </span>
                          <input
                            type="number"
                            min="0"
                            value={settings.freeShippingMinimum}
                            onChange={(e) =>
                              updateSetting(
                                "freeShippingMinimum",
                                Number(e.target.value)
                              )
                            }
                            className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm"
                            style={{
                              background: "#13131f",
                              border: "1px solid #2e2e4a",
                              color: "#fff",
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  <div
                    className="flex items-center justify-end gap-3 mt-8 pt-5"
                    style={{ borderTop: "1px solid #2e2e4a" }}
                  >
                    {settingsSaved && (
                      <span className="text-xs text-emerald-400">
                        ✓ Settings saved
                      </span>
                    )}
                    <button
                      onClick={() => void saveSettings()}
                      className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90"
                      style={{
                        background: "linear-gradient(135deg,#8b5cf6,#5b8def)",
                      }}
                    >
                      Save Changes
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
          </ErrorBoundary>
        </main>
      </div>

      {/* Order Tracking Modal (Read-Only) */}
      {trackingOrder && (
        <OrderTimeline
          order={trackingOrder}
          onClose={() => setTrackingOrderId(null)}
        />
      )}

      {/* Customer Profile Modal (CRM + Immutable Ledger History) */}
      {profileCustomer && (
        <CustomerProfileModal
          customerName={profileCustomer}
          customers={customers}
          orders={allOrders}
          transactions={transactions}
          onSaveCrm={updateCustomerCrm}
          onClose={() => setProfileCustomer(null)}
        />
      )}

      {/* Add Customer Modal */}
      {activeModal === "customer" && (
        <ModalForm
          title="Add Customer (Org-Isolated CRM)"
          subtitle="Auto-generates ORG#-CUST-0001 inside Supabase public.customers."
          submitLabel="Add Customer"
          onClose={() => setActiveModal(null)}
          fields={[
            {
              name: "orgCode",
              label: "Organization Tag",
              type: "select",
              defaultValue: activeOrg?.orgCode ?? "ORG-1",
              options: [
                { value: "ORG-1", label: "ORG-1 · School Supplies" },
                { value: "ORG-2", label: "ORG-2 · Appliance Marketplace" },
                { value: "ORG-3", label: "ORG-3 · Uniforms & Fabrics" },
              ],
            },
            { name: "name", label: "Full Name / Business", required: true, placeholder: "e.g. Ana Reyes" },
            { name: "email", label: "Email", type: "email", required: true, placeholder: "ana@example.com" },
            { name: "phone", label: "Phone", placeholder: "0917-123-4567" },
            {
              name: "tierStatus",
              label: "Customer Tier / Status",
              type: "select",
              defaultValue: "Active",
              options: [
                { value: "Active", label: "Active" },
                { value: "VIP", label: "VIP" },
                { value: "Inactive", label: "Inactive" },
                { value: "Flagged", label: "Flagged" },
              ],
            },
            { name: "notes", label: "Notes / Preferences", type: "textarea", placeholder: "Key preferences or billing notes..." },
          ]}
          onSubmit={async (v) => {
            const orgCode = (v.orgCode as OrgCode) || "ORG-1";
            const { customer, error } = await addCustomer({
              name: v.name,
              email: v.email,
              phone: v.phone,
              orgCode,
              organization: ORG_META[orgCodeToKey(orgCode)].label,
              tierStatus: (v.tierStatus as CustomerTier) || "Active",
              notes: v.notes,
            });
            if (error) toast.error(error);
            else {
              toast.success(
                `Created ${customer?.customerCode ?? orgCode} · "${v.name.trim()}" saved.`
              );
            }
          }}
        />
      )}

      {/* New Alert Modal */}
      {activeModal === "alert" && (
        <ModalForm
          title="Create Notification"
          subtitle="Saves directly to Supabase public.notifications."
          submitLabel="Post Alert"
          onClose={() => setActiveModal(null)}
          fields={[
            { name: "title", label: "Title", required: true, placeholder: "e.g. Monthly Audit Reminder" },
            { name: "message", label: "Message", type: "textarea", required: true, placeholder: "Enter details..." },
            {
              name: "type",
              label: "Category",
              type: "select",
              defaultValue: "system",
              options: [
                { value: "system", label: "System" },
                { value: "order", label: "Order" },
                { value: "inventory", label: "Inventory" },
                { value: "return", label: "Return" },
              ],
            },
          ]}
          onSubmit={async (v) => {
            await addNotification({
              title: v.title.trim(),
              message: v.message.trim(),
              type:
                v.type === "order" || v.type === "inventory" || v.type === "return"
                  ? v.type
                  : "system",
            });
            toast.success("Notification saved to Supabase.");
          }}
        />
      )}
    </div>
  );
}