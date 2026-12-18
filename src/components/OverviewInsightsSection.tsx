import { useMemo } from "react";
import {
  ALIGNED_PAYMENT_METHODS,
  formatPaymentStatusLabel,
  getInitials,
  getOrderRevenueAmount,
  getPaymentMethodStyle,
  isOrderCountedForRevenue,
  mergeCustomersWithOrders,
  normalizeOrderPaymentMethod,
  ORG_META,
  orgKeyToCode,
  type Customer,
  type Order,
  type Organization,
  type OrgKey,
} from "@/types/erp";

const PHP = String.fromCharCode(0x20b1);

interface OverviewInsightsSectionProps {
  activeOrg?: Organization | null;
  organizations: Organization[];
  customers: Customer[];
  orders: Order[];
  onSelectCustomer: (customerId: string) => void;
  onTrackOrder: (orderId: string) => void;
  onViewOrgCustomers: (orgSlug?: string) => void;
  onViewPaymentOrders: (method: string) => void;
  onViewAllOrders: () => void;
}

interface TopCustomerEntry {
  customer: Customer;
  preferredPayment?: string;
}

function resolveOrgDisplay(
  orgKey: OrgKey,
  organizations: Organization[]
): { label: string; code: string; color: string; slug?: string } {
  const matched = organizations.find((o) => o.orgKey === orgKey);
  return {
    label: matched?.name ?? ORG_META[orgKey].shortLabel,
    code: matched?.orgCode ?? orgKeyToCode(orgKey),
    color: ORG_META[orgKey].color,
    slug: matched?.slug,
  };
}

export default function OverviewInsightsSection({
  activeOrg,
  organizations,
  customers,
  orders,
  onSelectCustomer,
  onTrackOrder,
  onViewOrgCustomers,
  onViewPaymentOrders,
  onViewAllOrders,
}: OverviewInsightsSectionProps) {
  const {
    overallTopCustomers,
    perOrgTopCustomers,
    paymentStats,
    recentOrders,
  } = useMemo(() => {
    const merged = mergeCustomersWithOrders(customers, orders);

    // Track most frequently used payment method per customer (orgCode + email/name)
    const methodCounts = new Map<string, Map<string, number>>();
    const recordMethod = (key: string, method?: string) => {
      if (!method) return;
      const bucket = methodCounts.get(key) ?? new Map<string, number>();
      bucket.set(method, (bucket.get(method) ?? 0) + 1);
      methodCounts.set(key, bucket);
    };

    for (const o of orders) {
      const method = normalizeOrderPaymentMethod(o.paymentMethod);
      if (!method) continue;
      const codeKey = o.orgCode || orgKeyToCode(o.orgKey);
      const email = (o.customerEmail || "").trim().toLowerCase();
      const name = (o.customerName || "").trim().toLowerCase();
      if (email && !email.startsWith("unknown@")) {
        recordMethod(`${codeKey}::email::${email}`, method);
      }
      if (name && name !== "customer" && name !== "unknown customer") {
        recordMethod(`${codeKey}::name::${name}`, method);
      }
    }

    const pickPreferredMethod = (c: Customer): string | undefined => {
      const codeKey = c.orgCode ?? orgKeyToCode(c.orgKeys[0] ?? "org-1");
      const emailKey = `${codeKey}::email::${c.email.trim().toLowerCase()}`;
      const nameKey = `${codeKey}::name::${c.name.trim().toLowerCase()}`;
      const counts = methodCounts.get(emailKey) ?? methodCounts.get(nameKey);
      if (!counts || counts.size === 0) return undefined;
      let best: string | undefined;
      let bestCount = -1;
      counts.forEach((cnt, m) => {
        if (cnt > bestCount) {
          best = m;
          bestCount = cnt;
        }
      });
      return best;
    };

    const sortedBySpend = [...merged]
      .filter((c) => c.orderCount > 0 || c.totalSpent > 0)
      .sort(
        (a, b) =>
          b.totalSpent - a.totalSpent ||
          b.orderCount - a.orderCount ||
          (b.accountBalance ?? 0) - (a.accountBalance ?? 0)
      );

    const wrap = (list: Customer[]): TopCustomerEntry[] =>
      list.map((customer) => ({
        customer,
        preferredPayment: pickPreferredMethod(customer),
      }));

    const perOrg = new Map<
      OrgKey,
      { totalCustomers: number; entries: TopCustomerEntry[] }
    >();
    (["org-1", "org-2", "org-3"] as OrgKey[]).forEach((orgKey) => {
      const code = orgKeyToCode(orgKey);
      const orgAllCustomers = merged.filter(
        (c) => (c.orgCode ?? orgKeyToCode(c.orgKeys[0] ?? "org-1")) === code
      );
      const orgTop = sortedBySpend
        .filter(
          (c) => (c.orgCode ?? orgKeyToCode(c.orgKeys[0] ?? "org-1")) === code
        )
        .slice(0, activeOrg ? 8 : 5);
      perOrg.set(orgKey, {
        totalCustomers: orgAllCustomers.length,
        entries: wrap(orgTop),
      });
    });

    // Payment Methods Breakdown aligned across all 3 organizations
    const pmMap = new Map<
      string,
      {
        method: string;
        orders: number;
        revenue: number;
        byOrg: Record<OrgKey, number>;
      }
    >();
    for (const m of ALIGNED_PAYMENT_METHODS) {
      pmMap.set(m, {
        method: m,
        orders: 0,
        revenue: 0,
        byOrg: { "org-1": 0, "org-2": 0, "org-3": 0 },
      });
    }

    for (const o of orders) {
      const method =
        normalizeOrderPaymentMethod(o.paymentMethod) ?? "Unspecified";
      const entry = pmMap.get(method) ?? {
        method,
        orders: 0,
        revenue: 0,
        byOrg: { "org-1": 0, "org-2": 0, "org-3": 0 },
      };
      entry.orders += 1;
      entry.byOrg[o.orgKey] = (entry.byOrg[o.orgKey] ?? 0) + 1;
      if (isOrderCountedForRevenue(o)) {
        entry.revenue += getOrderRevenueAmount(o);
      }
      pmMap.set(method, entry);
    }

    const totalPmOrders = orders.length;
    const stats = Array.from(pmMap.values())
      .filter(
        (item) =>
          ALIGNED_PAYMENT_METHODS.includes(
            item.method as (typeof ALIGNED_PAYMENT_METHODS)[number]
          ) || item.orders > 0
      )
      .map((item) => ({
        ...item,
        sharePct: totalPmOrders > 0 ? (item.orders / totalPmOrders) * 100 : 0,
      }))
      .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue);

    const newest = [...orders]
      .sort((a, b) => {
        const da = new Date(a.createdAt || a.date).getTime() || 0;
        const db = new Date(b.createdAt || b.date).getTime() || 0;
        return db - da;
      })
      .slice(0, 6);

    return {
      overallTopCustomers: wrap(sortedBySpend.slice(0, 5)),
      perOrgTopCustomers: perOrg,
      paymentStats: stats,
      recentOrders: newest,
    };
  }, [customers, orders, activeOrg]);

  const orgKeysToShow: OrgKey[] = activeOrg
    ? [activeOrg.orgKey]
    : ["org-1", "org-2", "org-3"];

  return (
    <div className="flex flex-col gap-6">
      {/* ── PAYMENT METHODS BREAKDOWN (ALIGNED ACROSS ORGS) ── */}
      <div
        className="rounded-2xl p-5"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <div className="font-semibold text-sm text-white">
              Payment Methods Across Organizations
            </div>
            <div className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
              Aligned across School Supplies, Appliance Marketplace, and Uniforms &amp; Fabrics · click any card to filter orders
            </div>
          </div>
          <button
            onClick={onViewAllOrders}
            className="text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-white/5"
            style={{ color: "#a78bfa", border: "1px solid #2e2e4a" }}
          >
            View All Orders
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {paymentStats.map((pm) => {
            const pillStyle = getPaymentMethodStyle(pm.method);
            return (
              <button
                key={pm.method}
                type="button"
                onClick={() => onViewPaymentOrders(pm.method)}
                className="text-left rounded-xl p-4 transition-colors hover:bg-white/[0.03]"
                style={{
                  background: "#13131f",
                  border: `1px solid ${pillStyle.border}`,
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <span
                    className="text-xs font-semibold px-2.5 py-0.5 rounded-full"
                    style={{
                      background: pillStyle.bg,
                      color: pillStyle.color,
                    }}
                  >
                    {pm.method}
                  </span>
                  <span
                    className="text-xs font-mono"
                    style={{ color: "#8888aa" }}
                  >
                    {pm.sharePct.toFixed(1)}%
                  </span>
                </div>

                <div className="text-lg font-bold text-white">
                  {pm.orders.toLocaleString()}{" "}
                  <span
                    className="text-xs font-normal"
                    style={{ color: "#8888aa" }}
                  >
                    orders
                  </span>
                </div>
                <div className="text-xs mt-0.5 font-mono" style={{ color: pillStyle.color }}>
                  {PHP}
                  {Math.round(pm.revenue).toLocaleString()} revenue
                </div>

                <div
                  className="w-full h-1.5 rounded-full mt-3 overflow-hidden"
                  style={{ background: "#2e2e4a" }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, Math.max(pm.orders > 0 ? 4 : 0, pm.sharePct))}%`,
                      background: pillStyle.color,
                    }}
                  />
                </div>

                {!activeOrg && (
                  <div
                    className="flex items-center gap-2 mt-2.5 text-[10px]"
                    style={{ color: "#8888aa" }}
                  >
                    {(["org-1", "org-2", "org-3"] as OrgKey[]).map((k) => (
                      <span key={k}>
                        {orgKeyToCode(k)}: {pm.byOrg[k] ?? 0}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── TOP CUSTOMERS PER ORGANIZATION ── */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">
              {activeOrg
                ? `Top Customers · ${activeOrg.name}`
                : "Top Customers per Organization"}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
              Ranked by counted revenue and active orders in the selected scope · click a customer for CRM &amp; ledger history
            </p>
          </div>
          <button
            onClick={() => onViewOrgCustomers(activeOrg?.slug)}
            className="text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-white/5"
            style={{ color: "#a78bfa", border: "1px solid #2e2e4a" }}
          >
            Open Customer Directory
          </button>
        </div>

        <div
          className={`grid grid-cols-1 ${
            orgKeysToShow.length === 1 ? "" : "lg:grid-cols-3"
          } gap-4`}
        >
          {orgKeysToShow.map((orgKey) => {
            const orgInfo = resolveOrgDisplay(orgKey, organizations);
            const bucket = perOrgTopCustomers.get(orgKey) ?? {
              totalCustomers: 0,
              entries: [],
            };

            return (
              <div
                key={orgKey}
                className="rounded-2xl p-5 flex flex-col gap-3"
                style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: orgInfo.color }}
                      />
                      <span className="text-sm font-semibold text-white truncate">
                        {orgInfo.label}
                      </span>
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: "#8888aa" }}>
                      {orgInfo.code} · {bucket.totalCustomers.toLocaleString()} synced customers
                    </div>
                  </div>
                  <button
                    onClick={() => onViewOrgCustomers(orgInfo.slug ?? orgKey)}
                    className="text-[11px] font-medium px-2.5 py-1 rounded-lg hover:bg-white/5 shrink-0"
                    style={{
                      background: `${orgInfo.color}18`,
                      color: orgInfo.color,
                    }}
                  >
                    View All
                  </button>
                </div>

                {bucket.entries.length === 0 ? (
                  <div
                    className="py-6 text-center text-xs rounded-xl"
                    style={{ background: "#13131f", color: "#8888aa" }}
                  >
                    No customer order activity in this date range.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {bucket.entries.map(({ customer, preferredPayment }, idx) => {
                      const pmStyle = preferredPayment
                        ? getPaymentMethodStyle(preferredPayment)
                        : null;
                      return (
                        <button
                          key={customer.id}
                          type="button"
                          onClick={() => onSelectCustomer(customer.id)}
                          className="w-full text-left rounded-xl p-3 flex items-center justify-between gap-3 transition-colors hover:bg-white/[0.04]"
                          style={{
                            background: "#13131f",
                            border: "1px solid #2e2e4a80",
                          }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-5 text-xs font-bold font-mono shrink-0 text-center"
                              style={{
                                color: idx === 0 ? "#fbbf24" : "#8888aa",
                              }}
                            >
                              #{idx + 1}
                            </span>
                            <div
                              className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
                              style={{ background: `${orgInfo.color}33`, color: orgInfo.color }}
                            >
                              {getInitials(customer.name)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-white truncate">
                                  {customer.name}
                                </span>
                                {customer.tierStatus === "VIP" && (
                                  <span
                                    className="text-[10px] px-1.5 py-0.2 rounded font-semibold shrink-0"
                                    style={{
                                      background: "#f59e0b22",
                                      color: "#fbbf24",
                                    }}
                                  >
                                    VIP
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span
                                  className="text-[10px] truncate max-w-[140px]"
                                  style={{ color: "#8888aa" }}
                                >
                                  {customer.customerCode || customer.email}
                                </span>
                                {preferredPayment && pmStyle && (
                                  <span
                                    className="text-[10px] px-1.5 py-0.2 rounded font-medium"
                                    style={{
                                      background: pmStyle.bg,
                                      color: pmStyle.color,
                                    }}
                                  >
                                    {preferredPayment}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className="text-xs font-bold font-mono"
                              style={{ color: orgInfo.color }}
                            >
                              {PHP}
                              {Math.round(customer.totalSpent).toLocaleString()}
                            </div>
                            <div
                              className="text-[10px] mt-0.5"
                              style={{ color: "#8888aa" }}
                            >
                              {customer.orderCount} order
                              {customer.orderCount === 1 ? "" : "s"}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── CONSOLIDATED TOP CUSTOMERS + RECENT ORDERS ── */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {!activeOrg && (
          <div
            className="rounded-2xl p-5"
            style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <div className="font-semibold text-sm text-white">
                  Top Spend Leaderboard (All Organizations)
                </div>
                <div className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
                  Highest lifetime / scoped buyers across ORG-1, ORG-2, and ORG-3
                </div>
              </div>
            </div>

            {overallTopCustomers.length === 0 ? (
              <div
                className="py-8 text-center text-xs rounded-xl"
                style={{ background: "#13131f", color: "#8888aa" }}
              >
                No customer orders recorded in this range.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr style={{ borderBottom: "1px solid #2e2e4a" }}>
                      {["Customer", "Organization", "Favorite Pay", "Orders", "Spent"].map(
                        (h) => (
                          <th
                            key={h}
                            className="text-left pb-2.5 font-medium whitespace-nowrap"
                            style={{ color: "#8888aa" }}
                          >
                            {h}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {overallTopCustomers.map(({ customer, preferredPayment }) => {
                      const orgKey = customer.orgCode
                        ? ((customer.orgCode === "ORG-1"
                            ? "org-1"
                            : customer.orgCode === "ORG-2"
                              ? "org-2"
                              : "org-3") as OrgKey)
                        : customer.orgKeys[0] ?? "org-1";
                      const orgInfo = resolveOrgDisplay(orgKey, organizations);
                      const pmStyle = preferredPayment
                        ? getPaymentMethodStyle(preferredPayment)
                        : null;
                      return (
                        <tr
                          key={customer.id}
                          onClick={() => onSelectCustomer(customer.id)}
                          className="cursor-pointer hover:bg-white/[0.03]"
                          style={{ borderBottom: "1px solid #2e2e4a22" }}
                        >
                          <td className="py-2.5 pr-2">
                            <div className="font-semibold text-white truncate max-w-[150px]">
                              {customer.name}
                            </div>
                            <div
                              className="text-[10px] truncate max-w-[150px]"
                              style={{ color: "#8888aa" }}
                            >
                              {customer.email}
                            </div>
                          </td>
                          <td className="py-2.5 pr-2">
                            <span
                              className="text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap"
                              style={{
                                background: `${orgInfo.color}20`,
                                color: orgInfo.color,
                              }}
                            >
                              {orgInfo.label}
                            </span>
                          </td>
                          <td className="py-2.5 pr-2">
                            {preferredPayment && pmStyle ? (
                              <span
                                className="text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap font-medium"
                                style={{
                                  background: pmStyle.bg,
                                  color: pmStyle.color,
                                }}
                              >
                                {preferredPayment}
                              </span>
                            ) : (
                              <span style={{ color: "#8888aa" }}>—</span>
                            )}
                          </td>
                          <td className="py-2.5 pr-2 font-mono text-white">
                            {customer.orderCount}
                          </td>
                          <td
                            className="py-2.5 font-mono font-bold whitespace-nowrap"
                            style={{ color: orgInfo.color }}
                          >
                            {PHP}
                            {Math.round(customer.totalSpent).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── RECENT ORDERS WITH PAYMENT METHODS ── */}
        <div
          className={`rounded-2xl p-5 ${activeOrg ? "xl:col-span-2" : ""}`}
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <div className="font-semibold text-sm text-white">
                Recent Orders &amp; Payment Methods
              </div>
              <div className="text-xs mt-0.5" style={{ color: "#8888aa" }}>
                Latest synced orders with customer payment method and status
              </div>
            </div>
            <button
              onClick={onViewAllOrders}
              className="text-xs font-medium px-2.5 py-1 rounded-lg hover:bg-white/5"
              style={{ color: "#a78bfa", border: "1px solid #2e2e4a" }}
            >
              All Orders
            </button>
          </div>

          {recentOrders.length === 0 ? (
            <div
              className="py-8 text-center text-xs rounded-xl"
              style={{ background: "#13131f", color: "#8888aa" }}
            >
              No recent orders in this filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr style={{ borderBottom: "1px solid #2e2e4a" }}>
                    {["Order", "Customer", "Payment", "Total", "Status", ""].map(
                      (h, i) => (
                        <th
                          key={h || i}
                          className="text-left pb-2.5 font-medium whitespace-nowrap"
                          style={{ color: "#8888aa" }}
                        >
                          {h}
                        </th>
                      )
                    )}
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((o) => {
                    const orgColor = ORG_META[o.orgKey].color;
                    const method = normalizeOrderPaymentMethod(o.paymentMethod);
                    const pmStyle = method ? getPaymentMethodStyle(method) : null;
                    const payStatusLabel = formatPaymentStatusLabel(o.paymentStatus);
                    return (
                      <tr
                        key={o.id}
                        style={{ borderBottom: "1px solid #2e2e4a22" }}
                      >
                        <td className="py-2.5 pr-2">
                          <div className="font-mono text-white truncate max-w-[115px]">
                            {o.orderNumber}
                          </div>
                          <div
                            className="text-[10px]"
                            style={{ color: orgColor }}
                          >
                            {o.organization}
                          </div>
                        </td>
                        <td className="py-2.5 pr-2">
                          <div className="text-white font-medium truncate max-w-[125px]">
                            {o.customerName}
                          </div>
                          <div
                            className="text-[10px]"
                            style={{ color: "#8888aa" }}
                          >
                            {o.date}
                          </div>
                        </td>
                        <td className="py-2.5 pr-2">
                          {method && pmStyle ? (
                            <span
                              className="text-[10px] px-2 py-0.5 rounded-full font-semibold whitespace-nowrap inline-block"
                              style={{
                                background: pmStyle.bg,
                                color: pmStyle.color,
                              }}
                            >
                              {method}
                            </span>
                          ) : (
                            <span style={{ color: "#8888aa" }}>—</span>
                          )}
                          {payStatusLabel && (
                            <div
                              className="text-[10px] mt-0.5"
                              style={{ color: "#8888aa" }}
                            >
                              {payStatusLabel}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pr-2 font-mono font-bold text-white whitespace-nowrap">
                          {PHP}
                          {o.total.toLocaleString()}
                        </td>
                        <td className="py-2.5 pr-2">
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap ${
                              o.status === "Delivered"
                                ? "bg-emerald-500/20 text-emerald-400"
                                : o.status === "Cancelled"
                                  ? "bg-red-500/20 text-red-400"
                                  : o.status === "Returned / Refunded"
                                    ? "bg-amber-500/20 text-amber-400"
                                    : "bg-blue-500/20 text-blue-400"
                            }`}
                          >
                            {o.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            onClick={() => onTrackOrder(o.id)}
                            className="text-[11px] px-2 py-1 rounded-lg font-medium hover:opacity-80"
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
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
