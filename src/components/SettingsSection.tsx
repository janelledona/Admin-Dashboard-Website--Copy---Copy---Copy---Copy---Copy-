import { useEffect, useState } from "react";
import { useApp } from "@/context/useApp";
import { useToast } from "@/components/ToastProvider";
import {
  downloadServerCsv,
  signOutGlobalDb,
  updateAdminPasswordDb,
  type CsvExportType,
} from "@/lib/federatedApi";
import {
  ORG_META,
  WHOLESALE_COST_RULES,
  type AppSettings,
  type DateRangePreset,
  type OrgKey,
} from "@/types/erp";

type SettingsTab =
  | "general"
  | "stores"
  | "notifications"
  | "security"
  | "appearance"
  | "commerce"
  | "system";

const TABS: readonly { id: SettingsTab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "stores", label: "Stores" },
  { id: "notifications", label: "Notifications" },
  { id: "security", label: "Security" },
  { id: "appearance", label: "Appearance" },
  { id: "commerce", label: "Commerce" },
  { id: "system", label: "System & Data" },
];

const STORE_ROWS: readonly {
  key: "storeOrg1" | "storeOrg2" | "storeOrg3";
  orgKey: OrgKey;
  title: string;
  desc: string;
}[] = [
  {
    key: "storeOrg1",
    orgKey: "org-1",
    title: "ORG-1 · School Supplies",
    desc: "School supplies, stationery, and educational retail",
  },
  {
    key: "storeOrg2",
    orgKey: "org-2",
    title: "ORG-2 · Appliance Marketplace",
    desc: "Home and commercial appliance marketplace",
  },
  {
    key: "storeOrg3",
    orgKey: "org-3",
    title: "ORG-3 · Uniforms & Fabrics",
    desc: "School uniforms, workwear, and textile fabrics",
  },
];

const inputStyle = {
  background: "#13131f",
  border: "1px solid #2e2e4a",
  color: "#ffffff",
};

export default function SettingsSection() {
  const {
    currentUser,
    appSettings,
    saveAppSettings,
    orgHealth,
    lastSyncedAt,
    syncingOrgs,
    syncOrgsNow,
    syncStaffAccounts,
    clearReadNotifications,
    notifications,
    selectedOrgSlug,
    dateBounds,
  } = useApp();
  const toast = useToast();

  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  const [settings, setSettings] = useState<AppSettings>(appSettings);
  const [saving, setSaving] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [syncingStaff, setSyncingStaff] = useState(false);
  const [exportingType, setExportingType] = useState<CsvExportType | null>(null);
  const [cleaningAlerts, setCleaningAlerts] = useState(false);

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

  async function handleSaveSettings() {
    if (!settings.businessName.trim()) {
      toast.error("Business Name is required.");
      return;
    }
    setSaving(true);
    const { error } = await saveAppSettings(settings);
    setSaving(false);
    if (error) {
      toast.error(`Failed to save settings: ${error}`);
      return;
    }
    setSettingsSaved(true);
    toast.success("Settings saved to Supabase.");
    window.setTimeout(() => setSettingsSaved(false), 2500);
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }
    setUpdatingPassword(true);
    const { error } = await updateAdminPasswordDb(newPassword);
    setUpdatingPassword(false);
    if (error) {
      toast.error(error);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    toast.success("Super Admin password updated in Supabase Auth.");
  }

  async function handleGlobalSignOut() {
    const { error } = await signOutGlobalDb();
    if (error) {
      toast.error(error);
    } else {
      toast.success("Signed out from all active sessions.");
    }
  }

  async function handleClearReadAlerts() {
    setCleaningAlerts(true);
    const { error } = await clearReadNotifications();
    setCleaningAlerts(false);
    if (error) toast.error(error);
    else toast.success("Cleared read notifications from Supabase.");
  }

  async function handleServerExport(type: CsvExportType) {
    setExportingType(type);
    const { error } = await downloadServerCsv(type, {
      orgSlug: selectedOrgSlug,
      from: dateBounds.from,
      to: dateBounds.to,
    });
    setExportingType(null);
    if (error) toast.error(error);
    else toast.success(`Exported ${type} CSV backup.`);
  }

  async function handleSyncOrgs() {
    const res = await syncOrgsNow();
    if (res.error) toast.error(res.error);
    else if (res.synced) {
      toast.success(
        `Synced ${res.synced.products} products, ${res.synced.orders} orders, and ${res.synced.customers} customers.`
      );
    }
  }

  async function handleSyncStaff() {
    setSyncingStaff(true);
    const res = await syncStaffAccounts();
    setSyncingStaff(false);
    if (!res.ok) toast.error(res.error ?? "Staff sync failed.");
    else toast.success("Synced organization admin links across all 3 stores.");
  }

  const readAlertsCount = notifications.filter((n) => n.read).length;

  return (
    <div className="w-full max-w-6xl">
      <div className="flex flex-col lg:flex-row gap-6">
        <div className="lg:w-56 shrink-0">
          <h2 className="text-xl font-bold text-white">Settings</h2>
          <p className="text-xs mt-1 mb-4" style={{ color: "#8888aa" }}>
            Configure {settings.businessName || "Sari-Smart"} ERP, stores, alerts, and security.
          </p>
          <div className="flex lg:flex-col gap-1 overflow-x-auto">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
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
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          {settingsTab === "general" && (
            <div>
              <h3 className="text-lg font-semibold text-white">General Settings</h3>
              <p className="text-xs mt-1 mb-6" style={{ color: "#8888aa" }}>
                Platform identity, support contact, currency, and regional defaults persisted to{" "}
                <code className="text-purple-400">public.settings</code>.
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
                    <span className="text-xs font-medium text-white">{label}</span>
                    <input
                      value={settings[key]}
                      onChange={(e) => updateSetting(key, e.target.value)}
                      className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                      style={inputStyle}
                    />
                  </label>
                ))}

                <label className="block">
                  <span className="text-xs font-medium text-white">Default Currency</span>
                  <select
                    value={settings.currency}
                    onChange={(e) => updateSetting("currency", e.target.value)}
                    className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                    style={inputStyle}
                  >
                    <option value="PHP (₱)">PHP (₱) — Philippine Peso</option>
                    <option value="USD ($)">USD ($) — US Dollar</option>
                  </select>
                </label>

                <label className="block">
                  <span className="text-xs font-medium text-white">Timezone</span>
                  <select
                    value={settings.timezone}
                    onChange={(e) => updateSetting("timezone", e.target.value)}
                    className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                    style={inputStyle}
                  >
                    <option value="Asia/Manila (UTC+8)">Asia/Manila (UTC+8)</option>
                    <option value="Asia/Singapore (UTC+8)">Asia/Singapore (UTC+8)</option>
                    <option value="UTC">UTC (Coordinated Universal Time)</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {settingsTab === "stores" && (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
                <div>
                  <h3 className="text-lg font-semibold text-white">Store Management</h3>
                  <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                    Enable or pause connected organization storefronts and inspect live proxy status.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSyncOrgs()}
                  disabled={syncingOrgs}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
                  style={{
                    background: "#14b8a620",
                    color: "#2dd4bf",
                    border: "1px solid #14b8a640",
                  }}
                >
                  {syncingOrgs ? "Syncing Stores…" : "⇄ Test & Sync Stores"}
                </button>
              </div>

              <div className="flex flex-col gap-3">
                {STORE_ROWS.map(({ key, orgKey, title, desc }) => {
                  const meta = ORG_META[orgKey];
                  const health = orgHealth.find((h) => h.slug === orgKey);
                  const isOnline = !health || health.status === "online";

                  return (
                    <div
                      key={key}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                      style={{ background: "#13131f" }}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm" style={{ color: meta.color }}>
                            {title}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              isOnline
                                ? "bg-emerald-500/20 text-emerald-400"
                                : "bg-amber-500/20 text-amber-400"
                            }`}
                          >
                            {isOnline ? "Proxy Online" : health?.status ?? "Offline"}
                          </span>
                        </div>
                        <div className="text-xs mt-1" style={{ color: "#8888aa" }}>
                          {desc}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Toggle ${title}`}
                        onClick={() => updateSetting(key, !settings[key])}
                        className={`w-11 h-6 rounded-full p-1 transition-all ${
                          settings[key] ? "bg-emerald-500" : "bg-white/10"
                        }`}
                      >
                        <span
                          className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                            settings[key] ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
              {lastSyncedAt && (
                <div className="text-xs mt-4" style={{ color: "#8888aa" }}>
                  Last federated sync: <span className="text-white">{lastSyncedAt}</span>
                </div>
              )}
            </div>
          )}

          {settingsTab === "notifications" && (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-white">Notification &amp; Webhook Rules</h3>
                  <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                    Enforced live by <code className="text-purple-400">org-webhook</code> when stores push events.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleClearReadAlerts()}
                  disabled={cleaningAlerts || readAlertsCount === 0}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50"
                  style={{ background: "#2e2e4a", color: "#c4c4dc" }}
                >
                  {cleaningAlerts ? "Clearing…" : `Clear Read Alerts (${readAlertsCount})`}
                </button>
              </div>

              <div className="flex flex-col gap-2 mt-5">
                {(
                  [
                    ["orderAlerts", "New & cancelled order alerts"],
                    ["lowStockAlerts", "Low-stock & out-of-stock alerts"],
                    ["returnAlerts", "Return & refund request alerts"],
                    ["employeeActivityAlerts", "Staff & security activity alerts"],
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
                      onChange={(e) => updateSetting(key, e.target.checked)}
                      className="w-4 h-4 accent-purple-500"
                    />
                  </label>
                ))}
              </div>

              <div className="mt-4 max-w-xs">
                <label className="block">
                  <span className="text-xs font-medium text-white">
                    Low-Stock Alert Threshold (units)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={settings.lowStockThreshold}
                    onChange={(e) =>
                      updateSetting(
                        "lowStockThreshold",
                        Math.max(1, Number(e.target.value) || 5)
                      )
                    }
                    className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                    style={inputStyle}
                  />
                </label>
              </div>
            </div>
          )}

          {settingsTab === "security" && (
            <div className="flex flex-col gap-6">
              <div>
                <h3 className="text-lg font-semibold text-white">Security &amp; Access</h3>
                <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                  Manage authentication policy, session timeouts, and Super Admin credentials.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <label
                  className="flex items-center justify-between rounded-xl p-4 cursor-pointer"
                  style={{ background: "#13131f" }}
                >
                  <div>
                    <div className="text-sm text-white">Two-factor authentication</div>
                    <div className="text-xs mt-1" style={{ color: "#8888aa" }}>
                      Require an additional verification step for admin sign-in.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.twoFactor}
                    onChange={(e) => updateSetting("twoFactor", e.target.checked)}
                    className="w-4 h-4 accent-purple-500"
                  />
                </label>

                <label
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-4"
                  style={{ background: "#13131f" }}
                >
                  <div>
                    <div className="text-sm text-white">Idle Session Timeout</div>
                    <div className="text-xs mt-1" style={{ color: "#8888aa" }}>
                      Automatically lock inactive Super Admin sessions.
                    </div>
                  </div>
                  <select
                    value={settings.sessionTimeout}
                    onChange={(e) => updateSetting("sessionTimeout", e.target.value)}
                    className="rounded-xl px-3 py-2 text-xs outline-none"
                    style={inputStyle}
                  >
                    <option value="15 minutes">15 minutes</option>
                    <option value="30 minutes">30 minutes</option>
                    <option value="1 hour">1 hour</option>
                    <option value="4 hours">4 hours</option>
                    <option value="Never">Never</option>
                  </select>
                </label>
              </div>

              <form
                onSubmit={(e) => void handleChangePassword(e)}
                className="rounded-2xl p-4"
                style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
              >
                <div className="text-sm font-semibold text-white">
                  Change Super Admin Password
                </div>
                <div className="text-xs mt-1 mb-4" style={{ color: "#8888aa" }}>
                  Updates your password immediately for{" "}
                  <span className="text-white">{currentUser?.email}</span>.
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 8 chars)"
                    className="rounded-xl px-3 py-2.5 text-xs outline-none"
                    style={{ ...inputStyle, background: "#1c1c2e" }}
                  />
                  <input
                    type="password"
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="rounded-xl px-3 py-2.5 text-xs outline-none"
                    style={{ ...inputStyle, background: "#1c1c2e" }}
                  />
                </div>
                <div className="flex justify-end mt-3">
                  <button
                    type="submit"
                    disabled={updatingPassword || !newPassword || !confirmPassword}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-white disabled:opacity-50"
                    style={{ background: "#8b5cf6" }}
                  >
                    {updatingPassword ? "Updating…" : "Update Password"}
                  </button>
                </div>
              </form>

              <div
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl p-4"
                style={{ background: "#13131f" }}
              >
                <div>
                  <div className="text-xs font-semibold text-white">
                    Signed in as {currentUser?.email}
                  </div>
                  <div className="text-[11px] font-mono mt-1" style={{ color: "#8888aa" }}>
                    ID: {currentUser?.id}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGlobalSignOut()}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold"
                  style={{ background: "#f8717118", color: "#f87171" }}
                >
                  Sign Out All Devices
                </button>
              </div>
            </div>
          )}

          {settingsTab === "appearance" && (
            <div>
              <h3 className="text-lg font-semibold text-white">Appearance &amp; Display</h3>
              <p className="text-xs mt-1 mb-5" style={{ color: "#8888aa" }}>
                Control layout density, header indicators, and default report windows.
              </p>
              <div className="flex flex-col gap-2">
                {(
                  [
                    ["compactLayout", "Compact dashboard layout"],
                    ["showStoreBadges", "Show Realtime Live & Secure Proxy badges in header"],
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
                      onChange={(e) => updateSetting(key, e.target.checked)}
                      className="w-4 h-4 accent-purple-500"
                    />
                  </label>
                ))}
              </div>

              <div className="mt-4 max-w-xs">
                <label className="block">
                  <span className="text-xs font-medium text-white">Default Date Filter</span>
                  <select
                    value={settings.defaultDateRange}
                    onChange={(e) =>
                      updateSetting("defaultDateRange", e.target.value as DateRangePreset)
                    }
                    className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                    style={inputStyle}
                  >
                    <option value="all">All Time</option>
                    <option value="7d">Last 7 Days</option>
                    <option value="30d">Last 30 Days</option>
                    <option value="90d">Last 90 Days</option>
                    <option value="this_month">This Month</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {settingsTab === "commerce" && (
            <div>
              <h3 className="text-lg font-semibold text-white">Commerce Settings</h3>
              <p className="text-xs mt-1 mb-5" style={{ color: "#8888aa" }}>
                Configure tax rates, free-shipping thresholds, checkout options, and COGS baselines.
              </p>
              <div className="grid md:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-xs font-medium text-white">Tax Rate (%)</span>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={settings.taxRate}
                    onChange={(e) => updateSetting("taxRate", Number(e.target.value))}
                    className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                    style={inputStyle}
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
                      updateSetting("freeShippingMinimum", Number(e.target.value))
                    }
                    className="mt-2 w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                    style={inputStyle}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2 mt-4">
                {(
                  [
                    ["allowGuestCheckout", "Allow guest checkout across storefronts"],
                    ["allowPromoCodes", "Enable promotional discount codes"],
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
                      onChange={(e) => updateSetting(key, e.target.checked)}
                      className="w-4 h-4 accent-purple-500"
                    />
                  </label>
                ))}
              </div>

              <div
                className="mt-4 rounded-xl p-4 text-xs"
                style={{ background: "#13131f", color: "#8888aa" }}
              >
                <div className="font-semibold text-white mb-1">
                  Active Category Wholesale Cost Rules ({WHOLESALE_COST_RULES.length})
                </div>
                Applies automatically whenever an organization product or order lacks a store DB cost.
              </div>
            </div>
          )}

          {settingsTab === "system" && (
            <div className="flex flex-col gap-5">
              <div>
                <h3 className="text-lg font-semibold text-white">System &amp; Data Maintenance</h3>
                <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                  Run cross-organization syncs, export server-side CSV backups, and prune old alerts.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void handleSyncOrgs()}
                  disabled={syncingOrgs}
                  className="p-4 rounded-xl text-left hover:opacity-90 disabled:opacity-50"
                  style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
                >
                  <div className="text-sm font-semibold text-teal-400">
                    {syncingOrgs ? "Syncing All Orgs…" : "⇄ Sync All Organizations"}
                  </div>
                  <div className="text-xs mt-1" style={{ color: "#8888aa" }}>
                    Pull live products, orders, customers &amp; returns into Central Supabase.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => void handleSyncStaff()}
                  disabled={syncingStaff}
                  className="p-4 rounded-xl text-left hover:opacity-90 disabled:opacity-50"
                  style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
                >
                  <div className="text-sm font-semibold text-violet-400">
                    {syncingStaff ? "Syncing Org Admins…" : "⇄ Sync Org Admin Links"}
                  </div>
                  <div className="text-xs mt-1" style={{ color: "#8888aa" }}>
                    Verify and connect staff accounts across ORG-1, ORG-2, and ORG-3.
                  </div>
                </button>
              </div>

              <div
                className="rounded-xl p-4"
                style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
              >
                <div className="text-xs font-semibold text-white mb-3">
                  Server-Side CSV Backups (Full Dataset)
                </div>
                <div className="flex flex-wrap gap-2">
                  {(["orders", "products", "customers"] as const).map((csvType) => (
                    <button
                      key={csvType}
                      type="button"
                      disabled={exportingType !== null}
                      onClick={() => void handleServerExport(csvType)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white capitalize disabled:opacity-50"
                      style={{ background: "#2e2e4a" }}
                    >
                      {exportingType === csvType
                        ? `Exporting ${csvType}…`
                        : `Export ${csvType} CSV`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {settingsTab !== "system" && (
            <div
              className="flex items-center justify-end gap-3 mt-8 pt-5"
              style={{ borderTop: "1px solid #2e2e4a" }}
            >
              {settingsSaved && (
                <span className="text-xs text-emerald-400">✓ Settings saved</span>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveSettings()}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
              >
                {saving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
