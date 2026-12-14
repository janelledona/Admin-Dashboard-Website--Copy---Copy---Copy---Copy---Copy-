import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppContext } from "@/context/AppContextCore";
import { supabase } from "@/lib/supabase";
import {
  clearNotificationsDb,
  clearReadNotificationsDb,
  createAuditLogDb,
  createCustomerDb,
  createLedgerTransactionDb,
  createNotificationDb,
  createOrganization,
  createPromotionDb,
  createPurchaseOrderDb,
  createReturnDb,
  createStaffProfileDb,
  createSupplierDb,
  deletePromotionDb,
  fetchAppSettings,
  fetchAuditLogs,
  fetchCustomers,
  fetchFederatedOrders,
  fetchFederatedProducts,
  fetchLedgerTransactions,
  fetchNotifications,
  fetchOrganizations,
  fetchOrgLedgerSummaries,
  fetchPromotions,
  fetchPurchaseOrders,
  fetchReturns,
  fetchStaffProfiles,
  fetchSuppliers,
  fetchUserProfile,
  markAllNotificationsReadDb,
  markNotificationReadDb,
  saveAppSettingsDb,
  syncExternalOrgs,
  syncOrgStaffAccounts,
  updateCustomerCrmDb,
  updateProfileTwoFactor,
  updatePurchaseOrderStatusDb,
  updateReturnRestockDb,
  updateReturnStatusDb,
  updateStaffProfileDb,
  type OrgHealthStatus,
  type OrgStaffSyncEntry,
} from "@/lib/federatedApi";
import {
  filterOrdersByDateRange,
  mergeCustomersWithOrders,
  ORG_META,
  resolveDateBounds,
  type AppNotification,
  type AppSettings,
  type AuditLog,
  type Customer,
  type CustomerTier,
  type DataSource,
  type DateRangePreset,
  type LedgerPaymentMethod,
  type LedgerStatus,
  type LedgerTransaction,
  type LedgerTxnType,
  type Order,
  type Organization,
  type OrgCode,
  type OrgKey,
  type OrgLedgerSummary,
  type Product,
  type ProfileUser,
  type PromoCode,
  type PurchaseOrder,
  type ReturnRequest,
  type StaffRole,
  type StaffStatus,
  type Supplier,
} from "@/types/erp";

const DEFAULT_SETTINGS: AppSettings = {
  businessName: "Sari-Smart",
  tagline: "Multi-Tenant ERP",
  supportEmail: "support@sarismart.local",
  currency: "PHP (₱)",
  timezone: "Asia/Manila (UTC+8)",
  taxRate: 0,
  freeShippingMinimum: 1000,
  allowGuestCheckout: true,
  allowPromoCodes: true,
  twoFactor: false,
  sessionTimeout: "30 minutes",
  storeOrg1: true,
  storeOrg2: true,
  storeOrg3: true,
  orderAlerts: true,
  lowStockAlerts: true,
  returnAlerts: true,
  employeeActivityAlerts: true,
  compactLayout: false,
  showStoreBadges: true,
  lowStockThreshold: 5,
  defaultDateRange: "all",
};

export interface AppState {
  currentUser: ProfileUser | null;
  authLoading: boolean;
  authError: string | null;
  skipAuthRestore: () => void;

  signIn: (
    email: string,
    password: string
  ) => Promise<{ user: ProfileUser | null; error?: string }>;
  logout: () => Promise<void>;

  organizations: Organization[];
  selectedOrgSlug: string;
  setSelectedOrgSlug: (slug: string) => void;
  createOrg: (input: {
    name: string;
    slug: string;
    orgKey: OrgKey;
    fdwSchema?: string;
  }) => Promise<{ error?: string }>;

  products: Product[];
  orders: Order[];
  customers: Customer[];
  transactions: LedgerTransaction[];
  ledgerSummaries: OrgLedgerSummary[];
  addCustomer: (input: {
    name: string;
    email: string;
    phone?: string;
    address?: string;
    organization?: string;
    orgCode?: OrgCode;
    tierStatus?: CustomerTier;
    notes?: string;
  }) => Promise<{ customer?: Customer; error?: string }>;
  updateCustomerCrm: (
    id: string,
    input: { tierStatus?: CustomerTier; notes?: string }
  ) => Promise<{ error?: string }>;
  addLedgerTransaction: (input: {
    orgCode: OrgCode;
    customerId: string;
    type: LedgerTxnType;
    description: string;
    amount: number;
    paymentMethod: LedgerPaymentMethod;
    status: LedgerStatus;
    referenceNo?: string;
    relatedTransactionId?: string;
    notes?: string;
  }) => Promise<{ transaction?: LedgerTransaction; error?: string }>;
  staffProfiles: ProfileUser[];
  createStaffMember: (input: {
    fullName: string;
    username: string;
    email: string;
    role: StaffRole;
    orgCode?: OrgCode | null;
    password?: string;
    sendInvite?: boolean;
  }) => Promise<{ profile?: ProfileUser; error?: string }>;
  updateStaffMember: (input: {
    id: string;
    fullName: string;
    username: string;
    email: string;
    role: StaffRole;
    orgCode?: OrgCode | null;
    status: StaffStatus;
  }) => Promise<{ profile?: ProfileUser; error?: string }>;
  syncStaffAccounts: () => Promise<{
    ok: boolean;
    orgs: OrgStaffSyncEntry[];
    error?: string;
  }>;

  dataSource: DataSource;
  dataLoading: boolean;
  dataError: string | null;
  orgHealth: OrgHealthStatus[];
  realtimeConnected: boolean;
  lastSyncedAt: string | null;
  syncingOrgs: boolean;
  syncOrgsNow: () => Promise<{
    synced?: { products: number; orders: number; customers: number; returns?: number };
    error?: string;
  }>;
  refreshData: () => Promise<void>;

  datePreset: DateRangePreset;
  setDatePreset: (preset: DateRangePreset) => void;
  customFrom: string;
  setCustomFrom: (val: string) => void;
  customTo: string;
  setCustomTo: (val: string) => void;
  dateBounds: { from: string; to: string };
  dateFilteredOrders: Order[];

  getCustomerOrders: (customerName: string) => Order[];

  promoCodes: PromoCode[];
  addPromoCode: (promo: PromoCode) => Promise<void>;
  removePromoCode: (code: string) => Promise<void>;

  suppliers: Supplier[];
  addSupplier: (supplier: Omit<Supplier, "id">) => Promise<void>;

  purchaseOrders: PurchaseOrder[];
  addPurchaseOrder: (
    purchaseOrder: Omit<PurchaseOrder, "id" | "date">
  ) => Promise<void>;
  updatePurchaseOrderStatus: (
    id: string,
    status: PurchaseOrder["status"]
  ) => Promise<void>;

  returns: ReturnRequest[];
  addReturn: (request: Omit<ReturnRequest, "id" | "date">) => Promise<void>;
  updateReturnStatus: (
    id: string,
    status: ReturnRequest["status"]
  ) => Promise<void>;
  toggleRestock: (id: string) => Promise<void>;

  auditLogs: AuditLog[];
  addAuditLog: (action: string, entity: string, details: string) => Promise<void>;

  twoFactor: Record<string, boolean>;
  updateEmployeeSecurity: (
    employeeId: string,
    enabled: boolean
  ) => Promise<void>;

  notifications: AppNotification[];
  addNotification: (input: {
    title: string;
    message: string;
    type?: AppNotification["type"];
    orgKey?: OrgKey;
  }) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: (orgKey?: string) => Promise<void>;
  clearNotifications: (orgKey?: string) => Promise<void>;
  clearReadNotifications: () => Promise<{ error?: string }>;

  appSettings: AppSettings;
  saveAppSettings: (next: AppSettings) => Promise<{ error?: string }>;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<ProfileUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedOrgSlug, setSelectedOrgSlug] = useState<string>("all");
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [dbCustomers, setDbCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [ledgerSummaries, setLedgerSummaries] = useState<OrgLedgerSummary[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<ProfileUser[]>([]);

  const [dataSource, setDataSource] = useState<DataSource>("central");
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [orgHealth, setOrgHealth] = useState<OrgHealthStatus[]>([]);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const refreshSeqRef = useRef(0);
  const [syncingOrgs, setSyncingOrgs] = useState(false);

  const [datePreset, setDatePreset] = useState<DateRangePreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  // Real Supabase-backed operational state (zero mock data, zero localStorage fallback)
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [returns, setReturns] = useState<ReturnRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [twoFactor, setTwoFactor] = useState<Record<string, boolean>>({});

  const addAuditLog = useCallback(
    async (action: string, entity: string, details: string) => {
      const actor = currentUser?.name ?? "Super Admin";
      const optimistic: AuditLog = {
        id: `log-${Date.now()}`,
        timestamp: new Date().toLocaleString(),
        actor,
        action,
        entity,
        details,
      };
      setAuditLogs((prev) => [optimistic, ...prev].slice(0, 100));
      await createAuditLogDb({ actor, action, entity, details });
    },
    [currentUser?.name]
  );

  // ===========================================================================
  // REAL SUPABASE AUTH SESSION LISTENER
  // ===========================================================================

  const AUTH_RESTORE_TIMEOUT_MS = 7000;

  function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error(message)), ms);
      promise
        .then((val) => {
          window.clearTimeout(timer);
          resolve(val);
        })
        .catch((err) => {
          window.clearTimeout(timer);
          reject(err);
        });
    });
  }

  const skipAuthRestore = useCallback(() => {
    setCurrentUser(null);
    setAuthLoading(false);
    setAuthError(
      "Session restore was skipped. Please sign in once Supabase is responsive."
    );
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }, []);

  const hydrateSession = useCallback(async (userId: string, email?: string) => {
    try {
      const { profile, error } = await withTimeout(
        fetchUserProfile(userId, email),
        AUTH_RESTORE_TIMEOUT_MS,
        "Timed out loading your Super Admin profile from Supabase."
      );
      if (error || !profile) {
        setCurrentUser(null);
        setAuthError(error ?? "Unable to load your Super Admin profile.");
        return null;
      }
      setAuthError(null);
      setCurrentUser(profile);
      setSelectedOrgSlug("all");
      return profile;
    } catch (err) {
      setCurrentUser(null);
      setAuthError(
        err instanceof Error
          ? err.message
          : "Unable to connect to Supabase to restore your session."
      );
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    let initSettled = false;

    // Safety net: never leave the user trapped on "Restoring Supabase session…"
    const safetyTimer = window.setTimeout(() => {
      if (active && !initSettled) {
        initSettled = true;
        setAuthLoading(false);
        setAuthError(
          "Supabase is taking too long to respond (possible database timeout). Please try again shortly."
        );
      }
    }, AUTH_RESTORE_TIMEOUT_MS + 1000);

    async function initAuth() {
      setAuthLoading(true);
      try {
        const {
          data: { session },
        } = await withTimeout(
          supabase.auth.getSession(),
          AUTH_RESTORE_TIMEOUT_MS,
          "Timed out connecting to Supabase Auth. Please try signing in again."
        );

        if (!active) return;

        if (session?.user) {
          await hydrateSession(session.user.id, session.user.email ?? undefined);
        } else {
          setCurrentUser(null);
        }
      } catch (err) {
        if (active) {
          setCurrentUser(null);
          setAuthError(
            err instanceof Error ? err.message : "Failed to initialize auth."
          );
        }
      } finally {
        if (active) {
          initSettled = true;
          window.clearTimeout(safetyTimer);
          setAuthLoading(false);
        }
      }
    }

    void initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT" || !session?.user) {
        setCurrentUser(null);
        setOrganizations([]);
        setProducts([]);
        setOrders([]);
        setDbCustomers([]);
        setTransactions([]);
        setLedgerSummaries([]);
        setStaffProfiles([]);
        setNotifications([]);
        setPromoCodes([]);
        setSuppliers([]);
        setPurchaseOrders([]);
        setReturns([]);
        setAuditLogs([]);
        setAuthLoading(false);
        return;
      }
      if (
        initSettled &&
        (event === "SIGNED_IN" ||
          event === "TOKEN_REFRESHED" ||
          event === "USER_UPDATED")
      ) {
        void hydrateSession(
          session.user.id,
          session.user.email ?? undefined
        ).finally(() => {
          if (active) setAuthLoading(false);
        });
      }
    });

    return () => {
      active = false;
      window.clearTimeout(safetyTimer);
      subscription.unsubscribe();
    };
  }, [hydrateSession]);

  // ===========================================================================
  // LIVE SUPABASE DATA FETCHING (FEDERATED + ALL OPERATIONAL TABLES)
  // ===========================================================================

  const refreshData = useCallback(async () => {
    if (!currentUser) return;
    const seq = ++refreshSeqRef.current;
    setDataLoading(true);
    setDataError(null);

    try {
      const [
        orgsRes,
        staff,
        liveCustomers,
        liveTransactions,
        liveSummaries,
        liveNotifications,
        livePromotions,
        liveReturns,
        liveSuppliers,
        livePOs,
        liveAuditLogs,
        liveSettings,
      ] = await Promise.all([
        fetchOrganizations(),
        fetchStaffProfiles(),
        fetchCustomers(),
        fetchLedgerTransactions(),
        fetchOrgLedgerSummaries(),
        fetchNotifications(),
        fetchPromotions(),
        fetchReturns(),
        fetchSuppliers(),
        fetchPurchaseOrders(),
        fetchAuditLogs(),
        fetchAppSettings(),
      ]);

      setOrganizations(orgsRes.organizations);
      const profilesList = staff.length > 0 ? staff : [currentUser];
      setStaffProfiles(profilesList);
      setDbCustomers(liveCustomers);
      setTransactions(liveTransactions);
      setLedgerSummaries(liveSummaries);

      const tfMap: Record<string, boolean> = {};
      profilesList.forEach((u) => {
        tfMap[u.id] = Boolean(u.twoFactorEnabled);
      });
      setTwoFactor(tfMap);

      setNotifications(liveNotifications);
      setPromoCodes(livePromotions);
      setReturns(liveReturns);
      setSuppliers(liveSuppliers);
      setPurchaseOrders(livePOs);
      setAuditLogs(liveAuditLogs);
      if (liveSettings) setAppSettings(liveSettings);

      const [prodsRes, ordsRes] = await Promise.all([
        fetchFederatedProducts(selectedOrgSlug, orgsRes.organizations),
        fetchFederatedOrders(selectedOrgSlug, orgsRes.organizations),
      ]);

      if (seq !== refreshSeqRef.current) return;

      setProducts(prodsRes.products);
      setOrders(ordsRes.orders);
      // Merge product & order org health so an error on EITHER resource is visible
      const mergedHealthMap = new Map<string, OrgHealthStatus>();
      for (const h of [...ordsRes.orgHealth, ...prodsRes.orgHealth]) {
        const existing = mergedHealthMap.get(h.slug);
        if (!existing || h.status === "offline") {
          mergedHealthMap.set(h.slug, h);
        }
      }
      setOrgHealth(Array.from(mergedHealthMap.values()));
      setDataSource(
        prodsRes.source === "federated" || ordsRes.source === "federated"
          ? "federated"
          : "central"
      );
      setLastSyncedAt(new Date().toLocaleTimeString());

      const firstError = orgsRes.error || prodsRes.error || ordsRes.error;
      if (firstError) setDataError(firstError);
    } catch (err) {
      if (seq !== refreshSeqRef.current) return;
      setDataError(
        err instanceof Error ? err.message : "Failed to load data from Supabase."
      );
    } finally {
      if (seq === refreshSeqRef.current) {
        setDataLoading(false);
      }
    }
  }, [currentUser, selectedOrgSlug]);

  useEffect(() => {
    if (currentUser) {
      void refreshData();
    }
  }, [currentUser, selectedOrgSlug, refreshData]);

  // ===========================================================================
  // SUPABASE REALTIME SUBSCRIPTION (INSTANT UPDATES WHEN WEBHOOKS WRITE DATA)
  // ===========================================================================

  useEffect(() => {
    if (!currentUser) {
      setRealtimeConnected(false);
      return;
    }

    let debounceTimer: number | undefined;
    const scheduleRefresh = () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshData();
      }, 300);
    };

    const channel = supabase
      .channel("super-admin-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "products" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notifications" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "customers" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transactions" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        scheduleRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "returns" },
        scheduleRefresh
      )
      .subscribe((status) => {
        setRealtimeConnected(status === "SUBSCRIBED");
      });

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      setRealtimeConnected(false);
      void supabase.removeChannel(channel);
    };
  }, [currentUser, refreshData]);

  // ===========================================================================
  // AUTH ACTIONS
  // ===========================================================================

  async function signIn(
    email: string,
    password: string
  ): Promise<{ user: ProfileUser | null; error?: string }> {
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error || !data.user) {
      return {
        user: null,
        error: error?.message ?? "Invalid email or password.",
      };
    }

    const { profile, error: profileError } = await fetchUserProfile(
      data.user.id,
      data.user.email ?? undefined
    );

    if (profileError || !profile) {
      await supabase.auth.signOut();
      return {
        user: null,
        error:
          profileError ??
          "Your account does not have a Super Admin profile configured.",
      };
    }

    setCurrentUser(profile);
    setSelectedOrgSlug("all");
    return { user: profile };
  }

  async function logout() {
    await supabase.auth.signOut();
    setCurrentUser(null);
    setOrganizations([]);
    setProducts([]);
    setOrders([]);
    setDbCustomers([]);
    setTransactions([]);
    setLedgerSummaries([]);
    setStaffProfiles([]);
    setNotifications([]);
    setPromoCodes([]);
    setSuppliers([]);
    setPurchaseOrders([]);
    setReturns([]);
    setAuditLogs([]);
    setSelectedOrgSlug("all");
  }

  // ===========================================================================
  // SUPABASE-PERSISTED ACTIONS
  // ===========================================================================

  async function createOrg(input: {
    name: string;
    slug: string;
    orgKey: OrgKey;
    fdwSchema?: string;
  }) {
    const res = await createOrganization(input);
    if (!res.error) {
      await addAuditLog(
        "Created",
        "Organization",
        `Created organization ${input.name}`
      );
      await refreshData();
    }
    return { error: res.error };
  }

  function getCustomerOrders(customerName: string): Order[] {
    return orders.filter(
      (o) => o.customerName.toLowerCase() === customerName.toLowerCase()
    );
  }

  const dateBounds = useMemo(
    () => resolveDateBounds(datePreset, customFrom, customTo),
    [datePreset, customFrom, customTo]
  );

  const dateFilteredOrders = useMemo(
    () => filterOrdersByDateRange(orders, dateBounds.from, dateBounds.to),
    [orders, dateBounds.from, dateBounds.to]
  );

  async function syncOrgsNow() {
    setSyncingOrgs(true);
    try {
      const res = await syncExternalOrgs();
      if (res.orgHealth) setOrgHealth(res.orgHealth);
      if (!res.error) {
        await addAuditLog(
          "Synced",
          "Organizations",
          `Synced ${res.synced?.products ?? 0} products, ${res.synced?.orders ?? 0} orders, ${res.synced?.customers ?? 0} customers`
        );
        await refreshData();
      }
      return { synced: res.synced, error: res.error };
    } finally {
      setSyncingOrgs(false);
    }
  }

  const customers = useMemo(
    () => mergeCustomersWithOrders(dbCustomers, orders),
    [dbCustomers, orders]
  );

  async function addCustomer(input: {
    name: string;
    email: string;
    phone?: string;
    address?: string;
    organization?: string;
    orgCode?: OrgCode;
    tierStatus?: CustomerTier;
    notes?: string;
  }) {
    const res = await createCustomerDb(input);
    if (!res.error) {
      const [custList, sumList] = await Promise.all([
        fetchCustomers(),
        fetchOrgLedgerSummaries(),
      ]);
      setDbCustomers(custList);
      setLedgerSummaries(sumList);
      await addAuditLog(
        "Added",
        "Customer",
        `Registered customer ${input.name} (${res.customer?.customerCode ?? input.orgCode ?? "ORG"})`
      );
    }
    return res;
  }

  async function createStaffMember(input: {
    fullName: string;
    username: string;
    email: string;
    role: StaffRole;
    orgCode?: OrgCode | null;
    password?: string;
    sendInvite?: boolean;
  }) {
    const res = await createStaffProfileDb(input);
    if (!res.error) {
      setStaffProfiles(await fetchStaffProfiles());
      await addAuditLog(
        "Created",
        "Staff Profile",
        `Created ${input.role} account for ${input.fullName} (${input.orgCode ?? "Global"})`
      );
    }
    return res;
  }

  async function updateStaffMember(input: {
    id: string;
    fullName: string;
    username: string;
    email: string;
    role: StaffRole;
    orgCode?: OrgCode | null;
    status: StaffStatus;
  }) {
    const res = await updateStaffProfileDb(input);
    if (!res.error) {
      setStaffProfiles(await fetchStaffProfiles());
      await addAuditLog(
        "Updated",
        "Staff Profile",
        `Updated ${input.fullName} (${input.role} · ${input.orgCode ?? "Global"} · ${input.status})`
      );
    }
    return res;
  }

  async function syncStaffAccounts() {
    const res = await syncOrgStaffAccounts();
    if (res.ok) {
      setStaffProfiles(await fetchStaffProfiles());
      await addAuditLog(
        "Synced",
        "Staff Profiles",
        `Connected staff accounts across ${res.orgs.filter((o) => !o.error).length} organizations`
      );
    }
    return res;
  }

  async function updateCustomerCrm(
    id: string,
    input: { tierStatus?: CustomerTier; notes?: string }
  ) {
    const res = await updateCustomerCrmDb(id, input);
    if (!res.error) {
      setDbCustomers(await fetchCustomers());
      await addAuditLog("Updated", "Customer CRM", `Updated CRM profile ${id}`);
    }
    return res;
  }

  async function addLedgerTransaction(input: {
    orgCode: OrgCode;
    customerId: string;
    type: LedgerTxnType;
    description: string;
    amount: number;
    paymentMethod: LedgerPaymentMethod;
    status: LedgerStatus;
    referenceNo?: string;
    relatedTransactionId?: string;
    notes?: string;
  }) {
    const res = await createLedgerTransactionDb(input);
    if (!res.error) {
      const [txns, custList, sumList, logs] = await Promise.all([
        fetchLedgerTransactions(),
        fetchCustomers(),
        fetchOrgLedgerSummaries(),
        fetchAuditLogs(),
      ]);
      setTransactions(txns);
      setDbCustomers(custList);
      setLedgerSummaries(sumList);
      setAuditLogs(logs);
    }
    return res;
  }

  // Notifications
  async function addNotification(input: {
    title: string;
    message: string;
    type?: AppNotification["type"];
    orgKey?: OrgKey;
  }) {
    await createNotificationDb(input);
    const updated = await fetchNotifications();
    setNotifications(updated);
  }

  async function markNotificationRead(id: string) {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    await markNotificationReadDb(id);
  }

  async function markAllNotificationsRead(orgKey = "all") {
    const targetCode =
      orgKey !== "all" && orgKey in ORG_META
        ? ORG_META[orgKey as OrgKey].code
        : undefined;
    setNotifications((prev) =>
      prev.map((n) =>
        !targetCode || n.orgCode === targetCode ? { ...n, read: true } : n
      )
    );
    await markAllNotificationsReadDb(targetCode);
  }

  async function clearNotifications(orgKey = "all") {
    const targetCode =
      orgKey !== "all" && orgKey in ORG_META
        ? ORG_META[orgKey as OrgKey].code
        : undefined;
    setNotifications((prev) =>
      targetCode ? prev.filter((n) => n.orgCode !== targetCode) : []
    );
    await clearNotificationsDb(targetCode);
  }

  async function clearReadNotifications() {
    const res = await clearReadNotificationsDb();
    if (!res.error) {
      setNotifications((prev) => prev.filter((n) => !n.read));
      await addAuditLog("Cleaned", "Notifications", "Cleared read notifications");
    }
    return res;
  }

  // Promotions
  async function addPromoCode(promo: PromoCode) {
    const cleanCode = promo.code.trim().toUpperCase();
    if (!cleanCode) return;
    const { error } = await createPromotionDb({ ...promo, code: cleanCode });
    if (!error) {
      setPromoCodes(await fetchPromotions());
      await addAuditLog("Added", "Promotion", `Added promo code ${cleanCode}`);
    }
  }

  async function removePromoCode(code: string) {
    const cleanCode = code.trim().toUpperCase();
    setPromoCodes((prev) => prev.filter((p) => p.code !== cleanCode));
    await deletePromotionDb(cleanCode);
    await addAuditLog("Deleted", "Promotion", `Removed promo code ${cleanCode}`);
  }

  // Suppliers
  async function addSupplier(supplier: Omit<Supplier, "id">) {
    const { error } = await createSupplierDb(supplier);
    if (!error) {
      setSuppliers(await fetchSuppliers());
      await addAuditLog("Added", "Supplier", `Added supplier ${supplier.name}`);
    }
  }

  // Purchase Orders
  async function addPurchaseOrder(
    purchaseOrder: Omit<PurchaseOrder, "id" | "date">
  ) {
    const { error } = await createPurchaseOrderDb(purchaseOrder);
    if (!error) {
      setPurchaseOrders(await fetchPurchaseOrders());
      await addAuditLog(
        "Created",
        "Purchase Order",
        `Created PO for ${purchaseOrder.supplierName}`
      );
    }
  }

  async function updatePurchaseOrderStatus(
    id: string,
    status: PurchaseOrder["status"]
  ) {
    setPurchaseOrders((prev) =>
      prev.map((po) => (po.id === id ? { ...po, status } : po))
    );
    await updatePurchaseOrderStatusDb(id, status);
    await addAuditLog("Updated", "Purchase Order", `${id} changed to ${status}`);
  }

  // Returns
  async function addReturn(request: Omit<ReturnRequest, "id" | "date">) {
    const { error } = await createReturnDb(request);
    if (!error) {
      setReturns(await fetchReturns());
      await addAuditLog(
        "Created",
        "Return",
        `Logged return for ${request.orderId}`
      );
    }
  }

  async function updateReturnStatus(
    id: string,
    status: ReturnRequest["status"]
  ) {
    setReturns((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status } : item))
    );
    await updateReturnStatusDb(id, status);
    await addAuditLog("Updated", "Return", `${id} changed to ${status}`);
  }

  async function toggleRestock(id: string) {
    const target = returns.find((r) => r.id === id);
    if (!target) return;
    const next = !target.restocked;
    setReturns((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, restocked: next } : item
      )
    );
    await updateReturnRestockDb(id, next);
    await addAuditLog(
      "Updated",
      "Return",
      `${target.orderId} restocked = ${next}`
    );
  }

  // Security / 2FA
  async function updateEmployeeSecurity(employeeId: string, enabled: boolean) {
    setTwoFactor((prev) => ({ ...prev, [employeeId]: enabled }));
    const staff = staffProfiles.find((s) => s.id === employeeId);
    await updateProfileTwoFactor(employeeId, enabled);
    await addAuditLog(
      enabled ? "Enabled" : "Disabled",
      "2FA",
      `${enabled ? "Enabled" : "Disabled"} 2FA for ${staff?.name ?? employeeId}`
    );
  }

  // Settings
  async function saveAppSettings(next: AppSettings) {
    setAppSettings(next);
    const res = await saveAppSettingsDb(next);
    if (!res.error) {
      await addAuditLog("Updated", "Settings", "Saved system settings to Supabase");
    }
    return res;
  }

  return (
    <AppContext.Provider
      value={{
        currentUser,
        authLoading,
        authError,
        skipAuthRestore,
        signIn,
        logout,
        organizations,
        selectedOrgSlug,
        setSelectedOrgSlug,
        createOrg,
        products,
        orders,
        customers,
        transactions,
        ledgerSummaries,
        addCustomer,
        updateCustomerCrm,
        addLedgerTransaction,
        staffProfiles,
        createStaffMember,
        updateStaffMember,
        syncStaffAccounts,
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
        dateBounds,
        dateFilteredOrders,
        getCustomerOrders,
        promoCodes,
        addPromoCode,
        removePromoCode,
        suppliers,
        addSupplier,
        purchaseOrders,
        addPurchaseOrder,
        updatePurchaseOrderStatus,
        returns,
        addReturn,
        updateReturnStatus,
        toggleRestock,
        auditLogs,
        addAuditLog,
        twoFactor,
        updateEmployeeSecurity,
        notifications,
        addNotification,
        markNotificationRead,
        markAllNotificationsRead,
        clearNotifications,
        clearReadNotifications,
        appSettings,
        saveAppSettings,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
