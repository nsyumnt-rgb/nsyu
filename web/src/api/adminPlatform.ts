import { api } from "./client";

/** Calls for the super admin's platform menus (users, products, billing, settings, …). */

export interface Paged<T> {
  success: boolean;
  data: T[];
  pagination: { page: number; limit: number; total: number };
}

const qs = (params: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  });
  const s = p.toString();
  return s ? `?${s}` : "";
};

/* Users */
export interface AdminStaffUser {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  status: string;
  owner: { name: string; email: string } | null;
  created_at?: string;
}
export interface AdminCustomerUser {
  id: number;
  name: string | null;
  phone: string;
  email: string | null;
  status: string;
  last_login_at: string | null;
  shop: { name: string; code: string } | null;
  created_at?: string;
}
export const fetchAdminUsers = <T,>(type: "staff" | "customers", params: { q?: string; status?: string; page?: number }) =>
  api.get<Paged<T>>(`/admin/users${qs({ type, ...params })}`);
export const setAdminUserStatus = (type: "staff" | "customers", id: number, status: string) =>
  api.patch(`/admin/users/${type}/${id}/status`, { status });
export const updateAdminOwner = (id: number, data: { name?: string; email?: string; phone?: string }) =>
  api.put(`/admin/owners/${id}`, data);
export const fetchAdminOwnerShops = (id: number) =>
  api.get<{ success: boolean; data: { id: number; name: string; code: string; status: string }[] }>(`/admin/owners/${id}/shops`);

/* Products */
export interface AdminProduct {
  id: number;
  name: string;
  sku: string;
  brand: string | null;
  selling_price: string | number;
  mrp: string | number;
  status: string;
  visibility: string;
  admin_blocked: boolean;
  admin_block_reason: string | null;
  owner: { name: string; email: string } | null;
}
export const fetchAdminProducts = (params: { q?: string; blocked?: string; page?: number }) =>
  api.get<Paged<AdminProduct> & { stats: { blocked: number } }>(`/admin/products${qs(params)}`);
export const setAdminProductBlock = (id: number, blocked: boolean, reason?: string) =>
  api.patch(`/admin/products/${id}/block`, { blocked, reason });

/* Orders & Transactions */
export interface AdminTxn {
  id: number;
  number: string;
  date: string;
  amount: number;
  status: string | null;
  payment_status: string | null;
  method: string | null;
  type: string | null;
  shop: { name: string; code: string } | null;
  customer: { name: string; phone: string } | null;
}
export const fetchAdminTransactions = (params: { type: string; q?: string; from?: string; to?: string; page?: number }) =>
  api.get<Paged<AdminTxn> & { totals: { count: number; amount: number } }>(`/admin/transactions${qs(params)}`);

/* Menu Management */
export interface AdminMenuData {
  menus: { code: string; label: string; description: string }[];
  global: string[];
  shops: { id: number; name: string; code: string; status: string; locked: string[] }[];
}
export const fetchAdminMenus = () => api.get<{ success: boolean; data: AdminMenuData }>("/admin/menus");
export const saveAdminGlobalMenus = (locked: string[]) => api.put("/admin/menus", { locked });
export const saveAdminShopMenus = (shopId: number, locked: string[]) => api.put(`/admin/menus/shops/${shopId}`, { locked });

/* Support & Complaints */
export interface AdminTicket {
  id: number;
  ticket_number: string;
  customer_name: string;
  customer_phone: string | null;
  subject: string;
  message: string;
  category: string;
  priority: string;
  status: string;
  messages: { sender: string; senderName?: string; text: string; timestamp?: string }[];
  created_at?: string;
  createdAt?: string;
  shop: { name: string; code: string } | null;
}
export const fetchAdminTickets = (params: { status?: string; q?: string; page?: number }) =>
  api.get<Paged<AdminTicket> & { counts: Record<string, number> }>(`/admin/tickets${qs(params)}`);
export const updateAdminTicket = (id: number, data: { reply?: string; status?: string }) => api.patch(`/admin/tickets/${id}`, data);

/* Reports & Analytics */
export interface AdminAnalytics {
  months: number;
  monthly: { month: string; salesAmount: number; salesCount: number; orders: number; newShops: number; newOwners: number }[];
  topShops: { shopId: number; name: string; code: string; bills: number; amount: number }[];
  shopsByStatus: Record<string, number>;
  activeShops30d: number;
  totals: { salesAmount: number; salesCount: number; subscriptionRevenue: number };
}
export const fetchAdminAnalytics = (months: number) => api.get<{ success: boolean; data: AdminAnalytics }>(`/admin/analytics?months=${months}`);

/* Platform Settings */
export interface PlatformSettings {
  platform_name: string;
  support_email: string;
  support_phone: string;
  allow_shop_signup: boolean;
  auto_approve_shops: boolean;
  announcement: string;
}
export const fetchAdminSettings = () =>
  api.get<{ success: boolean; data: { settings: PlatformSettings; system: { emailRelay: boolean; whatsappAppConfigured: boolean; database: string; nodeEnv: string } } }>("/admin/settings");
export const saveAdminSettings = (data: Partial<PlatformSettings>) => api.put<{ success: boolean; data: PlatformSettings }>("/admin/settings", data);
export const changeAdminPassword = (currentPassword: string, newPassword: string) => api.patch("/admin/me/password", { currentPassword, newPassword });

/* Subscriptions & Billing */
export interface SubscriptionPlan {
  id: number;
  name: string;
  description: string | null;
  price: number;
  billing_period: "monthly" | "quarterly" | "yearly" | "lifetime";
  features: string | null;
  is_active: boolean;
  shops: number;
}
export interface ShopSubscriptionRow {
  shop: { id: number; name: string; code: string; status: string };
  owner: { name: string; email: string } | null;
  subscription: { id: number; plan_id: number; plan_name: string; price: number; billing_period: string; start_date: string; end_date: string | null; status: string; notes: string | null } | null;
  state: "active" | "expiring" | "expired" | "cancelled" | "none";
  paid: { amount: number; last: string | null };
}
export interface SubscriptionPaymentRow {
  id: number;
  shop_id: number;
  amount: number;
  method: string;
  reference: string | null;
  paid_on: string;
  notes: string | null;
  shop: { name: string; code: string } | null;
}
export const fetchAdminPlans = () => api.get<{ success: boolean; data: SubscriptionPlan[] }>("/admin/plans");
export const seedAdminPlans = () => api.post<{ success: boolean; message: string; data: SubscriptionPlan[] }>("/admin/plans/seed-defaults");
export const createAdminPlan = (data: Partial<SubscriptionPlan>) => api.post("/admin/plans", data);
export const updateAdminPlan = (id: number, data: Partial<SubscriptionPlan>) => api.put(`/admin/plans/${id}`, data);
export const fetchAdminSubscriptions = (q?: string) =>
  api.get<{ success: boolean; data: ShopSubscriptionRow[]; summary: Record<string, number> }>(`/admin/subscriptions${qs({ q })}`);
export const assignAdminSubscription = (data: { shop_id: number; plan_id: number; start_date?: string; end_date?: string; notes?: string }) =>
  api.post("/admin/subscriptions", data);
export const cancelAdminSubscription = (id: number) => api.patch(`/admin/subscriptions/${id}/cancel`);
export const fetchAdminSubscriptionPayments = (page = 1) =>
  api.get<Paged<SubscriptionPaymentRow> & { total: number }>(`/admin/subscription-payments?page=${page}`);
export const recordAdminSubscriptionPayment = (data: { shop_id: number; amount: number; method: string; reference?: string; paid_on?: string; notes?: string }) =>
  api.post("/admin/subscription-payments", data);

export function apiError(err: any, fallback = "Something went wrong") {
  return err?.response?.data?.message || err?.message || fallback;
}
