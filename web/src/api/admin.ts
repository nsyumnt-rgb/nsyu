import { api } from "./client";
import type { ApiEnvelope } from "../types";

export interface PlatformDashboardData {
  total_shops: number;
  active_shops: number;
  suspended_shops: number;
  pending_shops?: number;
  total_users: number;
  total_owners: number;
  total_employees: number;
  total_customers: number;
  total_sales_amount: number;
  total_sales_count: number;
  recent_activity: PlatformAuditLogEntry[];
}

export interface PlatformAuditLogEntry {
  id: number;
  super_admin_id: number;
  super_admin_email: string;
  action: string;
  target_type: string;
  target_id?: number | null;
  target_name?: string | null;
  details?: Record<string, any> | null;
  ip_address?: string | null;
  created_at: string;
}

export interface AdminShopItem {
  id: number;
  owner_id: number;
  name: string;
  code: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  status: "active" | "inactive" | "suspended" | "pending_approval";
  created_at?: string;
  /** Holds seller_application (Sell on NSYU form) and approval decision. */
  settings?: Record<string, any> | null;
  owner?: {
    id: number;
    name: string;
    email: string;
    phone?: string | null;
    status: string;
  };
}

export interface AdminOwnerItem {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  status: "active" | "inactive" | "suspended";
  is_super_admin: boolean;
  role: string;
  created_at: string;
  shops?: {
    id: number;
    name: string;
    code: string;
    status: string;
  }[];
}

export interface AdminShopSupportData {
  shop: AdminShopItem;
  stats: {
    billsCount: number;
    ordersCount: number;
    customersCount: number;
    productsCount: number;
  };
  recentBills: any[];
  recentOrders: any[];
  inventorySummary: any[];
  customersList: any[];
}

export function fetchAdminDashboard() {
  return api.get<ApiEnvelope<PlatformDashboardData>>("/admin/dashboard");
}

export function fetchAdminShops() {
  return api.get<ApiEnvelope<AdminShopItem[]>>("/admin/shops");
}

export function createAdminShop(data: {
  name: string;
  code: string;
  owner_id: number;
  address?: string;
  phone?: string;
  email?: string;
}) {
  return api.post<ApiEnvelope<AdminShopItem>>("/admin/shops", data);
}

export function updateAdminShop(
  id: number,
  data: { name?: string; address?: string; phone?: string; email?: string }
) {
  return api.put<ApiEnvelope<AdminShopItem>>(`/admin/shops/${id}`, data);
}

export function toggleAdminShopStatus(
  id: number,
  status: "active" | "suspended" | "pending_approval",
  reason?: string
) {
  return api.patch<ApiEnvelope<AdminShopItem>>(`/admin/shops/${id}/status`, { status, reason });
}

export function approveAdminShop(id: number, reason?: string) {
  return api.post<ApiEnvelope<AdminShopItem>>(`/admin/shops/${id}/approve`, { reason });
}

export function rejectAdminShop(id: number, reason: string) {
  return api.post<ApiEnvelope<AdminShopItem>>(`/admin/shops/${id}/reject`, { reason });
}

export interface AdminSubcategoryItem {
  id: number;
  owner_id: number;
  category_id: number;
  name: string;
  status: "active" | "inactive";
  product_count?: number;
}

export interface AdminCategoryItem {
  id: number;
  owner_id: number;
  name: string;
  alias?: string | null;
  icon?: string | null;
  image_url?: string | null;
  status: "active" | "inactive";
  product_count?: number;
  created_at?: string;
  owner?: {
    id: number;
    name: string;
    email: string;
  };
  subcategories?: AdminSubcategoryItem[];
}

export function fetchAdminCategories() {
  return api.get<ApiEnvelope<AdminCategoryItem[]>>("/admin/categories");
}

export function createAdminCategory(data: {
  name: string;
  alias?: string;
  icon?: string;
  image_url?: string;
  status?: "active" | "inactive";
  owner_id?: number;
}) {
  return api.post<ApiEnvelope<AdminCategoryItem>>("/admin/categories", data);
}

export function updateAdminCategory(
  id: number,
  data: {
    name?: string;
    alias?: string | null;
    icon?: string | null;
    image_url?: string | null;
    status?: "active" | "inactive";
  }
) {
  return api.put<ApiEnvelope<AdminCategoryItem>>(`/admin/categories/${id}`, data);
}

export function deleteAdminCategory(id: number) {
  return api.delete<ApiEnvelope<{ id: number }>>(`/admin/categories/${id}`);
}

export function uploadAdminCategoryImage(id: number, file: File) {
  const form = new FormData();
  form.append("image", file);
  return api.post<ApiEnvelope<{ imageUrl: string; category: AdminCategoryItem }>>(
    `/admin/categories/${id}/image`,
    form,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
}

export function createAdminSubcategory(
  categoryId: number,
  data: { name: string; status?: "active" | "inactive" }
) {
  return api.post<ApiEnvelope<AdminSubcategoryItem>>(
    `/admin/categories/${categoryId}/subcategories`,
    data
  );
}

export function updateAdminSubcategory(
  subId: number,
  data: { name?: string; status?: "active" | "inactive" }
) {
  return api.put<ApiEnvelope<AdminSubcategoryItem>>(`/admin/subcategories/${subId}`, data);
}

export function deleteAdminSubcategory(subId: number) {
  return api.delete<ApiEnvelope<{ id: number }>>(`/admin/subcategories/${subId}`);
}

export interface AdminNotificationItem {
  id: number;
  owner_id: number;
  shop_id?: number | null;
  recipient_type: string;
  recipient_id: number;
  type: string;
  title: string;
  message: string;
  reference_type?: string | null;
  reference_id?: number | null;
  is_read: boolean;
  created_at: string;
}

export function fetchAdminNotifications() {
  return api.get<ApiEnvelope<AdminNotificationItem[]>>("/admin/notifications");
}

export function broadcastAdminNotification(data: {
  target_audience: "all_owners" | "all_employees" | "all_customers" | "specific_owner";
  owner_id?: number;
  title: string;
  message: string;
  type?: string;
}) {
  return api.post<ApiEnvelope<{ count: number }>>("/admin/notifications/broadcast", data);
}

export function fetchAdminOwners() {
  return api.get<ApiEnvelope<AdminOwnerItem[]>>("/admin/owners");
}

export function createAdminOwner(data: {
  name: string;
  email: string;
  password: string;
  phone?: string;
}) {
  return api.post<ApiEnvelope<AdminOwnerItem>>("/admin/owners", data);
}

export function resetAdminOwnerPassword(id: number, password: string) {
  return api.patch<ApiEnvelope<null>>(`/admin/owners/${id}/password`, { password });
}

export function toggleAdminOwnerStatus(
  id: number,
  status: "active" | "inactive" | "suspended",
  reason?: string
) {
  return api.patch<ApiEnvelope<any>>(`/admin/owners/${id}/status`, { status, reason });
}

export function fetchAdminAuditLogs(options: {
  page?: number;
  limit?: number;
  action?: string;
  search?: string;
  target_type?: string;
} = {}) {
  const { page = 1, limit = 20, action, search, target_type } = options;
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("limit", String(limit));
  if (action && action !== "all") params.set("action", action);
  if (search && search.trim()) params.set("search", search.trim());
  if (target_type && target_type !== "all") params.set("target_type", target_type);

  return api.get<
    ApiEnvelope<{
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      logs: PlatformAuditLogEntry[];
    }>
  >(`/admin/audit-logs?${params.toString()}`);
}

export function fetchAdminShopSupportData(id: number) {
  return api.get<ApiEnvelope<AdminShopSupportData>>(`/admin/shops/${id}/data`);
}


