import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/context/useApp";
import { useToast } from "@/components/ToastProvider";
import {
  downloadServerCsv,
  globalSearchSupabase,
  type CsvExportType,
  type GlobalSearchResults,
} from "@/lib/federatedApi";
import {
  filterNotificationsByOrg,
  ORG_META,
  type AppNotification,
  type Order,
} from "@/types/erp";

const PHP = "₱";

type Props = {
  onNavigate: (section: string) => void;
  onOpenOrder?: (order: Order) => void;
  onOpenCustomer?: (name: string) => void;
};

function sectionForNotification(n: AppNotification): string {
  if (n.type === "inventory") return "inventory";
  if (n.type === "order") return "orders";
  if (n.type === "return") return "returns";
  return "notifications";
}

export default function AdminQuickTools({
  onNavigate,
  onOpenOrder,
  onOpenCustomer,
}: Props) {
  const { notifications, markNotificationRead, selectedOrgSlug, dateBounds } =
    useApp();
  const toast = useToast();

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<GlobalSearchResults>({
    products: [],
    orders: [],
    customers: [],
  });
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [exportsOpen, setExportsOpen] = useState(false);
  const [exportingType, setExportingType] = useState<CsvExportType | null>(null);

  const scopedNotifications = useMemo(
    () => filterNotificationsByOrg(notifications, selectedOrgSlug),
    [notifications, selectedOrgSlug]
  );

  const unreadCount = useMemo(
    () => scopedNotifications.filter((n) => !n.read).length,
    [scopedNotifications]
  );

  // Server-side Supabase .textSearch() with 250ms debounce across ALL organizations
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ products: [], orders: [], customers: [] });
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);

    const timer = window.setTimeout(() => {
      void globalSearchSupabase(trimmed)
        .then((res) => {
          if (!cancelled) setResults(res);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const hasResults =
    results.products.length +
      results.orders.length +
      results.customers.length >
    0;

  async function handleExport(type: CsvExportType) {
    setExportingType(type);
    const { error } = await downloadServerCsv(type, {
      orgSlug: selectedOrgSlug,
      from: dateBounds.from,
      to: dateBounds.to,
    });
    setExportingType(null);
    setExportsOpen(false);
    if (error) {
      toast.error(error);
    } else {
      toast.success(`Exported ${type} CSV from server.`);
    }
  }

  return (
    <div className="flex items-center gap-2 relative">
      {/* SERVER-SIDE SUPABASE FULL-TEXT SEARCH (.textSearch across ALL orgs) */}
      <div className="relative hidden lg:block">
        <div
          className="flex items-center gap-2 rounded-xl px-3 py-2 w-72"
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          <span style={{ color: "#8888aa" }}>⌕</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search all orgs in Supabase..."
            className="bg-transparent outline-none text-xs text-white placeholder:text-[#666680] w-full"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="text-[#8888aa] hover:text-white"
            >
              ×
            </button>
          )}
        </div>

        {query.trim() && (
          <div
            className="absolute top-12 right-0 w-96 rounded-2xl p-2 z-40 shadow-2xl"
            style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
          >
            <div
              className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider flex items-center justify-between"
              style={{ color: "#8888aa", borderBottom: "1px solid #2e2e4a" }}
            >
              <span>Supabase Full-Text Search (All Orgs)</span>
              {searching && <span className="text-purple-400">Searching…</span>}
            </div>

            {!searching && !hasResults && (
              <div className="p-4 text-xs text-center" style={{ color: "#8888aa" }}>
                No matching records across organizations.
              </div>
            )}

            {results.products.length > 0 && (
              <div>
                <div
                  className="px-3 py-2 text-[10px] font-semibold uppercase"
                  style={{ color: "#8888aa" }}
                >
                  Products
                </div>
                {results.products.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setQuery("");
                      onNavigate("inventory");
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/5"
                  >
                    <div className="text-xs font-medium text-white">{p.name}</div>
                    <div className="text-[10px]" style={{ color: "#8888aa" }}>
                      {p.organization} · {p.category} · {p.stock} in stock
                    </div>
                  </button>
                ))}
              </div>
            )}

            {results.orders.length > 0 && (
              <div>
                <div
                  className="px-3 py-2 text-[10px] font-semibold uppercase"
                  style={{ color: "#8888aa" }}
                >
                  Orders
                </div>
                {results.orders.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => {
                      setQuery("");
                      onOpenOrder?.(o);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/5"
                  >
                    <div className="text-xs font-medium text-white">
                      {o.orderNumber} · {o.customerName}
                    </div>
                    <div className="text-[10px]" style={{ color: "#8888aa" }}>
                      {o.organization} · {o.status} · {PHP}
                      {o.total.toLocaleString()}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {results.customers.length > 0 && (
              <div>
                <div
                  className="px-3 py-2 text-[10px] font-semibold uppercase"
                  style={{ color: "#8888aa" }}
                >
                  Customers
                </div>
                {results.customers.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => {
                      setQuery("");
                      onOpenCustomer?.(c.name);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-white/5"
                  >
                    <div className="text-xs font-medium text-white">{c.name}</div>
                    <div className="text-[10px]" style={{ color: "#8888aa" }}>
                      {c.email}
                      {c.phone ? ` · ${c.phone}` : ""}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* PERSISTENT SUPABASE NOTIFICATIONS DROPDOWN */}
      <div className="relative">
        <button
          onClick={() => setNotificationsOpen((v) => !v)}
          className="relative w-9 h-9 rounded-xl flex items-center justify-center text-sm hover:bg-white/5"
          style={{ color: "#c4b5fd", border: "1px solid #2e2e4a" }}
          aria-label="Notifications"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center bg-red-500 text-white">
              {Math.min(unreadCount, 99)}
            </span>
          )}
        </button>

        {notificationsOpen && (
          <div
            className="absolute top-11 right-0 w-80 rounded-2xl p-2 z-40 shadow-2xl"
            style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-xs font-semibold text-white">
                Notifications
              </span>
              <span className="text-[10px]" style={{ color: "#8888aa" }}>
                {unreadCount} unread · {scopedNotifications.length} total
              </span>
            </div>

            {scopedNotifications.length === 0 ? (
              <div className="p-4 text-xs text-center" style={{ color: "#8888aa" }}>
                You&apos;re all caught up.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto">
                {scopedNotifications.slice(0, 12).map((n) => (
                  <button
                    key={n.id}
                    onClick={() => {
                      setNotificationsOpen(false);
                      void markNotificationRead(n.id);
                      onNavigate(sectionForNotification(n));
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-white/5 flex items-start justify-between gap-2"
                    style={{ opacity: n.read ? 0.6 : 1 }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-white truncate">
                          {n.title}
                        </span>
                        {n.orgKey && (
                          <span
                            className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0 font-semibold"
                            style={{
                              background: ORG_META[n.orgKey].bg,
                              color: ORG_META[n.orgKey].color,
                            }}
                          >
                            {ORG_META[n.orgKey].code}
                          </span>
                        )}
                      </div>
                      <div
                        className="text-[10px] mt-0.5 line-clamp-2"
                        style={{ color: "#8888aa" }}
                      >
                        {n.message}
                      </div>
                    </div>
                    {!n.read && (
                      <span className="w-2 h-2 rounded-full bg-violet-400 mt-1 shrink-0" />
                    )}
                  </button>
                ))}
              </div>
            )}

            <button
              onClick={() => {
                setNotificationsOpen(false);
                onNavigate("notifications");
              }}
              className="w-full mt-1 py-2 text-center text-[11px] font-semibold rounded-xl hover:bg-white/5"
              style={{ color: "#a78bfa", borderTop: "1px solid #2e2e4a" }}
            >
              View All Notifications →
            </button>
          </div>
        )}
      </div>

      {/* SERVER-SIDE STREAMING CSV EXPORT (Supabase Edge Function) */}
      <div className="relative">
        <button
          onClick={() => setExportsOpen((v) => !v)}
          disabled={exportingType !== null}
          className="h-9 px-3 rounded-xl text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
          style={{ background: "#8b5cf6" }}
        >
          {exportingType ? "Exporting…" : "Export"}
        </button>

        {exportsOpen && (
          <div
            className="absolute top-11 right-0 w-52 rounded-2xl p-2 z-40 shadow-2xl"
            style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
          >
            <div
              className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider"
              style={{ color: "#8888aa" }}
            >
              Server CSV (Edge Function)
            </div>
            {(
              [
                ["products", "Inventory (with Cost)"],
                ["orders", "Orders (with Profit)"],
                ["transactions", "Transaction Ledger"],
                ["customers", "Customers Directory"],
                ["purchase_orders", "Purchase Orders"],
              ] as const
            ).map(([type, label]) => (
              <button
                key={type}
                onClick={() => void handleExport(type)}
                className="w-full text-left px-3 py-2 rounded-xl text-xs text-white hover:bg-white/5"
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
