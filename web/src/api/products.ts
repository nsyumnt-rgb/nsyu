import { api } from "./client";
import type { ApiEnvelope, CustomerProduct, Product, ProductImage, ProductLocation, ProductVariant } from "../types";

export function listProducts(params?: {
  status?: string;
  limit?: number;
  offset?: number;
  shopId?: number;
  categoryId?: number;
  brand?: string;
  mobileModelId?: number;
}) {
  return api.get<ApiEnvelope<Product[]>>("/products", {
    params: { status: "all", ...params },
  });
}

export function getProduct(productId: number | string) {
  return api.get<ApiEnvelope<Product>>(`/products/${productId}`);
}

export interface CreateProductPayload {
  name: string;
  product_code?: string;
  sku: string;
  barcode?: string;
  category_id?: number | null;
  subcategory_id?: number | null;
  brand?: string;
  unit?: string;
  description?: string;
  purchase_price?: number;
  selling_price?: number;
  live_price?: number | null;
  mrp?: number;
  discount?: number;
  tax_percent?: number;
  min_stock?: number;
  max_stock?: number | null;
  supplier_id?: number | null;
  status?: "active" | "inactive";
  visibility?: "both" | "marketplace" | "pos" | "hidden";
  video_url?: string;
  category_attributes?: Record<string, any> | null;
  compatible_model_ids?: number[];
  box_number?: string;
  rack_number?: string;
  opening_stock?: number | { shopId: number; quantity: number };
}

export function createProduct(payload: CreateProductPayload) {
  return api.post<ApiEnvelope<Product>>("/products", payload);
}

export function updateProduct(productId: number, payload: Partial<Product> & { compatible_model_ids?: number[] }) {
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

/* ---------------- Unified Mobile Import & Validation ---------------- */

export type UnifiedImportMode = "create_only" | "create_and_update" | "update_only";

export interface SystemImportFieldMeta {
  key: string;
  label: string;
  required: boolean;
  group: "core" | "pricing" | "stock" | "attribute" | "location";
  aliases: string[];
}

export interface InspectImportResult {
  filename: string;
  fileFormat: string;
  sheetName: string;
  headers: string[];
  autoMapping: Record<string, string>;
  sampleRows: Array<{ rowNumber: number; values: Record<string, any> }>;
  totalRawRows: number;
  systemFields: SystemImportFieldMeta[];
}

export interface ValidatedImportRow {
  rowNumber: number;
  status: "valid" | "invalid" | "duplicate" | "existing";
  badgeColor: "green" | "red" | "yellow";
  readyToImport: boolean;
  errors: string[];
  warnings: string[];
  rawValues: Record<string, any>;
  normalized: {
    name: string;
    sku: string;
    product_code?: string | null;
    category_id: number | null;
    category_name: string;
    subcategory_id?: number | null;
    subcategory_name?: string | null;
    brand?: string;
    barcode?: string;
    unit: string;
    purchase_price: number;
    selling_price: number;
    live_price?: number | null;
    mrp: number;
    margin_percent: number;
    tax_percent: number;
    opening_stock: number;
    stock_value: number;
    min_stock: number;
    max_stock?: number | null;
    supplier_id?: number | null;
    supplier_name?: string | null;
    box_number?: string | null;
    rack_number?: string | null;
    status: "active" | "inactive";
    description?: string;
    compatible_model_ids: number[];
    compatible_model_names: string[];
    category_attributes: Record<string, any>;
  };
  existingMatch?: {
    productId: number;
    sku: string;
    name: string;
    oldPurchasePrice: number;
    oldSellingPrice: number;
    oldStock: number;
  };
}

export interface UnifiedImportPreviewResult {
  filename: string;
  fileFormat: string;
  importMode: UnifiedImportMode;
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    duplicateRows: number;
    newProducts: number;
    existingProducts: number;
    readyToImport: number;
  };
  rows: ValidatedImportRow[];
}

export function downloadImportTemplateApi(format: "xlsx" | "csv") {
  return api.get(`/products/import/template`, {
    params: { format },
    responseType: "blob",
  });
}

export function inspectImportFileApi(payload: { file?: File; csvText?: string }) {
  if (payload.file) {
    const fd = new FormData();
    fd.append("file", payload.file);
    return api.post<ApiEnvelope<InspectImportResult>>("/products/import/inspect", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  }
  return api.post<ApiEnvelope<InspectImportResult>>("/products/import/inspect", { csvText: payload.csvText });
}

export function validateImportPreviewApi(payload: {
  file?: File;
  csvText?: string;
  columnMapping?: Record<string, string | string[]>;
  targetCategoryId?: number | null;
  targetCategoryName?: string | null;
  importMode?: UnifiedImportMode;
  shopId?: number;
}) {
  if (payload.file) {
    const fd = new FormData();
    fd.append("file", payload.file);
    if (payload.columnMapping) fd.append("columnMapping", JSON.stringify(payload.columnMapping));
    if (payload.targetCategoryId) fd.append("targetCategoryId", String(payload.targetCategoryId));
    if (payload.targetCategoryName) fd.append("targetCategoryName", payload.targetCategoryName);
    if (payload.importMode) fd.append("importMode", payload.importMode);
    if (payload.shopId) fd.append("shopId", String(payload.shopId));
    return api.post<ApiEnvelope<UnifiedImportPreviewResult>>("/products/import/validate", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  }
  return api.post<ApiEnvelope<UnifiedImportPreviewResult>>("/products/import/validate", payload);
}

export function commitProductImportApi(payload: {
  filename: string;
  fileFormat: string;
  importMode: UnifiedImportMode;
  targetCategoryName?: string | null;
  shopId?: number;
  confirmOverwrite: boolean;
  clientRequestId?: string;
  preview: UnifiedImportPreviewResult;
}) {
  return api.post<ApiEnvelope<{
    idempotent: boolean;
    historyId: number;
    inserted: number;
    updated: number;
    failed: number;
    duplicate: number;
    openingStockEntries: number;
    totalRows: number;
  }>>("/products/import/commit", payload, {
    headers: payload.clientRequestId ? { "X-Idempotency-Key": payload.clientRequestId } : undefined,
  });
}

export function downloadPreviewErrorReportApi(rows: ValidatedImportRow[], format: "xlsx" | "csv" = "xlsx") {
  return api.post(`/products/import/error-report`, { rows, format }, { responseType: "blob" });
}

export function listImportHistoryApi(limit = 50) {
  return api.get<ApiEnvelope<any[]>>("/products/import/history", { params: { limit } });
}

export function downloadHistoryErrorReportApi(historyId: number, format: "xlsx" | "csv" = "xlsx") {
  return api.get(`/products/import/history/${historyId}/error-report`, {
    params: { format },
    responseType: "blob",
  });
}

export function downloadHistorySummaryApi(historyId: number) {
  return api.get(`/products/import/history/${historyId}/summary`, { responseType: "blob" });
}
