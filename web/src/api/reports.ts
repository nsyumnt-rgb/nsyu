import { api } from "./client";
import type { ApiEnvelope } from "../types";

export interface ReportParams {
  from?: string;
  to?: string;
  shopId?: number;
  allShops?: boolean;
}

export function getSalesReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/sales", { params });
}



export function getPurchaseReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/purchase", { params });
}

export function getOrderReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/orders", { params });
}

export function getFinancialReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/financials", { params });
}

export function getWholesaleReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/wholesale", { params });
}

export function getAuditReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/audit", { params });
}

export function getInventoryReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/inventory", { params });
}

export function getProfitReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/profit", { params });
}

export function getCustomerOutstandingReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/customer-outstanding", { params });
}

export function getSupplierOutstandingReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/supplier-outstanding", { params });
}

export function getEmiReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/emi", { params });
}

export function getPaymentsReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/payments", { params });
}

export function getShopPerformanceReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/shop-performance", { params });
}

export function getPayrollReport(params?: ReportParams) {
  return api.get<ApiEnvelope<any>>("/reports/payroll", { params });
}

export interface DemandForecastItem {
  productId: number;
  productName: string;
  sku: string;
  categoryName: string;
  currentStock: number;
  minStock: number;
  soldLast30Days: number;
  dailyVelocity: number;
  estimatedDaysUntilStockout: number;
  urgency: "out_of_stock" | "critical" | "warning" | "healthy" | "dead_stock";
  recommendedReorderQty: number;
}

export interface SalesHeatmapData {
  days: string[];
  hours: number[];
  matrix: number[][];
  maxSalesPerHour: number;
  peakDay: string;
  peakHour: number;
  totalSalesCount: number;
}

export function getDemandForecastApi(params?: { shopId?: number }) {
  return api.get<ApiEnvelope<DemandForecastItem[]>>("/reports/demand-forecast", { params });
}

export function getSalesHeatmapApi(params?: { shopId?: number }) {
  return api.get<ApiEnvelope<SalesHeatmapData>>("/reports/sales-heatmap", { params });
}

export function getMobileInventoryReport(params?: ReportParams & {
  categoryId?: number;
  brand?: string;
  productId?: number;
  sku?: string;
  mobileModelId?: number;
  supplierId?: number;
  stockStatus?: string;
}) {
  return api.get<ApiEnvelope<any>>("/reports/mobile-inventory", { params });
}
