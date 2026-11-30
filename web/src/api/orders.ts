import { api } from "./client";
import type { ApiEnvelope } from "../types";

export interface OrderItemPayload {
  productId?: number | null;
  productName: string;
  sku: string;
  quantity: number;
  rate: number;
  discountPercent?: number;
  gstPercent?: number;
  amount?: number;
  availableStock?: number;
}

export interface CreateOrderPayload {
  customerId?: number | null;
  customer?: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
  };
  orderDate?: string;
  expectedDeliveryDate?: string;
  orderType?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  shippingAddress?: string;
  discountAmount?: number;
  taxPercent?: number;
  remarks?: string;
  items: OrderItemPayload[];
}

export interface OrderStats {
  totalOrders: number;
  pendingOrders: number;
  processingOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
}

export type OrderChannel = "online" | "offline";

/** Online/offline from the order's persisted data (API channel, falling back to placed_by). */
export function getOrderChannel(o: Pick<OrderRecord, "channel" | "placed_by">): OrderChannel {
  if (o.channel === "online" || o.channel === "offline") return o.channel;
  return o.placed_by === "customer" ? "online" : "offline";
}

export interface OrderRecord {
  id: number;
  order_number: string;
  order_date: string;
  expected_delivery_date?: string | null;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  status: string;
  order_type?: string;
  payment_method?: string;
  payment_status?: string;
  /** Persisted origin: "customer" (portal/marketplace) or "staff" (counter). */
  placed_by?: "customer" | "staff" | null;
  /** Derived by the API from placed_by: online = customer portal/marketplace, offline = counter. */
  channel?: OrderChannel;
  shipping_address?: string;
  remarks?: string | null;
  delivery_slot?: string | null;
  preferred_delivery_date?: string | null;
  delivery_otp?: string | null;
  delivery_proof?: string | null;
  dispatched_at?: string | null;
  delivered_at?: string | null;
  converted_sale_id?: number | null;
  billed_bill_id?: number | null;
  billed_at?: string | null;
  convertedSale?: {
    id: number;
    invoice_number: string;
    status: string;
    payment_status?: string;
    total_amount: number;
    paid_amount: number;
    due_amount: number;
  } | null;
  customer_id: number;
  customer?: {
    id: number;
    name: string;
    phone?: string;
    email?: string;
    address?: string;
  };
  shop?: {
    id: number;
    name: string;
    address?: string;
    phone?: string;
    email?: string;
    logo?: string;
  };
  items?: Array<{
    id: number;
    order_id: number;
    product_id?: number | null;
    product_name: string;
    sku: string;
    quantity: number;
    rate: number;
    discount_percent: number;
    gst_percent?: number;
    tax_amount?: number;
    amount: number;
  }>;
  created_at: string;
  updated_at: string;
}

export function getOrderStats() {
  return api.get<ApiEnvelope<OrderStats>>("/orders/stats");
}

export function getOrders(params?: {
  status?: string;
  paymentStatus?: string;
  customerId?: number;
  search?: string;
  startDate?: string;
  endDate?: string;
  channel?: OrderChannel;
}) {
  return api.get<ApiEnvelope<OrderRecord[]>>("/orders", { params });
}

export function getOrderById(id: number | string) {
  return api.get<ApiEnvelope<OrderRecord>>(`/orders/${id}`);
}

export function createOrder(payload: CreateOrderPayload) {
  return api.post<ApiEnvelope<OrderRecord>>("/orders", payload);
}

export function updateOrderStatus(
  id: number | string,
  payload: { status?: string; remarks?: string; payment_status?: string; force?: boolean }
) {
  return api.put<ApiEnvelope<OrderRecord>>(`/orders/${id}/status`, payload);
}

export function convertOrderToBill(
  id: number | string,
  options?: { saleId?: number; paidAmount?: number; paymentMethod?: string; notes?: string } | number
) {
  const body = typeof options === "number" ? { saleId: options } : (options || {});
  return api.post<ApiEnvelope<{ order: OrderRecord; bill: any }>>(`/orders/${id}/convert`, body);
}

export interface ShippingLabelData {
  orderId: number;
  orderNumber: string;
  orderDate: string;
  orderType: string;
  deliverySlot: string;
  preferredDeliveryDate?: string | null;
  paymentMethod: string;
  paymentStatus: string;
  totalAmount: number;
  remarks?: string | null;
  deliveryOtp?: string | null;
  deliveryOtpRequired: boolean;
  fromShop: {
    name: string;
    address: string;
    phone: string;
    gstin?: string | null;
  };
  toCustomer: {
    name: string;
    phone: string;
    shippingAddress: string;
  };
  items: Array<{
    name: string;
    sku: string;
    quantity: number;
    rate: number;
    amount: number;
  }>;
  totalPieces: number;
}

export function getShippingLabelApi(id: number | string) {
  return api.get<ApiEnvelope<ShippingLabelData>>(`/orders/${id}/shipping-label`);
}

export function verifyOrderDeliveryApi(
  id: number | string,
  payload: { otp?: string; overrideReason?: string }
) {
  return api.post<ApiEnvelope<OrderRecord>>(`/orders/${id}/verify-delivery`, payload);
}

