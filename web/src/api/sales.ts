import { api } from "./client";
import type { ApiEnvelope, Sale } from "../types";

export interface CreateSaleInput {
  customerId: number;
  customerEmail?: string;
  items: Array<{
    productId: number;
    quantity: number;
    unitPrice?: number;
    discountAmount?: number;
    taxPercent?: number;
  }>;
  billDiscount?: number;
  overallDiscount?: number;
  paidAmount?: number;
  paymentMethod?: string;
  transactionId?: string;
  clientRequestId?: string;
  idempotencyKey?: string;
  notes?: string;
  isEmi?: boolean;
  emi?: {
    downPayment: number;
    interestRatePercent: number;
    tenureMonths: number;
    firstDueDate?: string;
    lateFeePercent?: number;
  };
}

export function listSales(params?: { customerId?: number; status?: string; from?: string; to?: string; shopId?: number; allShops?: boolean; limit?: number }) {
  return api.get<ApiEnvelope<Sale[]>>("/sales", { params });
}

export function getSale(saleId: number | string) {
  return api.get<ApiEnvelope<Sale>>(`/sales/${saleId}`);
}

export function createSale(data: CreateSaleInput) {
  const headers = data.idempotencyKey || data.clientRequestId
    ? { "x-idempotency-key": data.idempotencyKey || data.clientRequestId! }
    : undefined;
  return api.post<ApiEnvelope<Sale>>("/sales", data, headers ? { headers } : undefined);
}

export function recordSalePayment(
  saleId: number,
  data: {
    amount: number;
    method: string;
    transactionId?: string;
    referenceCode?: string;
    idempotencyKey?: string;
    paymentDate?: string;
    notes?: string;
    allowAdvance?: boolean;
    status?: "completed" | "failed";
  }
) {
  const headers = data.idempotencyKey ? { "x-idempotency-key": data.idempotencyKey } : undefined;
  return api.post<ApiEnvelope<any>>(`/sales/${saleId}/payments`, data, headers ? { headers } : undefined);
}

export function cancelSale(saleId: number, reason?: string) {
  return api.post<ApiEnvelope<Sale>>(`/sales/${saleId}/cancel`, { reason });
}

export function returnSale(saleId: number, items: Array<{ saleItemId: number; quantity: number }>, reason?: string) {
  return api.post<ApiEnvelope<any>>(`/sales/${saleId}/returns`, { items, reason });
}

export function recordSaleRefund(
  saleId: number,
  data: {
    amount?: number;
    paymentMethod?: string;
    referenceNumber?: string;
    notes?: string;
    markPending?: boolean;
    transactionDate?: string;
  }
) {
  return api.post<ApiEnvelope<Sale>>(`/sales/${saleId}/refunds`, data);
}

export function updateSale(saleId: number | string, data: { status?: string; paidAmount?: number; notes?: string }) {
  return api.put<ApiEnvelope<Sale>>(`/sales/${saleId}`, data);
}

export function downloadInvoicePdf(saleId: number) {
  return api.get(`/sales/${saleId}/bill/pdf`, { responseType: "blob" });
}

export function sendSaleEmail(saleId: number, email?: string) {
  return api.post<ApiEnvelope<any>>(`/sales/${saleId}/send-email`, { email });
}

export interface CashRegisterSummary {
  sessionDate: string;
  shopId: number;
  status: "open" | "closed";
  openingCash: number;
  cashSales: number;
  upiSales: number;
  cardSales: number;
  khataSales: number;
  returnsAmount: number;
  totalSales: number;
  expectedCash: number;
  actualCash: number;
  difference: number;
  billsCount: number;
  closedAt: string | null;
  notes: string | null;
}

export function getCashRegisterSummary(date?: string, shopId?: number) {
  return api.get<ApiEnvelope<CashRegisterSummary>>("/sales/register/summary", { params: { date, shopId } });
}

export function closeCashRegisterApi(body: { shopId: number; date?: string; openingCash?: number; actualCash: number; notes?: string }) {
  return api.post<ApiEnvelope<any>>("/sales/register/close", body);
}
