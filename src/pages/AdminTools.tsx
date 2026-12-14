import { useState, type ReactNode } from "react";
import { useApp } from "@/context/useApp";
import { useToast } from "@/components/ToastProvider";
import ModalForm from "@/components/ModalForm";
import { downloadServerCsv } from "@/lib/federatedApi";
import {
  getOrderRevenueAmount,
  isOrderCountedForRevenue,
  ORG_META,
  orgKeyToCode,
  resolveOrderCost,
  resolveProductCost,
  WHOLESALE_COST_RULES,
  type OrgCode,
  type OrgKey,
  type ReturnRequest,
} from "@/types/erp";

const PHP = "₱";

export interface AdminToolsTheme {
  panel: string;
  panelMuted: string;
  border: string;
  text: string;
  muted: string;
  buttonStyle: { background: string; color: string };
  radius: string;
}

const defaultTheme: AdminToolsTheme = {
  panel: "#1c1c2e",
  panelMuted: "#13131f",
  border: "#2e2e4a",
  text: "#ffffff",
  muted: "#8888aa",
  buttonStyle: { background: "#8b5cf6", color: "#ffffff" },
  radius: "12px",
};

function SectionTitle({
  title,
  text,
  theme,
}: {
  title: string;
  text: string;
  theme: AdminToolsTheme;
}) {
  return (
    <div>
      <h2 className="text-xl font-bold" style={{ color: theme.text }}>
        {title}
      </h2>
      <p className="text-xs mt-1" style={{ color: theme.muted }}>
        {text}
      </p>
    </div>
  );
}

function Pill({
  children,
  tone = "purple",
}: {
  children: ReactNode;
  tone?: "purple" | "green" | "yellow" | "red" | "blue";
}) {
  const styles = {
    purple: "bg-purple-500/20 text-purple-400",
    green: "bg-emerald-500/20 text-emerald-400",
    yellow: "bg-amber-500/20 text-amber-400",
    red: "bg-red-500/20 text-red-400",
    blue: "bg-blue-500/20 text-blue-400",
  };

  return (
    <span
      className={`text-[11px] px-2 py-1 rounded-full font-medium ${styles[tone]}`}
    >
      {children}
    </span>
  );
}

export default function AdminTools({
  section,
  theme,
}: {
  section: string;
  theme?: AdminToolsTheme;
}) {
  const design = theme || defaultTheme;

  const [exportingCsv, setExportingCsv] = useState(false);
  const [activeModal, setActiveModal] = useState<null | "return">(null);

  const toast = useToast();

  const {
    products,
    dateFilteredOrders: orders,
    organizations,
    selectedOrgSlug,
    dateBounds,
    returns,
    auditLogs,
    staffProfiles,
    addReturn,
    updateReturnStatus,
    toggleRestock,
    promoCodes,
    addPromoCode,
    removePromoCode,
    twoFactor,
    updateEmployeeSecurity,
  } = useApp();

  const activeOrders = orders.filter((o) => isOrderCountedForRevenue(o));
  const revenue = activeOrders.reduce((sum, o) => sum + getOrderRevenueAmount(o), 0);

  const resolvedOrderCosts = activeOrders.map((o) => resolveOrderCost(o));
  const actualCost = resolvedOrderCosts.reduce((sum, c) => sum + c.cost, 0);
  const storeCostOrderCount = resolvedOrderCosts.filter(
    (c) => c.costSource === "store"
  ).length;
  const estCostOrderCount = resolvedOrderCosts.length - storeCostOrderCount;
  const profit = revenue - actualCost;

  const resolvedProdCosts = products.map((p) => ({
    product: p,
    ...resolveProductCost(p),
  }));
  const inventoryCostBasis = resolvedProdCosts.reduce(
    (sum, item) => sum + item.cost * item.product.stock,
    0
  );
  const storeCostProductCount = resolvedProdCosts.filter(
    (item) => item.costSource === "store"
  ).length;
  const estCostProductCount = resolvedProdCosts.length - storeCostProductCount;
  const inventoryRetailValue = products.reduce(
    (sum, p) => sum + p.price * p.stock,
    0
  );

  async function exportCSV() {
    setExportingCsv(true);
    const { error } = await downloadServerCsv("orders", {
      orgSlug: selectedOrgSlug,
      from: dateBounds.from,
      to: dateBounds.to,
    });
    setExportingCsv(false);
    if (error) {
      toast.error(error);
    } else {
      toast.success("Orders CSV report downloaded from server.");
    }
  }

  function toggle2FA(id: string) {
    void updateEmployeeSecurity(id, !twoFactor[id]);
  }

  // ========================================
  // RETURNS
  // ========================================
  if (section === "returns") {
    const tone = (status: ReturnRequest["status"]) => {
      if (status === "Refunded") return "green" as const;
      if (status === "Rejected") return "red" as const;
      if (status === "Approved") return "blue" as const;
      return "yellow" as const;
    };

    const selectedOrgObj = organizations.find((o) => o.slug === selectedOrgSlug);
    const targetOrgCode =
      selectedOrgSlug === "all"
        ? null
        : selectedOrgObj?.orgCode ??
          (selectedOrgSlug === "org-a"
            ? "ORG-1"
            : selectedOrgSlug === "org-b"
              ? "ORG-2"
              : selectedOrgSlug === "org-c"
                ? "ORG-3"
                : orgKeyToCode(selectedOrgSlug as OrgKey));

    const scopedReturns = targetOrgCode
      ? returns.filter((r) => r.orgCode === targetOrgCode)
      : returns;

    const totalRefundVal = scopedReturns
      .filter((r) => r.status !== "Rejected")
      .reduce((s, r) => s + r.refundAmount, 0);
    const pendingRefundCount = scopedReturns.filter(
      (r) => r.status === "Requested"
    ).length;
    const refundedCount = scopedReturns.filter(
      (r) => r.status === "Refunded"
    ).length;

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <SectionTitle
            theme={design}
            title="Returns & Refunds"
            text={`Live synced store return requests & order refunds${selectedOrgObj ? ` · ${selectedOrgObj.name}` : " across all 3 organizations"}.`}
          />
          <button
            onClick={() => setActiveModal("return")}
            className="px-4 py-2 text-xs font-semibold"
            style={{ ...design.buttonStyle, borderRadius: design.radius }}
          >
            + Log Return
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Total Requests", value: scopedReturns.length },
            { label: "Pending / Requested", value: pendingRefundCount },
            { label: "Refunded", value: refundedCount },
            {
              label: "Refund Value",
              value: `${PHP}${totalRefundVal.toLocaleString()}`,
            },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="p-4"
              style={{
                background: design.panel,
                border: `1px solid ${design.border}`,
                borderRadius: design.radius,
              }}
            >
              <div className="text-xs" style={{ color: design.muted }}>
                {label}
              </div>
              <div
                className="text-xl font-bold mt-1"
                style={{ color: design.text }}
              >
                {value}
              </div>
            </div>
          ))}
        </div>

        <div
          className="p-5"
          style={{
            background: design.panel,
            border: `1px solid ${design.border}`,
            borderRadius: design.radius,
          }}
        >
          {scopedReturns.length === 0 ? (
            <div
              className="text-center py-10 text-sm"
              style={{ color: design.muted }}
            >
              No return requests in this organization yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {scopedReturns.map((r) => {
                const orgMeta = r.orgKey ? ORG_META[r.orgKey] : undefined;
                return (
                  <div
                    key={r.id}
                    className="p-4"
                    style={{
                      background: design.panelMuted,
                      borderRadius: design.radius,
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="font-mono text-xs"
                            style={{ color: design.text }}
                          >
                            {r.requestNumber || r.id.slice(0, 8)} · {r.orderId}
                          </span>
                          {orgMeta && (
                            <span
                              className="px-2 py-0.5 rounded-md text-[10px] font-semibold"
                              style={{
                                background: orgMeta.bg,
                                color: orgMeta.color,
                              }}
                            >
                              {orgMeta.shortLabel}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-sm font-semibold mt-1"
                          style={{ color: design.text }}
                        >
                          {r.customerName}
                        </div>
                        <div
                          className="text-xs mt-1"
                          style={{ color: design.muted }}
                        >
                          {r.reason} · {r.date}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span
                          className="font-bold"
                          style={{ color: design.text }}
                        >
                          {PHP}
                          {r.refundAmount.toLocaleString()}
                        </span>
                        <Pill tone={tone(r.status)}>{r.status}</Pill>
                        <select
                          value={r.status}
                          onChange={(e) =>
                            void updateReturnStatus(
                              r.id,
                              e.target.value as ReturnRequest["status"]
                            )
                          }
                          className="px-2 py-1.5 text-xs outline-none"
                          style={{
                            background: design.panel,
                            border: `1px solid ${design.border}`,
                            color: design.text,
                            borderRadius: design.radius,
                          }}
                        >
                          <option value="Requested">Requested</option>
                          <option value="Approved">Approved</option>
                          <option value="Refunded">Refunded</option>
                          <option value="Rejected">Rejected</option>
                        </select>
                        <button
                          onClick={() => void toggleRestock(r.id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium"
                          style={{
                            background: r.restocked
                              ? "#34d39920"
                              : `${design.text}15`,
                            color: r.restocked ? "#34d399" : design.text,
                          }}
                        >
                          {r.restocked ? "Restocked ✓" : "Mark Restocked"}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {activeModal === "return" && (
          <ModalForm
            title="Log Return Request"
            subtitle="Saved directly to Supabase public.returns."
            submitLabel="Log Return"
            onClose={() => setActiveModal(null)}
            fields={[
              {
                name: "orgCode",
                label: "Organization",
                type: "select",
                defaultValue: targetOrgCode ?? "ORG-1",
                options: [
                  { value: "ORG-1", label: "ORG-1 · School Supplies" },
                  { value: "ORG-2", label: "ORG-2 · Appliance Marketplace" },
                  { value: "ORG-3", label: "ORG-3 · Uniforms & Fabrics" },
                ],
              },
              { name: "orderId", label: "Order Number", required: true, placeholder: "e.g. PS-60781" },
              { name: "customerName", label: "Customer Name", required: true, placeholder: "Customer name" },
              { name: "reason", label: "Return Reason", required: true, placeholder: "Damaged or wrong item" },
              { name: "refundAmount", label: "Refund Amount (₱)", type: "number", defaultValue: "0" },
            ]}
            onSubmit={async (v) => {
              await addReturn({
                orgCode: (v.orgCode as OrgCode) || "ORG-1",
                orderId: v.orderId.trim(),
                customerName: v.customerName.trim(),
                reason: v.reason.trim(),
                refundAmount: Number(v.refundAmount) || 0,
                status: "Requested",
                restocked: false,
              });
              toast.success(`Return logged for ${v.orderId.trim()}.`);
            }}
          />
        )}
      </div>
    );
  }

  // ========================================
  // FINANCE
  // ========================================
  if (section === "finance") {
    const completed = orders.filter((o) => o.status === "Delivered").length;
    const avg = activeOrders.length ? revenue / activeOrders.length : 0;
    const costBasisSummary =
      estCostOrderCount === 0 && storeCostOrderCount > 0
        ? "100% store DB cost"
        : storeCostOrderCount > 0
          ? `${storeCostOrderCount.toLocaleString()} store DB · ${estCostOrderCount.toLocaleString()} category est.`
          : `Category wholesale est. (${estCostOrderCount.toLocaleString()} orders)`;
    const invCostSummary =
      estCostProductCount === 0 && storeCostProductCount > 0
        ? "Store DB cost"
        : storeCostProductCount > 0
          ? `${storeCostProductCount} store DB · ${estCostProductCount} category est.`
          : `Category wholesale est. (${estCostProductCount} SKUs)`;

    const orgFinancialRows = (Object.keys(ORG_META) as OrgKey[])
      .map((orgKey) => {
        const meta = ORG_META[orgKey];
        const orgActive = activeOrders.filter((o) => o.orgKey === orgKey);
        const orgDelivered = orders.filter(
          (o) => o.orgKey === orgKey && o.status === "Delivered"
        ).length;
        const orgProds = resolvedProdCosts.filter(
          (item) => item.product.orgKey === orgKey
        );
        if (
          selectedOrgSlug !== "all" &&
          orgActive.length === 0 &&
          orgProds.length === 0
        ) {
          return null;
        }
        const orgRev = orgActive.reduce((s, o) => s + getOrderRevenueAmount(o), 0);
        const orgCosts = orgActive.map((o) => resolveOrderCost(o));
        const orgCogs = orgCosts.reduce((s, c) => s + c.cost, 0);
        const orgProfit = orgRev - orgCogs;
        const orgMargin = orgRev > 0 ? (orgProfit / orgRev) * 100 : 0;
        const orgInvCost = orgProds.reduce(
          (s, item) => s + item.cost * item.product.stock,
          0
        );
        const orgInvRetail = orgProds.reduce(
          (s, item) => s + item.product.price * item.product.stock,
          0
        );
        const orgStoreOrders = orgCosts.filter(
          (c) => c.costSource === "store"
        ).length;
        const basisLabel =
          orgActive.length > 0 && orgStoreOrders === orgActive.length
            ? "Store DB"
            : orgStoreOrders > 0
              ? "Store + Cat. Est."
              : "Category Est.";
        const basisTone: "green" | "blue" | "yellow" =
          basisLabel === "Store DB"
            ? "green"
            : basisLabel === "Store + Cat. Est."
              ? "blue"
              : "yellow";
        return {
          orgKey,
          meta,
          activeCount: orgActive.length,
          deliveredCount: orgDelivered,
          rev: orgRev,
          cogs: orgCogs,
          profit: orgProfit,
          margin: orgMargin,
          invCost: orgInvCost,
          invRetail: orgInvRetail,
          basisLabel,
          basisTone,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between">
          <SectionTitle
            theme={design}
            title="Finance & Reports"
            text="Revenue, category-weighted COGS (or store DB cost where recorded), gross profit, and server-side CSV export."
          />
          <button
            onClick={() => void exportCSV()}
            disabled={exportingCsv}
            className="px-4 py-2 text-xs font-semibold disabled:opacity-60"
            style={{ ...design.buttonStyle, borderRadius: design.radius }}
          >
            {exportingCsv ? "Generating CSV…" : "Export CSV (Server)"}
          </button>
        </div>

        <div className="grid md:grid-cols-4 gap-3">
          {[
            {
              label: "Revenue",
              value: revenue,
              sub: `${activeOrders.length.toLocaleString()} active orders`,
            },
            {
              label: storeCostOrderCount === activeOrders.length && activeOrders.length > 0
                ? "Actual Cost (COGS)"
                : "Cost (COGS)",
              value: actualCost,
              sub: costBasisSummary,
            },
            {
              label: storeCostOrderCount === activeOrders.length && activeOrders.length > 0
                ? "Actual Gross Profit"
                : "Gross Profit",
              value: profit,
              sub: `${revenue ? ((profit / revenue) * 100).toFixed(1) : "0.0"}% margin`,
            },
            {
              label: "Delivered Orders",
              value: completed,
              sub: `${Math.round((completed / Math.max(1, orders.length)) * 100)}% of ${orders.length.toLocaleString()} orders`,
            },
          ].map(({ label, value, sub }) => (
            <div
              key={label}
              className="p-4"
              style={{
                background: design.panel,
                border: `1px solid ${design.border}`,
                borderRadius: design.radius,
              }}
            >
              <div className="text-xs" style={{ color: design.muted }}>
                {label}
              </div>
              <div
                className="text-2xl font-bold mt-1"
                style={{ color: design.text }}
              >
                {label === "Delivered Orders"
                  ? value.toLocaleString()
                  : PHP + Math.round(Number(value)).toLocaleString()}
              </div>
              <div className="text-[11px] mt-1" style={{ color: design.muted }}>
                {sub}
              </div>
            </div>
          ))}
        </div>

        <div
          className="p-5"
          style={{
            background: design.panel,
            border: `1px solid ${design.border}`,
            borderRadius: design.radius,
          }}
        >
          <div
            className="font-semibold text-sm"
            style={{ color: design.text }}
          >
            Sales summary
          </div>
          <div className="grid md:grid-cols-3 gap-3 mt-4">
            <div
              className="p-4"
              style={{
                background: design.panelMuted,
                borderRadius: design.radius,
              }}
            >
              <div className="text-xs" style={{ color: design.muted }}>
                Average order value
              </div>
              <div
                className="text-lg font-bold mt-1"
                style={{ color: design.text }}
              >
                {PHP}
                {avg.toLocaleString(undefined, { maximumFractionDigits: 2 })}
              </div>
            </div>
            <div
              className="p-4"
              style={{
                background: design.panelMuted,
                borderRadius: design.radius,
              }}
            >
              <div className="text-xs" style={{ color: design.muted }}>
                {storeCostOrderCount === activeOrders.length && activeOrders.length > 0
                  ? "Actual gross margin"
                  : "Blended gross margin"}
              </div>
              <div
                className="text-lg font-bold mt-1"
                style={{ color: design.text }}
              >
                {revenue ? ((profit / revenue) * 100).toFixed(1) : "0.0"}%
              </div>
              <div className="text-[11px] mt-1" style={{ color: design.muted }}>
                {costBasisSummary}
              </div>
            </div>
            <div
              className="p-4"
              style={{
                background: design.panelMuted,
                borderRadius: design.radius,
              }}
            >
              <div className="text-xs" style={{ color: design.muted }}>
                Inventory Cost vs. Retail
              </div>
              <div
                className="text-sm font-bold mt-1"
                style={{ color: design.text }}
              >
                {PHP}
                {Math.round(inventoryCostBasis).toLocaleString()} / {PHP}
                {Math.round(inventoryRetailValue).toLocaleString()}
              </div>
              <div className="text-[11px] mt-1" style={{ color: design.muted }}>
                {invCostSummary}
              </div>
            </div>
          </div>
        </div>

        <div
          className="p-5"
          style={{
            background: design.panel,
            border: `1px solid ${design.border}`,
            borderRadius: design.radius,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <div className="font-semibold text-sm" style={{ color: design.text }}>
                Financial Breakdown by Organization
              </div>
              <div className="text-xs mt-0.5" style={{ color: design.muted }}>
                Per-organization revenue, wholesale COGS, gross margin, and inventory cost basis
              </div>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr
                  className="text-left border-b"
                  style={{ color: design.muted, borderColor: design.border }}
                >
                  <th className="py-2 pr-3 font-medium">Organization</th>
                  <th className="py-2 px-3 font-medium text-right">Orders</th>
                  <th className="py-2 px-3 font-medium text-right">Revenue</th>
                  <th className="py-2 px-3 font-medium text-right">COGS</th>
                  <th className="py-2 px-3 font-medium text-right">Gross Profit</th>
                  <th className="py-2 px-3 font-medium text-right">Margin</th>
                  <th className="py-2 px-3 font-medium text-right">Inventory Cost / Retail</th>
                  <th className="py-2 pl-3 font-medium text-right">Cost Basis</th>
                </tr>
              </thead>
              <tbody>
                {orgFinancialRows.map((row) => (
                  <tr
                    key={row.orgKey}
                    className="border-b last:border-b-0"
                    style={{ borderColor: design.border }}
                  >
                    <td className="py-3 pr-3 font-semibold" style={{ color: design.text }}>
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full inline-block"
                          style={{ background: row.meta.color }}
                        />
                        {row.meta.label}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right" style={{ color: design.text }}>
                      {row.activeCount.toLocaleString()}
                      <span className="block text-[10px]" style={{ color: design.muted }}>
                        {row.deliveredCount.toLocaleString()} delivered
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-semibold" style={{ color: design.text }}>
                      {PHP}
                      {Math.round(row.rev).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right" style={{ color: design.muted }}>
                      {PHP}
                      {Math.round(row.cogs).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold text-emerald-400">
                      {PHP}
                      {Math.round(row.profit).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-semibold" style={{ color: design.text }}>
                      {row.margin.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right" style={{ color: design.muted }}>
                      {PHP}
                      {Math.round(row.invCost).toLocaleString()} / {PHP}
                      {Math.round(row.invRetail).toLocaleString()}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <Pill tone={row.basisTone}>{row.basisLabel}</Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div
            className="mt-4 pt-3 border-t text-[11px] flex flex-wrap gap-x-4 gap-y-1"
            style={{ borderColor: design.border, color: design.muted }}
          >
            <span className="font-medium" style={{ color: design.text }}>
              Category Wholesale Cost Rules (used when store cost is 0):
            </span>
            {WHOLESALE_COST_RULES.map((rule) => (
              <span key={`${rule.orgCode}-${rule.label}`}>
                {rule.label}: {Math.round(rule.ratio * 100)}%
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ========================================
  // PROMOTIONS
  // ========================================
  

  // ========================================
  // SECURITY
  // ========================================
  if (section === "security") {
    return (
      <div className="flex flex-col gap-5">
        <SectionTitle
          theme={design}
          title="Security & Audit"
          text="Review Supabase admin profiles, two-factor status, and recent activity."
        />
        <div
          className="p-5"
          style={{
            background: design.panel,
            border: `1px solid ${design.border}`,
            borderRadius: design.radius,
          }}
        >
          <div
            className="font-semibold text-sm mb-4"
            style={{ color: design.text }}
          >
            Supabase Admin Accounts ({staffProfiles.length})
          </div>
          <div className="flex flex-col gap-2">
            {staffProfiles.map((emp) => {
              const enabled = !!twoFactor[emp.id];
              return (
                <div
                  key={emp.id}
                  className="p-4 flex items-center justify-between gap-4"
                  style={{
                    background: design.panelMuted,
                    borderRadius: design.radius,
                  }}
                >
                  <div>
                    <div
                      className="text-sm font-semibold"
                      style={{ color: design.text }}
                    >
                      {emp.name}
                    </div>
                    <div
                      className="text-xs mt-1"
                      style={{ color: design.muted }}
                    >
                      {emp.email} ·{" "}
                      {emp.role === "superadmin"
                        ? "Super Admin · Full Access"
                        : `${emp.role === "staff" ? "Staff" : "Org Admin"} · ${emp.orgKey ? ORG_META[emp.orgKey].label : "Unassigned"}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Pill
                      tone={
                        emp.isSuperAdmin
                          ? "blue"
                          : emp.storeUserId
                            ? "green"
                            : "yellow"
                      }
                    >
                      {emp.isSuperAdmin
                        ? "Global · 3 Orgs"
                        : emp.storeUserId
                          ? `Connected · ${emp.orgCode ?? "ORG"}`
                          : "Pending Sync"}
                    </Pill>
                    <Pill tone={enabled ? "green" : "yellow"}>
                      {enabled ? "2FA On" : "2FA Off"}
                    </Pill>
                    <button
                      onClick={() => toggle2FA(emp.id)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium"
                      style={{
                        background: `${design.text}15`,
                        color: design.text,
                      }}
                    >
                      {enabled ? "Disable 2FA" : "Enable 2FA"}
                    </button>
                  </div>
                </div>
              );
            })}
            {staffProfiles.length === 0 && (
              <div className="text-xs py-4" style={{ color: design.muted }}>
                No profiles found in public.profiles.
              </div>
            )}
          </div>
        </div>
        <div
          className="p-5"
          style={{
            background: design.panel,
            border: `1px solid ${design.border}`,
            borderRadius: design.radius,
          }}
        >
          <div
            className="font-semibold text-sm mb-4"
            style={{ color: design.text }}
          >
            Activity Log
          </div>
          {auditLogs.length === 0 ? (
            <div className="text-xs py-4" style={{ color: design.muted }}>
              No activity recorded in this session yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2 max-h-[420px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3"
                  style={{
                    background: design.panelMuted,
                    borderRadius: design.radius,
                  }}
                >
                  <div className="flex justify-between gap-3">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: design.text }}
                    >
                      {log.action} · {log.entity}
                    </span>
                    <span
                      className="text-[10px]"
                      style={{ color: design.muted }}
                    >
                      {log.timestamp}
                    </span>
                  </div>
                  <div
                    className="text-xs mt-1"
                    style={{ color: design.muted }}
                  >
                    {log.details} · by {log.actor}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}