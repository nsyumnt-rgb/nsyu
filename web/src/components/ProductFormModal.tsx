import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createProduct, updateProduct } from "../api/products";
import { listSuppliers } from "../api/suppliers";
import { apiErrorMessage } from "../api/client";
import { PRODUCT_UNITS, resolveCategoryDef } from "../utils/mobileCategories";
import type { Category, Product, Supplier } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  categories: Category[];
  shopId?: number;
  editProduct?: Product | null;
}

export default function ProductFormModal({ open, onClose, onSaved, categories, shopId, editProduct }: Props) {
  const isEdit = Boolean(editProduct);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  const [name, setName] = useState("");
  const [productCode, setProductCode] = useState("");
  const [sku, setSku] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [subcategoryId, setSubcategoryId] = useState<string>("");
  const [brand, setBrand] = useState("");
  const [boxNumber, setBoxNumber] = useState("");
  const [rackNumber, setRackNumber] = useState("");
  const [modelName, setModelName] = useState("");
  const [barcode, setBarcode] = useState("");
  const [unit, setUnit] = useState("PCS");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [sellingPrice, setSellingPrice] = useState("");
  const [livePrice, setLivePrice] = useState("");
  const [openingStock, setOpeningStock] = useState("0");
  const [minStock, setMinStock] = useState("5");
  const [maxStock, setMaxStock] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [status, setStatus] = useState<"active" | "inactive">("active");
  const [description, setDescription] = useState("");
  const [categoryAttributes, setCategoryAttributes] = useState<Record<string, any>>({});

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    listSuppliers().then((r) => setSuppliers(r.data?.data || [])).catch(() => {});

    if (editProduct) {
      setName(editProduct.name || "");
      setProductCode(editProduct.product_code || "");
      setSku(editProduct.sku || "");
      setCategoryId(editProduct.category_id ? String(editProduct.category_id) : "");
      setSubcategoryId(editProduct.subcategory_id ? String(editProduct.subcategory_id) : "");
      setBrand(String(editProduct.category_attributes?.company || editProduct.brand || ""));
      setBoxNumber(String(editProduct.category_attributes?.box || editProduct.category_attributes?.box_number || ""));
      setRackNumber(String(editProduct.category_attributes?.rack || editProduct.category_attributes?.rack_number || ""));
      setModelName(String(editProduct.category_attributes?.model || ""));
      setBarcode(editProduct.barcode || "");
      setUnit(editProduct.unit || "PCS");
      setPurchasePrice(String(editProduct.purchase_price ?? 0));
      setSellingPrice(String(editProduct.selling_price ?? 0));
      setLivePrice(editProduct.live_price ? String(editProduct.live_price) : "");
      setOpeningStock(String(editProduct.opening_stock ?? 0));
      setMinStock(String(editProduct.min_stock ?? 5));
      setMaxStock(editProduct.max_stock ? String(editProduct.max_stock) : "");
      setSupplierId(editProduct.supplier_id ? String(editProduct.supplier_id) : "");
      setStatus(editProduct.status === "inactive" ? "inactive" : "active");
      setDescription(editProduct.description || "");
      setCategoryAttributes(editProduct.category_attributes || {});
    } else {
      setName("");
      setProductCode("");
      setSku("");
      setCategoryId("");
      setSubcategoryId("");
      setBrand("");
      setBoxNumber("");
      setRackNumber("");
      setModelName("");
      setBarcode("");
      setUnit("PCS");
      setPurchasePrice("");
      setSellingPrice("");
      setLivePrice("");
      setOpeningStock("0");
      setMinStock("5");
      setMaxStock("");
      setSupplierId("");
      setStatus("active");
      setDescription("");
      setCategoryAttributes({});
    }
    setError(null);
  }, [open, editProduct]);

  const selectedCategory = categories.find((c) => c.id === Number(categoryId));
  const categoryDef = resolveCategoryDef(selectedCategory?.name);
  const subcategories = selectedCategory?.subcategories || [];

  const ppNum = Number(purchasePrice || 0);
  const spNum = Number(sellingPrice || 0);
  const marginPct = spNum > 0 ? (((spNum - ppNum) / spNum) * 100).toFixed(1) : "0.0";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !sku.trim()) {
      setError("Product Name and SKU are required.");
      return;
    }
    const cleanComma = (raw: string, upper = false) =>
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => (upper ? s.toUpperCase() : s))
        .join(", ");

    const normCompany = cleanComma(brand);
    const normBox = cleanComma(boxNumber, true);
    const normRack = cleanComma(rackNumber, true);
    const normModel = cleanComma(modelName);

    const mergedAttrs: Record<string, any> = { ...categoryAttributes };
    if (normBox) mergedAttrs.box = normBox;
    else delete mergedAttrs.box;
    if (normRack) mergedAttrs.rack = normRack;
    else delete mergedAttrs.rack;
    if (normCompany) mergedAttrs.company = normCompany;
    else delete mergedAttrs.company;
    if (normModel) mergedAttrs.model = normModel;
    else if (!mergedAttrs.model) delete mergedAttrs.model;

    if (categoryDef) {
      for (const f of categoryDef.fields) {
        if (f.required && !String(mergedAttrs[f.key] || "").trim()) {
          setError(`${f.label} is required for ${selectedCategory?.name}`);
          return;
        }
      }
    }

    setSaving(true);
    setError(null);
    try {
      const payload: any = {
        name: name.trim(),
        product_code: productCode.trim() || undefined,
        sku: sku.trim(),
        category_id: categoryId ? Number(categoryId) : null,
        subcategory_id: subcategoryId ? Number(subcategoryId) : null,
        brand: normCompany ? normCompany.slice(0, 100) : undefined,
        barcode: barcode.trim() || undefined,
        unit,
        purchase_price: Number(purchasePrice || 0),
        selling_price: Number(sellingPrice || 0),
        live_price: livePrice.trim() ? Number(livePrice) : null,
        min_stock: Number(minStock || 0),
        max_stock: maxStock.trim() ? Number(maxStock) : null,
        supplier_id: supplierId ? Number(supplierId) : null,
        status,
        description: description.trim() || undefined,
        category_attributes: mergedAttrs,
      };

      if (isEdit && editProduct) {
        await updateProduct(editProduct.id, payload);
      } else {
        const qty = Number(openingStock || 0);
        if (shopId && qty > 0) {
          payload.opening_stock = { shopId, quantity: qty };
        }
        await createProduct(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to save product"));
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-navy-950/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-3xl shadow-pop border border-border w-full max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden animate-scale-in">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-slate-900">
              {isEdit ? `Edit Product: ${editProduct?.name}` : "Add New Mobile Shop Product"}
            </h3>
            <p className="text-xs text-slate-500">Unified Product Master with dynamic category attributes.</p>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold cursor-pointer">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {error && <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">⚠️ {error}</div>}

          {/* Core Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">Product Name *</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. iPhone 15 Tempered Glass" className="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">SKU (Unique) *</label>
              <input type="text" required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="e.g. TG-001" className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Product Code</label>
              <input type="text" value={productCode} onChange={(e) => setProductCode(e.target.value)} placeholder="Auto if empty" className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Category *</label>
              <select
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setSubcategoryId("");
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              >
                <option value="">Select Category...</option>
                {categories.filter((c) => c.status === "active").map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Subcategory</label>
              <select value={subcategoryId} onChange={(e) => setSubcategoryId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                <option value="">None</option>
                {subcategories.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Company (comma-separated)</label>
              <input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Oppo, Vivo, Realme" className="w-full px-3 py-2 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Model (comma-separated)</label>
              <input
                type="text"
                value={modelName}
                onChange={(e) => {
                  const v = e.target.value;
                  setModelName(v);
                  setCategoryAttributes((prev) => ({ ...prev, model: v }));
                }}
                placeholder="e.g. OPP11, Vivo11, RE112"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Box</label>
              <input type="text" value={boxNumber} onChange={(e) => setBoxNumber(e.target.value)} placeholder="e.g. 01" className="w-full px-3 py-2 rounded-xl border border-slate-200 uppercase font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Rack</label>
              <input type="text" value={rackNumber} onChange={(e) => setRackNumber(e.target.value)} placeholder="e.g. 01" className="w-full px-3 py-2 rounded-xl border border-slate-200 uppercase font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Barcode (Optional)</label>
              <input type="text" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder="Optional UPC/EAN" className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Unit of Measurement</label>
              <select value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200">
                {PRODUCT_UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Pricing & Stock */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Purchase Price (₹) *</label>
              <input type="number" step="0.01" min="0" required value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Selling Price (₹) *</label>
              <input type="number" step="0.01" min="0" required value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Live Price (₹)</label>
              <input type="number" step="0.01" min="0" value={livePrice} onChange={(e) => setLivePrice(e.target.value)} placeholder="Online rate" className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Margin (%)</label>
              <div className="px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 font-black tabular">
                {marginPct}%
              </div>
            </div>

            {!isEdit && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">Opening Stock</label>
                <input type="number" min="0" value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-bold" />
              </div>
            )}
            <div>
              <label className="block font-bold text-slate-700 mb-1">Minimum Stock</label>
              <input type="number" min="0" value={minStock} onChange={(e) => setMinStock(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Maximum Stock</label>
              <input type="number" min="0" value={maxStock} onChange={(e) => setMaxStock(e.target.value)} placeholder="Optional" className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white" />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Supplier</label>
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="">None</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Show / Hide Status</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as any)} className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white">
                <option value="active">Show (Active)</option>
                <option value="inactive">Hide (Inactive)</option>
              </select>
            </div>
          </div>

          {/* Dynamic Category-Specific Attributes */}
          {categoryDef && categoryDef.fields.length > 0 && (
            <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-200 space-y-3">
              <div className="text-xs font-black text-emerald-950">
                {categoryDef.icon} {selectedCategory?.name} Specifications
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {categoryDef.fields.map((f) => (
                  <div key={f.key}>
                    <label className="block font-bold text-slate-700 mb-1">
                      {f.label} {f.required ? "*" : ""}
                    </label>
                    {f.type === "select" && f.options ? (
                      <select
                        value={categoryAttributes[f.key] || ""}
                        onChange={(e) => setCategoryAttributes((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white"
                      >
                        <option value="">Select...</option>
                        {f.options.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={f.type === "number" ? "number" : "text"}
                        value={categoryAttributes[f.key] || ""}
                        onChange={(e) => setCategoryAttributes((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        placeholder={f.placeholder}
                        className="w-full px-3 py-2 rounded-xl border border-emerald-200 bg-white"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block font-bold text-slate-700 mb-1">Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional product notes..." className="w-full px-3 py-2 rounded-xl border border-slate-200 resize-none" />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-6 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-xs disabled:opacity-50 cursor-pointer">
              {saving ? "Saving..." : isEdit ? "Update Product" : "Create Product"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
