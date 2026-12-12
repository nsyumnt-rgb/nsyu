import { api } from "./client";
import type { ApiEnvelope } from "../types";

export interface PurchaseLinePayload {
  productId: number;
  quantity: number;
  rate: number;
  discountAmount?: number;
  taxPercent?: number;
  boxNumber?: string;
  rackNumber?: string;
}

export interface CreatePurchasePayload {
  supplierId: number;
  invoiceNumber?: string;
  purchaseDate?: string;
  shopId?: number;
  items: PurchaseLinePayload[];
  initialPaid?: number;
  paymentMethod?: string;
  transactionId?: string;
  notes?: string;
  clientRequestId?: string;
}

export function listPurchases(params?: {
  supplierId?: number;
  status?: string;
  from?: string;
  to?: string;
  shopId?: number;
  allShops?: boolean;
  limit?: number;
}) {
  return api.get<ApiEnvelope<any[]>>("/purchases", { params });
}

export function getPurchase(id: number | string) {
  return api.get<ApiEnvelope<any>>(`/purchases/${id}`);
}

export function createPurchase(payload: CreatePurchasePayload) {
  return api.post<ApiEnvelope<any>>("/purchases", payload, {
    headers: payload.clientRequestId ? { "X-Idempotency-Key": payload.clientRequestId } : undefined,
  });
}

export function recordPurchasePayment(id: number, payload: { amount: number; method: string; transactionId?: string; notes?: string }) {
  return api.post<ApiEnvelope<any>>(`/purchases/${id}/payment`, payload);
}

export function cancelPurchase(id: number, reason?: string) {
  return api.post<ApiEnvelope<any>>(`/purchases/${id}/cancel`, { reason });
}

export function returnPurchase(id: number, payload: { items: Array<{ purchaseItemId: number; quantity: number }>; reason?: string }) {
  return api.post<ApiEnvelope<any>>(`/purchases/${id}/return`, payload);
}
