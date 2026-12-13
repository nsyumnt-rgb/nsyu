import { useProductAutoRefresh } from "../hooks/useProductAutoRefresh";
import LastRefreshed from "../components/LastRefreshed";
import { byRecentChange } from "../utils/productRecency";
import { useCallback, useEffect, useMemo, useState, memo, startTransition } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import {
  getInventoryHistory,
  recordMovement,
  type DirectMovementType,
} from "../api/inventory";
import {
  listProducts,
  updateProduct,
  deleteProduct,
} from "../api/products";
import { listCategories } from "../api/categories";
import { apiErrorMessage, resolveAssetUrl } from "../api/client";
import { useAuthStore } from "../store/authStore";
import { usePosStore } from "../store/posStore";
import { getCategoryAlias } from "../utils/categoryAlias";
import type { Category, InventoryTransaction, Product, ProductVisibility } from "../types";
import VisibilityBadge from "../components/VisibilityBadge";
import ProductItemIcon from "../components/ProductItemIcon";
import { VISIBILITY_META, effectiveVisibility, isPosVisible, visibilityPatch } from "../utils/productVisibility";
import ProductPhotos from "../components/ProductPhotos";
import { sortProductImages } from "../utils/productImages";
import ProductImportWizardModal from "../components/ProductImportWizardModal";
import ProductFormModal from "../components/ProductFormModal";
import PurchasesPanel from "../components/PurchasesPanel";

// Helper for formatting INR currency
function formatINR(amount?: number | null): string {
  if (amount === undefined || amount === null) return "₹0.00";
  return (
    "₹" +
    Number(amount).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function splitCommaTags(raw: string): string[] {
  return String(raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
function normalizeCommaText(raw: string, uppercase = false): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of splitCommaTags(raw)) {
    const clean = uppercase ? part.toUpperCase() : part;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out.join(", ");
}
function getProductBox(p: Product): string {
  return String(p.category_attributes?.box || p.category_attributes?.box_number || "").trim();
}
function getProductRack(p: Product): string {
  return String(p.category_attributes?.rack || p.category_attributes?.rack_number || "").trim();
}
function getProductCompany(p: Product): string {
  return String(p.category_attributes?.company || p.brand || p.category_attributes?.brand || "").trim();
}
function getProductModel(p: Product): string {
  return String(p.category_attributes?.model || "").trim();
}

type ExportColumnKey =
  | "name"
  | "category"
  | "subcategory"
  | "sku"
  | "box"
  | "rack"
  | "company"
  | "model"
  | "show"
  | "stock"
  | "purchase_price"
  | "margin_amount"
  | "selling_price"
  | "live_price"
  | "margin_percent"
  | "stock_value"
  | "barcode";

const EXPORT_COLUMNS: Array<{
  key: ExportColumnKey;
  label: string;
  wch: number;
  group: "Core" | "Pricing & Stock" | "Calculated";
}> = [
  { key: "name", label: "Product Name", wch: 28, group: "Core" },
  { key: "category", label: "Category", wch: 18, group: "Core" },
  { key: "subcategory", label: "Subcategory", wch: 18, group: "Core" },
  { key: "sku", label: "SKU", wch: 16, group: "Core" },
  { key: "box", label: "Box", wch: 12, group: "Core" },
  { key: "rack", label: "Rack", wch: 12, group: "Core" },
  { key: "company", label: "Company", wch: 18, group: "Core" },
  { key: "model", label: "Model", wch: 20, group: "Core" },
  { key: "show", label: "Show", wch: 10, group: "Core" },
  { key: "stock", label: "Stock", wch: 10, group: "Pricing & Stock" },
  { key: "purchase_price", label: "Purchase Price", wch: 14, group: "Pricing & Stock" },
  { key: "margin_amount", label: "MRG", wch: 12, group: "Calculated" },
  { key: "selling_price", label: "Selling Price", wch: 14, group: "Pricing & Stock" },
  { key: "live_price", label: "Live Price", wch: 12, group: "Pricing & Stock" },
  { key: "margin_percent", label: "Margin (%)", wch: 12, group: "Calculated" },
  { key: "stock_value", label: "Stock Value", wch: 14, group: "Calculated" },
  { key: "barcode", label: "Barcode", wch: 16, group: "Core" },
];

const CORE_13_EXPORT_KEYS: ExportColumnKey[] = [
  "name",
  "category",
  "subcategory",
  "sku",
  "box",
  "rack",
  "company",
  "model",
  "show",
  "stock",
  "purchase_price",
  "selling_price",
  "live_price",
];

function colIndexToExcelLetter(idxZeroBased: number): string {
  let n = idxZeroBased + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

interface InlineEditDraft {
  id: number;
  categoryId: number | null;
  subcategoryId: number | null;
  box: string;
  rack: string;
  company: string;
  model: string;
  purchasePrice: string;
  marginAmount: string;
  sellingPrice: string;
  livePrice: string;
  marginPercent: string;
  stockQuantity: string;
  minStock: string;
}

interface DirectStockInputProps {
  productId: number;
  initialStock: number;
  minStock: number;
  isSaving: boolean;
  onSave: (product: Product, newStock: number) => Promise<void>;
  product: Product;
}

// Dedicated isolated component to avoid re-rendering entire table on stock input keystrokes (prevents INP delays)
const DirectStockInput = memo(function DirectStockInput({
  initialStock,
  minStock,
  isSaving,
  onSave,
  product,
}: DirectStockInputProps) {
  const [val, setVal] = useState<string>(String(initialStock));
  const [isFocused, setIsFocused] = useState(false);

  // Sync if initialStock changes from server/props while not focused
  useEffect(() => {
    if (!isFocused) {
      setVal(String(initialStock));
    }
  }, [initialStock, isFocused]);

  const numVal = Number(val);
  const isValidNum = !isNaN(numVal) && val.trim() !== "";
  const isDirty = isValidNum && Math.max(0, Math.trunc(numVal)) !== initialStock;

  const displayStock = isValidNum ? Math.max(0, Math.trunc(numVal)) : initialStock;
  const isOut = displayStock <= 0;
  const isLow = displayStock > 0 && displayStock <= minStock;

  const handleCommit = () => {
    if (isSaving) return;
    if (!isValidNum) {
      setVal(String(initialStock));
      return;
    }
    const n = Math.max(0, Math.trunc(numVal));
    if (n !== initialStock) {
      onSave(product, n);
    } else {
      setVal(String(initialStock));
    }
  };

  return (
    <div className="flex items-center justify-center gap-1.5">
      <input
        type="number"
        min="0"
        step="1"
        disabled={isSaving}
        value={val}
        onFocus={() => setIsFocused(true)}
        onChange={(e) => {
          // Local isolated state: instantaneous input reaction, 0ms INP block!
          setVal(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            setVal(String(initialStock));
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          setIsFocused(false);
          handleCommit();
        }}
        className={`w-12 px-1 py-0.5 text-center font-black text-[11px] rounded-lg border transition outline-none shadow-2xs ${
          isOut
            ? "bg-rose-50/70 border-rose-300 text-rose-800 focus:bg-white focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
            : isLow
            ? "bg-amber-50/70 border-amber-300 text-amber-800 focus:bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
            : "bg-slate-50/70 border-slate-300 text-slate-900 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200"
        }`}
        title="Directly edit stock and press Enter or click outside to save"
      />
      {isDirty && !isSaving && (
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            handleCommit();
          }}
          className="w-6 h-6 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white flex items-center justify-center transition shadow-2xs text-[11px] cursor-pointer"
          title="Save Stock"
        >
          ✓
        </button>
      )}
      {isSaving && (
        <div className="w-3.5 h-3.5 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
      )}
    </div>
  );
});

export interface InventoryProps {
  showViewOption?: boolean;
  embedded?: boolean;
}

export default function Inventory({
  showViewOption = true,
  embedded = false,
}: InventoryProps = {}) {
  const shopId = useAuthStore((s) => s.shopId);
  const activeShop = useAuthStore((s) => s.activeShop);
  const addItemToPos = usePosStore((s) => s.addItem);
  // How many of a product are already in the POS cart (shows "✓ Added (n)").
  const posItems = usePosStore((s) => s.items);
  const qtyInPos = (id: any) => posItems.find((i) => Number(i.product?.id) === Number(id))?.quantity || 0;

  const [products, setProducts] = useState<Product[]>([]);
  const effectiveShopId = shopId || activeShop?.id || (products[0]?.stocks?.[0]?.shop_id ?? undefined);
  const [categories, setCategories] = useState<Category[]>([]);
  const [history, setHistory] = useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Unified Inventory Section Tabs
  const [inventorySection, setInventorySection] = useState<"catalog" | "purchases">("catalog");

  // Filters: All Products, Low Stock, Out of Stock, Stock Movement
  const [activeFilter, setActiveFilter] = useState<
    "All" | "Live" | "Offline" | "Low Stock" | "Out of Stock" | "Stock Movement"
  >("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [subcategoryFilter, setSubcategoryFilter] = useState("All");
  const [companyFilter, setCompanyFilter] = useState("All");
  const [showFilter, setShowFilter] = useState<"All" | ProductVisibility>("All");
  const [boxFilter, setBoxFilter] = useState("All");
  const [rackFilter, setRackFilter] = useState("All");
  const [modelFilter, setModelFilter] = useState("All");
  const [sortBy, setSortBy] = useState<"recent" | "name_asc" | "stock_asc" | "stock_desc" | "price_desc" | "value_desc">("recent");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [formEditProduct, setFormEditProduct] = useState<Product | null>(null);

  // Modals
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [selectedRowIds, setSelectedRowIds] = useState<number[]>([]);
  const [exportScope, setExportScope] = useState<"filtered" | "all" | "selected">("filtered");
  const [exportColumns, setExportColumns] = useState<ExportColumnKey[]>(CORE_13_EXPORT_KEYS);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv">("xlsx");
  const [exportAutoFilter, setExportAutoFilter] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);

  // 1. View Detail & Full Edit Modal state (Requirement 1)
  const [viewProduct, setViewProduct] = useState<Product | null>(null);
  const [activeDetailImage, setActiveDetailImage] = useState<string | null>(null);
  const [isEditingView, setIsEditingView] = useState(false);
  const [viewEditForm, setViewEditForm] = useState({
    name: "",
    sku: "",
    barcode: "",
    brand: "",
    box: "",
    rack: "",
    model: "",
    category_id: null as number | null,
    subcategory_id: null as number | null,
    purchase_price: "",
    selling_price: "",
    live_price: "",
    margin_percent: "",
    mrp: "",
    min_stock: "5",
    description: "",
    status: "active" as "active" | "inactive",
  });
  const [savingViewEdit, setSavingViewEdit] = useState(false);

  // 2. Live On/Off toggle loading state (Requirement 2)
  const [savingVisibilityId, setSavingVisibilityId] = useState<number | null>(null);
  const canEditProducts = useAuthStore((s) => s.can("products", "edit"));

  // 3. Inline Row Edit state (Requirement 3)
  const [editingRowId, setEditingRowId] = useState<number | null>(null);
  const [inlineDraft, setInlineDraft] = useState<InlineEditDraft | null>(null);
  const [inlineSaving, setInlineSaving] = useState(false);

  // Direct Stock Input state (saving state per product)
  const [savingStockId, setSavingStockId] = useState<number | null>(null);

  // Adjust Stock Form (Top Header "Stock Movement" button)
  const [adjustMode, setAdjustMode] = useState<"change" | "set">("change");
  const [adjustQuantity, setAdjustQuantity] = useState("");
  const [adjustReason, setAdjustReason] = useState<
    "count" | "damaged" | "return" | "other"
  >("count");
  const [adjustNotes, setAdjustNotes] = useState("");
  const [adjustSaving, setAdjustSaving] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Helper to reliably read current stock for active shop
  const getProductStock = useCallback(
    (p: any) => {
      if (p?.current_stock !== undefined && p?.current_stock !== null) {
        return Number(p.current_stock);
      }
      if (!p?.stocks || p.stocks.length === 0) return 0;
      const targetShopId = effectiveShopId || shopId;
      if (targetShopId) {
        const match = p.stocks.find((s: any) => Number(s.shop_id) === Number(targetShopId));
        if (match) return Number(match.current_stock || 0);
      }
      return Number(p.stocks[0]?.current_stock || 0);
    },
    [effectiveShopId, shopId]
  );

  // Load centralized inventory data
  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [prodRes, catRes, histRes] = await Promise.all([
        listProducts({ shopId: effectiveShopId || undefined } as any),
        listCategories(),
        getInventoryHistory({ limit: 120 }),
      ]);
      setProducts(prodRes.data?.data || []);
      productRefresh.markRefreshed();
      setCategories(catRes.data?.data || []);
      setHistory(histRes.data?.data || []);
    } catch (err: any) {
      setError(apiErrorMessage(err, "Failed to load inventory"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [effectiveShopId, shopId]);

  // Quietly fetch the latest product details on the shop's refresh timer.
  const productRefresh = useProductAutoRefresh(() => {
    listProducts({ shopId: effectiveShopId || undefined } as any)
      .then((r) => {
        setProducts(r.data?.data || []);
        productRefresh.markRefreshed();
      })
      .catch(() => {
        /* keep the current list */
      });
  });

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3000);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Real database-calculated summary metrics (memoized to eliminate redundant computations on input change)
  const summaryMetrics = useMemo(() => {
    let live = 0;
    let offline = 0;
    let stockSum = 0;
    let low = 0;
    let out = 0;

    for (let i = 0; i < products.length; i++) {
      const p = products[i];
      if (p.status === "active") live++;
      else offline++;

      const s = getProductStock(p);
      stockSum += s;
      const min = Number(p.min_stock ?? 5) || 5;
      if (s <= 0) out++;
      else if (s <= min) low++;
    }

    return {
      totalProducts: products.length,
      liveCount: live,
      offlineCount: offline,
      totalStock: stockSum,
      lowStockCount: low,
      outOfStockCount: out,
    };
  }, [products, getProductStock]);

  const {
    totalProducts,
    liveCount,
    offlineCount,
    totalStock,
    lowStockCount,
    outOfStockCount,
  } = summaryMetrics;

  // Category counts for quick category selector pills
  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      const cName = p.category?.name || "Uncategorized";
      map[cName] = (map[cName] || 0) + 1;
    }
    return map;
  }, [products]);

  // Subcategory options available for the currently chosen category filter
  const availableSubcategoryOptions = useMemo(() => {
    if (categoryFilter === "Uncategorized") return [];
    const selectedCat =
      categoryFilter !== "All" ? categories.find((c) => c.name === categoryFilter) : null;
    const map = new Map<string, { id: number; name: string; count: number }>();
    if (selectedCat) {
      for (const s of selectedCat.subcategories || []) {
        map.set(s.name, { id: s.id, name: s.name, count: 0 });
      }
    } else {
      for (const c of categories) {
        for (const s of c.subcategories || []) {
          if (!map.has(s.name)) map.set(s.name, { id: s.id, name: s.name, count: 0 });
        }
      }
    }
    for (const p of products) {
      if (categoryFilter !== "All" && p.category?.name !== categoryFilter) continue;
      const scName = p.subcategory?.name;
      if (!scName) continue;
      const existing = map.get(scName);
      if (existing) existing.count += 1;
      else map.set(scName, { id: p.subcategory?.id || map.size + 1, name: scName, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [categories, categoryFilter, products]);

  // Company, Box, Rack, Model & Show filter options (handles comma-separated multi-tags)
  const {
    availableCompanyOptions,
    availableBoxOptions,
    availableRackOptions,
    availableModelOptions,
    showCounts,
  } = useMemo(() => {
    const addCounts = (map: Map<string, { label: string; count: number }>, raw: string) => {
      const seenInProduct = new Set<string>();
      for (const tag of splitCommaTags(raw)) {
        const key = tag.toLowerCase();
        if (seenInProduct.has(key)) continue;
        seenInProduct.add(key);
        const cur = map.get(key);
        if (cur) cur.count += 1;
        else map.set(key, { label: tag, count: 1 });
      }
    };
    const companies = new Map<string, { label: string; count: number }>();
    const boxes = new Map<string, { label: string; count: number }>();
    const racks = new Map<string, { label: string; count: number }>();
    const models = new Map<string, { label: string; count: number }>();
    const visCounts: Record<ProductVisibility, number> = {
      both: 0,
      marketplace: 0,
      pos: 0,
      hidden: 0,
    };

    for (const p of products) {
      const catMatches =
        categoryFilter === "All" ||
        (categoryFilter === "Uncategorized" ? !p.category?.name : p.category?.name === categoryFilter);
      const subMatches = subcategoryFilter === "All" || p.subcategory?.name === subcategoryFilter;
      if (catMatches && subMatches) {
        addCounts(companies, getProductCompany(p));
        addCounts(boxes, getProductBox(p));
        addCounts(racks, getProductRack(p));
        addCounts(models, getProductModel(p));
      }
      visCounts[effectiveVisibility(p)] += 1;
    }

    const sortOpts = (m: Map<string, { label: string; count: number }>) =>
      Array.from(m.values()).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));

    return {
      availableCompanyOptions: sortOpts(companies),
      availableBoxOptions: sortOpts(boxes),
      availableRackOptions: sortOpts(racks),
      availableModelOptions: sortOpts(models),
      showCounts: visCounts,
    };
  }, [products, categoryFilter, subcategoryFilter]);

  useEffect(() => {
    setSubcategoryFilter("All");
  }, [categoryFilter]);

  useEffect(() => {
    if (companyFilter !== "All" && !availableCompanyOptions.some((o) => o.label.toLowerCase() === companyFilter.toLowerCase())) {
      setCompanyFilter("All");
    }
    if (boxFilter !== "All" && !availableBoxOptions.some((o) => o.label.toLowerCase() === boxFilter.toLowerCase())) {
      setBoxFilter("All");
    }
    if (rackFilter !== "All" && !availableRackOptions.some((o) => o.label.toLowerCase() === rackFilter.toLowerCase())) {
      setRackFilter("All");
    }
    if (modelFilter !== "All" && !availableModelOptions.some((o) => o.label.toLowerCase() === modelFilter.toLowerCase())) {
      setModelFilter("All");
    }
  }, [availableCompanyOptions, availableBoxOptions, availableRackOptions, availableModelOptions, companyFilter, boxFilter, rackFilter, modelFilter]);

  useEffect(() => {
    if (activeFilter === "Offline" && showFilter !== "All" && showFilter !== "hidden") {
      setShowFilter("All");
    }
  }, [activeFilter, showFilter]);

  // Filtered Products for Table
  // Most recently added / edited / restocked products first.
  const filteredProducts = useMemo(() => {
    const matchesTag = (raw: string, target: string) =>
      splitCommaTags(raw).some((t) => t.toLowerCase() === target.toLowerCase());

    const list = products.filter((p) => {
      const stock = getProductStock(p);
      const min = Number(p.min_stock ?? 5) || 5;

      if (activeFilter === "Live" && p.status !== "active") return false;
      if (activeFilter === "Offline" && p.status === "active") return false;
      if (activeFilter === "Low Stock" && (stock <= 0 || stock > min)) return false;
      if (activeFilter === "Out of Stock" && stock > 0) return false;

      if (categoryFilter === "Uncategorized") {
        if (p.category?.name) return false;
      } else if (categoryFilter !== "All" && p.category?.name !== categoryFilter) {
        return false;
      }
      if (subcategoryFilter !== "All" && p.subcategory?.name !== subcategoryFilter) return false;
      if (companyFilter !== "All" && !matchesTag(getProductCompany(p), companyFilter)) return false;
      if (showFilter !== "All" && effectiveVisibility(p) !== showFilter) return false;
      if (boxFilter !== "All" && !matchesTag(getProductBox(p), boxFilter)) return false;
      if (rackFilter !== "All" && !matchesTag(getProductRack(p), rackFilter)) return false;
      if (modelFilter !== "All" && !matchesTag(getProductModel(p), modelFilter)) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const mName = p.name.toLowerCase().includes(q);
        const mSku = p.sku.toLowerCase().includes(q);
        const mBarcode = p.barcode?.toLowerCase().includes(q);
        const mBrand = getProductCompany(p).toLowerCase().includes(q);
        const mCode = p.product_code?.toLowerCase().includes(q);
        const mAttrModel = getProductModel(p).toLowerCase().includes(q);
        const mBox = getProductBox(p).toLowerCase().includes(q);
        const mRack = getProductRack(p).toLowerCase().includes(q);
        const mCat = p.category?.name?.toLowerCase().includes(q);
        const mSubcat = p.subcategory?.name?.toLowerCase().includes(q);
        if (!mName && !mSku && !mBarcode && !mBrand && !mCode && !mAttrModel && !mBox && !mRack && !mCat && !mSubcat) return false;
      }
      return true;
    });

    if (sortBy === "name_asc") return list.sort((a, b) => a.name.localeCompare(b.name));
    if (sortBy === "stock_asc") return list.sort((a, b) => getProductStock(a) - getProductStock(b));
    if (sortBy === "stock_desc") return list.sort((a, b) => getProductStock(b) - getProductStock(a));
    if (sortBy === "price_desc") return list.sort((a, b) => Number(b.selling_price || 0) - Number(a.selling_price || 0));
    if (sortBy === "value_desc") {
      return list.sort(
        (a, b) =>
          Math.max(0, getProductStock(b)) * Number(b.purchase_price || 0) -
          Math.max(0, getProductStock(a)) * Number(a.purchase_price || 0)
      );
    }
    return list.sort(byRecentChange);
  }, [
    products,
    activeFilter,
    categoryFilter,
    subcategoryFilter,
    companyFilter,
    showFilter,
    boxFilter,
    rackFilter,
    modelFilter,
    searchQuery,
    sortBy,
    getProductStock,
  ]);

  useEffect(() => {
    setPage(1);
  }, [
    activeFilter,
    categoryFilter,
    subcategoryFilter,
    companyFilter,
    showFilter,
    boxFilter,
    rackFilter,
    modelFilter,
    searchQuery,
    sortBy,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const paginatedProducts = useMemo(
    () => filteredProducts.slice((page - 1) * pageSize, page * pageSize),
    [filteredProducts, page, pageSize]
  );

  // Filtered Movement History
  const filteredMovements = useMemo(() => {
    return history.filter((m: any) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const pName = m.product?.name?.toLowerCase() || "";
      const pSku = m.product?.sku?.toLowerCase() || "";
      const notes = m.notes?.toLowerCase() || "";
      return pName.includes(q) || pSku.includes(q) || notes.includes(q);
    });
  }, [history, searchQuery]);

  // -------------------------------------------------------------
  // SHOW column: change where a product is offered (BOTH / MKT / POS / HIDE)
  // -------------------------------------------------------------
  async function handleSetVisibility(product: Product, next: ProductVisibility) {
    if (!canEditProducts) return;
    const patch = visibilityPatch(product, next);
    setSavingVisibilityId(product.id);
    try {
      const res = await updateProduct(product.id, patch);
      const saved = res.data?.data;
      const merged = { ...patch, ...(saved ? { status: saved.status, visibility: saved.visibility ?? next, updated_at: saved.updated_at } : {}) };
      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, ...merged } : p)));
      setViewProduct((vp) => (vp && vp.id === product.id ? { ...vp, ...merged } : vp));
      setToastMsg(`✓ "${product.name}" — ${VISIBILITY_META[next].label}`);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to update product visibility"));
    } finally {
      setSavingVisibilityId(null);
    }
  }

  // -------------------------------------------------------------
  // Requirement 3: Inline Edit Handlers (Margin, Qty, Categories, Prices)
  // -------------------------------------------------------------
  function handleStartInlineEdit(p: Product) {
    const pp = Number(p.purchase_price || 0);
    const sp = Number(p.selling_price || 0);
    const lp = p.live_price ? String(p.live_price) : "";
    const currentStock = getProductStock(p);
    const margin = sp > 0 ? (((sp - pp) / sp) * 100).toFixed(1) : "0.0";
    const mrgAmt = (sp - pp).toFixed(2);

    setEditingRowId(p.id);
    setInlineDraft({
      id: p.id,
      categoryId: p.category_id || p.category?.id || null,
      subcategoryId: p.subcategory_id || p.subcategory?.id || null,
      box: getProductBox(p),
      rack: getProductRack(p),
      company: getProductCompany(p),
      model: getProductModel(p),
      purchasePrice: String(pp),
      marginAmount: mrgAmt,
      sellingPrice: String(sp),
      livePrice: lp,
      marginPercent: margin,
      stockQuantity: String(currentStock),
      minStock: String(p.min_stock ?? 5),
    });
  }

  function handleCancelInlineEdit() {
    setEditingRowId(null);
    setInlineDraft(null);
  }

  function handleDraftChange(
    field:
      | "purchasePrice"
      | "marginAmount"
      | "sellingPrice"
      | "livePrice"
      | "marginPercent"
      | "stockQuantity"
      | "categoryId"
      | "subcategoryId"
      | "box"
      | "rack"
      | "company"
      | "model"
      | "minStock",
    value: any
  ) {
    if (!inlineDraft) return;

    if (field === "purchasePrice") {
      const newPp = Math.max(0, Number(value) || 0);
      const sp = Math.max(0, Number(inlineDraft.sellingPrice) || 0);
      const newMargin = sp > 0 ? (((sp - newPp) / sp) * 100).toFixed(1) : "0.0";
      const newMrgAmt = (sp - newPp).toFixed(2);
      setInlineDraft({
        ...inlineDraft,
        purchasePrice: value,
        marginAmount: newMrgAmt,
        marginPercent: newMargin,
      });
    } else if (field === "marginAmount") {
      const pp = Math.max(0, Number(inlineDraft.purchasePrice) || 0);
      const mrg = Number(value) || 0;
      const newSp = Math.max(0, pp + mrg);
      const newMargin = newSp > 0 ? (((newSp - pp) / newSp) * 100).toFixed(1) : "0.0";
      setInlineDraft({
        ...inlineDraft,
        marginAmount: value,
        sellingPrice: newSp.toFixed(2),
        marginPercent: newMargin,
      });
    } else if (field === "sellingPrice") {
      const pp = Math.max(0, Number(inlineDraft.purchasePrice) || 0);
      const newSp = Math.max(0, Number(value) || 0);
      const newMargin = newSp > 0 ? (((newSp - pp) / newSp) * 100).toFixed(1) : "0.0";
      const newMrgAmt = (newSp - pp).toFixed(2);
      setInlineDraft({
        ...inlineDraft,
        sellingPrice: value,
        marginAmount: newMrgAmt,
        marginPercent: newMargin,
      });
    } else if (field === "marginPercent") {
      const pp = Math.max(0, Number(inlineDraft.purchasePrice) || 0);
      const targetMargin = Math.min(99.9, Math.max(-100, Number(value) || 0));
      // Formula: selling_price = purchase_price / (1 - margin / 100)
      const calculatedSp =
        targetMargin < 100 && pp > 0
          ? (pp / (1 - targetMargin / 100)).toFixed(2)
          : inlineDraft.sellingPrice;
      const calculatedMrgAmt = ((Number(calculatedSp) || 0) - pp).toFixed(2);
      setInlineDraft({
        ...inlineDraft,
        marginPercent: value,
        sellingPrice: calculatedSp,
        marginAmount: calculatedMrgAmt,
      });
    } else if (field === "categoryId") {
      const nextCatId = value ? Number(value) : null;
      const nextCat = categories.find((c) => c.id === nextCatId);
      const keepsSubcat =
        inlineDraft.subcategoryId &&
        nextCat?.subcategories?.some((s) => s.id === inlineDraft.subcategoryId);
      setInlineDraft({
        ...inlineDraft,
        categoryId: nextCatId,
        subcategoryId: keepsSubcat ? inlineDraft.subcategoryId : null,
      });
    } else {
      setInlineDraft({
        ...inlineDraft,
        [field]: value,
      });
    }
  }

  async function handleSaveInlineEdit(product: Product) {
    if (!inlineDraft || inlineDraft.id !== product.id) return;
    setInlineSaving(true);
    try {
      const newPp = Math.max(0, Number(inlineDraft.purchasePrice) || 0);
      const newSp = Math.max(0, Number(inlineDraft.sellingPrice) || 0);
      const newLp = inlineDraft.livePrice ? Number(inlineDraft.livePrice) : null;
      const newMin = Math.max(0, Number(inlineDraft.minStock) || 5);
      const newCatId = inlineDraft.categoryId ? Number(inlineDraft.categoryId) : null;
      const newSubcatId = newCatId && inlineDraft.subcategoryId ? Number(inlineDraft.subcategoryId) : null;

      const nextAttrs: Record<string, any> = { ...(product.category_attributes || {}) };
      const normBox = normalizeCommaText(inlineDraft.box, true);
      const normRack = normalizeCommaText(inlineDraft.rack, true);
      const normCompany = normalizeCommaText(inlineDraft.company);
      const normModel = normalizeCommaText(inlineDraft.model);
      if (normBox) nextAttrs.box = normBox;
      else delete nextAttrs.box;
      if (normRack) nextAttrs.rack = normRack;
      else delete nextAttrs.rack;
      if (normCompany) nextAttrs.company = normCompany;
      else delete nextAttrs.company;
      if (normModel) nextAttrs.model = normModel;
      else delete nextAttrs.model;

      // 1. Update product master attributes
      await updateProduct(product.id, {
        purchase_price: newPp,
        selling_price: newSp,
        live_price: newLp,
        min_stock: newMin,
        category_id: newCatId,
        subcategory_id: newSubcatId,
        brand: normCompany ? normCompany.slice(0, 100) : undefined,
        category_attributes: nextAttrs,
      });

      // 2. Check if stock quantity was modified inline
      const oldStock = getProductStock(product);
      const newStock = Math.max(0, Math.trunc(Number(inlineDraft.stockQuantity) || 0));
      const delta = newStock - oldStock;

      if (delta !== 0) {
        const targetShopId = effectiveShopId || product.stocks?.[0]?.shop_id;
        await recordMovement({
          productId: product.id,
          shopId: targetShopId,
          type: "adjustment",
          quantity: delta,
          notes: `Inline inventory stock update (${oldStock} -> ${newStock})`,
        });
      }

      setToastMsg(`✓ "${product.name}" updated successfully`);
      setEditingRowId(null);
      setInlineDraft(null);
      await loadData();
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to save product changes"));
    } finally {
      setInlineSaving(false);
    }
  }

  // -------------------------------------------------------------
  // Quick Sync: Selling Price => Live Price (Row arrow & Header arrow)
  // -------------------------------------------------------------
  const [syncingLiveId, setSyncingLiveId] = useState<number | null>(null);
  const [bulkSyncing, setBulkSyncing] = useState(false);

  async function handleQuickSetLivePrice(p: Product) {
    // 1. If currently editing inline, sync draft fields directly
    if (editingRowId === p.id && inlineDraft) {
      handleDraftChange("livePrice", inlineDraft.sellingPrice);
      setToastMsg(`✓ Live Price draft set to ₹${inlineDraft.sellingPrice}`);
      return;
    }

    const sp = Number(p.selling_price || 0);
    if (sp <= 0) {
      alert(`Please set a valid Selling Price for "${p.name}" first.`);
      return;
    }

    setSyncingLiveId(p.id);

    // Optimistic UI update
    setProducts((prev) =>
      prev.map((item) => (item.id === p.id ? { ...item, live_price: sp } : item))
    );
    if (viewProduct && viewProduct.id === p.id) {
      setViewProduct({ ...viewProduct, live_price: sp });
    }

    try {
      await updateProduct(p.id, { live_price: sp });
      setToastMsg(`✓ Live Price for "${p.name}" set to ${formatINR(sp)}`);
    } catch (err: any) {
      // Revert on error
      setProducts((prev) =>
        prev.map((item) => (item.id === p.id ? { ...item, live_price: p.live_price } : item))
      );
      if (viewProduct && viewProduct.id === p.id) {
        setViewProduct({ ...viewProduct, live_price: p.live_price });
      }
      alert(apiErrorMessage(err, "Failed to update Live Price"));
    } finally {
      setSyncingLiveId(null);
    }
  }

  async function handleSyncAllLivePrices() {
    const eligible = filteredProducts.filter((p) => Number(p.selling_price || 0) > 0);
    if (eligible.length === 0) {
      alert("No products with valid selling price to sync in current view.");
      return;
    }
    const confirmed = window.confirm(
      `Set Live Price = Selling Price for all ${eligible.length} product(s) shown in the list?`
    );
    if (!confirmed) return;

    setBulkSyncing(true);
    let updatedCount = 0;
    try {
      await Promise.all(
        eligible.map(async (p) => {
          const sp = Number(p.selling_price || 0);
          if (Number(p.live_price) !== sp) {
            await updateProduct(p.id, { live_price: sp });
            updatedCount++;
          }
        })
      );
      setProducts((prev) =>
        prev.map((item) => {
          const match = eligible.find((e) => e.id === item.id);
          return match ? { ...item, live_price: Number(match.selling_price || 0) } : item;
        })
      );
      setToastMsg(`✓ Live Price synced to Selling Price for ${eligible.length} product(s)`);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to sync all live prices"));
    } finally {
      setBulkSyncing(false);
    }
  }

  // Direct Stock Input Save handler (triggered on Enter, blur, or checkmark click)
  const handleDirectStockSave = useCallback(
    async (product: Product, newStock: number) => {
      const oldStock = getProductStock(product);
      const delta = newStock - oldStock;
      if (delta === 0) return;

      setSavingStockId(product.id);
      try {
        const targetShopId = effectiveShopId || product.stocks?.[0]?.shop_id;
        const res = await recordMovement({
          productId: product.id,
          shopId: targetShopId,
          type: "adjustment",
          quantity: delta,
          expectedStock: oldStock,
          notes: `Direct inventory stock change (${oldStock} -> ${newStock})`,
        });
        // Trust the server's balance (it may differ if stock moved meanwhile).
        const d: any = res.data?.data;
        const saved = Number(d?.stock?.current_stock ?? d?.currentStock ?? d?.transaction?.balance_after ?? newStock);

        // Non-blocking UI update with startTransition so paint happens immediately (0ms INP block)
        startTransition(() => {
          setProducts((prev) =>
            prev.map((p) => {
              if (p.id !== product.id) return p;
              const currentStocks = p.stocks || [];
              const matchIdx = currentStocks.findIndex(
                (s) => !targetShopId || s.shop_id === targetShopId
              );
              let nextStocks;
              if (matchIdx >= 0) {
                nextStocks = currentStocks.map((s, idx) =>
                  idx === matchIdx ? { ...s, current_stock: saved } : s
                );
              } else {
                nextStocks = [
                  ...currentStocks,
                  { shop_id: targetShopId || 1, current_stock: saved } as any,
                ];
              }
              // current_stock is what the list displays — it must change too, or the
              // box snaps back to the old number and the next edit uses a stale base.
              return { ...p, current_stock: saved, stocks: nextStocks } as Product;
            })
          );
          setViewProduct((vp: any) => (vp && vp.id === product.id ? { ...vp, current_stock: saved } : vp));
          setToastMsg(`✓ Stock for "${product.name}" updated to ${saved}`);
        });
      } catch (err: any) {
        if (err?.response?.status === 409) {
          alert(apiErrorMessage(err, "Stock changed meanwhile.") + " The list has been refreshed.");
          loadData();
          return;
        }
        alert(apiErrorMessage(err, "Failed to update stock"));
      } finally {
        setSavingStockId(null);
      }
    },
    [effectiveShopId, getProductStock]
  );

  // Open Global Stock Movement Modal
  function openAdjust(p?: Product) {
    if (p) setSelectedProduct(p);
    else if (products.length > 0 && !selectedProduct) setSelectedProduct(products[0]);
    setAdjustMode("change");
    setAdjustQuantity("");
    setAdjustReason("count");
    setAdjustNotes("");
    setAdjustError(null);
    setShowAdjustModal(true);
  }

  // Submit Stock Movement / Adjustment from Modal
  async function handleSaveAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    setAdjustError(null);

    const curr = getProductStock(selectedProduct);
    const n = Number(adjustQuantity);
    if (!adjustQuantity.trim() || !Number.isFinite(n)) {
      setAdjustError("Please enter a valid quantity.");
      return;
    }

    let delta = 0;
    let type: DirectMovementType = "adjustment";

    if (adjustReason === "damaged") {
      delta = -Math.abs(Math.trunc(n));
      type = "damage";
    } else if (adjustReason === "return") {
      delta = Math.abs(Math.trunc(n));
      type = "customer_return";
    } else {
      delta = adjustMode === "set" ? Math.trunc(n) - curr : Math.trunc(n);
      type = "adjustment";
    }

    if (delta === 0) {
      setAdjustError("Counted quantity matches current stock — nothing to change.");
      return;
    }
    if (curr + delta < 0) {
      setAdjustError(`Stock cannot go below 0 (current: ${curr}).`);
      return;
    }

    setAdjustSaving(true);
    try {
      const quantityToRecord = type === "adjustment" ? delta : Math.abs(delta);
      const targetShopId = effectiveShopId || selectedProduct.stocks?.[0]?.shop_id;
      await recordMovement({
        productId: selectedProduct.id,
        shopId: targetShopId,
        type,
        quantity: quantityToRecord,
        // "Set counted stock" depends on the current number, so guard it against a stale screen.
        ...(adjustMode === "set" && type === "adjustment" ? { expectedStock: curr } : {}),
        notes: `[Reason: ${adjustReason}] ${adjustNotes.trim()}`.trim(),
      });
      setShowAdjustModal(false);
      setToastMsg(`✓ Stock for "${selectedProduct.name}" updated to ${curr + delta}`);
      loadData();
    } catch (err: any) {
      setAdjustError(apiErrorMessage(err, "Failed to record stock movement"));
    } finally {
      setAdjustSaving(false);
    }
  }

  void openAdjust;

  // View & Full Edit Modal Handlers
  function handleStartViewEdit(p: Product) {
    const pp = Number(p.purchase_price ?? 0);
    const sp = Number(p.selling_price ?? 0);
    const lp = p.live_price ? String(p.live_price) : "";
    const margin = sp > 0 ? (((sp - pp) / sp) * 100).toFixed(1) : "0.0";
    setViewEditForm({
      name: p.name || "",
      sku: p.sku || "",
      barcode: p.barcode || "",
      brand: getProductCompany(p),
      box: getProductBox(p),
      rack: getProductRack(p),
      model: getProductModel(p),
      category_id: p.category_id ?? p.category?.id ?? null,
      subcategory_id: p.subcategory_id ?? p.subcategory?.id ?? null,
      purchase_price: String(pp),
      selling_price: String(sp),
      live_price: lp,
      margin_percent: margin,
      mrp: p.mrp ? String(p.mrp) : "",
      min_stock: String(p.min_stock ?? 5),
      description: p.description || "",
      status: p.status === "inactive" ? "inactive" : "active",
    });
    setIsEditingView(true);
  }

  function handleViewEditFieldChange(
    field:
      | "name"
      | "sku"
      | "barcode"
      | "brand"
      | "box"
      | "rack"
      | "model"
      | "category_id"
      | "subcategory_id"
      | "purchase_price"
      | "selling_price"
      | "live_price"
      | "margin_percent"
      | "mrp"
      | "min_stock"
      | "description"
      | "status",
    value: any
  ) {
    if (field === "purchase_price") {
      const newPp = Math.max(0, Number(value) || 0);
      const sp = Math.max(0, Number(viewEditForm.selling_price) || 0);
      const newMargin = sp > 0 ? (((sp - newPp) / sp) * 100).toFixed(1) : "0.0";
      setViewEditForm((prev) => ({
        ...prev,
        purchase_price: value,
        margin_percent: newMargin,
      }));
    } else if (field === "selling_price") {
      const pp = Math.max(0, Number(viewEditForm.purchase_price) || 0);
      const newSp = Math.max(0, Number(value) || 0);
      const newMargin = newSp > 0 ? (((newSp - pp) / newSp) * 100).toFixed(1) : "0.0";
      setViewEditForm((prev) => ({
        ...prev,
        selling_price: value,
        margin_percent: newMargin,
      }));
    } else if (field === "margin_percent") {
      const pp = Math.max(0, Number(viewEditForm.purchase_price) || 0);
      const targetMargin = Math.min(99.9, Math.max(-100, Number(value) || 0));
      // Formula: selling_price = purchase_price / (1 - margin / 100)
      const calculatedSp =
        targetMargin < 100 && pp > 0
          ? (pp / (1 - targetMargin / 100)).toFixed(2)
          : viewEditForm.selling_price;
      setViewEditForm((prev) => ({
        ...prev,
        margin_percent: value,
        selling_price: calculatedSp,
      }));
    } else if (field === "category_id") {
      const nextCatId = value ? Number(value) : null;
      const nextCat = categories.find((c) => c.id === nextCatId);
      setViewEditForm((prev) => ({
        ...prev,
        category_id: nextCatId,
        subcategory_id:
          prev.subcategory_id && nextCat?.subcategories?.some((s) => s.id === prev.subcategory_id)
            ? prev.subcategory_id
            : null,
      }));
    } else {
      setViewEditForm((prev) => ({
        ...prev,
        [field]: value,
      }));
    }
  }

  async function handleSaveViewEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!viewProduct) return;
    if (!viewEditForm.name.trim()) {
      alert("Product name is required");
      return;
    }
    setSavingViewEdit(true);
    try {
      const updatedImages = viewProduct.images;

      // Photos are saved instantly by the photo manager above

      const nextViewAttrs: Record<string, any> = { ...(viewProduct.category_attributes || {}) };
      const normViewBox = normalizeCommaText(viewEditForm.box, true);
      const normViewRack = normalizeCommaText(viewEditForm.rack, true);
      const normViewCompany = normalizeCommaText(viewEditForm.brand);
      const normViewModel = normalizeCommaText(viewEditForm.model);
      if (normViewBox) nextViewAttrs.box = normViewBox;
      else delete nextViewAttrs.box;
      if (normViewRack) nextViewAttrs.rack = normViewRack;
      else delete nextViewAttrs.rack;
      if (normViewCompany) nextViewAttrs.company = normViewCompany;
      else delete nextViewAttrs.company;
      if (normViewModel) nextViewAttrs.model = normViewModel;
      else delete nextViewAttrs.model;

      // 2. Update product attributes
      const payload: Partial<Product> = {
        name: viewEditForm.name.trim(),
        sku: viewEditForm.sku.trim(),
        barcode: viewEditForm.barcode.trim() || undefined,
        brand: normViewCompany ? normViewCompany.slice(0, 100) : undefined,
        category_id: viewEditForm.category_id || null,
        subcategory_id: viewEditForm.category_id && viewEditForm.subcategory_id ? viewEditForm.subcategory_id : null,
        category_attributes: nextViewAttrs,
        purchase_price: Number(viewEditForm.purchase_price) || 0,
        selling_price: Number(viewEditForm.selling_price) || 0,
        live_price: viewEditForm.live_price ? Number(viewEditForm.live_price) : null,
        mrp: viewEditForm.mrp ? Number(viewEditForm.mrp) : undefined,
        min_stock: Number(viewEditForm.min_stock) || 5,
        description: viewEditForm.description.trim() || undefined,
        status: viewEditForm.status,
      };

      const updateRes = await updateProduct(viewProduct.id, payload);
      const serverProduct = updateRes.data?.data;
      const finalProduct: Product = {
        ...viewProduct,
        ...(serverProduct || payload),
        images: updatedImages && updatedImages.length > 0 ? updatedImages : viewProduct.images,
      };
      if (viewEditForm.category_id) {
        const cat = categories.find((c) => c.id === viewEditForm.category_id);
        if (cat) {
          finalProduct.category = cat;
          finalProduct.subcategory = viewEditForm.subcategory_id
            ? cat.subcategories?.find((s) => s.id === viewEditForm.subcategory_id)
            : undefined;
        }
      } else {
        finalProduct.category = undefined;
        finalProduct.subcategory = undefined;
      }

      setViewProduct(finalProduct);
      if (finalProduct.images && finalProduct.images.length > 0) {
        const primary =
          finalProduct.images.find((i) => i.is_primary)?.url || finalProduct.images[0]?.url;
        setActiveDetailImage(primary || null);
      }
      setProducts((prev) =>
        prev.map((p) => (p.id === finalProduct.id ? { ...p, ...finalProduct } : p))
      );
      setIsEditingView(false);
      setToastMsg("✓ Product details, photo & margin updated successfully");
      loadData();
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to update product details"));
    } finally {
      setSavingViewEdit(false);
    }
  }

  // Delete Product
  function handleDeleteProduct(p: Product) {
    setProductToDelete(p);
  }

  async function handleConfirmDelete(permanent: boolean) {
    if (!productToDelete) return;
    const target = productToDelete;
    setDeletingProduct(true);
    try {
      const res = await deleteProduct(target.id, permanent);
      const action = res.data?.data?.action || (permanent ? "deleted" : "deactivated");
      // Immediately remove from inventory table view
      setProducts((prev) => prev.filter((p) => p.id !== target.id));
      setSelectedRowIds((prev) => prev.filter((id) => id !== target.id));
      if (viewProduct?.id === target.id) {
        setViewProduct(null);
      }
      if (action === "deleted") {
        setToastMsg(`✓ Product "${target.name}" permanently deleted`);
      } else {
        setToastMsg(`✓ Product "${target.name}" deactivated & removed from inventory`);
      }
      setProductToDelete(null);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to delete product"));
    } finally {
      setDeletingProduct(false);
    }
  }

  const selectedIdSet = useMemo(() => new Set(selectedRowIds), [selectedRowIds]);

  const allVisibleSelected =
    paginatedProducts.length > 0 && paginatedProducts.every((p) => selectedIdSet.has(p.id));

  function toggleSelectRow(productId: number) {
    setSelectedRowIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  }

  function toggleSelectVisiblePage() {
    if (allVisibleSelected) {
      const visibleSet = new Set(paginatedProducts.map((p) => p.id));
      setSelectedRowIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedRowIds((prev) => {
        const next = new Set(prev);
        for (const p of paginatedProducts) next.add(p.id);
        return Array.from(next);
      });
    }
  }

  function openExportDialog(preferredScope?: "filtered" | "all" | "selected") {
    if (preferredScope) {
      setExportScope(preferredScope);
    } else if (selectedRowIds.length > 0) {
      setExportScope("selected");
    } else if (filteredProducts.length < products.length) {
      setExportScope("filtered");
    } else {
      setExportScope("all");
    }
    setShowExportModal(true);
  }

  const exportTargetProducts = useMemo(() => {
    if (exportScope === "selected") {
      return products.filter((p) => selectedIdSet.has(p.id));
    }
    if (exportScope === "filtered") {
      return filteredProducts;
    }
    return products;
  }, [exportScope, products, filteredProducts, selectedIdSet]);

  function handleRunCustomExport() {
    const chosenCols = EXPORT_COLUMNS.filter((c) => exportColumns.includes(c.key));
    if (chosenCols.length === 0 || exportTargetProducts.length === 0) return;

    const headers = chosenCols.map((c) => c.label);
    const rows = exportTargetProducts.map((p) => {
      const s = getProductStock(p);
      const pp = Number(p.purchase_price || 0);
      const sp = Number(p.selling_price || 0);
      const margin = sp > 0 ? Number((((sp - pp) / sp) * 100).toFixed(1)) : "";
      const vis = p.status === "inactive" ? "HIDE" : effectiveVisibility(p);
      const showLabel =
        vis === "both"
          ? "BOTH"
          : vis === "marketplace"
          ? "MKT"
          : vis === "pos"
          ? "POS"
          : vis === "hidden" || vis === "HIDE"
          ? "HIDE"
          : "";
      const lp =
        p.live_price !== null && p.live_price !== undefined && String(p.live_price) !== ""
          ? Number(p.live_price)
          : "";
      const stockVal = Number((Math.max(0, s) * pp).toFixed(2));

      return chosenCols.map((col) => {
        switch (col.key) {
          case "name":
            return p.name || "";
          case "category":
            return p.category?.name || "";
          case "subcategory":
            return p.subcategory?.name || "";
          case "sku":
            return p.sku || "";
          case "box":
            return getProductBox(p) || "";
          case "rack":
            return getProductRack(p) || "";
          case "company":
            return getProductCompany(p) || "";
          case "model":
            return getProductModel(p) || "";
          case "show":
            return showLabel;
          case "stock":
            return s;
          case "purchase_price":
            return pp;
          case "margin_amount":
            return Number((sp - pp).toFixed(2));
          case "selling_price":
            return sp;
          case "live_price":
            return lp;
          case "margin_percent":
            return margin;
          case "stock_value":
            return stockVal;
          case "barcode":
            return p.barcode || "";
        }
      });
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    if (exportFormat === "xlsx") {
      if (exportAutoFilter) {
        const lastCol = colIndexToExcelLetter(chosenCols.length - 1);
        ws["!autofilter"] = { ref: `A1:${lastCol}${Math.max(1, rows.length + 1)}` };
      }
      ws["!cols"] = chosenCols.map((c) => ({ wch: c.wch }));
      XLSX.utils.book_append_sheet(wb, ws, "Inventory");
      XLSX.writeFile(wb, `NSYU_Inventory_${exportScope}_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } else {
      const csvStr = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csvStr], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `NSYU_Inventory_${exportScope}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    setShowExportModal(false);
    setToastMsg(`✓ Exported ${exportTargetProducts.length} product(s) with ${chosenCols.length} columns`);
  }

  return (
    <div className={embedded ? "space-y-3" : "space-y-3.5 pb-10"}>
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-navy-900 text-white px-4 py-2.5 rounded-xl shadow-pop ring-1 ring-white/10 text-xs font-bold flex items-center gap-2 animate-fade-in">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Error Alert */}
      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-semibold">
          {error}
        </div>
      )}

      {/* ============================================================== */}
      {/* 1. COMPACT HEADER, SECTION SWITCHER & PRIMARY ACTIONS           */}
      {/* ============================================================== */}
      {!embedded ? (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-100/80 border border-emerald-300 flex items-center justify-center text-emerald-800 shrink-0">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              </div>
              <div>
                <h1 className="page-title leading-tight">Inventory</h1>
                <LastRefreshed at={productRefresh.lastRefreshed} minutes={productRefresh.minutes} className="mt-0.5" />
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200/70">
              {[
                { id: "catalog", label: "Catalog & Stock" },
                { id: "purchases", label: "Purchases & Stock-In" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInventorySection(t.id as any)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    inventorySection === t.id
                      ? "bg-white text-emerald-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="px-3 py-1.5 bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold rounded-xl text-xs hover:bg-emerald-100 transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 text-emerald-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>Import Products</span>
            </button>

            <button
              type="button"
              onClick={() => openExportDialog()}
              className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-50 transition shadow-2xs flex items-center gap-1.5 cursor-pointer"
            >
              <svg className="w-3.5 h-3.5 text-slate-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{selectedRowIds.length > 0 ? `Export (${selectedRowIds.length})` : "Export"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFormEditProduct(null);
                setShowAddModal(true);
              }}
              className="px-3.5 py-1.5 bg-[#047857] hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <span className="text-sm font-black leading-none">+</span>
              <span>Add Product</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 flex-wrap bg-white px-4 py-3 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                Product Catalog & Stock ({totalProducts})
              </span>
              <LastRefreshed at={productRefresh.lastRefreshed} minutes={productRefresh.minutes} className="mt-0.5" />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {[
                { id: "catalog", label: "Catalog & Stock" },
                { id: "purchases", label: "Purchases & Stock-In" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInventorySection(t.id as any)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    inventorySection === t.id ? "bg-white text-emerald-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="px-3 py-1.5 bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold rounded-xl text-xs hover:bg-emerald-100 transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <span>Import</span>
            </button>
            <button
              type="button"
              onClick={() => openExportDialog()}
              className="px-3 py-1.5 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-50 transition shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <span>{selectedRowIds.length > 0 ? `Export (${selectedRowIds.length})` : "Export"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormEditProduct(null);
                setShowAddModal(true);
              }}
              className="px-3.5 py-1.5 bg-[#047857] hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <span>+ Add Product</span>
            </button>
          </div>
        </div>
      )}

      {inventorySection === "purchases" && <PurchasesPanel products={products} shopId={effectiveShopId} onStockChanged={loadData} />}

      {inventorySection === "catalog" && (
      <>

      {/* ============================================================== */}
      {/* 2. UNIFIED KPI STATUS STRIP + FILTER & SEARCH BAR              */}
      {/* ============================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs divide-y divide-slate-100">
        {/* Top Strip: Status Tabs + Inline Stock Summary */}
        <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
            <button
              type="button"
              onClick={() => setActiveFilter("All")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeFilter === "All"
                  ? "bg-[#064E3B] text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              All <span className="opacity-80 tabular-nums">({totalProducts})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter("Live")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeFilter === "Live"
                  ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500/40"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>Live ({liveCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter("Offline")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                activeFilter === "Offline"
                  ? "bg-slate-100 text-slate-900 ring-1 ring-slate-400/40"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
              <span>Offline ({offlineCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter("Low Stock")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeFilter === "Low Stock"
                  ? "bg-amber-50 text-amber-900 ring-1 ring-amber-400/50"
                  : "text-amber-700 hover:bg-amber-50/70"
              }`}
            >
              Low Stock ({lowStockCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter("Out of Stock")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeFilter === "Out of Stock"
                  ? "bg-rose-50 text-rose-800 ring-1 ring-rose-400/50"
                  : "text-rose-700 hover:bg-rose-50/70"
              }`}
            >
              Out of Stock ({outOfStockCount})
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter("Stock Movement")}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                activeFilter === "Stock Movement"
                  ? "bg-slate-800 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Stock Movement
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 font-semibold px-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-700">
              <span className="text-[11px] text-slate-400 font-bold uppercase">Total Stock</span>
              <span className="font-extrabold text-navy-900 tabular-nums">{totalStock.toLocaleString("en-IN")}</span>
              <span className="text-[11px] text-slate-400">units</span>
            </span>
          </div>
        </div>

        {/* Bottom Strip: Search + Category + Subcategory + Company + Show + Box/Rack/Model + Sort */}
        {activeFilter !== "Stock Movement" && (
          <div className="px-3 py-2 flex flex-wrap items-center gap-1.5">
            <div className="relative flex-1 min-w-[200px]">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search product, SKU, category, company, model, box, rack…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              />
              <svg
                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-emerald-50/70 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-950 outline-none hover:bg-emerald-100/60 transition cursor-pointer shrink-0"
              aria-label="Filter by category"
            >
              <option value="All">All Categories ({totalProducts})</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name} ({categoryCounts[c.name] || 0})
                </option>
              ))}
              {(categoryCounts["Uncategorized"] || 0) > 0 && (
                <option value="Uncategorized">Uncategorized ({categoryCounts["Uncategorized"]})</option>
              )}
            </select>

            {availableSubcategoryOptions.length > 0 && (
              <select
                value={subcategoryFilter}
                onChange={(e) => setSubcategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-indigo-50/70 border border-indigo-200 rounded-xl text-xs font-bold text-indigo-950 outline-none hover:bg-indigo-100/60 transition cursor-pointer shrink-0"
                aria-label="Filter by subcategory"
              >
                <option value="All">All Subcategories</option>
                {availableSubcategoryOptions.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name} ({s.count})
                  </option>
                ))}
              </select>
            )}

            {availableCompanyOptions.length > 0 && (
              <select
                value={companyFilter}
                onChange={(e) => setCompanyFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-sky-50/70 border border-sky-200 rounded-xl text-xs font-bold text-sky-950 outline-none hover:bg-sky-100/60 transition cursor-pointer shrink-0"
                aria-label="Filter by company"
              >
                <option value="All">All Companies ({availableCompanyOptions.length})</option>
                {availableCompanyOptions.map((opt) => (
                  <option key={opt.label} value={opt.label}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            )}

            <select
              value={showFilter}
              onChange={(e) => setShowFilter(e.target.value as "All" | ProductVisibility)}
              className="px-2.5 py-1.5 bg-violet-50/70 border border-violet-200 rounded-xl text-xs font-bold text-violet-950 outline-none hover:bg-violet-100/60 transition cursor-pointer shrink-0"
              aria-label="Filter by show status"
            >
              <option value="All">Show: All</option>
              <option value="both">BOTH · Market + POS ({showCounts.both})</option>
              <option value="marketplace">MKT · Market Only ({showCounts.marketplace})</option>
              <option value="pos">POS · Counter Only ({showCounts.pos})</option>
              <option value="hidden">HIDE · Hidden ({showCounts.hidden})</option>
            </select>

            {availableBoxOptions.length > 0 && (
              <select
                value={boxFilter}
                onChange={(e) => setBoxFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none cursor-pointer shrink-0"
                aria-label="Filter by box"
              >
                <option value="All">All Boxes</option>
                {availableBoxOptions.map((opt) => (
                  <option key={opt.label} value={opt.label}>
                    Box {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            )}

            {availableRackOptions.length > 0 && (
              <select
                value={rackFilter}
                onChange={(e) => setRackFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none cursor-pointer shrink-0"
                aria-label="Filter by rack"
              >
                <option value="All">All Racks</option>
                {availableRackOptions.map((opt) => (
                  <option key={opt.label} value={opt.label}>
                    Rack {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            )}

            {availableModelOptions.length > 0 && (
              <select
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none cursor-pointer shrink-0 max-w-[160px]"
                aria-label="Filter by model"
              >
                <option value="All">All Models ({availableModelOptions.length})</option>
                {availableModelOptions.map((opt) => (
                  <option key={opt.label} value={opt.label}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            )}

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 outline-none shrink-0 cursor-pointer"
              title="Sort products"
            >
              <option value="recent">Recent First</option>
              <option value="name_asc">Name (A-Z)</option>
              <option value="stock_asc">Stock (Low→High)</option>
              <option value="stock_desc">Stock (High→Low)</option>
              <option value="price_desc">Price (High→Low)</option>
              <option value="value_desc">Stock Value (High→Low)</option>
            </select>

            {(categoryFilter !== "All" ||
              subcategoryFilter !== "All" ||
              companyFilter !== "All" ||
              showFilter !== "All" ||
              boxFilter !== "All" ||
              rackFilter !== "All" ||
              modelFilter !== "All" ||
              searchQuery.trim() !== "" ||
              activeFilter !== "All") && (
              <button
                type="button"
                onClick={() => {
                  setActiveFilter("All");
                  setCategoryFilter("All");
                  setSubcategoryFilter("All");
                  setCompanyFilter("All");
                  setShowFilter("All");
                  setBoxFilter("All");
                  setRackFilter("All");
                  setModelFilter("All");
                  setSearchQuery("");
                }}
                className="px-2.5 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-xl transition cursor-pointer shrink-0"
              >
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 4. INVENTORY TABLE                                              */}
      {/* Columns: Image/Name | Category (Moved Left) | SKU | Live (Toggle) */}
      {/*          Stock (Editable) | Purchase Price | Selling Price     */}
      {/*          Margin % (Editable) | Stock Value | Action Icons      */}
      {/* ============================================================== */}
      {loading ? (
        <div className="py-20 text-center">
          <div className="inline-block w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 mt-2 font-medium">Loading inventory...</p>
        </div>
      ) : activeFilter === "Stock Movement" ? (
        /* Stock Movement Audit Table */
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Inventory Movement History
            </h3>
            <span className="text-xs text-slate-500">
              {filteredMovements.length} logged transaction(s)
            </span>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 font-bold text-slate-600 uppercase text-[10px] tracking-wider">
              <tr>
                <th className="p-3">Date & Time</th>
                <th className="p-3">Product Name & SKU</th>
                <th className="p-3">Movement Type</th>
                <th className="p-3 text-center">Quantity</th>
                <th className="p-3">Reference / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-slate-400">
                    No movement records found.
                  </td>
                </tr>
              ) : (
                filteredMovements.map((m: any) => {
                  const qty = Number(m.quantity || 0);
                  const isInc = [
                    "opening",
                    "purchase",
                    "customer_return",
                    "transfer_in",
                  ].includes((m.type || m.movement_type || "").toLowerCase());
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/80 transition">
                      <td className="p-3 text-slate-500 font-mono text-[11px]">
                        {new Date(m.created_at || m.createdAt).toLocaleString("en-IN")}
                      </td>
                      <td className="p-3 max-w-[220px]">
                        <div className="font-bold text-slate-900 truncate" title={m.product?.name}>
                          {m.product?.name || `Product #${m.product_id}`}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono truncate">
                          {m.product?.sku || "—"}
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700">
                          {m.type || m.movement_type}
                        </span>
                      </td>
                      <td
                        className={`p-3 text-center font-black ${
                          isInc ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {isInc ? `+${qty}` : `-${qty}`}
                      </td>
                      <td className="p-3 text-slate-600 max-w-xs truncate">
                        {m.notes || m.reference_code || "—"}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <>
        {/* Selection Action Bar (shown when rows are checked) */}
        {selectedRowIds.length > 0 && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-300 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-bold text-emerald-950">
              <span className="px-2 py-0.5 rounded-md bg-emerald-700 text-white tabular">{selectedRowIds.length} selected</span>
              {selectedRowIds.length < filteredProducts.length && (
                <button
                  type="button"
                  onClick={() => setSelectedRowIds(filteredProducts.map((p) => p.id))}
                  className="text-emerald-800 underline hover:text-emerald-950 cursor-pointer"
                >
                  Select all {filteredProducts.length} filtered items
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openExportDialog("selected")}
                className="px-3 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs cursor-pointer shadow-2xs"
              >
                Export Selected ({selectedRowIds.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedRowIds([])}
                className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-semibold text-xs hover:bg-emerald-100 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Main Inventory Table (Compact High-Density Desktop Fit) */}
        <div className="hidden md:block bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-xs">
          <table className="w-full text-left text-[11px] [&_th]:!px-1 [&_td]:!px-1">
            <thead className="bg-[#064E3B] text-white font-bold uppercase text-[9.5px] tracking-wide whitespace-nowrap">
              <tr>
                <th className="pl-2 pr-1 py-2 w-6 text-center">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectVisiblePage}
                    className="rounded border-emerald-400 text-emerald-600 focus:ring-emerald-400 cursor-pointer"
                    title="Select / deselect all visible rows"
                    aria-label="Select all visible rows"
                  />
                </th>
                <th className="px-1.5 py-2 text-center w-14">Actions</th>
                <th className="px-1 py-2 text-center w-12" title="BOTH = Marketplace + POS · MKT = Marketplace only · POS = POS billing only · HIDE = hidden">Show</th>
                <th className="px-1.5 py-2 w-16 max-w-[78px]">SKU</th>
                <th className="px-1 py-2 text-center w-14">Stock</th>
                <th className="px-1 py-2 text-center w-11">Box</th>
                <th className="px-1 py-2 text-center w-11">Rack</th>
                <th className="px-1.5 py-2 w-20 max-w-[90px]">Company</th>
                <th className="px-1.5 py-2 w-20 max-w-[92px]">Model</th>
                <th className="px-1.5 py-2 text-right w-16">Purchase</th>
                <th className="px-1.5 py-2 text-right w-16" title="Margin Amount in ₹ (Selling − Purchase)">MRG</th>
                <th className="px-1.5 py-2 text-right w-16">Selling</th>
                {/* Arrow Header: Copy Selling Price to Live Price */}
                <th className="px-0.5 py-1.5 text-center w-7">
                  <button
                    type="button"
                    disabled={bulkSyncing}
                    onClick={handleSyncAllLivePrices}
                    className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-emerald-800/80 hover:bg-emerald-600 border border-emerald-500/50 text-white transition cursor-pointer shadow-xs active:scale-95 disabled:opacity-50"
                    title="Bulk Sync: Click to copy Selling Price → Live Price for all filtered products"
                    aria-label="Bulk sync Selling Price to Live Price"
                  >
                    {bulkSyncing ? (
                      <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <svg
                        className="w-3.5 h-3.5"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <polyline points="12 5 19 12 12 19" />
                      </svg>
                    )}
                  </button>
                </th>
                <th className="px-1.5 py-2 text-right w-16">Live</th>
                <th className="px-1.5 py-2 text-right w-14">Margin</th>
                <th className="px-1.5 py-2 text-right w-16">Value</th>
                <th className="px-1 py-2 w-32 max-w-[130px]">Product</th>
                <th className="px-1 py-2 text-center w-10">Cat</th>
                <th className="px-1 py-2 w-16 max-w-[74px]">Subcat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedProducts.length === 0 ? (
                <tr>
                  <td colSpan={19} className="p-12 text-center text-slate-400">
                    No products match the selected inventory filter.
                  </td>
                </tr>
              ) : (
                paginatedProducts.map((p) => {
                  const isEditing = editingRowId === p.id && inlineDraft !== null;
                  const stock = getProductStock(p);
                  const purchasePrice = Number(p.purchase_price || 0);
                  const sellingPrice = Number(p.selling_price || 0);
                  const marginAmount = sellingPrice - purchasePrice;
                  const stockValue = Math.max(0, stock) * purchasePrice;
                  const coverImg = (
                    p.images?.find((i) => i.is_primary) || p.images?.[0]
                  )?.url;
                  const imgSrc = coverImg ? resolveAssetUrl(coverImg) : null;

                  return (
                    <tr
                      key={p.id}
                      className={`transition ${
                        isEditing
                          ? "bg-emerald-50/40 ring-1 ring-emerald-500/50"
                          : selectedIdSet.has(p.id)
                          ? "bg-emerald-50/30"
                          : "hover:bg-slate-50/80"
                      }`}
                    >
                      <td className="pl-2 pr-1 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIdSet.has(p.id)}
                          onChange={() => toggleSelectRow(p.id)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          aria-label={`Select ${p.name}`}
                        />
                      </td>

                      {/* Actions */}
                      <td className="px-1.5 py-2 text-center">
                        {isEditing ? (
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              disabled={inlineSaving}
                              onClick={() => handleSaveInlineEdit(p)}
                              className="w-6 h-6 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center transition shadow-xs disabled:opacity-50"
                              title="Save Changes"
                              aria-label="Save Changes"
                            >
                              {inlineSaving ? (
                                <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                              ) : (
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={inlineSaving}
                              onClick={handleCancelInlineEdit}
                              className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition shadow-xs"
                              title="Cancel"
                              aria-label="Cancel"
                            >
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <line x1="18" y1="6" x2="6" y2="18" />
                                <line x1="6" y1="6" x2="18" y2="18" />
                              </svg>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1 whitespace-nowrap">
                            {showViewOption && (
                              <button
                                type="button"
                                onClick={() => {
                                  setViewProduct(p);
                                  setIsEditingView(false);
                                  const primary =
                                    p.images?.find((i) => i.is_primary)?.url ||
                                    p.images?.[0]?.url;
                                  setActiveDetailImage(primary || null);
                                }}
                                className="w-6 h-6 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 flex items-center justify-center transition cursor-pointer"
                                title="View Full Product Details & Photo"
                                aria-label="View Full Product Details"
                              >
                                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                  <circle cx="12" cy="12" r="3" />
                                </svg>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleStartInlineEdit(p)}
                              className="w-6 h-6 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 flex items-center justify-center transition cursor-pointer"
                              title="Quick Inline Edit (Margin, Stock, Category, Prices)"
                              aria-label="Quick Inline Edit"
                            >
                              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                              </svg>
                            </button>
                          </div>
                        )}
                      </td>

                      {/* SHOW */}
                      <td className="px-1 py-2 text-center">
                        <VisibilityBadge
                          value={effectiveVisibility(p)}
                          editable={canEditProducts}
                          saving={savingVisibilityId === p.id}
                          onChange={(v) => handleSetVisibility(p, v)}
                        />
                      </td>

                      {/* SKU */}
                      <td className="px-1.5 py-2 font-mono text-slate-600 font-semibold text-[11px] max-w-[78px] truncate" title={p.sku}>
                        {p.sku}
                      </td>

                      {/* Stock */}
                      <td className="px-1 py-2 text-center">
                        {isEditing ? (
                          <div className="flex items-center justify-center">
                            <input
                              type="number"
                              step="1"
                              min="0"
                              value={inlineDraft.stockQuantity}
                              onChange={(e) =>
                                handleDraftChange("stockQuantity", e.target.value)
                              }
                              className="w-12 px-1 py-0.5 text-center font-black text-[11px] bg-white border border-emerald-400 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                              title="Adjust Stock Quantity"
                            />
                          </div>
                        ) : (
                          <DirectStockInput
                            productId={p.id}
                            initialStock={stock}
                            minStock={Number(p.min_stock ?? 5) || 5}
                            isSaving={savingStockId === p.id}
                            onSave={handleDirectStockSave}
                            product={p}
                          />
                        )}
                      </td>

                      {/* Box */}
                      <td className="px-1 py-2 text-center">
                        {isEditing ? (
                          <input
                            type="text"
                            value={inlineDraft.box}
                            onChange={(e) => handleDraftChange("box", e.target.value)}
                            placeholder="Box"
                            className="w-12 px-1 py-1 text-center font-mono font-bold text-[11px] bg-white border border-emerald-400 rounded-lg uppercase outline-none"
                          />
                        ) : (
                          <span className="font-mono font-bold text-slate-700 text-[11px]">
                            {getProductBox(p) || "—"}
                          </span>
                        )}
                      </td>

                      {/* Rack */}
                      <td className="px-1 py-2 text-center">
                        {isEditing ? (
                          <input
                            type="text"
                            value={inlineDraft.rack}
                            onChange={(e) => handleDraftChange("rack", e.target.value)}
                            placeholder="Rack"
                            className="w-12 px-1 py-1 text-center font-mono font-bold text-[11px] bg-white border border-emerald-400 rounded-lg uppercase outline-none"
                          />
                        ) : (
                          <span className="font-mono font-semibold text-slate-600 text-[11px]">
                            {getProductRack(p) || "—"}
                          </span>
                        )}
                      </td>

                      {/* Company */}
                      <td className="px-1 py-2 max-w-[100px] whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="text"
                            value={inlineDraft.company}
                            onChange={(e) => handleDraftChange("company", e.target.value)}
                            placeholder="Oppo, Vivo"
                            title="Comma-separated companies (e.g. Oppo, Vivo, Realme)"
                            className="w-20 px-1 py-1 text-[11px] font-semibold bg-white border border-emerald-400 rounded-lg outline-none"
                          />
                        ) : (() => {
                          const compTags = splitCommaTags(getProductCompany(p));
                          if (compTags.length === 0) return <span className="text-slate-400">—</span>;
                          return (
                            <div className="inline-flex items-center gap-0.5 max-w-[96px]" title={compTags.join(", ")}>
                              {compTags.slice(0, 2).map((comp) => (
                                <span
                                  key={comp}
                                  className="px-1 py-px rounded bg-slate-100 text-slate-800 text-[9.5px] font-semibold border border-slate-200/70 truncate max-w-[44px]"
                                >
                                  {comp}
                                </span>
                              ))}
                              {compTags.length > 2 && (
                                <span className="px-1 py-px rounded bg-slate-200/80 text-slate-700 text-[9px] font-bold shrink-0">
                                  +{compTags.length - 2}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Model */}
                      <td className="px-1 py-2 max-w-[104px] whitespace-nowrap">
                        {isEditing ? (
                          <input
                            type="text"
                            value={inlineDraft.model}
                            onChange={(e) => handleDraftChange("model", e.target.value)}
                            placeholder="OPP11, Vivo11"
                            title="Comma-separated models (e.g. OPP11, Vivo11, RE112)"
                            className="w-20 px-1 py-1 text-[11px] font-semibold bg-white border border-emerald-400 rounded-lg outline-none"
                          />
                        ) : (() => {
                          const modTags = splitCommaTags(getProductModel(p));
                          if (modTags.length === 0) return <span className="text-slate-400">—</span>;
                          return (
                            <div className="inline-flex items-center gap-0.5 max-w-[100px]" title={modTags.join(", ")}>
                              {modTags.slice(0, 2).map((mod) => (
                                <span
                                  key={mod}
                                  className="px-1 py-px rounded bg-emerald-50 text-emerald-900 text-[9.5px] font-semibold border border-emerald-200/70 truncate max-w-[44px]"
                                >
                                  {mod}
                                </span>
                              ))}
                              {modTags.length > 2 && (
                                <span className="px-1 py-px rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold border border-emerald-300/70 shrink-0">
                                  +{modTags.length - 2}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Purchase Price */}
                      <td className="px-1.5 py-2 text-right whitespace-nowrap tabular">
                        {isEditing ? (
                          <div className="flex items-center justify-end">
                            <span className="text-slate-400 text-[10px] mr-0.5 font-bold">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={inlineDraft.purchasePrice}
                              onChange={(e) =>
                                handleDraftChange("purchasePrice", e.target.value)
                              }
                              className="w-14 px-1 py-0.5 text-right font-bold text-[11px] bg-white border border-emerald-400 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          </div>
                        ) : (
                          <span className="font-medium text-slate-700">
                            {formatINR(purchasePrice)}
                          </span>
                        )}
                      </td>

                      {/* MRG (Margin Amount in ₹ = Selling - Purchase) */}
                      <td className="px-1.5 py-2 text-right whitespace-nowrap tabular">
                        {isEditing ? (
                          <div className="flex items-center justify-end">
                            <span className="text-slate-400 text-[10px] mr-0.5 font-bold">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              value={inlineDraft.marginAmount}
                              onChange={(e) =>
                                handleDraftChange("marginAmount", e.target.value)
                              }
                              className="w-14 px-1 py-0.5 text-right font-bold text-[11px] bg-amber-50 border border-amber-400 text-amber-900 rounded-lg focus:ring-2 focus:ring-amber-500 outline-none"
                              title="Edit MRG (₹) to auto-calculate Selling Price"
                            />
                          </div>
                        ) : (
                          <span
                            className={`font-bold tabular ${
                              marginAmount > 0
                                ? "text-emerald-700"
                                : marginAmount < 0
                                ? "text-rose-600"
                                : "text-slate-400"
                            }`}
                          >
                            {formatINR(marginAmount)}
                          </span>
                        )}
                      </td>

                      {/* Selling Price */}
                      <td className="px-1.5 py-2 text-right whitespace-nowrap tabular">
                        {isEditing ? (
                          <div className="flex items-center justify-end">
                            <span className="text-slate-400 text-[10px] mr-0.5 font-bold">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={inlineDraft.sellingPrice}
                              onChange={(e) =>
                                handleDraftChange("sellingPrice", e.target.value)
                              }
                              className="w-14 px-1 py-0.5 text-right font-black text-[11px] bg-white border border-emerald-400 text-emerald-900 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          </div>
                        ) : (
                          <span className="font-bold text-slate-900">
                            {formatINR(sellingPrice)}
                          </span>
                        )}
                      </td>

                      {/* Arrow Icon Button: Selling Price => Live Price */}
                      <td className="px-0.5 py-2 text-center w-7 align-middle">
                        <button
                          type="button"
                          disabled={syncingLiveId === p.id}
                          onClick={() => handleQuickSetLivePrice(p)}
                          className="w-6 h-6 mx-auto rounded-md bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-300 flex items-center justify-center transition shadow-2xs active:scale-95 disabled:opacity-50 cursor-pointer group"
                          title={
                            isEditing
                              ? "Copy Selling Price to Live Price (Draft)"
                              : `Set Live Price = Selling Price (${formatINR(p.selling_price)})`
                          }
                          aria-label={`Set Live Price from Selling Price for ${p.name}`}
                        >
                          {syncingLiveId === p.id ? (
                            <div className="w-3 h-3 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <svg
                              className="w-3.5 h-3.5"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <line x1="5" y1="12" x2="19" y2="12" />
                              <polyline points="12 5 19 12 12 19" />
                            </svg>
                          )}
                        </button>
                      </td>

                      {/* Live Price */}
                      <td className="px-1.5 py-2 text-right whitespace-nowrap tabular">
                        {isEditing ? (
                          <div className="flex items-center justify-end">
                            <span className="text-slate-400 text-[10px] mr-0.5 font-bold">₹</span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="Live"
                              value={inlineDraft.livePrice}
                              onChange={(e) =>
                                handleDraftChange("livePrice", e.target.value)
                              }
                              className="w-14 px-1 py-0.5 text-right font-black text-[11px] bg-white border border-emerald-400 text-emerald-900 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                            />
                          </div>
                        ) : (
                          <span
                            className={`font-bold tabular ${
                              p.live_price ? "text-emerald-700" : "text-slate-400"
                            }`}
                          >
                            {p.live_price ? formatINR(p.live_price) : "—"}
                          </span>
                        )}
                      </td>

                      {/* Margin (%) */}
                      <td className="px-1.5 py-2 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="flex items-center justify-end">
                            <input
                              type="number"
                              step="0.1"
                              value={inlineDraft.marginPercent}
                              onChange={(e) =>
                                handleDraftChange("marginPercent", e.target.value)
                              }
                              className="w-12 px-1 py-0.5 text-right font-black text-[11px] bg-emerald-50 border border-emerald-400 text-emerald-800 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
                              title="Edit margin % to auto-calculate selling price"
                            />
                            <span className="text-[10px] font-bold text-emerald-700 ml-0.5">%</span>
                          </div>
                        ) : (
                          (() => {
                            const profit = sellingPrice - purchasePrice;
                            const marginPct =
                              sellingPrice > 0
                                ? ((profit / sellingPrice) * 100).toFixed(1)
                                : "0.0";
                            const isGood = Number(marginPct) >= 20;
                            const isWarn =
                              Number(marginPct) > 0 && Number(marginPct) < 20;
                            return (
                              <span
                                title={`Profit: ${formatINR(profit)}`}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-black tabular ${
                                  isGood
                                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200/60"
                                    : isWarn
                                    ? "bg-amber-50 text-amber-800 border border-amber-200/60"
                                    : "bg-rose-50 text-rose-700 border border-rose-200/60"
                                }`}
                              >
                                {marginPct}%
                              </span>
                            );
                          })()
                        )}
                      </td>

                      {/* Stock Value */}
                      <td className="px-1.5 py-2 text-right font-black text-emerald-800 whitespace-nowrap tabular">
                        {isEditing
                          ? formatINR(
                              Math.max(0, Number(inlineDraft.stockQuantity || 0)) *
                                Number(inlineDraft.purchasePrice || 0)
                            )
                          : formatINR(stockValue)}
                      </td>

                      {/* Product Image & Name */}
                      <td className="px-1 py-2 w-32 max-w-[130px]">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <div
                            onClick={() => {
                              setViewProduct(p);
                              setActiveDetailImage(coverImg || null);
                            }}
                            className="w-7 h-7 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer hover:border-emerald-500 transition"
                            title="Click to view full details"
                          >
                            {imgSrc ? (
                              <img loading="lazy" decoding="async"
                                src={imgSrc || undefined}
                                alt=""
                                className="w-full h-full object-contain p-0.5 hover:scale-110 transition-transform duration-200"
                              />
                            ) : (
                              <span className="text-slate-400 font-bold text-[11px]">
                                {p.name.charAt(0)}
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                setViewProduct(p);
                                setActiveDetailImage(coverImg || null);
                              }}
                              className="font-bold text-slate-900 truncate block w-full hover:text-emerald-700 transition text-left text-[11px] leading-snug"
                              title={p.name}
                            >
                              {p.name}
                            </button>
                            <div
                              className="text-[9.5px] text-slate-400 font-medium truncate block w-full"
                              title={p.brand || undefined}
                            >
                              {p.brand || "—"}
                            </div>
                            {qtyInPos(p.id) > 0 && (
                              <span className="mt-0.5 inline-flex items-center rounded-md bg-emerald-100 text-emerald-800 px-1 py-px text-[9px] font-bold" title="Quantity in the POS cart">
                                🛒 {qtyInPos(p.id)}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="px-1 py-2 text-center">
                        {isEditing ? (
                          <select
                            value={inlineDraft.categoryId || ""}
                            onChange={(e) =>
                              handleDraftChange(
                                "categoryId",
                                e.target.value ? Number(e.target.value) : null
                              )
                            }
                            className="px-1 py-1 bg-white border border-emerald-400 rounded-lg text-[11px] font-semibold focus:ring-2 focus:ring-emerald-500 outline-none w-full max-w-[95px]"
                          >
                            <option value="">None</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {getCategoryAlias(c.name, c.alias)} - {c.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            title={p.category?.name ? `Category: ${p.category.name}` : "General"}
                            className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-950 font-black text-[10px] font-mono tracking-wider border border-emerald-300 whitespace-nowrap"
                          >
                            {getCategoryAlias(p.category?.name, (p.category as any)?.alias)}
                          </span>
                        )}
                      </td>

                      {/* Subcategory */}
                      <td className="px-1.5 py-2 max-w-[84px]">
                        {isEditing ? (
                          (() => {
                            const draftCat = categories.find((c) => c.id === inlineDraft.categoryId);
                            const draftSubs = draftCat?.subcategories || [];
                            return (
                              <select
                                value={inlineDraft.subcategoryId || ""}
                                onChange={(e) =>
                                  handleDraftChange(
                                    "subcategoryId",
                                    e.target.value ? Number(e.target.value) : null
                                  )
                                }
                                disabled={!inlineDraft.categoryId || draftSubs.length === 0}
                                className="px-1 py-1 bg-white border border-indigo-300 rounded-lg text-[11px] font-semibold focus:ring-2 focus:ring-indigo-400 outline-none w-full max-w-[84px] disabled:opacity-50"
                              >
                                <option value="">None</option>
                                {draftSubs.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                            );
                          })()
                        ) : p.subcategory?.name ? (
                          <span
                            title={p.subcategory.name}
                            className="inline-block max-w-[80px] truncate px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200/70 text-[10px] font-semibold"
                          >
                            {p.subcategory.name}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile App-Style Card Feed */}
        <div className="md:hidden space-y-3">
          {paginatedProducts.length === 0 ? (
            <div className="p-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
              No products match the selected inventory filter.
            </div>
          ) : (
            paginatedProducts.map((p) => {
              const stock = getProductStock(p);
              const pp = Number(p.purchase_price || 0);
              const sp = Number(p.selling_price || 0);
              const lp = Number(p.live_price || sp);
              const margin = sp > 0 ? (((sp - pp) / sp) * 100).toFixed(1) : "0.0";
              const coverImg = (p.images?.find((i) => i.is_primary) || p.images?.[0])?.url;
              const imgSrc = coverImg ? resolveAssetUrl(coverImg) : null;
              const catName = p.category?.name || "General";

              return (
                <div key={p.id} className="mobile-card flex flex-col gap-3">
                  {/* Top Row: Checkbox + Thumbnail + Title + SKU + Category */}
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIdSet.has(p.id)}
                      onChange={() => toggleSelectRow(p.id)}
                      className="mt-1 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0 cursor-pointer"
                      aria-label={`Select ${p.name}`}
                    />
                    <div
                      onClick={() => {
                        setViewProduct(p);
                        setActiveDetailImage(coverImg || null);
                      }}
                      className="w-14 h-14 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                    >
                      {imgSrc ? (
                        <img decoding="async" src={imgSrc} alt="" className="w-full h-full object-contain p-1" loading="lazy" />
                      ) : (
                        <span className="text-slate-400 font-bold text-base">{p.name.charAt(0)}</span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200/60 uppercase">
                          {catName}
                        </span>
                        {p.subcategory?.name && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200/60">
                            {p.subcategory.name}
                          </span>
                        )}
                        <span className="text-[10px] font-mono text-slate-400 truncate">
                          {p.sku || p.barcode || "—"}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setViewProduct(p);
                          setActiveDetailImage(coverImg || null);
                        }}
                        className="max-w-full text-[13.5px] font-bold text-navy-900 leading-snug text-left line-clamp-2 [overflow-wrap:anywhere] hover:text-emerald-700"
                      >
                        {p.name}
                      </button>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-medium">
                        {[
                          getProductCompany(p),
                          getProductModel(p),
                          getProductBox(p) ? `Box ${getProductBox(p)}` : "",
                          getProductRack(p) ? `Rack ${getProductRack(p)}` : "",
                        ].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </div>

                    {/* SHOW badge */}
                    <div className="flex flex-col items-end shrink-0 gap-1">
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400">Show</span>
                      <VisibilityBadge
                        value={effectiveVisibility(p)}
                        editable={canEditProducts}
                        saving={savingVisibilityId === p.id}
                        onChange={(v) => handleSetVisibility(p, v)}
                        size="md"
                      />
                    </div>
                  </div>

                  {/* Middle Row: Stock Stepper & Status */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Stock Quantity</div>
                      <div className="text-[11px] text-slate-400">
                        Value: <strong className="text-slate-700">{formatINR(Math.max(0, stock) * pp)}</strong>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <DirectStockInput
                        productId={p.id}
                        initialStock={stock}
                        minStock={Number(p.min_stock ?? 5) || 5}
                        isSaving={savingStockId === p.id}
                        onSave={handleDirectStockSave}
                        product={p}
                      />
                    </div>
                  </div>

                  {/* Pricing Row: Purchase, MRG, Selling, Margin % */}
                  <div className="grid grid-cols-4 gap-1.5 pt-1 border-t border-slate-100 text-center">
                    <div className="p-1.5 rounded-lg bg-slate-50">
                      <div className="text-[10px] text-slate-400 font-semibold uppercase">Purchase</div>
                      <div className="text-xs font-bold text-slate-700 tabular">{formatINR(pp)}</div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-teal-50/70 border border-teal-100/80">
                      <div className="text-[10px] text-teal-800 font-semibold uppercase">MRG</div>
                      <div className={`text-xs font-bold tabular ${sp - pp >= 0 ? "text-teal-900" : "text-rose-700"}`}>{formatINR(sp - pp)}</div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-emerald-50/70 border border-emerald-100/80">
                      <div className="text-[10px] text-emerald-800 font-semibold uppercase">Selling</div>
                      <div className="text-xs font-bold text-emerald-900 tabular">{formatINR(sp)}</div>
                    </div>
                    <div className="p-1.5 rounded-lg bg-amber-50/70 border border-amber-100/80">
                      <div className="text-[10px] text-amber-800 font-semibold uppercase">Margin</div>
                      <div className="text-xs font-bold text-amber-900 tabular">{margin}%</div>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="flex items-center justify-between pt-1 text-xs">
                    <button
                      type="button"
                      onClick={() => handleQuickSetLivePrice(p)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-900 active:scale-95"
                    >
                      <span>Live: {formatINR(lp)}</span>
                      <span className="text-slate-400">→ Sync</span>
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStartInlineEdit(p)}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 font-bold text-[11px] hover:bg-blue-100 active:scale-95"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setViewProduct(p);
                          setActiveDetailImage(coverImg || null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold text-[11px] hover:bg-emerald-100 active:scale-95"
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        {/* Real Pagination Controls */}
        {filteredProducts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-2xl border border-slate-200 text-xs">
            <div className="text-slate-500 font-medium">
              Showing <strong>{(page - 1) * pageSize + 1}</strong>–<strong>{Math.min(page * pageSize, filteredProducts.length)}</strong> of <strong>{filteredProducts.length}</strong> products
            </div>
            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="px-2 py-1 rounded-lg border border-slate-200 text-xs font-bold"
              >
                <option value={10}>10 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
                <option value={100}>100 / page</option>
              </select>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 font-bold disabled:opacity-40 cursor-pointer"
              >
                Prev
              </button>
              <span className="font-bold text-slate-700">Page {page} / {totalPages}</span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1 rounded-lg border border-slate-200 font-bold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
        </>
      )}
      </>
      )}

      {/* ============================================================== */}
      {/* 5. VIEW & FULL EDIT PRODUCT DETAIL MODAL (With Photo & Margin)  */}
      {/* ============================================================== */}
      {viewProduct &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 shadow-pop animate-scale-in border border-border space-y-5 max-h-[92dvh] overflow-y-auto">
              {!isEditingView ? (
                /* =================== VIEW MODE =================== */
                <>
                  {/* Modal Header */}
                  <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wider">
                          {viewProduct.category?.name || "General Category"}
                        </span>
                        {viewProduct.subcategory?.name && (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 tracking-wider">
                            {viewProduct.subcategory.name}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            viewProduct.status === "active"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-500 border border-slate-200"
                          }`}
                        >
                          {viewProduct.status === "active" ? "● Live Product" : "○ Offline"}
                        </span>
                      </div>
                      <h3 className="text-lg font-black text-slate-900 tracking-tight leading-snug">
                        {viewProduct.name}
                      </h3>
                      <div className="flex items-center gap-3 text-xs text-slate-400 font-mono">
                        <span>SKU: {viewProduct.sku}</span>
                        {viewProduct.barcode && (
                          <span>• Barcode: {viewProduct.barcode}</span>
                        )}
                        {viewProduct.brand && <span>• Brand: {viewProduct.brand}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFormEditProduct(viewProduct);
                          setViewProduct(null);
                          setShowAddModal(true);
                        }}
                        className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl font-bold text-xs transition cursor-pointer"
                        title="Edit full product attributes, boxes & compatible models"
                      >
                        Specs &amp; Models
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartViewEdit(viewProduct)}
                        className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl font-bold text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                        title="Edit all product details, photo & margin"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        <span>Edit Details</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewProduct(null)}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm transition cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Product Image and Pricing / Stock Overview */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {/* Product Image / Icon Frame */}
                    <div className="space-y-2">
                      <div className="w-full h-60 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-center p-4 relative overflow-hidden group">
                        {activeDetailImage ? (
                          <img loading="lazy" decoding="async"
                            src={resolveAssetUrl(activeDetailImage) || undefined}
                            alt={viewProduct.name}
                            className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-110"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-center p-4">
                            <ProductItemIcon
                              name={viewProduct.name}
                              category={viewProduct.category?.name || viewProduct.brand}
                              sku={viewProduct.sku}
                              size="xl"
                              iconOnly={true}
                              className="mb-2 shadow-xs"
                            />
                            <span className="text-xs font-bold text-slate-700">
                              {viewProduct.category?.name || "Product Category Icon"}
                            </span>
                            <span className="text-[11px] text-slate-400 mt-0.5">
                              No store photo uploaded yet
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Thumbnail Strip (if multiple images exist) */}
                      {viewProduct.images && viewProduct.images.length > 1 && (
                        <div className="flex items-center gap-2 overflow-x-auto py-1">
                          {sortProductImages(viewProduct.images).map((img) => (
                            <button
                              key={img.id}
                              type="button"
                              onClick={() => setActiveDetailImage(img.url)}
                              className={`w-12 h-12 rounded-xl border p-1 bg-white shrink-0 transition overflow-hidden cursor-pointer ${
                                activeDetailImage === img.url
                                  ? "border-emerald-600 ring-2 ring-emerald-500/30"
                                  : "border-slate-200 hover:border-slate-300"
                              }`}
                            >
                              <img loading="lazy" decoding="async"
                                src={resolveAssetUrl(img.url) || undefined}
                                alt=""
                                className="w-full h-full object-contain"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Pricing, Margin & Stock Details */}
                    <div className="space-y-3 text-xs">
                      {/* Stock on Hand Card */}
                      <div className="p-3.5 bg-emerald-50/50 border border-emerald-200/80 rounded-2xl space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-600">Stock Availability:</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-black ${
                              getProductStock(viewProduct) <= 0
                                ? "bg-rose-100 text-rose-700"
                                : getProductStock(viewProduct) <= Number(viewProduct.min_stock || 5)
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {getProductStock(viewProduct) <= 0
                              ? "Out of Stock"
                              : getProductStock(viewProduct) <= Number(viewProduct.min_stock || 5)
                              ? "Low Stock"
                              : "In Stock"}
                          </span>
                        </div>
                        <div className="flex items-baseline justify-between">
                          <span className="text-2xl font-extrabold tracking-tight text-navy-900 tabular">
                            {getProductStock(viewProduct)}{" "}
                            <span className="text-xs font-normal text-slate-500">{viewProduct.unit || "units"} on hand</span>
                          </span>
                          <span className="text-[11px] text-slate-500 font-medium">
                            Min Alert: {viewProduct.min_stock ?? 5} units
                          </span>
                        </div>
                        {viewProduct.category_attributes && Object.keys(viewProduct.category_attributes).length > 0 && (
                          <div className="pt-2 border-t border-emerald-200/70">
                            <div className="text-[10px] font-bold uppercase text-emerald-900 mb-1">Specifications</div>
                            <div className="grid grid-cols-2 gap-1 text-[11px]">
                              {Object.entries(viewProduct.category_attributes).map(([k, v]) => (
                                <div key={k} className="text-slate-700">
                                  <span className="capitalize text-slate-500">{k.replace(/_/g, " ")}:</span> <strong>{String(v)}</strong>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Pricing & Margin Breakdown */}
                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-semibold">Purchase Price (Cost):</span>
                          <span className="font-bold text-slate-800">
                            {formatINR(viewProduct.purchase_price)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-semibold">Selling Price (Retail):</span>
                          <span className="font-black text-emerald-800 text-sm">
                            {formatINR(viewProduct.selling_price)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500 font-semibold">Live Price (Online):</span>
                          <span className="font-bold text-emerald-700">
                            {viewProduct.live_price ? formatINR(viewProduct.live_price) : "(Same as Selling Price)"}
                          </span>
                        </div>
                        {viewProduct.mrp && viewProduct.mrp > viewProduct.selling_price && (
                          <div className="flex items-center justify-between text-slate-400">
                            <span>MRP:</span>
                            <span className="line-through">{formatINR(viewProduct.mrp)}</span>
                          </div>
                        )}
                        <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                          <span className="font-bold text-slate-700">Gross Margin:</span>
                          <div className="text-right">
                            {(() => {
                              const pp = Number(viewProduct.purchase_price || 0);
                              const sp = Number(viewProduct.selling_price || 0);
                              const profit = sp - pp;
                              const pct = sp > 0 ? ((profit / sp) * 100).toFixed(1) : "0.0";
                              return (
                                <div>
                                  <span className="font-black text-emerald-700 text-sm">{pct}%</span>
                                  <span className="text-[11px] text-slate-500 ml-1">
                                    ({formatINR(profit)}/unit)
                                  </span>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                        <div className="flex items-center justify-between text-slate-600">
                          <span className="font-semibold">Total Stock Value:</span>
                          <span className="font-black text-slate-900">
                            {formatINR(
                              Math.max(0, getProductStock(viewProduct)) *
                                Number(viewProduct.purchase_price || 0)
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Catalog Visibility Toggle in Modal */}
                      <div className="flex items-center justify-between gap-3 p-3 bg-white border border-slate-200 rounded-2xl shadow-xs">
                        <div className="min-w-0">
                          <div className="font-bold text-slate-800">Show in</div>
                          <div className="text-[10px] text-slate-500">
                            {VISIBILITY_META[effectiveVisibility(viewProduct)].hint}
                          </div>
                        </div>
                        <VisibilityBadge
                          value={effectiveVisibility(viewProduct)}
                          editable={canEditProducts}
                          saving={savingVisibilityId === viewProduct.id}
                          onChange={(v) => handleSetVisibility(viewProduct, v)}
                          size="md"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Description (if available) */}
                  {viewProduct.description && (
                    <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-2xl text-xs text-slate-600">
                      <span className="font-bold text-slate-800 block mb-1">Product Description:</span>
                      <p className="leading-relaxed">{viewProduct.description}</p>
                    </div>
                  )}

                  {/* Product Movement Audit History */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                      Recent Stock Movements for this Product
                    </h4>
                    {(() => {
                      const prodMovements = history.filter(
                        (m: any) => m.product_id === viewProduct.id
                      );
                      if (prodMovements.length === 0) {
                        return (
                          <div className="p-4 bg-slate-50 rounded-xl text-center text-xs text-slate-400">
                            No recent inventory movements recorded for this item.
                          </div>
                        );
                      }
                      return (
                        <div className="border border-slate-200 rounded-xl overflow-hidden max-h-44 overflow-y-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-50 text-[10px] font-bold text-slate-500 uppercase">
                              <tr>
                                <th className="p-2">Date</th>
                                <th className="p-2">Type</th>
                                <th className="p-2 text-center">Change</th>
                                <th className="p-2">Notes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-[11px]">
                              {prodMovements.slice(0, 10).map((m: any) => {
                                const qty = Number(m.quantity || 0);
                                const isInc = [
                                  "opening",
                                  "purchase",
                                  "customer_return",
                                  "transfer_in",
                                ].includes((m.type || m.movement_type || "").toLowerCase());
                                return (
                                  <tr key={m.id} className="hover:bg-slate-50/80">
                                    <td className="p-2 text-slate-500 font-mono">
                                      {new Date(m.created_at || m.createdAt).toLocaleDateString(
                                        "en-IN"
                                      )}
                                    </td>
                                    <td className="p-2 font-bold capitalize text-slate-700">
                                      {m.type || m.movement_type}
                                    </td>
                                    <td
                                      className={`p-2 text-center font-black ${
                                        isInc ? "text-emerald-700" : "text-rose-600"
                                      }`}
                                    >
                                      {isInc ? `+${qty}` : `-${qty}`}
                                    </td>
                                    <td className="p-2 text-slate-500 truncate max-w-xs">
                                      {m.notes || m.reference_code || "—"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Modal Actions */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!isPosVisible(viewProduct)}
                        onClick={() => {
                          addItemToPos(viewProduct, 1);
                          setToastMsg(`✓ Added "${viewProduct.name}" to POS cart`);
                        }}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-emerald-600"
                        title={isPosVisible(viewProduct) ? "Add this product to Current POS Bill" : "Not available in POS billing — change SHOW to BOTH or POS"}
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="9" cy="21" r="1" />
                          <circle cx="20" cy="21" r="1" />
                          <path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6" />
                        </svg>
                        <span>{qtyInPos(viewProduct.id) > 0 ? `✓ Added (${qtyInPos(viewProduct.id)})` : "Add to Cart"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleStartViewEdit(viewProduct)}
                        className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        <span>✏️ Edit Details</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(viewProduct)}
                        className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer"
                        title="Delete or Deactivate Product"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        </svg>
                        <span>Delete</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setViewProduct(null)}
                      className="px-5 py-2 bg-slate-900 hover:bg-black text-white font-bold rounded-xl text-xs transition cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </>
              ) : (
                /* =================== EDIT MODE =================== */
                <form onSubmit={handleSaveViewEdit} className="space-y-4">
                  {/* Modal Header for Edit */}
                  <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                    <div>
                      <h3 className="text-lg font-black text-slate-900 tracking-tight flex items-center gap-2">
                        <span>✏️</span>
                        <span>Edit Product Details & Photo</span>
                      </h3>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">
                        Product: {viewProduct.name} ({viewProduct.sku})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditingView(false);
                        }}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs transition cursor-pointer"
                      >
                        Cancel Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setViewProduct(null);
                          setIsEditingView(false);
                        }}
                        className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center font-bold text-sm transition cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {/* Product Photos: multiple upload, 1st/2nd/3rd order, cover, replace, delete */}
                  <div className="p-3 bg-emerald-50/40 border border-emerald-200 rounded-2xl">
                    <div className="flex items-center justify-between mb-1 px-1">
                      <span className="text-xs font-bold text-slate-700">Product Photos</span>
                      <span className="text-[11px] text-slate-500">Select several photos at once · 1st photo is the cover</span>
                    </div>
                    <ProductPhotos
                      compact
                      productId={viewProduct.id}
                      images={viewProduct.images || []}
                      onChange={(images) => {
                        const ordered = sortProductImages(images);
                        setViewProduct((p) => (p ? { ...p, images: ordered } : p));
                        setProducts((prev) => prev.map((x) => (x.id === viewProduct.id ? { ...x, images: ordered } : x)));
                        setActiveDetailImage(ordered[0]?.url || null);
                      }}
                    />
                  </div>

                  {/* Basic Details: Name, Category, Subcategory */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                    <div className="sm:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">
                        Product Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={viewEditForm.name}
                        onChange={(e) => handleViewEditFieldChange("name", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="e.g. Amul Butter 500g"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Category</label>
                      <select
                        value={viewEditForm.category_id || ""}
                        onChange={(e) =>
                          handleViewEditFieldChange(
                            "category_id",
                            e.target.value ? Number(e.target.value) : null
                          )
                        }
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                      >
                        <option value="">General / None</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Subcategory</label>
                      {(() => {
                        const selectedViewCat = categories.find((c) => c.id === viewEditForm.category_id);
                        const subList = selectedViewCat?.subcategories || [];
                        return (
                          <select
                            value={viewEditForm.subcategory_id || ""}
                            onChange={(e) =>
                              handleViewEditFieldChange(
                                "subcategory_id",
                                e.target.value ? Number(e.target.value) : null
                              )
                            }
                            disabled={!viewEditForm.category_id || subList.length === 0}
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer disabled:opacity-50"
                          >
                            <option value="">None</option>
                            {subList.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        );
                      })()}
                    </div>
                  </div>

                  {/* SKU, Barcode, Brand */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">SKU</label>
                      <input
                        type="text"
                        value={viewEditForm.sku}
                        onChange={(e) => handleViewEditFieldChange("sku", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="SKU-1001"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Barcode</label>
                      <input
                        type="text"
                        value={viewEditForm.barcode}
                        onChange={(e) => handleViewEditFieldChange("barcode", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="8901030383741"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Company / Brand</label>
                      <input
                        type="text"
                        value={viewEditForm.brand}
                        onChange={(e) => handleViewEditFieldChange("brand", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="e.g. Oppo, Vivo, Realme"
                      />
                    </div>
                  </div>

                  {/* Box, Rack, Model */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Box</label>
                      <input
                        type="text"
                        value={viewEditForm.box}
                        onChange={(e) => handleViewEditFieldChange("box", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono uppercase text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="e.g. 01"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Rack</label>
                      <input
                        type="text"
                        value={viewEditForm.rack}
                        onChange={(e) => handleViewEditFieldChange("rack", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono uppercase text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="e.g. 01"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Model (comma-separated)</label>
                      <input
                        type="text"
                        value={viewEditForm.model}
                        onChange={(e) => handleViewEditFieldChange("model", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="e.g. OPP11, Vivo11, RE112"
                      />
                    </div>
                  </div>

                  {/* Pricing & Real-Time Margin Auto-Calculator */}
                  <div className="p-4 bg-emerald-50/30 border border-emerald-200 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-black text-xs text-emerald-900">
                        <span>💰</span>
                        <span>Pricing & Margin Calculator</span>
                      </div>
                      <span className="text-[10px] text-emerald-700 font-medium">
                        Change margin % or selling price to auto-calculate
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">
                          Purchase Price (Cost ₹)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={viewEditForm.purchase_price}
                          onChange={(e) => handleViewEditFieldChange("purchase_price", e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-emerald-800 block mb-1">
                          Selling Price (Retail ₹)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={viewEditForm.selling_price}
                          onChange={(e) => handleViewEditFieldChange("selling_price", e.target.value)}
                          className="w-full px-3 py-2 border border-emerald-300 bg-white rounded-xl font-black text-emerald-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-emerald-800 block mb-1">
                          Gross Margin (%)
                        </label>
                        <div className="relative">
                          <input
                            type="number"
                            step="0.1"
                            value={viewEditForm.margin_percent}
                            onChange={(e) => handleViewEditFieldChange("margin_percent", e.target.value)}
                            className="w-full px-3 py-2 pr-7 border border-emerald-300 bg-white rounded-xl font-black text-emerald-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                          />
                          <span className="absolute right-2.5 top-2 font-black text-xs text-emerald-700 pointer-events-none">
                            %
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="font-bold text-emerald-800 block mb-1 flex items-center justify-between">
                        <span>Live Price (Online Rate ₹)</span>
                        {viewEditForm.selling_price && (
                          <button
                            type="button"
                            onClick={() =>
                              handleViewEditFieldChange("live_price", viewEditForm.selling_price)
                            }
                            className="text-[10px] text-emerald-700 hover:text-emerald-900 bg-emerald-100/80 hover:bg-emerald-200 px-2 py-0.5 rounded font-bold transition flex items-center gap-1 cursor-pointer border border-emerald-300"
                            title="Copy Selling Price into Live Price"
                          >
                            <span>Copy Selling Price</span>
                            <span>→</span>
                          </button>
                        )}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Leave blank to use Selling Price"
                        value={viewEditForm.live_price}
                        onChange={(e) => handleViewEditFieldChange("live_price", e.target.value)}
                        className="w-full px-3 py-2 border border-emerald-300 bg-white rounded-xl font-bold text-emerald-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>

                    {/* Dynamic Calculation Callout */}
                    <div className="flex items-center justify-between p-2.5 bg-white border border-emerald-200/80 rounded-xl text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-500 font-semibold">Profit per unit:</span>
                        <span className="font-black text-emerald-700 text-sm">
                          ₹
                          {(
                            Math.max(
                              0,
                              Number(viewEditForm.selling_price || 0) -
                                Number(viewEditForm.purchase_price || 0)
                            )
                          ).toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500 text-[11px]">Margin Health:</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            Number(viewEditForm.margin_percent || 0) >= 20
                              ? "bg-emerald-100 text-emerald-800"
                              : Number(viewEditForm.margin_percent || 0) > 0
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {Number(viewEditForm.margin_percent || 0) >= 20
                            ? "Healthy Margin"
                            : Number(viewEditForm.margin_percent || 0) > 0
                            ? "Low Margin"
                            : "No / Negative Margin"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* MRP, Min Stock Alert & Status */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">MRP (Optional ₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={viewEditForm.mrp}
                        onChange={(e) => handleViewEditFieldChange("mrp", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-medium text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                        placeholder="e.g. 100"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Min Stock Alert</label>
                      <input
                        type="number"
                        min="0"
                        value={viewEditForm.min_stock}
                        onChange={(e) => handleViewEditFieldChange("min_stock", e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Catalog Status</label>
                      <select
                        value={viewEditForm.status}
                        onChange={(e) => handleViewEditFieldChange("status", e.target.value as any)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none cursor-pointer"
                      >
                        <option value="active">Active (Live in Shop)</option>
                        <option value="inactive">Inactive (Offline)</option>
                      </select>
                    </div>
                  </div>

                  {/* Description */}
                  <div className="text-xs">
                    <label className="font-bold text-slate-700 block mb-1">Product Description</label>
                    <textarea
                      rows={2}
                      value={viewEditForm.description}
                      onChange={(e) => handleViewEditFieldChange("description", e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                      placeholder="Add details, size, weight, packaging notes..."
                    />
                  </div>

                  {/* Actions (Footer) */}
                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={savingViewEdit}
                      onClick={() => {
                        setIsEditingView(false);
                      }}
                      className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingViewEdit}
                      className="px-6 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold rounded-xl text-xs transition flex items-center gap-2 shadow-xs cursor-pointer"
                    >
                      {savingViewEdit ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Saving Changes...</span>
                        </>
                      ) : (
                        <>
                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>Save Product Changes</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* ============================================================== */}
      {/* 6. OTHER MODALS: Stock Movement, Add Product, Edit Product, CSV */}
      {/* ============================================================== */}

      {/* Stock Movement / Adjustment Modal */}
      {showAdjustModal && selectedProduct &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-pop animate-scale-in max-h-[92dvh] overflow-y-auto border border-border space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="font-black text-slate-900 text-sm">
                  Stock Movement & Adjustment
                </h3>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  {selectedProduct.name} ({selectedProduct.sku})
                </p>
              </div>
              <button
                onClick={() => setShowAdjustModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            {adjustError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {adjustError}
              </div>
            )}

            <form onSubmit={handleSaveAdjustment} className="space-y-3.5 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl flex items-center justify-between">
                <span className="font-semibold text-slate-600">
                  Current Stock on Hand:
                </span>
                <span className="font-black text-sm text-slate-900">
                  {getProductStock(selectedProduct)} units
                </span>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Adjustment Reason:
                </label>
                <select
                  value={adjustReason}
                  onChange={(e: any) => setAdjustReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-semibold"
                >
                  <option value="count">
                    Count Correction (Physical count differs)
                  </option>
                  <option value="damaged">
                    Damaged / Expired (Removes stock)
                  </option>
                  <option value="return">
                    Customer Return (Adds stock back)
                  </option>
                  <option value="other">Other Reason</option>
                </select>
              </div>

              {adjustReason === "count" && (
                <div className="flex gap-2 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setAdjustMode("change")}
                    className={`flex-1 py-1 rounded-lg font-bold text-xs transition ${
                      adjustMode === "change"
                        ? "bg-white text-emerald-800 shadow-xs"
                        : "text-slate-500"
                    }`}
                  >
                    Adjust by Delta (+ / -)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustMode("set")}
                    className={`flex-1 py-1 rounded-lg font-bold text-xs transition ${
                      adjustMode === "set"
                        ? "bg-white text-emerald-800 shadow-xs"
                        : "text-slate-500"
                    }`}
                  >
                    Set Counted Total
                  </button>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {adjustMode === "set"
                    ? "New Total Counted Quantity:"
                    : "Quantity to Adjust:"}
                </label>
                <input
                  type="number"
                  step="1"
                  required
                  value={adjustQuantity}
                  onChange={(e) => setAdjustQuantity(e.target.value)}
                  placeholder={
                    adjustMode === "set" ? "e.g. 50" : "e.g. 5 or -2"
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Audit Notes / Explanation:
                </label>
                <textarea
                  rows={2}
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="e.g. Annual stock audit verification or damaged box..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAdjustModal(false)}
                  className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustSaving}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#047857] hover:bg-emerald-700 rounded-xl shadow-xs"
                >
                  {adjustSaving ? "Saving..." : "Record Movement"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Unified Add / Edit Product Master Modal */}
      <ProductFormModal
        open={showAddModal}
        onClose={() => {
          setShowAddModal(false);
          setFormEditProduct(null);
        }}
        onSaved={() => {
          setToastMsg(formEditProduct ? "✓ Product updated successfully" : "✓ Product created successfully");
          loadData();
        }}
        categories={categories}
        shopId={effectiveShopId || shopId || undefined}
        editProduct={formEditProduct}
      />

      {/* Unified Excel / CSV Import Wizard Modal */}
      <ProductImportWizardModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={() => {
          setToastMsg("✓ Products imported successfully");
          loadData();
        }}
        categories={categories}
        shopId={effectiveShopId || shopId || undefined}
      />
      {/* Delete Confirmation Modal */}
      {productToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-pop max-h-[92dvh] overflow-y-auto border border-border space-y-4 animate-scale-up">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="3 6 5 6 21 6" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    <line x1="10" y1="11" x2="10" y2="17" />
                    <line x1="14" y1="11" x2="14" y2="17" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Delete / Deactivate Product
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Choose how you want to handle <strong className="text-slate-800">{productToDelete.name}</strong> ({productToDelete.sku}).
                  </p>
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1.5 text-slate-600">
                <div className="flex justify-between">
                  <span>Current Stock:</span>
                  <span className="font-bold text-slate-900">{getProductStock(productToDelete)} units</span>
                </div>
                <div className="flex justify-between">
                  <span>Selling Price:</span>
                  <span className="font-bold text-emerald-700">{formatINR(productToDelete.selling_price)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Current Status:</span>
                  <span className="font-bold capitalize">{productToDelete.status}</span>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  disabled={deletingProduct}
                  onClick={() => handleConfirmDelete(true)}
                  className="w-full py-2.5 px-4 bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white font-bold rounded-xl text-xs transition flex items-center justify-center gap-2 shadow-xs disabled:opacity-50"
                >
                  <span>🗑️ Permanently Delete Product</span>
                </button>

                <button
                  type="button"
                  disabled={deletingProduct}
                  onClick={() => handleConfirmDelete(false)}
                  className="w-full py-2.5 px-4 bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold rounded-xl text-xs transition flex items-center justify-center gap-2 border border-amber-200 disabled:opacity-50"
                >
                  <span>⏸️ Deactivate / Set Offline (Retain Ledger)</span>
                </button>

                <button
                  type="button"
                  disabled={deletingProduct}
                  onClick={() => setProductToDelete(null)}
                  className="w-full py-2 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-xs transition"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* CUSTOM EXPORT MODAL */}
      {showExportModal &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
            <div className="bg-white rounded-3xl shadow-pop border border-border w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden animate-scale-in">
              {/* Header */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-gradient-to-r from-emerald-50/70 to-white">
                <div>
                  <h2 className="text-base font-black text-slate-900">Export Inventory Data</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Choose which rows, columns, and file format to download.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center cursor-pointer"
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>

              {/* Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
                {/* 1. Row Scope */}
                <div className="space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                    1. Select Rows to Export
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setExportScope("filtered")}
                      className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                        exportScope === "filtered"
                          ? "border-emerald-600 bg-emerald-50/60 ring-1 ring-emerald-500"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="font-bold text-slate-900">Filtered Results</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <strong className="text-emerald-800">{filteredProducts.length}</strong> products matching active filters
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExportScope("all")}
                      className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                        exportScope === "all"
                          ? "border-emerald-600 bg-emerald-50/60 ring-1 ring-emerald-500"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="font-bold text-slate-900">Complete Inventory</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <strong className="text-emerald-800">{products.length}</strong> total catalog products
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={selectedRowIds.length === 0}
                      onClick={() => setExportScope("selected")}
                      className={`p-3 rounded-2xl border text-left transition ${
                        selectedRowIds.length === 0
                          ? "border-slate-200 bg-slate-50/60 opacity-50 cursor-not-allowed"
                          : exportScope === "selected"
                          ? "border-emerald-600 bg-emerald-50/60 ring-1 ring-emerald-500 cursor-pointer"
                          : "border-slate-200 hover:bg-slate-50 cursor-pointer"
                      }`}
                    >
                      <div className="font-bold text-slate-900">Selected Rows Only</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {selectedRowIds.length > 0 ? (
                          <>
                            <strong className="text-emerald-800">{selectedRowIds.length}</strong> checked row(s)
                          </>
                        ) : (
                          "Check boxes in table first"
                        )}
                      </div>
                    </button>
                  </div>
                </div>

                {/* 2. Field Picker + Presets */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                      2. Select Fields ({exportColumns.length} of {EXPORT_COLUMNS.length})
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExportColumns(CORE_13_EXPORT_KEYS)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 font-bold text-[11px] hover:bg-emerald-100 cursor-pointer"
                      >
                        Core 13 (Re-Import)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExportColumns([
                            ...CORE_13_EXPORT_KEYS,
                            "margin_percent",
                            "stock_value",
                          ])
                        }
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                      >
                        Complete (+ Margin & Value)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExportColumns([
                            "name",
                            "sku",
                            "category",
                            "stock",
                            "purchase_price",
                            "selling_price",
                            "live_price",
                          ])
                        }
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                      >
                        Price & Stock
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportColumns(EXPORT_COLUMNS.map((c) => c.key))}
                        className="px-2 py-1 rounded-lg text-emerald-700 font-bold text-[11px] hover:bg-emerald-50 cursor-pointer"
                      >
                        All
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportColumns([])}
                        className="px-2 py-1 rounded-lg text-slate-500 font-bold text-[11px] hover:bg-slate-100 cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    {EXPORT_COLUMNS.map((col) => {
                      const checked = exportColumns.includes(col.key);
                      return (
                        <label
                          key={col.key}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition ${
                            checked
                              ? "bg-white border-emerald-300 text-slate-900 shadow-2xs"
                              : "bg-transparent border-transparent text-slate-500 hover:bg-white/70"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setExportColumns((prev) =>
                                prev.includes(col.key)
                                  ? prev.filter((k) => k !== col.key)
                                  : EXPORT_COLUMNS.map((c) => c.key).filter(
                                      (k) => k === col.key || prev.includes(k)
                                    )
                              )
                            }
                            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span className="truncate">{col.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Format & Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1.5">
                      3. File Format
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setExportFormat("xlsx")}
                        className={`flex-1 py-2 px-3 rounded-xl border font-bold text-xs cursor-pointer ${
                          exportFormat === "xlsx"
                            ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        Excel (.xlsx)
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportFormat("csv")}
                        className={`flex-1 py-2 px-3 rounded-xl border font-bold text-xs cursor-pointer ${
                          exportFormat === "csv"
                            ? "border-emerald-600 bg-emerald-50 text-emerald-900"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        CSV (.csv)
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col justify-end">
                    {exportFormat === "xlsx" && (
                      <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 font-semibold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={exportAutoFilter}
                          onChange={(e) => setExportAutoFilter(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Enable Excel Header AutoFilter</span>
                      </label>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-600 font-medium">
                  Ready:{" "}
                  <strong className="text-slate-900 tabular">{exportTargetProducts.length}</strong> row(s) ×{" "}
                  <strong className="text-slate-900 tabular">{exportColumns.length}</strong> field(s) · Empty values kept blank
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowExportModal(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={exportTargetProducts.length === 0 || exportColumns.length === 0}
                    onClick={handleRunCustomExport}
                    className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    ⬇ Download {exportFormat.toUpperCase()}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
