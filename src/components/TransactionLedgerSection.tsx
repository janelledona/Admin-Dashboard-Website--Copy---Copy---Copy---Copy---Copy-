import { useMemo, useState } from "react";
import Pagination from "@/components/Pagination";
import { useToast } from "@/components/ToastProvider";
import { useApp } from "@/context/useApp";
import { downloadServerCsv } from "@/lib/federatedApi";
import {
  ORG_META,
  orgCodeToKey,
  type LedgerPaymentMethod,
  type LedgerStatus,
  type LedgerTransaction,
  type LedgerTxnType,
  type OrgCode,
} from "@/types/erp";

const PHP = String.fromCharCode(0x20b1);

function formatMoney(amount: number): string {
  const abs = Math.abs(amount).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${PHP}${abs}` : `${PHP}${abs}`;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16).replace("T", " ");
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

const ORG_BADGE_STYLE: Record<OrgCode, { bg: string; color: string }> = {
  "ORG-1": { bg: "#8b5cf622", color: "#a78bfa" },
  "ORG-2": { bg: "#14b8a622", color: "#2dd4bf" },
  "ORG-3": { bg: "#f59e0b22", color: "#fbbf24" },
};

const STATUS_STYLE: Record<LedgerStatus, string> = {
  Completed: "bg-emerald-500/20 text-emerald-400",
  Pending: "bg-blue-500/20 text-blue-400",
  Failed: "bg-red-500/20 text-red-400",
  Disputed: "bg-amber-500/20 text-amber-400",
};

function LogTransactionModal({
  prefillTxn,
  defaultOrgCode,
  onClose,
}: {
  prefillTxn?: LedgerTransaction | null;
  defaultOrgCode: OrgCode;
  onClose: () => void;
}) {
  const { organizations, customers, ledgerSummaries, addLedgerTransaction } =
    useApp();
  const toast = useToast();

  const initialOrg: OrgCode = prefillTxn?.orgCode ?? defaultOrgCode;
  const [orgCode, setOrgCode] = useState<OrgCode>(initialOrg);

  const orgCustomers = useMemo(
    () =>
      customers.filter(
        (c) =>
          (c.orgCode ?? "ORG-1") === orgCode && !c.id.startsWith("cust-")
      ),
    [customers, orgCode]
  );

  const [customerId, setCustomerId] = useState<string>(
    prefillTxn?.customerId ?? orgCustomers[0]?.id ?? ""
  );
  const [type, setType] = useState<LedgerTxnType>(
    prefillTxn ? "Refund" : "Sale"
  );
  const [amount, setAmount] = useState<string>(
    prefillTxn ? Math.abs(prefillTxn.amount).toFixed(2) : ""
  );
  const [paymentMethod, setPaymentMethod] = useState<LedgerPaymentMethod>(
    prefillTxn?.paymentMethod ?? "E-Wallet"
  );
  const [status, setStatus] = useState<LedgerStatus>("Completed");
  const [description, setDescription] = useState<string>(
    prefillTxn
      ? `Offsetting refund for ${prefillTxn.transactionCode}`
      : ""
  );
  const [referenceNo, setReferenceNo] = useState<string>(
    prefillTxn ? `${prefillTxn.transactionCode}-REF` : ""
  );
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const effectiveCustomerId = orgCustomers.some((c) => c.id === customerId)
    ? customerId
    : orgCustomers[0]?.id ?? "";

  function handleOrgChange(nextOrg: OrgCode) {
    setOrgCode(nextOrg);
    const first = customers.find(
      (c) => (c.orgCode ?? "ORG-1") === nextOrg && !c.id.startsWith("cust-")
    );
    setCustomerId(first?.id ?? "");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!effectiveCustomerId) {
      toast.error(`No saved customer profile exists under ${orgCode} yet.`);
      return;
    }
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount === 0) {
      toast.error("Please enter a valid non-zero amount.");
      return;
    }
    setSubmitting(true);
    const res = await addLedgerTransaction({
      orgCode,
      customerId: effectiveCustomerId,
      type,
      description,
      amount: parsedAmount,
      paymentMethod,
      status,
      referenceNo,
      relatedTransactionId: prefillTxn?.id,
      notes,
    });
    setSubmitting(false);

    if (res.error || !res.transaction) {
      toast.error(res.error ?? "Failed to log transaction.");
      return;
    }

    const curSummary = ledgerSummaries.find((s) => s.orgCode === orgCode);
    const addedToCompleted =
      res.transaction.status === "Completed" ? res.transaction.amount : 0;
    const nextRunning =
      (curSummary?.netRunningTotal ?? 0) + addedToCompleted;

    toast.success(
      `Logged ${res.transaction.transactionCode} (${formatMoney(res.transaction.amount)}) · ${orgCode} Running Total: ${formatMoney(nextRunning)}`
    );
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/65" onClick={onClose} />
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="relative z-10 w-full max-w-lg rounded-2xl p-6 shadow-2xl flex flex-col gap-3.5 max-h-[90vh] overflow-y-auto"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">
              {prefillTxn
                ? `Log Offsetting ${type} (${prefillTxn.transactionCode})`
                : "Log Immutable Ledger Transaction"}
            </h3>
            <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
              Strict org isolation enforced · Auto-generates{" "}
              <code className="text-purple-400">ORG#-TXN-YYYYMMDD-0001</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm hover:text-white"
            style={{ color: "#8888aa" }}
          >
            ✕
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Organization *
            </span>
            <select
              value={orgCode}
              disabled={Boolean(prefillTxn)}
              onChange={(e) => handleOrgChange(e.target.value as OrgCode)}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none disabled:opacity-60"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              {(["ORG-1", "ORG-2", "ORG-3"] as OrgCode[]).map((code) => {
                const org = organizations.find((o) => o.orgCode === code);
                return (
                  <option key={code} value={code}>
                    {code} · {org?.name ?? code}
                  </option>
                );
              })}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Customer ({orgCode} only) *
            </span>
            <select
              value={effectiveCustomerId}
              disabled={Boolean(prefillTxn) || orgCustomers.length === 0}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none disabled:opacity-60"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              {orgCustomers.length === 0 ? (
                <option value="">No customers in {orgCode}</option>
              ) : (
                orgCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerCode ?? "CUST"} · {c.name}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Type *
            </span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as LedgerTxnType)}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              {["Sale", "Payment", "Refund", "Credit", "Adjustment", "Subscription"].map(
                (t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                )
              )}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Amount (PHP) *
            </span>
            <input
              type="number"
              step="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={type === "Refund" ? "-300.00" : "1250.00"}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none font-mono"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Status *
            </span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as LedgerStatus)}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              {["Completed", "Pending", "Failed", "Disputed"].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        </div>

        {type === "Refund" && (
          <div
            className="text-[11px] px-3 py-2 rounded-xl"
            style={{ background: "#f59e0b18", color: "#fcd34d" }}
          >
            Refunds are stored as negative outflows (e.g. -{Math.abs(Number(amount) || 0).toFixed(2)}) so past ledger rows remain untouched.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Payment Method *
            </span>
            <select
              value={paymentMethod}
              onChange={(e) =>
                setPaymentMethod(e.target.value as LedgerPaymentMethod)
              }
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              {["Cash", "Bank Transfer", "Credit Card", "E-Wallet", "Other"].map(
                (m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                )
              )}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Reference / Receipt #
            </span>
            <input
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="e.g. INV-2026-045"
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none font-mono"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            />
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
            Item / Service Description *
          </span>
          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Art supplies bulk invoice or monthly retainer"
            className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          />
        </label>

        <label className="block">
          <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
            Audit Notes
          </span>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional internal audit trail note..."
            className="w-full px-3 py-2 rounded-xl text-xs text-white outline-none resize-none"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          />
        </label>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-300"
            style={{ background: "#2e2e4a" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-50"
            style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
          >
            {submitting ? "Recording…" : "Record Transaction"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function TransactionLedgerSection() {
  const {
    organizations,
    selectedOrgSlug,
    setSelectedOrgSlug,
    transactions,
    ledgerSummaries,
    dateBounds,
  } = useApp();
  const toast = useToast();

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | LedgerTxnType>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | LedgerStatus>("all");
  const [methodFilter, setMethodFilter] = useState<"all" | LedgerPaymentMethod>(
    "all"
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showLogModal, setShowLogModal] = useState(false);
  const [offsetTarget, setOffsetTarget] = useState<LedgerTransaction | null>(
    null
  );
  const [exporting, setExporting] = useState(false);

  const selectedOrg = organizations.find((o) => o.slug === selectedOrgSlug);

  const visibleSummaries = useMemo(() => {
    if (!selectedOrg) return ledgerSummaries;
    return ledgerSummaries.filter((s) => s.orgCode === selectedOrg.orgCode);
  }, [ledgerSummaries, selectedOrg]);

  const consolidated = useMemo(() => {
    return visibleSummaries.reduce(
      (acc, s) => ({
        revenue: acc.revenue + s.completedRevenue,
        refunds: acc.refunds + s.completedRefundsOutflows,
        net: acc.net + s.netRunningTotal,
        pending: acc.pending + s.pendingTotal,
        disputed: acc.disputed + s.disputedTotal,
        failed: acc.failed + s.failedCount,
        count: acc.count + s.transactionCount,
      }),
      {
        revenue: 0,
        refunds: 0,
        net: 0,
        pending: 0,
        disputed: 0,
        failed: 0,
        count: 0,
      }
    );
  }, [visibleSummaries]);

  const filteredTxns = useMemo(() => {
    const q = search.toLowerCase().trim();
    return transactions.filter((t) => {
      if (selectedOrg && t.orgCode !== selectedOrg.orgCode) return false;
      const day = t.occurredAt.slice(0, 10);
      if (dateBounds.from && day < dateBounds.from) return false;
      if (dateBounds.to && day > dateBounds.to) return false;
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (methodFilter !== "all" && t.paymentMethod !== methodFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.transactionCode.toLowerCase().includes(q) ||
        t.customerCode.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.referenceNo ?? "").toLowerCase().includes(q) ||
        t.orgCode.toLowerCase().includes(q)
      );
    });
  }, [
    transactions,
    selectedOrg,
    dateBounds.from,
    dateBounds.to,
    typeFilter,
    statusFilter,
    methodFilter,
    search,
  ]);

  const txnMapById = useMemo(() => {
    const m = new Map<string, LedgerTransaction>();
    transactions.forEach((t) => m.set(t.id, t));
    return m;
  }, [transactions]);

  async function handleExportLedgerCsv() {
    setExporting(true);
    const { error } = await downloadServerCsv("transactions", {
      orgSlug: selectedOrgSlug,
      from: dateBounds.from,
      to: dateBounds.to,
    });
    setExporting(false);
    if (error) toast.error(error);
    else toast.success("Ledger CSV downloaded.");
  }

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl font-bold text-white">Transaction Ledger</h2>
            <span
              className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
              style={{ background: "#10b98120", color: "#34d399" }}
            >
              Append-Only · Immutable Audit Trail
            </span>
          </div>
          <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
            Strict ORG-1 / ORG-2 / ORG-3 financial ledger. Past records cannot be
            edited or deleted—log offsetting Refunds or Adjustments instead.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => void handleExportLedgerCsv()}
            disabled={exporting}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold hover:opacity-90 disabled:opacity-50"
            style={{
              background: "#1c1c2e",
              border: "1px solid #2e2e4a",
              color: "#c4b5fd",
            }}
          >
            {exporting ? "Exporting…" : "↓ Export Ledger CSV"}
          </button>
          <button
            onClick={() => {
              setOffsetTarget(null);
              setShowLogModal(true);
            }}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white hover:opacity-90"
            style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
          >
            + Log Transaction
          </button>
        </div>
      </div>

      {/* Per-Organization Running Totals & Consolidated Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {visibleSummaries.map((s) => {
          const orgColor = ORG_META[orgCodeToKey(s.orgCode)].color;
          const badge = ORG_BADGE_STYLE[s.orgCode];
          const orgObj = organizations.find((o) => o.orgCode === s.orgCode);
          return (
            <button
              key={s.orgCode}
              type="button"
              onClick={() =>
                orgObj &&
                setSelectedOrgSlug(
                  selectedOrgSlug === orgObj.slug ? "all" : orgObj.slug
                )
              }
              className="rounded-2xl p-5 text-left transition-all hover:border-purple-500/40"
              style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span
                  className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full"
                  style={badge}
                >
                  {s.orgCode}
                </span>
                <span className="text-[11px]" style={{ color: "#8888aa" }}>
                  {s.transactionCount} txns · {s.customerCount} custs
                </span>
              </div>
              <div className="text-sm font-semibold text-white truncate">
                {s.organizationName}
              </div>
              <div
                className="text-2xl font-bold font-mono mt-2"
                style={{ color: orgColor }}
              >
                {formatMoney(s.netRunningTotal)}
              </div>
              <div
                className="text-[11px] mt-2 flex flex-wrap gap-x-3 gap-y-1"
                style={{ color: "#8888aa" }}
              >
                <span>In: {formatMoney(s.completedRevenue)}</span>
                <span>Ref: {formatMoney(s.completedRefundsOutflows)}</span>
                <span>Pend: {formatMoney(s.pendingTotal)}</span>
              </div>
            </button>
          );
        })}

        <div
          className="rounded-2xl p-5"
          style={{
            background: "linear-gradient(135deg,#1c1c2e,#252542)",
            border: "1px solid #8b5cf650",
          }}
        >
          <div className="flex items-center justify-between mb-3">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: "#a78bfa" }}
            >
              Consolidated Net
            </span>
            <span className="text-[11px]" style={{ color: "#8888aa" }}>
              {consolidated.count} total txns
            </span>
          </div>
          <div className="text-sm font-semibold text-white">
            {selectedOrg ? `${selectedOrg.name} Scope` : "All 3 Organizations"}
          </div>
          <div className="text-2xl font-bold font-mono text-emerald-400 mt-2">
            {formatMoney(consolidated.net)}
          </div>
          <div
            className="text-[11px] mt-2 flex flex-wrap gap-x-3 gap-y-1"
            style={{ color: "#c4c4dc" }}
          >
            <span>Gross: {formatMoney(consolidated.revenue)}</span>
            <span>Pending: {formatMoney(consolidated.pending)}</span>
          </div>
        </div>
      </div>

      {/* Audit & Reconciliation Alert Strip */}
      {(consolidated.pending > 0 ||
        consolidated.disputed > 0 ||
        consolidated.failed > 0) && (
        <div
          className="rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
          style={{
            background: "#f59e0b15",
            border: "1px solid #f59e0b40",
            color: "#fcd34d",
          }}
        >
          <span>
            <strong>Audit &amp; Reconcile:</strong> Pending inflows{" "}
            <strong className="font-mono">{formatMoney(consolidated.pending)}</strong>{" "}
            · Disputed{" "}
            <strong className="font-mono">{formatMoney(consolidated.disputed)}</strong>{" "}
            · Failed entries: <strong>{consolidated.failed}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStatusFilter("Pending");
                setPage(1);
              }}
              className="px-2.5 py-1 rounded-lg bg-blue-500/20 text-blue-300 font-semibold"
            >
              Filter Pending
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter("Failed");
                setPage(1);
              }}
              className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-300 font-semibold"
            >
              Filter Failed
            </button>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div
        className="rounded-2xl p-5"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex flex-wrap gap-2 mb-5">
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search TXN ID, CUST ID, customer, receipt #, description..."
            className="flex-1 min-w-[230px] px-3 py-2.5 rounded-xl text-xs text-white outline-none"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          />
          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as "all" | LedgerTxnType);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl text-xs text-white outline-none"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          >
            <option value="all">All Types</option>
            {["Sale", "Payment", "Refund", "Credit", "Adjustment", "Subscription"].map(
              (t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              )
            )}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as "all" | LedgerStatus);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl text-xs text-white outline-none"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          >
            <option value="all">All Statuses</option>
            {["Completed", "Pending", "Failed", "Disputed"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={methodFilter}
            onChange={(e) => {
              setMethodFilter(e.target.value as "all" | LedgerPaymentMethod);
              setPage(1);
            }}
            className="px-3 py-2.5 rounded-xl text-xs text-white outline-none"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          >
            <option value="all">All Methods</option>
            {["Cash", "Bank Transfer", "Credit Card", "E-Wallet", "Other"].map(
              (m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              )
            )}
          </select>
          {(search ||
            typeFilter !== "all" ||
            statusFilter !== "all" ||
            methodFilter !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setTypeFilter("all");
                setStatusFilter("all");
                setMethodFilter("all");
                setPage(1);
              }}
              className="px-3 py-2 rounded-xl text-xs font-semibold"
              style={{ background: "#f8717118", color: "#f87171" }}
            >
              Reset
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="table-fixed w-full text-sm min-w-[960px]">
            <thead>
              <tr style={{ borderBottom: "1px solid #2e2e4a" }}>
                {[
                  { label: "Transaction ID", width: "w-[16%]" },
                  { label: "Date & Time", width: "w-[12%]" },
                  { label: "Org", width: "w-[8%]" },
                  { label: "Customer", width: "w-[16%]" },
                  { label: "Type / Method", width: "w-[12%]" },
                  { label: "Description / Ref #", width: "w-[16%]" },
                  { label: "Amount (PHP)", width: "w-[10%]" },
                  { label: "Status", width: "w-[10%]" },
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
              {filteredTxns
                .slice((page - 1) * pageSize, page * pageSize)
                .map((t) => {
                  const badge = ORG_BADGE_STYLE[t.orgCode];
                  const relatedTxn = t.relatedTransactionId
                    ? txnMapById.get(t.relatedTransactionId)
                    : undefined;
                  return (
                    <tr
                      key={t.id}
                      style={{ borderBottom: "1px solid #2e2e4a1a" }}
                    >
                      <td className="py-3 pr-2">
                        <div className="font-mono text-xs text-purple-300 truncate">
                          {t.transactionCode}
                        </div>
                        {relatedTxn && (
                          <div className="text-[10px] font-mono text-amber-400 truncate">
                            ↳ Re: {relatedTxn.transactionCode}
                          </div>
                        )}
                      </td>
                      <td
                        className="py-3 pr-2 text-xs font-mono"
                        style={{ color: "#8888aa" }}
                      >
                        {formatTimestamp(t.occurredAt)}
                      </td>
                      <td className="py-3 pr-2">
                        <span
                          className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full"
                          style={badge}
                        >
                          {t.orgCode}
                        </span>
                      </td>
                      <td className="py-3 pr-2">
                        <div className="text-xs font-medium text-white truncate">
                          {t.customerName}
                        </div>
                        <div
                          className="text-[10px] font-mono truncate"
                          style={{ color: "#8888aa" }}
                        >
                          {t.customerCode}
                        </div>
                      </td>
                      <td className="py-3 pr-2">
                        <div className="text-xs font-semibold text-white">
                          {t.type}
                        </div>
                        <div
                          className="text-[10px]"
                          style={{ color: "#8888aa" }}
                        >
                          {t.paymentMethod}
                        </div>
                      </td>
                      <td className="py-3 pr-2">
                        <div className="text-xs text-slate-200 truncate">
                          {t.description}
                        </div>
                        {t.referenceNo && (
                          <div
                            className="text-[10px] font-mono truncate"
                            style={{ color: "#8888aa" }}
                          >
                            Ref: {t.referenceNo}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 pr-2 font-mono text-xs font-bold ${
                          t.amount < 0 ? "text-red-400" : "text-emerald-400"
                        }`}
                      >
                        {formatMoney(t.amount)}
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_STYLE[t.status]}`}
                          >
                            {t.status}
                          </span>
                          {t.type !== "Refund" && t.status === "Completed" && (
                            <button
                              type="button"
                              onClick={() => {
                                setOffsetTarget(t);
                                setShowLogModal(true);
                              }}
                              title="Log an immutable offsetting Refund or Adjustment referencing this transaction"
                              className="text-[10px] px-2 py-0.5 rounded-lg font-semibold hover:opacity-80"
                              style={{
                                background: "#f59e0b20",
                                color: "#fbbf24",
                              }}
                            >
                              Offset
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              {filteredTxns.length === 0 && (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 text-center text-xs"
                    style={{ color: "#8888aa" }}
                  >
                    No transactions match your current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={filteredTxns.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {showLogModal && (
        <LogTransactionModal
          prefillTxn={offsetTarget}
          defaultOrgCode={selectedOrg?.orgCode ?? "ORG-1"}
          onClose={() => {
            setShowLogModal(false);
            setOffsetTarget(null);
          }}
        />
      )}
    </div>
  );
}
