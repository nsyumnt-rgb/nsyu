import axios, { type AxiosError, type InternalAxiosRequestConfig } from "axios";
import { getApiBaseUrl } from "./client";
import { usePortalStore, type CartData, type PortalCustomer } from "../store/portalStore";

export const portalApi = axios.create({ baseURL: getApiBaseUrl() });

portalApi.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  config.baseURL = getApiBaseUrl();
  const token = usePortalStore.getState().accessToken;
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function performPortalRefresh(): Promise<string | null> {
  const refreshToken = usePortalStore.getState().refreshToken;
  if (!refreshToken) return null;
  try {
    const currentBase = getApiBaseUrl();
    const res = await axios.post(`${currentBase}/customer-portal/auth/refresh`, { refreshToken });
    const newAccessToken: string = res.data?.data?.accessToken;
    if (newAccessToken) {
      usePortalStore.getState().setAccessToken(newAccessToken);
      return newAccessToken;
    }
    return null;
  } catch {
    return null;
  }
}

portalApi.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    if (error.response?.status === 401 && original && !original._retried) {
      original._retried = true;
      if (!refreshPromise) {
        refreshPromise = performPortalRefresh().finally(() => {
          refreshPromise = null;
        });
      }
      const newToken = await refreshPromise;
      if (newToken) {
        original.headers = original.headers ?? {};
        original.headers.Authorization = `Bearer ${newToken}`;
        return portalApi(original);
      }
      usePortalStore.getState().logoutCustomer();
    }
    return Promise.reject(error);
  }
);

/* ---------------- Auth API ---------------- */
export async function loginCustomerWithPasswordApi(identifier: string, password: string, shopCode?: string, shopId?: number) {
  const isEmail = identifier.includes("@");
  const payload: any = { password, shopCode, shopId };
  if (isEmail) {
    payload.email = identifier.trim().toLowerCase();
  } else {
    payload.phone = identifier.trim();
  }
  payload.identifier = identifier.trim();
  const res = await portalApi.post("/customer-portal/auth/login", payload);
  return res.data;
}

export async function forgotPasswordApi(identifier: string, shopCode?: string, shopId?: number) {
  const isEmail = identifier.includes("@");
  const payload: any = { shopCode, shopId };
  if (isEmail) {
    payload.email = identifier.trim().toLowerCase();
  } else {
    payload.phone = identifier.trim();
  }
  payload.identifier = identifier.trim();
  const res = await portalApi.post("/customer-portal/auth/forgot-password", payload);
  return res.data;
}

export async function resetPasswordApi(identifier: string, otp: string, newPassword: string, shopCode?: string, shopId?: number) {
  const isEmail = identifier.includes("@");
  const payload: any = { otp, newPassword, shopCode, shopId };
  if (isEmail) {
    payload.email = identifier.trim().toLowerCase();
  } else {
    payload.phone = identifier.trim();
  }
  payload.identifier = identifier.trim();
  const res = await portalApi.post("/customer-portal/auth/reset-password", payload);
  return res.data;
}

export async function requestOtpApi(identifier: string, shopCode?: string, shopId?: number) {
  const payload: any = { identifier: identifier.trim().toLowerCase(), email: identifier.trim().toLowerCase(), shopCode, shopId };
  const res = await portalApi.post("/customer-portal/auth/request-otp", payload);
  return res.data;
}

export async function verifyOtpApi(identifier: string, otp: string, shopCode?: string, shopId?: number) {
  const payload: any = { identifier: identifier.trim().toLowerCase(), email: identifier.trim().toLowerCase(), otp, shopCode, shopId };
  const res = await portalApi.post("/customer-portal/auth/verify-otp", payload);
  return res.data;
}

export async function logoutCustomerApi() {
  const refreshToken = usePortalStore.getState().refreshToken;
  try {
    await portalApi.post("/customer-portal/auth/logout", { refreshToken });
  } catch {}
  usePortalStore.getState().logoutCustomer();
}

/* ---------------- Catalog & Cart ---------------- */
export async function getPortalShopPoliciesApi() {
  const res = await portalApi.get("/customer-portal/shop/policies");
  return res.data?.data as {
    privacyPolicy: string;
    termsConditions: string;
    returnPolicy: string;
    announcement?: string | null;
  };
}

export async function getPortalCategoriesApi() {
  const res = await portalApi.get("/customer-portal/catalog/categories");
  return res.data?.data || [];
}

export async function getPortalProductsApi(params?: {
  search?: string;
  categoryId?: number;
  subcategoryId?: number;
  brand?: string;
  model?: string;
  availability?: string;
  page?: number;
  limit?: number;
  sort?: "newest" | "price_asc" | "price_desc" | "popular" | "discount";
  minPrice?: number;
  maxPrice?: number;
}) {
  const res = await portalApi.get("/customer-portal/catalog/products", { params });
  return res.data;
}

export async function getPortalWishlistApi() {
  const res = await portalApi.get("/customer-portal/wishlist");
  return res.data?.data || [];
}
export async function addPortalWishlistApi(productId: number) {
  const res = await portalApi.post(`/customer-portal/wishlist/${productId}`);
  return res.data;
}
export async function removePortalWishlistApi(productId: number) {
  const res = await portalApi.delete(`/customer-portal/wishlist/${productId}`);
  return res.data;
}

export async function listPortalAddressesApi() {
  const res = await portalApi.get("/customer-portal/addresses");
  return res.data?.data || [];
}
export async function createPortalAddressApi(data: Record<string, any>) {
  const res = await portalApi.post("/customer-portal/addresses", data);
  return res.data?.data;
}
export async function deletePortalAddressApi(id: number) {
  const res = await portalApi.delete(`/customer-portal/addresses/${id}`);
  return res.data;
}

export async function getPortalCheckoutOptionsApi() {
  const res = await portalApi.get("/customer-portal/checkout/options");
  return res.data?.data;
}

export async function payPortalOrderApi(id: number, data: { amount?: number; paymentMethod: string; reference?: string }) {
  const res = await portalApi.post(`/customer-portal/orders/${id}/pay`, data);
  return res.data;
}

export async function getPortalProductApi(id: number) {
  const res = await portalApi.get(`/customer-portal/catalog/products/${id}`);
  return res.data?.data;
}

export async function getCartApi(): Promise<CartData> {
  const res = await portalApi.get("/customer-portal/cart");
  return res.data?.data;
}

export async function setCartItemApi(productId: number, quantity: number): Promise<CartData> {
  const res = await portalApi.put(`/customer-portal/cart/items/${productId}`, { quantity });
  return res.data?.data;
}

export async function removeCartItemApi(productId: number): Promise<CartData> {
  const res = await portalApi.delete(`/customer-portal/cart/items/${productId}`);
  return res.data?.data;
}

export async function clearCartApi() {
  const res = await portalApi.delete("/customer-portal/cart");
  return res.data;
}

/* ---------------- Orders ---------------- */
export async function placeOrderApi(data: { clientRequestId: string; note?: string; deliveryType?: string; shippingAddress?: string }) {
  const res = await portalApi.post("/customer-portal/orders", data);
  return res.data;
}

export async function listPortalOrdersApi(params?: { status?: string; page?: number; limit?: number }) {
  const res = await portalApi.get("/customer-portal/orders", { params });
  return res.data;
}

export async function getPortalOrderApi(id: number) {
  const res = await portalApi.get(`/customer-portal/orders/${id}`);
  return res.data?.data;
}

export async function cancelPortalOrderApi(id: number) {
  const res = await portalApi.post(`/customer-portal/orders/${id}/cancel`);
  return res.data;
}

/* ---------------- Bills & Ledger ---------------- */
export async function listPortalBillsApi(params?: { status?: string; from?: string; to?: string; page?: number; limit?: number }) {
  const res = await portalApi.get("/customer-portal/bills", { params });
  return res.data;
}

export async function getPortalBillApi(id: number) {
  const res = await portalApi.get(`/customer-portal/bills/${id}`);
  return res.data?.data;
}

export async function requestPortalBillReturnApi(
  billId: number,
  items: Array<{ saleItemId: number; quantity: number }>,
  reason?: string
) {
  const res = await portalApi.post(`/customer-portal/bills/${billId}/return-request`, { items, reason });
  return res.data;
}

export async function listPortalLedgerApi(params?: { from?: string; to?: string; page?: number; limit?: number }) {
  const res = await portalApi.get("/customer-portal/ledger", { params });
  return res.data;
}

export async function getPortalLedgerSummaryApi() {
  const res = await portalApi.get("/customer-portal/ledger/summary");
  return res.data?.data;
}

export async function listPortalPaymentsApi() {
  const res = await portalApi.get("/customer-portal/payments");
  return res.data?.data || [];
}

/* ---------------- Notifications & Profile ---------------- */
export async function listPortalNotificationsApi(params?: { unread?: boolean; page?: number }) {
  const res = await portalApi.get("/customer-portal/notifications", { params });
  return res.data;
}

export async function getPortalUnreadCountApi() {
  const res = await portalApi.get("/customer-portal/notifications/unread-count");
  return res.data?.count || 0;
}

export async function markPortalNotificationReadApi(id: number) {
  const res = await portalApi.patch(`/customer-portal/notifications/${id}/read`);
  return res.data;
}

export async function markAllPortalNotificationsReadApi() {
  const res = await portalApi.post("/customer-portal/notifications/read-all");
  return res.data;
}

export async function getPortalProfileApi(): Promise<PortalCustomer> {
  const res = await portalApi.get("/customer-portal/me");
  return res.data?.data;
}

export async function getPortalDashboardApi() {
  const res = await portalApi.get("/customer-portal/dashboard");
  return res.data?.data;
}

export async function updatePortalProfileApi(data: { name?: string; email?: string; address?: string; gstin?: string; whatsappNumber?: string }) {
  const res = await portalApi.patch("/customer-portal/me", data);
  return res.data;
}

export async function deletePortalAccountApi(reason?: string) {
  const res = await portalApi.delete("/customer-portal/me", { data: { reason } });
  return res.data;
}


/** Signed-in password change. Other devices are signed out; this session (its refresh token) stays. */
export async function changePortalPasswordApi(data: { currentPassword: string; newPassword: string; refreshToken?: string | null }) {
  const res = await portalApi.post("/customer-portal/auth/change-password", data);
  return res.data as { success: boolean; message: string };
}

/* ── Message preferences (WhatsApp / email consent) ── */
export interface PortalMessagePrefs {
  allowWhatsapp: boolean;
  allowEmail: boolean;
  promoWhatsapp: boolean;
  promoEmail: boolean;
  dateOfBirth: string;
}
export async function getPortalMessagePrefsApi(): Promise<PortalMessagePrefs> {
  const res = await portalApi.get("/customer-portal/me/message-preferences");
  return res.data.data;
}
export async function updatePortalMessagePrefsApi(data: Partial<PortalMessagePrefs>): Promise<PortalMessagePrefs> {
  const res = await portalApi.put("/customer-portal/me/message-preferences", data);
  return res.data.data;
}

/* ---------------- Wallet & Loyalty Rewards (Features 104, 105, 107) ---------------- */
export interface WalletTransaction {
  id: number;
  type: string;
  amount: number;
  points: number;
  balanceAfter: number;
  pointsAfter: number;
  description: string;
  createdAt: string;
}

export interface CustomerWalletData {
  id: number;
  cashbackBalance: number;
  loyaltyPoints: number;
  referralCode: string;
  status: string;
  transactions: WalletTransaction[];
}

export async function getCustomerWalletApi(): Promise<CustomerWalletData> {
  const res = await portalApi.get("/customer-portal/wallet");
  return res.data?.data;
}

export async function redeemLoyaltyPointsApi(points: number, cartTotal: number) {
  const res = await portalApi.post("/customer-portal/wallet/redeem-points", { points, cartTotal });
  return res.data;
}

export async function applyReferralCodeApi(code: string) {
  const res = await portalApi.post("/customer-portal/wallet/apply-referral", { code });
  return res.data;
}

/* ---------------- Self-Service Order Returns & Replacements (Features 82, 83) ---------------- */
export interface CreateOrderReturnPayload {
  requestType: "return" | "replacement";
  reason: string;
  itemDetails: Array<{
    product_id: number;
    product_name: string;
    quantity: number;
    amount: number;
  }>;
  customerComments?: string;
  imageUrl?: string;
}

export async function createOrderReturnRequestApi(orderId: number, payload: CreateOrderReturnPayload) {
  const res = await portalApi.post(`/customer-portal/orders/${orderId}/returns`, payload);
  return res.data;
}

export async function getOrderReturnRequestsApi(orderId: number) {
  const res = await portalApi.get(`/customer-portal/orders/${orderId}/returns`);
  return res.data?.data || [];
}

export async function listCustomerReturnsApi() {
  const res = await portalApi.get("/customer-portal/returns");
  return res.data?.data || [];
}

/* ---------------- Customer Support Tickets (Feature 108) ---------------- */
export interface TicketMessageItem {
  sender: "customer" | "support";
  senderName: string;
  text: string;
  timestamp: string;
}

export interface SupportTicketItem {
  id: number;
  ticket_number: string;
  shop_id: number;
  customer_id: number;
  customer_name: string;
  order_id?: number | null;
  category: "order_status" | "delivery_delay" | "payment_issue" | "return_refund" | "product_defect" | "general";
  priority: "low" | "medium" | "high" | "urgent";
  status: "open" | "in_progress" | "resolved" | "closed";
  subject: string;
  message: string;
  messages?: TicketMessageItem[] | null;
  resolved_at?: string | null;
  createdAt: string;
  updatedAt: string;
  shop?: {
    id: number;
    name: string;
    code: string;
    phone?: string;
    email?: string;
  };
}

export async function listCustomerTicketsApi(): Promise<SupportTicketItem[]> {
  const res = await portalApi.get("/customer-portal/tickets");
  return res.data?.data || [];
}

export async function getCustomerTicketDetailApi(id: number): Promise<SupportTicketItem> {
  const res = await portalApi.get(`/customer-portal/tickets/${id}`);
  return res.data?.data;
}

export async function createCustomerTicketApi(data: {
  subject: string;
  category: string;
  message: string;
  priority?: string;
  orderId?: number;
  shopId?: number;
}) {
  const res = await portalApi.post("/customer-portal/tickets", data);
  return res.data;
}

export async function replyCustomerTicketApi(id: number, text: string) {
  const res = await portalApi.post(`/customer-portal/tickets/${id}/reply`, { text });
  return res.data;
}

/* ---------------- Tiered VIP Customer Clubs (Feature 106) ---------------- */
export interface CustomerMembershipData {
  tier: "bronze" | "silver" | "gold" | "platinum";
  tierTitle: string;
  tierMultiplier: number;
  lifetimeSpend: number;
  currentPoints: number;
  nextTier: "silver" | "gold" | "platinum" | null;
  targetSpend: number;
  targetPoints: number;
  spendNeeded: number;
  progressPercent: number;
  perks: string[];
}

export async function getCustomerMembershipApi(): Promise<CustomerMembershipData | null> {
  const res = await portalApi.get<{ success: boolean; data: CustomerMembershipData }>(
    "/customer-portal/membership"
  );
  return res.data?.data || null;
}
