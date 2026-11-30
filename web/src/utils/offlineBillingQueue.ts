import { createSale } from "../api/sales";
import type { Sale } from "../types";

const QUEUE_STORAGE_KEY = "nsyu_pos_offline_sales_queue";

export interface OfflineSaleItem {
  offlineId: string;
  offlineInvoiceNumber: string;
  createdAt: string;
  customerName: string;
  totalAmount: number;
  paymentMethod: string;
  payload: any;
  status: "queued" | "syncing" | "failed";
  lastError?: string;
}

export function getOfflineQueue(): OfflineSaleItem[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(queue: OfflineSaleItem[]) {
  try {
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(queue));
    window.dispatchEvent(new Event("nsyu-offline-queue-changed"));
  } catch (err) {
    console.error("Failed to persist offline billing queue to localStorage", err);
  }
}

export function enqueueOfflineSale(payload: any, customerName?: string, grandTotal?: number): Sale {
  const queue = getOfflineQueue();
  const timestamp = Date.now();
  const offlineId = `OFF-${timestamp}`;
  const offlineInvoiceNumber = `OFF-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${String(queue.length + 1).padStart(3, "0")}`;

  const item: OfflineSaleItem = {
    offlineId,
    offlineInvoiceNumber,
    createdAt: new Date().toISOString(),
    customerName: customerName || "Counter Customer",
    totalAmount: Number(grandTotal || payload.paidAmount || 0),
    paymentMethod: payload.paymentMethod || "cash",
    payload,
    status: "queued",
  };

  queue.push(item);
  saveOfflineQueue(queue);

  // Return a mock Sale shape so the UI can proceed and print invoice slip
  return {
    id: timestamp,
    invoice_number: offlineInvoiceNumber,
    customer_id: payload.customerId || null,
    total_amount: item.totalAmount,
    paid_amount: Number(payload.paidAmount || item.totalAmount),
    discount_amount: Number(payload.overallDiscount || 0),
    tax_amount: 0,
    payment_method: payload.paymentMethod || "cash",
    payment_status: "paid",
    sale_date: item.createdAt,
    created_at: item.createdAt,
    notes: (payload.notes || "") + " [OFFLINE QUEUED BILL]",
    items: (payload.items || []).map((it: any, idx: number) => ({
      id: idx + 1,
      sale_id: timestamp,
      product_id: it.productId,
      quantity: it.quantity,
      unit_price: it.unitPrice,
      subtotal: it.quantity * it.unitPrice,
    })),
  } as unknown as Sale;
}

export function removeOfflineSale(offlineId: string) {
  const queue = getOfflineQueue().filter((it) => it.offlineId !== offlineId);
  saveOfflineQueue(queue);
}

export async function syncOfflineSalesQueue(): Promise<{
  synced: number;
  failed: number;
  errors: string[];
}> {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, failed: 0, errors: [] };

  let synced = 0;
  let failed = 0;
  const errors: string[] = [];

  const remaining: OfflineSaleItem[] = [];

  for (const item of queue) {
    try {
      await createSale(item.payload);
      synced++;
    } catch (err: any) {
      failed++;
      const msg = err.response?.data?.message || err.message || "Network error syncing sale";
      errors.push(`${item.offlineInvoiceNumber}: ${msg}`);
      remaining.push({
        ...item,
        status: "failed",
        lastError: msg,
      });
    }
  }

  saveOfflineQueue(remaining);
  return { synced, failed, errors };
}
