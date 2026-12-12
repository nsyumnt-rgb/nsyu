import { api } from "./client";
import type {
  ApiEnvelope,
  BoxHierarchyData,
  BoxMovement,
  InventoryTransaction,
  MobileModel,
  MovementType,
  Product,
  ProductBoxStock,
  ProductGroup,
  ProductStockEntry,
  StockTransfer,
  StorageBox,
  StorageRack,
} from "../types";

export type DirectMovementType = Exclude<MovementType, "opening" | "transfer_in" | "transfer_out">;

export function recordMovement(payload: {
  productId: number;
  type: DirectMovementType;
  quantity: number;
  notes?: string;
  shopId?: number;
  /** Stock shown on screen; the server refuses (409) if the real stock differs. */
  expectedStock?: number;
  boxNumber?: string;
  rackNumber?: string;
}) {
  return api.post<ApiEnvelope<{ currentStock?: number; stock?: { current_stock: number }; transaction: InventoryTransaction }>>("/inventory/movement", payload);
}

export type TransferStatus = "pending" | "in_transit" | "completed" | "cancelled";

/**
 * Move stock between two of the owner's shops.
 * status "completed" moves it at once; "in_transit" takes it out of the source now;
 * "pending" moves nothing until it is dispatched.
 */
export function transferStock(payload: {
  fromShopId: number;
  toShopId: number;
  items: { productId: number; quantity: number }[];
  status?: Exclude<TransferStatus, "cancelled">;
  notes?: string;
}) {
  return api.post<ApiEnvelope<StockTransfer>>("/inventory/transfers", payload);
}

export function dispatchTransfer(id: number) {
  return api.put<ApiEnvelope<StockTransfer>>(`/inventory/transfers/${id}/dispatch`, {});
}

export function receiveTransfer(id: number) {
  return api.put<ApiEnvelope<StockTransfer>>(`/inventory/transfers/${id}/receive`, {});
}

export function cancelTransfer(id: number, reason?: string) {
  return api.put<ApiEnvelope<StockTransfer>>(`/inventory/transfers/${id}/cancel`, { reason });
}

export function getInventoryHistory(params?: { productId?: number; shopId?: number; type?: MovementType; limit?: number }) {
  return api.get<ApiEnvelope<InventoryTransaction[]>>("/inventory/history", { params });
}

export function getProductStockOverview(productId: number | string) {
  return api.get<ApiEnvelope<ProductStockEntry[]>>(`/inventory/stock/${productId}`);
}

export function getTransfer(transferId: number | string) {
  return api.get<ApiEnvelope<StockTransfer & { transactions?: any[] }>>(`/inventory/transfers/${transferId}`);
}

export function listTransfers(params?: {
  status?: string;
  shopId?: number | string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  limit?: number;
}) {
  return api.get<ApiEnvelope<{
    transfers: StockTransfer[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
    metrics: {
      totalTransfers: number;
      totalItemsTransferred: number;
      pendingTransfers: number;
      completedTransfers: number;
    };
    monthlyTrends: { month: string; transfers: number; items: number }[];
    recentTransfers: StockTransfer[];
  }>>("/inventory/transfers", { params });
}

export function getMovement(movementId: number | string) {
  return api.get<ApiEnvelope<InventoryTransaction>>(`/inventory/movement/${movementId}`);
}

/* ---------------- Mobile Models & Compatibility ---------------- */

export function getMobileConfig() {
  return api.get<ApiEnvelope<{ categories: any[]; units: string[]; unitPrecision: Record<string, number> }>>("/inventory/mobile-config");
}

export function listMobileModels(params?: { status?: string; brand?: string; search?: string }) {
  return api.get<ApiEnvelope<MobileModel[]>>("/inventory/mobile-models", { params });
}

export function createMobileModel(payload: {
  brand: string;
  product_group_id?: number;
  name: string;
  model_code?: string;
  status?: "active" | "inactive";
}) {
  return api.post<ApiEnvelope<MobileModel>>("/inventory/mobile-models", payload);
}

export function updateMobileModel(id: number, payload: Partial<MobileModel>) {
  return api.put<ApiEnvelope<MobileModel>>(`/inventory/mobile-models/${id}`, payload);
}

export function deleteMobileModel(id: number, force = false) {
  return api.delete<ApiEnvelope<any>>(`/inventory/mobile-models/${id}`, { params: force ? { force: "true" } : undefined });
}

export function getCompatibleProductsForModel(modelId: number, shopId?: number) {
  return api.get<ApiEnvelope<{ model: MobileModel; products: Product[] }>>(
    `/inventory/mobile-models/${modelId}/compatible-products`,
    { params: shopId ? { shopId } : undefined }
  );
}

/* ---------------- Box & Rack Management ---------------- */

export function listBoxes(params?: {
  shopId?: number;
  productId?: number;
  boxNumber?: string;
  rackNumber?: string;
  company?: string;
  model?: string;
  search?: string;
}) {
  return api.get<ApiEnvelope<{ items: ProductBoxStock[]; boxes: Array<{ box_number: string; rack_number: string; productCount: number; totalUnits: number }> }>>("/inventory/boxes", { params });
}

export function getBoxHierarchy(params?: {
  shopId?: number;
  boxNumber?: string;
  rackNumber?: string;
  company?: string;
  model?: string;
  search?: string;
  includeZero?: boolean;
}) {
  return api.get<ApiEnvelope<BoxHierarchyData>>("/inventory/boxes/hierarchy", { params });
}

export function listStorageLocations(shopId?: number) {
  return api.get<ApiEnvelope<StorageBox[]>>("/inventory/storage-locations", {
    params: shopId ? { shopId } : undefined,
  });
}

export function createStorageBox(payload: {
  shopId?: number;
  boxNumber: string;
  label?: string;
  racks?: string[];
}) {
  return api.post<ApiEnvelope<StorageBox>>("/inventory/storage-boxes", payload);
}

export function createStorageRack(payload: {
  shopId?: number;
  boxNumber: string;
  rackNumber: string;
  label?: string;
}) {
  return api.post<ApiEnvelope<StorageRack>>("/inventory/storage-racks", payload);
}

export function listProductGroups(params?: { status?: string; search?: string }) {
  return api.get<ApiEnvelope<ProductGroup[]>>("/inventory/product-groups", { params });
}

export function createProductGroup(payload: { name: string; code?: string; description?: string }) {
  return api.post<ApiEnvelope<ProductGroup>>("/inventory/product-groups", payload);
}

export function updateProductGroup(id: number, payload: Partial<ProductGroup>) {
  return api.put<ApiEnvelope<ProductGroup>>(`/inventory/product-groups/${id}`, payload);
}

export function deleteProductGroup(id: number) {
  return api.delete<ApiEnvelope<any>>(`/inventory/product-groups/${id}`);
}

export function allocateBoxStock(payload: {
  shopId?: number;
  productId: number;
  allocations: Array<{ boxNumber: string; rackNumber?: string; quantity: number }>;
}) {
  return api.post<ApiEnvelope<ProductBoxStock[]>>("/inventory/boxes/allocate", payload);
}

export function transferBoxStock(payload: {
  shopId?: number;
  productId: number;
  fromBox: string;
  fromRack?: string;
  toBox: string;
  toRack?: string;
  quantity: number;
  notes?: string;
}) {
  return api.post<ApiEnvelope<any>>("/inventory/boxes/transfer", payload);
}

export function listBoxMovements(params?: { shopId?: number; productId?: number; boxNumber?: string; limit?: number }) {
  return api.get<ApiEnvelope<BoxMovement[]>>("/inventory/boxes/movements", { params });
}

