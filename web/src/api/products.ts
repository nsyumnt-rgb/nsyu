import { api } from "./client";
import type { ApiEnvelope, CustomerProduct, Product, ProductImage, ProductLocation, ProductVariant } from "../types";

export function listProducts(params?: { status?: string; limit?: number; offset?: number; shopId?: number }) {
  return api.get<ApiEnvelope<Product[]>>("/products", {
    params: { status: "all", ...params },
  });
}

export function getProduct(productId: number | string) {
  return api.get<ApiEnvelope<Product>>(`/products/${productId}`);
}

export interface CreateProductPayload {
  name: string;
  sku: string;
  barcode?: string;
  category_id?: number;
  subcategory_id?: number;
  brand?: string;
  description?: string;
  purchase_price?: number;
  selling_price?: number;
  live_price?: number | null;
  mrp?: number;
  discount?: number;
  tax_percent?: number;
  min_stock?: number;
  supplier_id?: number;
  video_url?: string;
  opening_stock?: { shopId: number; quantity: number };
}

export function createProduct(payload: CreateProductPayload) {
  return api.post<ApiEnvelope<Product>>("/products", payload);
}

export function updateProduct(productId: number, payload: Partial<Product>) {
  return api.put<ApiEnvelope<Product>>(`/products/${productId}`, payload);
}

export function deleteProduct(productId: number, permanent = false) {
  return api.delete<ApiEnvelope<{ action?: string }>>(`/products/${productId}`, {
    params: permanent ? { permanent: "true" } : undefined,
  });
}

/* ---------------- Images ---------------- */

export function uploadProductImages(productId: number, files: File[]) {
  const form = new FormData();
  files.forEach((f) => form.append("images", f));
  return api.post<ApiEnvelope<ProductImage[]>>(`/products/${productId}/images`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export function replaceProductImage(imageId: number, file: File) {
  const form = new FormData();
  form.append("image", file);
  return api.put<ApiEnvelope<ProductImage>>(`/products/images/${imageId}`, form, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export function deleteProductImage(imageId: number) {
  return api.delete<ApiEnvelope<null>>(`/products/images/${imageId}`);
}

export function reorderProductImages(productId: number, imageIds: number[]) {
  return api.put<ApiEnvelope<ProductImage[]>>(`/products/${productId}/images/reorder`, { imageIds });
}

/* ---------------- Location ---------------- */

export function setProductLocation(productId: number, payload: { shopId: number; rack?: string; shelf?: string; bin?: string }) {
  return api.post<ApiEnvelope<ProductLocation>>(`/products/${productId}/location`, payload);
}

export function getProductLocationHistory(productId: number, shopId?: number) {
  return api.get<ApiEnvelope<ProductLocation[]>>(`/products/${productId}/location/history`, {
    params: shopId ? { shopId } : undefined,
  });
}

/* ---------------- Public customer view (no auth) ---------------- */

export function listCustomerProducts(shopId: number) {
  return api.get<ApiEnvelope<CustomerProduct[]>>(`/products/public/shop/${shopId}`);
}

/* ---------------- Bulk Import ---------------- */

export type ImportPreviewStatus = "new" | "existing" | "price_change" | "duplicate" | "invalid" | "ambiguous";

export interface ImportPreviewItem {
  rowIndex: number;
  sno?: number | string;
  sku: string;
  name: string;
  category: string;
  brand?: string;
  barcode?: string;
  spec?: string;
  purchase_price: number;
  selling_price?: number;
  mrp?: number;
  tax_percent?: number;
  min_stock?: number;
  pkg?: number;
  status: ImportPreviewStatus;
  matchedProductId?: number;
  matchedProductName?: string;
  matchedSku?: string;
  matchTier?: "sku" | "barcode" | "name_brand_model";
  oldPurchasePrice?: number;
  newPurchasePrice?: number;
  oldSellingPrice?: number;
  newSellingPrice?: number;
  isDuplicateInFile?: boolean;
  duplicateOfRow?: number;
  validationError?: string;
  ambiguityReason?: string;
}

export interface ImportPreviewSummary {
  total: number;
  newCount: number;
  existingCount: number;
  priceChangeCount: number;
  duplicateCount: number;
  invalidCount: number;
  ambiguousCount: number;
}

export interface ImportPreviewResult {
  format: "erd" | "standard";
  summary: ImportPreviewSummary;
  categories: string[];
  items: ImportPreviewItem[];
}

export interface ImportProductsResult {
  total: number;
  created: number;
  updated: number;
  priceChanges: number;
  categories: number;
  categoryNames?: string[];
}

export function previewImportProductsApi(payload: {
  file?: File;
  csvText?: string;
  shopId?: number;
  defaultBrand?: string;
  defaultMarginPercent?: number;
}) {
  if (payload.file) {
    const formData = new FormData();
    formData.append("file", payload.file);
    if (payload.shopId) formData.append("shopId", String(payload.shopId));
    if (payload.defaultBrand) formData.append("defaultBrand", payload.defaultBrand);
    if (payload.defaultMarginPercent) formData.append("defaultMarginPercent", String(payload.defaultMarginPercent));
    return api.post<ApiEnvelope<ImportPreviewResult>>("/products/import/preview", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  }
  return api.post<ApiEnvelope<ImportPreviewResult>>("/products/import/preview", payload);
}

export function importProductsApi(payload: {
  items?: ImportPreviewItem[];
  file?: File;
  csvText?: string;
  shopId?: number;
  updateExisting?: boolean;
  updatePurchasePrice?: boolean;
  updateSellingPrice?: boolean;
  defaultMarginPercent?: number;
  defaultBrand?: string;
}) {
  if (payload.file && !payload.items) {
    const formData = new FormData();
    formData.append("file", payload.file);
    if (payload.shopId) formData.append("shopId", String(payload.shopId));
    if (payload.updateExisting !== undefined) formData.append("updateExisting", String(payload.updateExisting));
    if (payload.updatePurchasePrice !== undefined) formData.append("updatePurchasePrice", String(payload.updatePurchasePrice));
    if (payload.updateSellingPrice !== undefined) formData.append("updateSellingPrice", String(payload.updateSellingPrice));
    if (payload.defaultMarginPercent) formData.append("defaultMarginPercent", String(payload.defaultMarginPercent));
    if (payload.defaultBrand) formData.append("defaultBrand", payload.defaultBrand);
    return api.post<ApiEnvelope<ImportProductsResult>>("/products/import", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  }

  return api.post<ApiEnvelope<ImportProductsResult>>("/products/import", payload);
}

export function setPrimaryProductImage(imageId: number) {
  return api.put<ApiEnvelope<ProductImage>>(`/products/images/${imageId}/primary`);
}

/* ---------------- Variants ---------------- */

export interface CreateVariantPayload {
  sku?: string;
  barcode?: string;
  title: string;
  option1_name?: string;
  option1_value?: string;
  option2_name?: string;
  option2_value?: string;
  option3_name?: string;
  option3_value?: string;
  selling_price?: number;
  mrp?: number;
  current_stock?: number;
  image_url?: string;
  status?: "active" | "inactive";
}

export function listProductVariants(productId: number) {
  return api.get<ApiEnvelope<ProductVariant[]>>(`/products/${productId}/variants`);
}

export function createProductVariant(productId: number, payload: CreateVariantPayload) {
  return api.post<ApiEnvelope<ProductVariant>>(`/products/${productId}/variants`, payload);
}

export function updateProductVariant(productId: number, variantId: number, payload: Partial<CreateVariantPayload>) {
  return api.put<ApiEnvelope<ProductVariant>>(`/products/${productId}/variants/${variantId}`, payload);
}

export function deleteProductVariant(productId: number, variantId: number) {
  return api.delete<ApiEnvelope<null>>(`/products/${productId}/variants/${variantId}`);
}

/* ---------------- Bulk Price & Stock Updates (Features 147, 148) ---------------- */
export interface BulkProductUpdateItem {
  productId: number;
  sellingPrice?: number;
  livePrice?: number | null;
  mrp?: number;
  discount?: number;
  currentStock?: number;
  minStock?: number;
  status?: "active" | "inactive";
  visibility?: "both" | "marketplace" | "pos" | "hidden";
}

export function bulkUpdateProductsApi(updates: BulkProductUpdateItem[]) {
  return api.post<ApiEnvelope<{ updatedCount: number }>>("/products/bulk-update", { updates });
}
