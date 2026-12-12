import { useState, type ReactNode } from "react";
import { useApp } from "@/context/useApp";
import { useToast } from "@/components/ToastProvider";
import ModalForm from "@/components/ModalForm";
import { downloadServerCsv } from "@/lib/federatedApi";
import {
  ORG_META,
  type PurchaseOrder,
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

  const [showPOForm, setShowPOForm] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [supplierStatus, setSupplierStatus] = useState<
    "all" | "Active" | "Inactive"
  >("all");
  const [poSearch, setPOSearch] = useState("");
  const [poStatus, setPOStatus] = useState<"all" | PurchaseOrder["status"]>(
    "all"
  );
  const [poSupplierId, setPOSupplierId] = useState("");
  const [poProductId, setPOProductId] = useState("");
  const [poQuantity, setPOQuantity] = useState("10");
  const [poUnitCost, setPOUnitCost] = useState("");
  const [exportingCsv, setExportingCsv] = useState(false);
  const [activeModal, setActiveModal] = useState<
    null | "supplier" | "return" | "promo"
  >(null);

  const toast = useToast();

  const {
    products,
    dateFilteredOrders: orders,
    selectedOrgSlug,
    dateBounds,
    suppliers,
    purchaseOrders,
    returns,
    auditLogs,
    staffProfiles,
    addSupplier,
    addPurchaseOrder,
    updatePurchaseOrderStatus,
    addReturn,
    updateReturnStatus,
    toggleRestock,
    promoCodes,
    addPromoCode,
    removePromoCode,
    twoFactor,
    updateEmployeeSecurity,
  } = useApp();

  const lowStock = products.filter((p) => p.stock <= p.reorderLevel);

  const filteredSuppliers = suppliers.filter((s) => {
    const search = supplierSearch.toLowerCase().trim();
    const matchesSearch =
      !search ||
      s.name.toLowerCase().includes(search) ||
      s.contact.toLowerCase().includes(search) ||
      s.email.toLowerCase().includes(search);
    const matchesStatus =
      supplierStatus === "all" || s.status === supplierStatus;
    return matchesSearch && matchesStatus;
  });

  const filteredPurchaseOrders = purchaseOrders.filter((po) => {
    const search = poSearch.toLowerCase().trim();
    const matchesSearch =
      !search ||
      po.id.toLowerCase().includes(search) ||
      po.supplierName.toLowerCase().includes(search) ||
      po.items.some((item) => item.productName.toLowerCase().includes(search));
    const matchesStatus = poStatus === "all" || po.status === poStatus;
    return matchesSearch && matchesStatus;
  });

  const activeSupplierCount = suppliers.filter(
    (s) => s.status === "Active"
  ).length;
  const pendingPOCount = purchaseOrders.filter(
    (po) => po.status === "Draft" || po.status === "Ordered"
  ).length;
  const totalPOValue = purchaseOrders.reduce((sum, po) => sum + po.total, 0);

    const activeOrders = orders.filter((o) => o.status !== "Cancelled");
  const revenue = activeOrders.reduce((sum, o) => sum + o.total, 0);
  
  // If actual cost data is missing, assume a 60% cost ratio for a 40% margin
  const actualCost = activeOrders.length > 0 
    ? activeOrders.reduce((sum, o) => sum + (o.costTotal || (o.total * 0.6)), 0)
    : 0;
  const profit = revenue - actualCost;

  const inventoryCostBasis = products.reduce(
    (sum, p) => sum + p.cost * p.stock,
    0
  );
  const inventoryRetailValue = products.reduce(
    (sum, p) => sum + p.price * p.stock,
    0
  );

  function createPO() {
    const supplier = suppliers.find((s) => s.id === poSupplierId);
    const product = products.find((p) => p.id === poProductId);
    const qty = Number(poQuantity);
    const unitCost = Number(poUnitCost);

    if (!supplier) return toast.error("Please select a supplier.");
    if (!product) return toast.error("Please select a product.");
    if (qty <= 0) return toast.error("Please enter a valid quantity.");
    if (unitCost <= 0) return toast.error("Please enter a valid unit cost.");

    void addPurchaseOrder({
      supplierId: supplier.id,
      supplierName: supplier.name,
      status: "Draft",
      total: qty * unitCost,
      items: [
        {
          productId: product.id,
          productName: product.name,
          qty,
          unitCost,
        },
      ],
    }).then(() => toast.success(`Purchase Order created for ${supplier.name}.`));

    setShowPOForm(false);
    setPOSupplierId("");
    setPOProductId("");
    setPOQuantity("10");
    setPOUnitCost("");
  }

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
  // PROCUREMENT
  // ========================================
  if (section === "procurement") {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <SectionTitle
            theme={design}
            title="Procurement"
            text="Manage suppliers and purchase orders for replenishing stock."
          />
          <button
            onClick={() => setActiveModal("supplier")}
            className="px-4 py-2 text-xs font-semibold"
            style={{ ...design.buttonStyle, borderRadius: design.radius }}
          >
            + Add Supplier
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            ["Suppliers", suppliers.length],
            ["Active Suppliers", activeSupplierCount],
            ["Pending POs", pendingPOCount],
            ["PO Value", `${PHP}${totalPOValue.toLocaleString()}`],
          ].map(([label, value]) => (
            <div
              key={String(label)}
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
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
            <div>
              <div
                className="font-semibold text-sm"
                style={{ color: design.text }}
              >
                Suppliers
              </div>
              <div className="text-xs mt-1" style={{ color: design.muted }}>
                Manage supplier contacts and lead times.
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                value={supplierSearch}
                onChange={(e) => setSupplierSearch(e.target.value)}
                placeholder="Search suppliers..."
                className="px-3 py-2 text-xs outline-none"
                style={{
                  background: design.panelMuted,
                  border: `1px solid ${design.border}`,
                  color: design.text,
                  borderRadius: design.radius,
                }}
              />
              <select
                value={supplierStatus}
                onChange={(e) =>
                  setSupplierStatus(
                    e.target.value as "all" | "Active" | "Inactive"
                  )
                }
                className="px-3 py-2 text-xs"
                style={{
                  background: design.panelMuted,
                  border: `1px solid ${design.border}`,
                  color: design.text,
                  borderRadius: design.radius,
                }}
              >
                <option value="all">All statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          {filteredSuppliers.length === 0 ? (
            <div
              className="text-center py-8 text-sm"
              style={{ color: design.muted }}
            >
              No suppliers added yet. Click &ldquo;+ Add Supplier&rdquo; to
              create one.
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-3">
              {filteredSuppliers.map((s) => (
                <div
                  key={s.id}
                  className="p-4"
                  style={{
                    background: design.panelMuted,
                    border: `1px solid ${design.border}`,
                    borderRadius: design.radius,
                  }}
                >
                  <div className="flex justify-between gap-2">
                    <div
                      className="font-semibold text-sm"
                      style={{ color: design.text }}
                    >
                      {s.name}
                    </div>
                    <Pill tone={s.status === "Active" ? "green" : "red"}>
                      {s.status}
                    </Pill>
                  </div>
                  <div
                    className="text-xs mt-3"
                    style={{ color: design.muted }}
                  >
                    Contact: {s.contact}
                  </div>
                  <div
                    className="text-xs mt-1"
                    style={{ color: design.muted }}
                  >
                    {s.email}
                  </div>
                  <div
                    className="text-xs mt-1"
                    style={{ color: design.muted }}
                  >
                    Lead time: {s.leadTimeDays} days
                  </div>
                  <div
                    className="mt-3 pt-3 border-t"
                    style={{ borderColor: design.border }}
                  >
                    <div
                      className="text-[10px] uppercase tracking-wide"
                      style={{ color: design.muted }}
                    >
                      Purchase Orders
                    </div>
                    <div
                      className="text-sm font-semibold mt-1"
                      style={{ color: design.text }}
                    >
                      {
                        purchaseOrders.filter((po) => po.supplierId === s.id)
                          .length
                      }
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          className="p-5"
          style={{
            background: design.panel,
            border: `1px solid ${design.border}`,
            borderRadius: design.radius,
          }}
        >
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
            <div>
              <div
                className="font-semibold text-sm"
                style={{ color: design.text }}
              >
                Purchase Orders
              </div>
              <div className="text-xs mt-1" style={{ color: design.muted }}>
                Track supplier orders and receiving status.
              </div>
            </div>
            <button
              onClick={() => {
                const firstSupplier = suppliers.find(
                  (s) => s.status === "Active"
                );
                const firstProduct = lowStock[0] ?? products[0];
                setPOSupplierId(firstSupplier?.id ?? "");
                setPOProductId(firstProduct?.id ?? "");
                setPOQuantity("10");
                setPOUnitCost(firstProduct ? String(firstProduct.price) : "");
                setShowPOForm(true);
              }}
              className="px-4 py-2 text-xs font-semibold"
              style={{ ...design.buttonStyle, borderRadius: design.radius }}
            >
              + Create PO
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <input
              value={poSearch}
              onChange={(e) => setPOSearch(e.target.value)}
              placeholder="Search PO, supplier, or product..."
              className="flex-1 px-3 py-2.5 text-xs outline-none"
              style={{
                background: design.panelMuted,
                border: `1px solid ${design.border}`,
                color: design.text,
                borderRadius: design.radius,
              }}
            />
            <select
              value={poStatus}
              onChange={(e) =>
                setPOStatus(e.target.value as "all" | PurchaseOrder["status"])
              }
              className="px-3 py-2.5 text-xs"
              style={{
                background: design.panelMuted,
                border: `1px solid ${design.border}`,
                color: design.text,
                borderRadius: design.radius,
              }}
            >
              <option value="all">All statuses</option>
              <option value="Draft">Draft</option>
              <option value="Ordered">Ordered</option>
              <option value="Received">Received</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          {showPOForm && (
            <div
              className="p-5 mb-4"
              style={{
                background: design.panelMuted,
                border: `1px solid ${design.border}`,
                borderRadius: design.radius,
              }}
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <div
                    className="font-semibold text-sm"
                    style={{ color: design.text }}
                  >
                    Create Purchase Order
                  </div>
                  <div className="text-xs mt-1" style={{ color: design.muted }}>
                    Add a supplier order for stock replenishment.
                  </div>
                </div>
                <button
                  onClick={() => setShowPOForm(false)}
                  className="text-xs px-3 py-1.5 rounded-lg"
                  style={{
                    background: `${design.text}15`,
                    color: design.text,
                  }}
                >
                  Cancel
                </button>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <label
                    className="text-xs block mb-1.5"
                    style={{ color: design.muted }}
                  >
                    Supplier
                  </label>
                  <select
                    value={poSupplierId}
                    onChange={(e) => setPOSupplierId(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs outline-none"
                    style={{
                      background: design.panel,
                      border: `1px solid ${design.border}`,
                      color: design.text,
                      borderRadius: design.radius,
                    }}
                  >
                    <option value="">Select supplier</option>
                    {suppliers
                      .filter((s) => s.status === "Active")
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label
                    className="text-xs block mb-1.5"
                    style={{ color: design.muted }}
                  >
                    Product
                  </label>
                  <select
                    value={poProductId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setPOProductId(id);
                      const product = products.find((p) => p.id === id);
                      if (product) setPOUnitCost(String(product.price));
                    }}
                    className="w-full px-3 py-2.5 text-xs outline-none"
                    style={{
                      background: design.panel,
                      border: `1px solid ${design.border}`,
                      color: design.text,
                      borderRadius: design.radius,
                    }}
                  >
                    <option value="">Select product</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — Stock: {p.stock}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    className="text-xs block mb-1.5"
                    style={{ color: design.muted }}
                  >
                    Quantity
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={poQuantity}
                    onChange={(e) => setPOQuantity(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs outline-none"
                    style={{
                      background: design.panel,
                      border: `1px solid ${design.border}`,
                      color: design.text,
                      borderRadius: design.radius,
                    }}
                  />
                </div>
                <div>
                  <label
                    className="text-xs block mb-1.5"
                    style={{ color: design.muted }}
                  >
                    Unit Cost
                  </label>
                  <div className="relative">
                    <span
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-xs"
                      style={{ color: design.muted }}
                    >
                      ₱
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={poUnitCost}
                      onChange={(e) => setPOUnitCost(e.target.value)}
                      className="w-full pl-7 pr-3 py-2.5 text-xs outline-none"
                      style={{
                        background: design.panel,
                        border: `1px solid ${design.border}`,
                        color: design.text,
                        borderRadius: design.radius,
                      }}
                    />
                  </div>
                </div>
              </div>
              <div
                className="mt-4 p-4 flex items-center justify-between"
                style={{
                  background: design.panel,
                  borderRadius: design.radius,
                }}
              >
                <div>
                  <div className="text-xs" style={{ color: design.muted }}>
                    Purchase Order Total
                  </div>
                  <div
                    className="text-lg font-bold mt-1"
                    style={{ color: design.text }}
                  >
                    {PHP}
                    {(
                      Number(poQuantity || 0) * Number(poUnitCost || 0)
                    ).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </div>
                </div>
                <button
                  onClick={createPO}
                  className="px-5 py-2.5 text-xs font-semibold"
                  style={{ ...design.buttonStyle, borderRadius: design.radius }}
                >
                  Create Purchase Order
                </button>
              </div>
            </div>
          )}

          {filteredPurchaseOrders.length === 0 ? (
            <div
              className="text-center py-10 text-sm"
              style={{ color: design.muted }}
            >
              No purchase orders yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {filteredPurchaseOrders.map((po) => (
                <div
                  key={po.id}
                  className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                  style={{
                    background: design.panelMuted,
                    borderRadius: design.radius,
                  }}
                >
                  <div>
                    <div
                      className="font-mono text-xs"
                      style={{ color: design.text }}
                    >
                      {po.poNumber ?? po.id}
                    </div>
                    <div
                      className="text-xs mt-1"
                      style={{ color: design.muted }}
                    >
                      {po.supplierName} · {po.date}
                    </div>
                    <div
                      className="text-xs mt-1"
                      style={{ color: design.muted }}
                    >
                      {po.items
                        .map((i) => `${i.productName} × ${i.qty}`)
                        .join(", ")}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className="text-sm font-bold"
                      style={{ color: design.text }}
                    >
                      {PHP}
                      {po.total.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <Pill
                      tone={
                        po.status === "Received"
                          ? "green"
                          : po.status === "Cancelled"
                            ? "red"
                            : po.status === "Ordered"
                              ? "blue"
                              : "yellow"
                      }
                    >
                      {po.status}
                    </Pill>
                    <select
                      value={po.status}
                      onChange={(e) =>
                        void updatePurchaseOrderStatus(
                          po.id,
                          e.target.value as PurchaseOrder["status"]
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
                      <option value="Draft">Draft</option>
                      <option value="Ordered">Ordered</option>
                      <option value="Received">Received</option>
                      <option value="Cancelled">Cancelled</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {activeModal === "supplier" && (
          <ModalForm
            title="Add Supplier"
            subtitle="Saved directly to Supabase public.suppliers."
            submitLabel="Add Supplier"
            onClose={() => setActiveModal(null)}
            fields={[
              { name: "name", label: "Supplier Name", required: true, placeholder: "e.g. Manila Paper Supply" },
              { name: "contact", label: "Contact Person", placeholder: "e.g. Juan Cruz" },
              { name: "email", label: "Email", type: "email", placeholder: "sales@supplier.ph" },
              { name: "phone", label: "Phone", placeholder: "0917-000-0000" },
              { name: "address", label: "Address", placeholder: "City / Warehouse" },
              { name: "leadTimeDays", label: "Lead Time (days)", type: "number", defaultValue: "3" },
            ]}
            onSubmit={async (v) => {
              await addSupplier({
                name: v.name.trim(),
                contact: v.contact.trim() || "—",
                email: v.email.trim() || "—",
                phone: v.phone.trim() || "—",
                address: v.address.trim() || "—",
                leadTimeDays: Number(v.leadTimeDays) || 3,
                status: "Active",
              });
              toast.success(`Supplier "${v.name.trim()}" saved to Supabase.`);
            }}
          />
        )}
      </div>
    );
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

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <SectionTitle
            theme={design}
            title="Returns & Refunds"
            text="Review live Supabase return requests, update their status, and mark returned stock."
          />
          <button
            onClick={() => setActiveModal("return")}
            className="px-4 py-2 text-xs font-semibold"
            style={{ ...design.buttonStyle, borderRadius: design.radius }}
          >
            + Log Return
          </button>
        </div>
        <div
          className="p-5"
          style={{
            background: design.panel,
            border: `1px solid ${design.border}`,
            borderRadius: design.radius,
          }}
        >
          {returns.length === 0 ? (
            <div
              className="text-center py-10 text-sm"
              style={{ color: design.muted }}
            >
              No return requests yet.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {returns.map((r) => (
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
                      <div
                        className="font-mono text-xs"
                        style={{ color: design.text }}
                      >
                        {r.id} · {r.orderId}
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
              ))}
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
              { name: "orderId", label: "Order Number", required: true, placeholder: "e.g. ORD-1001" },
              { name: "customerName", label: "Customer Name", required: true, placeholder: "e.g. Maria Clara" },
              { name: "reason", label: "Return Reason", required: true, placeholder: "Damaged or wrong item" },
              { name: "refundAmount", label: "Refund Amount (₱)", type: "number", defaultValue: "0" },
            ]}
            onSubmit={async (v) => {
              await addReturn({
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

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-start justify-between">
          <SectionTitle
            theme={design}
            title="Finance & Reports"
            text="Actual revenue, COGS (from product/order cost), gross profit, and server-side CSV export."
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
            ["Revenue", revenue],
            ["Actual Cost (COGS)", actualCost],
            ["Actual Gross Profit", profit],
            ["Delivered Orders", completed],
          ].map(([label, value]) => (
            <div
              key={String(label)}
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
                  ? value
                  : PHP + Math.round(Number(value)).toLocaleString()}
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
                Actual gross margin
              </div>
              <div
                className="text-lg font-bold mt-1"
                style={{ color: design.text }}
              >
                {revenue ? ((profit / revenue) * 100).toFixed(1) : "0.0"}%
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
            </div>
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