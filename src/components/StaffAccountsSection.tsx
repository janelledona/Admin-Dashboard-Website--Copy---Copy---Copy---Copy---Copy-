import { useMemo, useState } from "react";
import { useToast } from "@/components/ToastProvider";
import { useApp } from "@/context/useApp";
import type { OrgStaffSyncEntry } from "@/lib/federatedApi";
import {
  ORG_META,
  orgCodeToKey,
  type OrgCode,
  type ProfileUser,
  type StaffRole,
  type StaffStatus,
} from "@/types/erp";

const ORG_OPTIONS: { code: OrgCode; label: string; color: string }[] = [
  { code: "ORG-1", label: "ORG-1 (School Supplies)", color: "#8b5cf6" },
  { code: "ORG-2", label: "ORG-2 (Appliance Marketplace)", color: "#14b8a6" },
  { code: "ORG-3", label: "ORG-3 (Uniforms & Fabrics)", color: "#f59e0b" },
];

function StaffFormModal({
  editing,
  defaultOrgCode,
  onClose,
}: {
  editing?: ProfileUser | null;
  defaultOrgCode: OrgCode;
  onClose: () => void;
}) {
  const { createStaffMember, updateStaffMember } = useApp();
  const toast = useToast();

  const [fullName, setFullName] = useState(editing?.name ?? "");
  const [username, setUsername] = useState(editing?.username ?? "");
  const [email, setEmail] = useState(editing?.email ?? "");
  const [role, setRole] = useState<StaffRole>(editing?.role ?? "org_admin");
  const [orgCode, setOrgCode] = useState<OrgCode>(
    editing?.orgCode ?? defaultOrgCode
  );
  const [status, setStatus] = useState<StaffStatus>(
    editing?.status ?? "Active"
  );
  const [sendInvite, setSendInvite] = useState(false);
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);

    if (editing) {
      const res = await updateStaffMember({
        id: editing.id,
        fullName: fullName.trim(),
        username: username.trim() || email.split("@")[0] || "staff",
        email: email.trim().toLowerCase(),
        role,
        orgCode: role === "superadmin" ? null : orgCode,
        status,
      });
      setSubmitting(false);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(`Updated staff profile for "${fullName.trim()}".`);
      onClose();
      return;
    }

    const res = await createStaffMember({
      fullName: fullName.trim(),
      username: username.trim() || email.split("@")[0] || "staff",
      email: email.trim().toLowerCase(),
      role,
      orgCode: role === "superadmin" ? null : orgCode,
      password: password.trim() || undefined,
      sendInvite,
    });
    setSubmitting(false);
    if (res.error) {
      toast.error(res.error);
      return;
    }
    toast.success(
      sendInvite
        ? `Invited ${email.trim()} and added profile.`
        : `Created staff account for "${fullName.trim()}".`
    );
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/65" onClick={onClose} />
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl flex flex-col gap-3.5 max-h-[90vh] overflow-y-auto"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">
              {editing ? "Edit Staff Profile" : "Add Staff Account"}
            </h3>
            <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
              {editing
                ? "Updates Supabase public.profiles and role assignment."
                : "Creates a Supabase Auth user & public.profiles record."}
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
              Full Name *
            </span>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Abigail Reyes"
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Username *
            </span>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. abigail.reyes"
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none font-mono"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            />
          </label>
        </div>

        <label className="block">
          <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
            Email Address *
          </span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@organization.com"
            className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
            style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Role *
            </span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as StaffRole)}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              <option value="org_admin">Org Admin</option>
              <option value="staff">Staff</option>
              <option value="superadmin">Super Admin</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Assigned Organization
            </span>
            <select
              value={role === "superadmin" ? "ALL" : orgCode}
              disabled={role === "superadmin"}
              onChange={(e) => setOrgCode(e.target.value as OrgCode)}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none disabled:opacity-60"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              {role === "superadmin" ? (
                <option value="ALL">All Organizations (Global Access)</option>
              ) : (
                ORG_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        {editing ? (
          <label className="block">
            <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
              Account Status
            </span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as StaffStatus)}
              className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              <option value="Active">Active</option>
              <option value="Suspended">Suspended</option>
            </select>
          </label>
        ) : (
          <div className="flex flex-col gap-3">
            <label
              className="flex items-center justify-between px-3 py-2.5 rounded-xl text-xs cursor-pointer"
              style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
            >
              <span style={{ color: "#c4c4dc" }}>
                Send email invite link instead of setting password
              </span>
              <input
                type="checkbox"
                checked={sendInvite}
                onChange={(e) => setSendInvite(e.target.checked)}
                className="accent-purple-500"
              />
            </label>

            {!sendInvite && (
              <label className="block">
                <span className="text-xs font-medium block mb-1" style={{ color: "#c4c4dc" }}>
                  Initial Password (min 6 chars)
                </span>
                <input
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave blank to auto-generate temporary password"
                  className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                  style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
                />
              </label>
            )}
          </div>
        )}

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
            {submitting
              ? "Saving…"
              : editing
                ? "Save Profile"
                : "Create Staff"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function StaffAccountsSection() {
  const {
    currentUser,
    organizations,
    selectedOrgSlug,
    staffProfiles,
    updateStaffMember,
    syncStaffAccounts,
  } = useApp();
  const toast = useToast();

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<ProfileUser | null>(null);
  const [syncingStaff, setSyncingStaff] = useState(false);
  const [orgSyncSummary, setOrgSyncSummary] = useState<
    OrgStaffSyncEntry[] | null
  >(null);

  async function handleSyncOrgAdmins() {
    setSyncingStaff(true);
    const res = await syncStaffAccounts();
    setSyncingStaff(false);
    if (!res.ok) {
      toast.error(res.error ?? "Failed to sync org staff accounts.");
      return;
    }
    setOrgSyncSummary(res.orgs);
    const totalLinked = res.orgs.reduce((sum, o) => sum + o.connectedCount, 0);
    toast.success(
      `Connected ${totalLinked} org staff account(s) across ${res.orgs.filter((o) => !o.error).length} organizations.`
    );
  }

  const activeOrg = organizations.find((o) => o.slug === selectedOrgSlug);

  // When All Organizations is selected: show all accounts.
  // When a specific org is selected: show Super Admin (Global Access) + that org's assigned Admin/Staff.
  const visibleStaff = useMemo(() => {
    const sorted = [...staffProfiles].sort((a, b) => {
      if (a.isSuperAdmin && !b.isSuperAdmin) return -1;
      if (!a.isSuperAdmin && b.isSuperAdmin) return 1;
      return (a.orgCode ?? "").localeCompare(b.orgCode ?? "");
    });
    if (!activeOrg) return sorted;
    return sorted.filter(
      (emp) => emp.isSuperAdmin || emp.orgCode === activeOrg.orgCode
    );
  }, [staffProfiles, activeOrg]);

  async function handleToggleStatus(emp: ProfileUser) {
    const nextStatus: StaffStatus =
      emp.status === "Active" ? "Suspended" : "Active";
    const res = await updateStaffMember({
      id: emp.id,
      fullName: emp.name,
      username: emp.username,
      email: emp.email,
      role: emp.role,
      orgCode: emp.orgCode,
      status: nextStatus,
    });
    if (res.error) toast.error(res.error);
    else toast.success(`${emp.name} is now ${nextStatus}.`);
  }

  return (
    <div className="flex flex-col gap-6 w-full">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Staff Accounts</h2>
          <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
            Live Super Admin &amp; Organization Admin accounts synced with{" "}
            <code className="text-purple-400">public.profiles</code>.
            {activeOrg
              ? ` Showing Global Super Admin + ${activeOrg.orgCode} (${activeOrg.name}).`
              : " Showing Global Access + all 3 organizations."}
          </p>
        </div>

        {currentUser?.isSuperAdmin && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncOrgAdmins()}
              disabled={syncingStaff}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-85 disabled:opacity-50"
              style={{ background: "#14b8a628", color: "#5eead4", border: "1px solid #14b8a650" }}
            >
              {syncingStaff ? "Syncing Orgs…" : "⇄ Sync Org Admins"}
            </button>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white hover:opacity-90"
              style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
            >
              + Add Staff
            </button>
          </div>
        )}
      </div>

      <div className="max-w-4xl">
        <div
          className="rounded-2xl p-5"
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="font-semibold text-sm text-white">
              Registered Admin Profiles ({visibleStaff.length})
            </div>
            <div className="flex items-center gap-2 text-[11px]" style={{ color: "#8888aa" }}>
              <span>1 Super Admin · {staffProfiles.filter((s) => !s.isSuperAdmin).length} Org Staff</span>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {visibleStaff.map((emp) => {
              const meta = emp.orgCode
                ? ORG_META[orgCodeToKey(emp.orgCode)]
                : null;
              const badgeColor = emp.isSuperAdmin
                ? "#8b5cf6"
                : meta?.color ?? "#14b8a6";
              const isSuspended = emp.status === "Suspended";

              return (
                <div
                  key={emp.id}
                  className="flex flex-wrap sm:flex-nowrap items-center gap-4 px-4 py-3.5 rounded-2xl transition-all"
                  style={{
                    background: "#13131f",
                    border: "1px solid #2e2e4a60",
                    opacity: isSuspended ? 0.65 : 1,
                  }}
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center text-sm font-bold text-white shrink-0"
                    style={{
                      background: emp.isSuperAdmin
                        ? "linear-gradient(135deg,#8b5cf6,#14b8a6)"
                        : badgeColor,
                    }}
                  >
                    {emp.avatar}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-white truncate">
                        {emp.name}
                      </span>
                      <span
                        className="font-mono text-[11px] px-2 py-0.5 rounded-md"
                        style={{ background: "#1c1c2e", color: "#a78bfa" }}
                      >
                        @{emp.username}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                          isSuspended
                            ? "bg-red-500/20 text-red-400"
                            : "bg-emerald-500/20 text-emerald-400"
                        }`}
                      >
                        {emp.status}
                      </span>
                      {emp.isSuperAdmin ? (
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: "#14b8a620", color: "#2dd4bf" }}
                        >
                          Connected · All 3 Orgs
                        </span>
                      ) : emp.storeUserId ? (
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: "#10b98120", color: "#34d399" }}
                        >
                          Connected · {emp.orgCode ?? "ORG"} Auth
                        </span>
                      ) : (
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                          style={{ background: "#f59e0b20", color: "#fbbf24" }}
                        >
                          Pending Org Sync
                        </span>
                      )}
                    </div>
                    <div
                      className="text-xs mt-1 truncate"
                      style={{ color: "#8888aa" }}
                    >
                      {emp.isSuperAdmin
                        ? "Super Admin · All Organizations (Global Access)"
                        : `${emp.role === "staff" ? "Staff" : "Org Admin"} · ${emp.orgCode ?? "ORG-1"} (${meta?.label ?? "Unassigned"})`}
                      {!emp.isSuperAdmin && emp.storeLastSignInAt
                        ? ` · Store login ${new Date(emp.storeLastSignInAt).toLocaleDateString()}`
                        : !emp.isSuperAdmin && emp.storeSyncedAt
                          ? ` · Synced ${new Date(emp.storeSyncedAt).toLocaleDateString()}`
                          : ""}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 ml-auto">
                    <div className="text-right hidden md:block">
                      <div
                        className="font-mono text-xs"
                        style={{ color: "#c4c4dc" }}
                      >
                        {emp.email}
                      </div>
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-full mt-1 inline-block font-semibold"
                        style={{
                          background: `${badgeColor}22`,
                          color: badgeColor,
                        }}
                      >
                        {emp.isSuperAdmin
                          ? "Super Admin"
                          : emp.role === "staff"
                            ? "Staff"
                            : "Org Admin"}
                      </span>
                    </div>

                    {currentUser?.isSuperAdmin && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingStaff(emp)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold hover:opacity-85"
                          style={{ background: "#8b5cf625", color: "#c4b5fd" }}
                        >
                          Edit
                        </button>
                        {emp.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(emp)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold hover:opacity-85"
                            style={{
                              background: isSuspended ? "#10b98120" : "#f8717118",
                              color: isSuspended ? "#34d399" : "#f87171",
                            }}
                          >
                            {isSuspended ? "Activate" : "Suspend"}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {orgSyncSummary && (
        <div
          className="max-w-4xl rounded-2xl p-5"
          style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
        >
          <div className="font-semibold text-sm text-white mb-3">
            Connected Store Auth Status (Org 1–3)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {orgSyncSummary.map((item) => (
              <div
                key={item.orgCode}
                className="rounded-xl p-3.5"
                style={{ background: "#13131f", border: "1px solid #2e2e4a" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {item.orgName}
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      item.error
                        ? "bg-red-500/20 text-red-400"
                        : "bg-emerald-500/20 text-emerald-400"
                    }`}
                  >
                    {item.error ? "Error" : `${item.connectedCount} Connected`}
                  </span>
                </div>
                <div className="text-[11px] mt-2" style={{ color: "#8888aa" }}>
                  {item.error
                    ? item.error
                    : [
                        ...item.matchedEmails.map((e) => `Linked: ${e}`),
                        ...item.provisionedEmails.map((e) => `Provisioned: ${e}`),
                      ].join(" · ") || "Synced cleanly"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showAddModal && (
        <StaffFormModal
          defaultOrgCode={activeOrg?.orgCode ?? "ORG-1"}
          onClose={() => setShowAddModal(false)}
        />
      )}

      {editingStaff && (
        <StaffFormModal
          editing={editingStaff}
          defaultOrgCode={editingStaff.orgCode ?? "ORG-1"}
          onClose={() => setEditingStaff(null)}
        />
      )}
    </div>
  );
}
