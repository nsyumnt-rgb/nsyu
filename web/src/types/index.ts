// The 14 standardized system modules
export const CORE_MODULES = [
  "all_shops",
  "shop_settings",
  "user_management",
  "role_permissions",
  "products",
  "stock_management",
  "billing",
  "sales_purchases",
  "customers",
  "orders",
  "accounts_expenses",
  "reports",
  "subscriptions",
  "system_settings",
] as const;
export type CoreModuleName = (typeof CORE_MODULES)[number];

// These mirror src/config/permissions.ts on the backend exactly.
export const MODULES = [
  ...CORE_MODULES,
  "dashboard",
  "shops",
  "inventory",
  "purchase",
  "sales",
  "suppliers",
  "payments",
  "ledger",
  "emi",
  "employees",
  "attendance",
  "payroll",
  "settings",
] as const;
export type ModuleName = (typeof MODULES)[number];

export interface ModuleItem {
  id: number;
  code: string;
  name: string;
  description?: string;
  icon?: string;
  sort_order: number;
  is_active: boolean;
}

export const ACTIONS = ["view", "create", "edit", "delete"] as const;
export type ActionName = (typeof ACTIONS)[number];

export const SENSITIVE_FIELDS = [
  "purchase_price",
  "selling_price",
  "profit",
  "supplier",
  "customer_outstanding",
  "emi",
  "salary",
] as const;
export type SensitiveField = (typeof SENSITIVE_FIELDS)[number];

export interface ModulePermission {
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

export type PermissionGrid = Partial<Record<ModuleName, ModulePermission>>;
export type FieldGrid = Partial<Record<SensitiveField, boolean>>;

export interface Owner {
  id: number;
  name: string;
  email: string;
  phone?: string;
  status: "active" | "inactive" | "suspended";
  is_super_admin?: boolean;
  role?: string;
}

export interface Employee {
  id: number;
  owner_id: number;
  name: string;
  email: string;
  phone?: string;
  status: "active" | "inactive";
  shopAssignments?: EmployeeShopAssignment[];
}

export interface EmployeeShopAssignment {
  id: number;
  employee_id: number;
  shop_id: number;
  role_id: number;
  shop?: Shop;
  role?: Role;
}

export interface ShopSettings {
  currency?: string;
  timezone?: string;
  defaultMargin?: number;
  pricesIncludeTax?: boolean;
  defaultGstRate?: number;
  invoicePrefix?: string;
  nextInvoiceNumber?: number;
  invoiceTerms?: string;
  allowNegativeStock?: boolean;
  enableCash?: boolean;
  enableUpi?: boolean;
  enableBank?: boolean;
  enableCredit?: boolean;
  allowStaffDiscount?: boolean;
  maxStaffDiscountPercent?: number;
  [key: string]: any;
}

export interface Shop {
  id: number;
  owner_id: number;
  name: string;
  code: string;
  address?: string;
  phone?: string;
  email?: string;
  logo?: string;
  status: "active" | "inactive";
  roleId?: number;
  roleName?: string;
  settings?: ShopSettings;
}

export interface Role {
  id: number;
  owner_id?: number | null;
  code?: string | null;
  name: string;
  description?: string | null;
  is_system: boolean;
  permissions?: Array<{ module: string; module_id?: number; scope?: string } & ModulePermission>;
  fieldPermissions?: Array<{ field: SensitiveField; allowed: boolean }>;
}

export interface ProductImage {
  id: number;
  product_id: number;
  url: string;
  is_primary: boolean;
  sort_order: number;
}

export interface Category {
  id: number;
  owner_id: number;
  name: string;
  status: "active" | "inactive";
  image_url?: string | null;
  icon?: string | null;
  alias?: string | null;
  product_count?: number;
  supports_compatibility?: boolean;
  attributes_schema?: CategoryAttributeField[];
  subcategories?: Subcategory[];
}

export interface CategoryAttributeField {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "boolean";
  required?: boolean;
  options?: string[];
  placeholder?: string;
}

export interface ProductGroup {
  id: number;
  owner_id: number;
  name: string;
  code?: string | null;
  description?: string | null;
  status: "active" | "inactive";
  model_count?: number;
  product_count?: number;
  modelGroups?: MobileModel[];
}

export interface StorageRack {
  id: number;
  owner_id: number;
  shop_id: number;
  box_id: number;
  rack_number: string;
  label?: string | null;
  status: "active" | "inactive";
}

export interface StorageBox {
  id: number;
  owner_id: number;
  shop_id: number;
  box_number: string;
  label?: string | null;
  status: "active" | "inactive";
  racks?: StorageRack[];
}

export interface BoxHierarchyData {
  boxes: Array<{
    box_number: string;
    label?: string | null;
    total_units: number;
    racks: Array<{
      rack_number: string;
      total_units: number;
      companies: Array<{
        company_name: string;
        total_units: number;
        models: Array<{
          model_name: string;
          total_units: number;
          items: Array<{
            box_stock_id: number;
            product_id: number;
            product_name: string;
            sku: string;
            category: string;
            unit: string;
            box_quantity: number;
            total_sku_stock: number;
            selling_price: number;
            purchase_price: number;
          }>;
        }>;
      }>;
    }>;
  }>;
  flatRows: Array<{
    box_number: string;
    rack_number: string;
    company: string;
    model_group: string;
    product_id: number;
    product_name: string;
    sku: string;
    category: string;
    unit: string;
    box_quantity: number;
    total_sku_stock: number;
  }>;
  stats: {
    totalBoxes: number;
    totalRacks: number;
    totalCompanies: number;
    totalModels: number;
    totalProducts: number;
    totalUnits: number;
  };
}

export interface MobileModel {
  id: number;
  owner_id: number;
  product_group_id?: number | null;
  brand: string;
  name: string;
  model_code?: string | null;
  status: "active" | "inactive";
  compatible_product_count?: number;
  productGroup?: ProductGroup;
  created_at?: string;
  updated_at?: string;
}

export interface ProductBoxStock {
  id: number;
  owner_id: number;
  shop_id: number;
  product_id: number;
  box_number: string;
  rack_number: string;
  quantity: number;
  product?: Product;
  shop?: Shop;
}

export interface BoxMovement {
  id: number;
  owner_id: number;
  shop_id: number;
  product_id: number;
  box_number: string;
  rack_number: string;
  type: string;
  signed_quantity: number;
  balance_after: number;
  notes?: string | null;
  product?: { id: number; name: string; sku: string };
  shop?: { id: number; name: string; code: string };
  created_at: string;
}

export interface ProductImportHistory {
  id: number;
  owner_id: number;
  shop_id: number;
  actor_type: string;
  actor_id: number;
  actor_name?: string | null;
  filename: string;
  file_format: string;
  import_mode: string;
  target_category?: string | null;
  total_rows: number;
  valid_rows: number;
  inserted_count: number;
  updated_count: number;
  failed_count: number;
  duplicate_count: number;
  status: string;
  error_report?: any[];
  summary_data?: Record<string, any>;
  created_at: string;
}

export interface Subcategory {
  id: number;
  owner_id: number;
  category_id: number;
  name: string;
  status: "active" | "inactive";
}

export interface Supplier {
  id: number;
  owner_id: number;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  gstin?: string;
  status: "active" | "inactive";
  /** Payable to this supplier (positive = we owe them, negative = advance paid). */
  current_balance?: number | string;
  opening_balance?: number | string;
  reference_code?: string | null;
}

export interface ProductStockEntry {
  id: number;
  product_id: number;
  shop_id: number;
  current_stock: number;
  min_stock?: number | null;
  shop?: Shop;
  updated_at?: string;
}

// CHANGED: Product is now an owner-level catalog entry (no shop_id) —
// stock and location are tracked per shop separately. See api's
// models/Product.ts for the reasoning (stock transfers between shops
// require one catalog record, not a duplicated per-shop row).
export type ProductVisibility = "both" | "marketplace" | "pos" | "hidden";

export interface ProductVariant {
  id: number;
  product_id: number;
  sku: string;
  barcode?: string | null;
  title: string;
  option1_name?: string | null;
  option1_value?: string | null;
  option2_name?: string | null;
  option2_value?: string | null;
  option3_name?: string | null;
  option3_value?: string | null;
  selling_price: number;
  mrp: number;
  current_stock: number;
  image_url?: string | null;
  status: "active" | "inactive";
  createdAt?: string;
  updatedAt?: string;
}

export interface Product {
  id: number;
  owner_id: number;
  name: string;
  product_code?: string | null;
  sku: string;
  barcode?: string;
  category_id?: number | null;
  subcategory_id?: number | null;
  category?: Category;
  subcategory?: Subcategory;
  product_group_id?: number | null;
  brand?: string;
  unit?: string;
  description?: string;
  purchase_price?: number; // omitted from response entirely if role can't view it
  selling_price: number;
  live_price?: number | null;
  mrp: number;
  discount: number;
  tax_percent: number;
  opening_stock?: number;
  min_stock: number;
  max_stock?: number | null;
  supplier_id?: number | null;
  supplier?: Supplier; // omitted entirely if role can't view it
  profit?: number; // present only if role can view it
  margin_percent?: number;
  stock_value?: number;
  current_stock?: number;
  status: "active" | "inactive";
  /** Where the product is offered: BOTH / MKT / POS / HIDE. Missing on older APIs = "both". */
  visibility?: ProductVisibility;
  video_url?: string | null;
  category_attributes?: Record<string, any> | null;
  compatibleModels?: MobileModel[];
  boxStocks?: ProductBoxStock[];
  images?: ProductImage[];
  variants?: ProductVariant[];
  stocks?: ProductStockEntry[]; // filtered to the active shop when browsing normally
  created_at?: string;
  updated_at?: string;
}

// Redacted shape returned by the public customer-facing endpoint —
// deliberately excludes purchase_price, profit, supplier, tax, min_stock.
export interface CustomerProduct {
  id: number;
  name: string;
  category: { id: number; name: string } | null;
  brand?: string;
  description?: string;
  images: ProductImage[];
  selling_price: number;
  live_price?: number | null;
  is_live_price?: boolean;
  isLivePrice?: boolean;
  mrp: number;
  discount: number;
  availability: boolean;
}

export const MOVEMENT_TYPES = [
  "opening",
  "purchase",
  "sale",
  "customer_return",
  "damage",
  "adjustment",
  "transfer_in",
  "transfer_out",
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export interface InventoryTransaction {
  id: number;
  owner_id: number;
  shop_id: number;
  product_id: number;
  product?: { id: number; name: string; sku: string };
  type: MovementType;
  signed_quantity: number;
  balance_after: number;
  reference_type?: string | null;
  reference_id?: number | null;
  notes?: string | null;
  actor_type: "owner" | "employee";
  actor_id: number;
  created_at: string;
}

export interface StockTransferItem {
  productId: number;
  productName: string;
  sku?: string;
  quantity: number;
}

export interface StockTransfer {
  id: number;
  owner_id: number;
  product_id?: number | null;
  from_shop_id: number;
  to_shop_id: number;
  quantity?: number | null;
  notes?: string | null;
  transfer_no?: string | null;
  status: "pending" | "in_transit" | "completed" | "cancelled";
  items?: StockTransferItem[] | null;
  received_at?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  fromShop?: Pick<Shop, "id" | "name" | "code">;
  toShop?: Pick<Shop, "id" | "name" | "code">;
  product?: { id: number; name: string; sku?: string };
  created_at: string;
}

export interface ProductLocation {
  id: number;
  product_id: number;
  shop_id: number;
  shop?: Shop;
  rack?: string;
  shelf?: string;
  bin?: string;
  is_current: boolean;
  set_by_type: "owner" | "employee";
  set_by_id: number;
  created_at: string;
}

export type AccountType = "owner" | "employee" | "super_admin";

export interface MeResponse {
  accountType: AccountType;
  isSuperAdmin?: boolean;
  owner?: Owner;
  employee?: Employee;
  shopId: number | null;
  roleId: number | null;
  roleName: string | null;
  assignedShopIds?: number[];
  permissions: PermissionGrid;
  fieldPermissions: FieldGrid;
  /** Owner whose shop is still waiting for super admin approval. */
  sellerApproval?: SellerApproval | null;
}

export interface SellerApproval {
  status: "pending";
  shop: { id: number; name: string; code: string };
  submittedAt: string | null;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data?: T;
}

export interface Customer {
  id: number;
  owner_id: number;
  name: string;
  shop_name?: string | null;
  phone: string;
  email?: string;
  address?: string;
  opening_balance?: number;
  current_balance: number;
  supabase_uid?: string | null;
  status: "active" | "inactive";
  created_at?: string;
}

export interface SaleItem {
  id: number;
  sale_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  quantity: number;
  returned_quantity: number;
  unit_price: number;
  rate?: number;
  discount_amount: number;
  tax_amount: number;
  tax_percent: number;
  total_amount: number;
  product?: Product;
}

export interface Sale {
  id: number;
  owner_id: number;
  shop_id: number;
  customer_id: number;
  invoice_number: string;
  invoice_date: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  payment_method?: string;
  is_emi?: boolean;
  status: "paid" | "partially_paid" | "unpaid" | "cancelled" | "returned" | "partially_returned";
  payment_status?: "PAID" | "PARTIAL" | "UNPAID" | "CANCELLED";
  order_id?: number | null;
  client_request_id?: string | null;
  notes?: string;
  customer?: Customer;
  shop?: Shop;
  items?: SaleItem[];
  payments?: any[];
  emiPlan?: any;
  returns?: any[];
  created_at?: string;
}

export interface PurchaseItem {
  id: number;
  purchase_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  quantity: number;
  returned_quantity: number;
  rate: number;
  discount_amount?: number;
  tax_amount: number;
  tax_percent: number;
  total_amount: number;
  product?: Product;
}

export interface Purchase {
  id: number;
  owner_id: number;
  shop_id: number;
  supplier_id: number;
  purchase_number: string;
  purchase_date: string;
  subtotal?: number;
  discount_amount?: number;
  tax_amount?: number;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  payment_method?: string;
  status: "received" | "partially_paid" | "paid" | "cancelled" | "returned" | "partially_returned" | "unpaid";
  notes?: string;
  supplier?: Supplier;
  shop?: Shop;
  items?: PurchaseItem[];
  payments?: any[];
  returns?: any[];
  created_at?: string;
}

export interface CustomerLedgerEntry {
  id: number;
  owner_id: number;
  shop_id: number;
  customer_id: number;
  sale_id?: number | null;
  entry_type: "debit" | "credit" | "reversal";
  amount: number;
  running_balance?: number;
  reference_type: string;
  reference_id: number;
  reference_code?: string | null;
  payment_method?: string | null;
  notes?: string | null;
  description?: string;
  entry_date: string;
  status: "active" | "reversed";
  shop?: Shop;
}

export interface EMIInstallment {
  id: number;
  emi_plan_id: number;
  installment_number: number;
  due_date: string;
  expected_amount: number;
  paid_amount: number;
  remaining_amount: number;
  late_fee: number;
  status: "Upcoming" | "Due" | "Overdue" | "Partially Paid" | "Paid" | "Cancelled";
  payment_date?: string;
  payment_method?: string;
}

export interface EMIPlan {
  id: number;
  owner_id: number;
  shop_id: number;
  customer_id: number;
  sale_id: number;
  principal_amount: number;
  down_payment: number;
  financed_amount: number;
  interest_rate_percent: number;
  tenure_months: number;
  total_payable: number;
  monthly_installment: number;
  outstanding_amount: number;
  status: "active" | "completed" | "defaulted" | "cancelled";
  customer?: Customer;
  sale?: Sale;
  shop?: Shop;
  installments?: EMIInstallment[];
}

export interface AttendanceRecord {
  id: number;
  owner_id: number;
  shop_id: number;
  employee_id: number;
  date: string;
  check_in?: string;
  check_out?: string;
  working_hours?: number;
  overtime_hours?: number;
  status: "Present" | "Absent" | "Half Day" | "Leave" | "Holiday" | "Week Off";
  remarks?: string;
  employee?: Employee;
  shop?: Shop;
}

export interface PayrollRecord {
  id: number;
  owner_id: number;
  shop_id: number;
  employee_id: number;
  period_start: string;
  period_end: string;
  basic_component: number;
  allowances_component: number;
  overtime_amount: number;
  incentive_amount: number;
  gross_salary: number;
  deductions: number;
  advance_deduction: number;
  net_salary: number;
  paid_amount: number;
  due_amount: number;
  status: "draft" | "finalized" | "partially_paid" | "paid" | "cancelled";
  employee?: Employee;
  shop?: Shop;
  created_at?: string;
}
