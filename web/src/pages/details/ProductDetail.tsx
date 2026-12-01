import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  getProduct,
  createProductVariant,
  updateProductVariant,
  deleteProductVariant,
  type CreateVariantPayload,
} from "../../api/products";
import ReferenceLink from "../../components/ReferenceLink";
import ProductPhotos from "../../components/ProductPhotos";
import { usePermission } from "../../hooks/usePermission";

export default function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { can } = usePermission();

  const [product, setProduct] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Variant Matrix State
  const [variants, setVariants] = useState<any[]>([]);
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [editingVariant, setEditingVariant] = useState<any | null>(null);
  const [variantForm, setVariantForm] = useState<CreateVariantPayload>({
    title: "",
    sku: "",
    barcode: "",
    option1_name: "Size",
    option1_value: "",
    option2_name: "Color",
    option2_value: "",
    option3_name: "",
    option3_value: "",
    selling_price: 0,
    mrp: 0,
    current_stock: 0,
    status: "active",
  });
  const [variantBusy, setVariantBusy] = useState(false);
  const [variantErr, setVariantErr] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setError(null);
    getProduct(id)
      .then((res) => {
        if (res.data.success && res.data.data) {
          setProduct(res.data.data);
          setVariants(res.data.data.variants || []);
        } else {
          setError("Product not found");
        }
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Failed to load product details");
      })
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="w-10 h-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-sm font-medium text-slate-500">Loading product details...</p>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center max-w-lg mx-auto mt-8 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 mx-auto flex items-center justify-center mb-3">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        </div>
        <h3 className="text-lg font-bold text-slate-800 mb-1">Product Not Found</h3>
        <p className="text-sm text-slate-500 mb-6">{error || `No product matching ID "${id}" was found.`}</p>
        <button
          onClick={() => navigate("/app/products")}
          className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-800 transition-colors"
        >
          Back to Products
        </button>
      </div>
    );
  }

  function openAddVariantModal() {
    setEditingVariant(null);
    setVariantErr(null);
    setVariantForm({
      title: "",
      sku: `${product?.sku || "SKU"}-V${(variants.length + 1).toString().padStart(2, "0")}`,
      barcode: "",
      option1_name: "Size",
      option1_value: "",
      option2_name: "Color",
      option2_value: "",
      option3_name: "",
      option3_value: "",
      selling_price: Number(product?.selling_price || 0),
      mrp: Number(product?.mrp || 0),
      current_stock: 0,
      status: "active",
    });
    setVariantModalOpen(true);
  }

  function openEditVariantModal(v: any) {
    setEditingVariant(v);
    setVariantErr(null);
    setVariantForm({
      title: v.title || "",
      sku: v.sku || "",
      barcode: v.barcode || "",
      option1_name: v.option1_name || "Size",
      option1_value: v.option1_value || "",
      option2_name: v.option2_name || "Color",
      option2_value: v.option2_value || "",
      option3_name: v.option3_name || "",
      option3_value: v.option3_value || "",
      selling_price: Number(v.selling_price || 0),
      mrp: Number(v.mrp || 0),
      current_stock: Number(v.current_stock || 0),
      status: v.status || "active",
    });
    setVariantModalOpen(true);
  }

  async function handleSaveVariant(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    if (!variantForm.title.trim()) {
      setVariantErr("Variant title is required (e.g. Size M / Black)");
      return;
    }
    setVariantBusy(true);
    setVariantErr(null);
    try {
      if (editingVariant) {
        const res = await updateProductVariant(product.id, editingVariant.id, variantForm);
        setVariants((prev) => prev.map((item) => (item.id === editingVariant.id ? res.data.data : item)));
      } else {
        const res = await createProductVariant(product.id, variantForm);
        setVariants((prev) => [...prev, res.data.data]);
      }
      setVariantModalOpen(false);
    } catch (err: any) {
      setVariantErr(err.response?.data?.message || "Failed to save variant");
    } finally {
      setVariantBusy(false);
    }
  }

  async function handleDeleteVariant(variantId: number) {
    if (!product) return;
    if (!window.confirm("Are you sure you want to delete this variant?")) return;
    try {
      await deleteProductVariant(product.id, variantId);
      setVariants((prev) => prev.filter((v) => v.id !== variantId));
    } catch (err: any) {
      alert(err.response?.data?.message || "Failed to delete variant");
    }
  }

  const totalStockAcrossShops = (product.stocks || []).reduce((sum: number, s: any) => sum + (Number(s.current_stock ?? s.quantity) || 0), 0);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-2xs">
        <div className="flex items-center gap-3 min-w-0 max-w-full">
          <button
            onClick={() => window.history.back()}
            className="shrink-0 p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
            title="Go Back"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="page-title min-w-0 [overflow-wrap:anywhere]">{product.name}</h1>
              <span className="text-xs font-mono font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                SKU: {product.sku}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider border ${
                  totalStockAcrossShops > (product.min_stock || 5)
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : totalStockAcrossShops > 0
                    ? "bg-amber-50 text-amber-700 border-amber-200"
                    : "bg-rose-50 text-rose-700 border-rose-200"
                }`}
              >
                {totalStockAcrossShops > (product.min_stock || 5) ? "In Stock" : totalStockAcrossShops > 0 ? "Low Stock" : "Out of Stock"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {product.category?.name || "General"} {product.brand ? `• Brand: ${product.brand}` : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => navigate("/app/settings/inventory")}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-2xs transition-colors"
          >
            Adjust Stock
          </button>
          <button
            onClick={() => navigate("/app/products")}
            className="px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-2xs transition-colors"
          >
            Edit Product
          </button>
        </div>
      </div>

      {/* Photos */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title text-[14px]">Photos</h2>
            <p className="text-[12px] text-slate-500 mt-0.5">Shown in your product list, the customer store and the marketplace.</p>
          </div>
          <span className="text-[12px] text-slate-400 tabular">{(product.images || []).length} / 8</span>
        </div>
        <div className="p-5">
          <ProductPhotos
            productId={product.id}
            images={product.images || []}
            canEdit={can("products", "edit")}
            onChange={(images) => setProduct((p: any) => ({ ...p, images }))}
          />
        </div>
      </section>

      {/* Pricing and Stock Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Selling Price</span>
          <p className="text-2xl font-extrabold text-blue-600">
            ₹{Number(product.selling_price || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
          <span className="text-[11px] text-slate-400">MRP: ₹{Number(product.mrp || 0).toLocaleString("en-IN")}</span>
        </div>

        {product.purchase_price !== undefined && (
          <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Purchase Price</span>
            <p className="text-2xl font-extrabold text-slate-800">
              ₹{Number(product.purchase_price || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
            <span className="text-[11px] text-emerald-600 font-medium">
              Margin: ₹{(Number(product.selling_price || 0) - Number(product.purchase_price || 0)).toLocaleString("en-IN")}
            </span>
          </div>
        )}

        <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Total Stock (All Shops)</span>
          <p className={`text-2xl font-extrabold ${totalStockAcrossShops > 0 ? "text-emerald-700" : "text-rose-600"}`}>
            {totalStockAcrossShops} Units
          </p>
          <span className="text-[11px] text-slate-400">Min Alert Level: {product.min_stock || 5}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-2xs">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-1">Tax & Supplier</span>
          <p className="text-sm font-semibold text-slate-800">GST: {product.tax_percent || 0}%</p>
          {product.supplier ? (
            <p className="text-xs text-slate-500 mt-1 truncate">
              Supplier:{" "}
              <ReferenceLink type="supplier" id={product.supplier.id}>
                {product.supplier.name}
              </ReferenceLink>
            </p>
          ) : (
            <p className="text-xs text-slate-400 mt-1">No supplier mapped</p>
          )}
        </div>
      </div>

      {/* Product Variants Matrix Section */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 block">
              Product Variants Matrix ({variants.length})
            </span>
            <span className="text-xs text-slate-500">Manage size, color, storage, and weight combinations with dedicated pricing</span>
          </div>
          {can("products", "edit") && (
            <button
              type="button"
              onClick={openAddVariantModal}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 shadow-2xs transition-colors flex items-center gap-1.5"
            >
              <span>+</span> Add Variant
            </button>
          )}
        </div>

        <div className="table-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Variant Title</th>
                <th className="py-2.5 px-4">Options</th>
                <th className="py-2.5 px-4">SKU / Barcode</th>
                <th className="py-2.5 px-4 text-right">Selling Price</th>
                <th className="py-2.5 px-4 text-right">MRP</th>
                <th className="py-2.5 px-4 text-right">Stock</th>
                <th className="py-2.5 px-4 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {variants.length > 0 ? (
                variants.map((v) => {
                  const opts: string[] = [
                    v.option1_name && v.option1_value ? `${v.option1_name}: ${v.option1_value}` : null,
                    v.option2_name && v.option2_value ? `${v.option2_name}: ${v.option2_value}` : null,
                    v.option3_name && v.option3_value ? `${v.option3_name}: ${v.option3_value}` : null,
                  ].filter((x): x is string => Boolean(x));

                  return (
                    <tr key={v.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-800">{v.title}</td>
                      <td className="py-3 px-4 text-slate-500">
                        {opts.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {opts.map((o: string, idx: number) => (
                              <span key={idx} className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[10.5px]">
                                {o}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        <div>{v.sku}</div>
                        {v.barcode && <div className="text-[10px] text-slate-400">{v.barcode}</div>}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900">
                        ₹{Number(v.selling_price || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-400 line-through">
                        ₹{Number(v.mrp || 0).toLocaleString("en-IN")}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold">
                        <span className={v.current_stock > 0 ? "text-emerald-700" : "text-rose-600"}>
                          {v.current_stock}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10.5px] font-semibold uppercase ${
                            v.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditVariantModal(v)}
                            className="p-1 text-slate-500 hover:text-blue-600 rounded hover:bg-slate-100 transition-colors"
                            title="Edit Variant"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteVariant(v.id)}
                            className="p-1 text-slate-500 hover:text-rose-600 rounded hover:bg-rose-50 transition-colors"
                            title="Delete Variant"
                          >
                            ✕
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400 italic">
                    No custom variants configured yet. Standard product settings apply.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Shop-wise Inventory Breakdown Table */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Shop-wise Stock Breakdown</span>
          <span className="text-xs text-slate-500">Inventory across all authorized shops</span>
        </div>
        <div className="table-scroll">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Shop Name</th>
                <th className="py-2.5 px-4">Shop Code</th>
                <th className="py-2.5 px-4 text-right">Available Quantity</th>
                <th className="py-2.5 px-4 text-right">Stock Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {product.stocks && product.stocks.length > 0 ? (
                product.stocks.map((st: any) => {
                  const qty = Number(st.current_stock ?? st.quantity ?? 0);
                  const isLow = qty <= (st.min_stock || product.min_stock || 5);
                  return (
                    <tr key={st.id || st.shop_id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4 font-semibold text-slate-800">{st.shop?.name || `Shop #${st.shop_id}`}</td>
                      <td className="py-3 px-4 font-mono text-slate-500">{st.shop?.code || "—"}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">{qty}</td>
                      <td className="py-3 px-4 text-right">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider ${
                            qty === 0
                              ? "bg-rose-50 text-rose-700 border border-rose-200"
                              : isLow
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}
                        >
                          {qty === 0 ? "Out of Stock" : isLow ? "Low Stock" : "Sufficient"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400 italic">No stock records found for this product</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {product.description && (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">Product Description</h4>
          <p className="text-xs text-slate-700 leading-relaxed">{product.description}</p>
        </div>
      )}

      {product.video_url && (
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
            <span>▶</span> Product Video Demonstration
          </h4>
          <a
            href={product.video_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-brand-700 hover:underline break-all"
          >
            {product.video_url}
          </a>
        </div>
      )}

      {/* Add / Edit Variant Modal */}
      {variantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-800">
                {editingVariant ? "Edit Product Variant" : "Add Product Variant"}
              </h3>
              <button
                type="button"
                onClick={() => setVariantModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold"
              >
                ✕
              </button>
            </div>

            {variantErr && (
              <div className="mt-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {variantErr}
              </div>
            )}

            <form onSubmit={handleSaveVariant} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Variant Title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Size M - Midnight Black, or 256GB"
                  value={variantForm.title}
                  onChange={(e) => setVariantForm({ ...variantForm, title: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Variant SKU</label>
                  <input
                    type="text"
                    value={variantForm.sku}
                    onChange={(e) => setVariantForm({ ...variantForm, sku: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Barcode (Optional)</label>
                  <input
                    type="text"
                    value={variantForm.barcode || ""}
                    onChange={(e) => setVariantForm({ ...variantForm, barcode: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Option 1 & Option 2 (Size, Color, Weight) */}
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Option 1 Name</label>
                  <input
                    type="text"
                    placeholder="Size"
                    value={variantForm.option1_name || ""}
                    onChange={(e) => setVariantForm({ ...variantForm, option1_name: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white mb-2"
                  />
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Option 1 Value</label>
                  <input
                    type="text"
                    placeholder="e.g. M, L, XL"
                    value={variantForm.option1_value || ""}
                    onChange={(e) => setVariantForm({ ...variantForm, option1_value: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Option 2 Name</label>
                  <input
                    type="text"
                    placeholder="Color"
                    value={variantForm.option2_name || ""}
                    onChange={(e) => setVariantForm({ ...variantForm, option2_name: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white mb-2"
                  />
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Option 2 Value</label>
                  <input
                    type="text"
                    placeholder="e.g. Red, Blue"
                    value={variantForm.option2_value || ""}
                    onChange={(e) => setVariantForm({ ...variantForm, option2_value: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  />
                </div>
              </div>

              {/* Pricing & Stock */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Selling Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={variantForm.selling_price}
                    onChange={(e) => setVariantForm({ ...variantForm, selling_price: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">MRP (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={variantForm.mrp}
                    onChange={(e) => setVariantForm({ ...variantForm, mrp: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={variantForm.current_stock}
                    onChange={(e) => setVariantForm({ ...variantForm, current_stock: parseInt(e.target.value, 10) || 0 })}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={variantForm.status === "active"}
                    onChange={(e) => setVariantForm({ ...variantForm, status: e.target.checked ? "active" : "inactive" })}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Active (Available for purchase)</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setVariantModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={variantBusy}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-2xs transition-colors disabled:opacity-50"
                >
                  {variantBusy ? "Saving..." : editingVariant ? "Update Variant" : "Save Variant"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
