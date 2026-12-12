import { useEffect, useState } from "react";
import {
  createMobileModel,
  createProductGroup,
  deleteMobileModel,
  deleteProductGroup,
  getCompatibleProductsForModel,
  listMobileModels,
  listProductGroups,
  updateMobileModel,
} from "../api/inventory";
import { apiErrorMessage } from "../api/client";
import type { MobileModel, Product, ProductGroup } from "../types";

export default function MobileModelsPanel({ shopId }: { shopId?: number }) {
  const [models, setModels] = useState<MobileModel[]>([]);
  const [groups, setGroups] = useState<ProductGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupCode, setNewGroupCode] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);

  const [brand, setBrand] = useState("");
  const [name, setName] = useState("");
  const [modelCode, setModelCode] = useState("");
  const [saving, setSaving] = useState(false);

  const [selectedModel, setSelectedModel] = useState<MobileModel | null>(null);
  const [compatibleProducts, setCompatibleProducts] = useState<Product[]>([]);
  const [loadingCompat, setLoadingCompat] = useState(false);

  async function loadModels() {
    setLoading(true);
    try {
      const [mRes, gRes] = await Promise.all([
        listMobileModels({ search: search.trim() || undefined, brand: companyFilter || undefined }),
        listProductGroups().catch(() => ({ data: { data: [] as ProductGroup[] } })),
      ]);
      setModels(mRes.data?.data || []);
      setGroups(gRes.data?.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to load mobile models"));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadModels();
  }, [search, companyFilter]);

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    setSavingGroup(true);
    setError(null);
    try {
      await createProductGroup({ name: newGroupName.trim(), code: newGroupCode.trim() || undefined });
      setNewGroupName("");
      setNewGroupCode("");
      setToast("Product Group (Company) added");
      loadModels();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not add company group"));
    } finally {
      setSavingGroup(false);
    }
  }

  async function handleDeleteGroup(g: ProductGroup) {
    if (!window.confirm(`Delete or deactivate company "${g.name}"?`)) return;
    try {
      await deleteProductGroup(g.id);
      if (companyFilter === g.name) setCompanyFilter("");
      loadModels();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not delete company group"));
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const matchedGroup = groups.find((g) => g.name.trim().toLowerCase() === (brand.trim() || "").toLowerCase());
      await createMobileModel({
        brand: brand.trim() || "Generic",
        product_group_id: matchedGroup?.id,
        name: name.trim(),
        model_code: modelCode.trim() || undefined,
      });
      setBrand("");
      setName("");
      setModelCode("");
      setToast("Mobile model added");
      loadModels();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not add mobile model"));
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(m: MobileModel) {
    try {
      await updateMobileModel(m.id, { status: m.status === "active" ? "inactive" : "active" });
      loadModels();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to update model"));
    }
  }

  async function handleDelete(m: MobileModel) {
    if (!window.confirm(`Delete or deactivate "${m.name}"?`)) return;
    try {
      await deleteMobileModel(m.id);
      if (selectedModel?.id === m.id) setSelectedModel(null);
      loadModels();
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to delete model"));
    }
  }

  async function handleViewCompatible(m: MobileModel) {
    setSelectedModel(m);
    setLoadingCompat(true);
    try {
      const res = await getCompatibleProductsForModel(m.id, shopId);
      setCompatibleProducts(res.data?.data?.products || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load compatible products"));
    } finally {
      setLoadingCompat(false);
    }
  }

  return (
    <div className="space-y-5">
      {toast && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
          ✓ {toast}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
          ⚠️ {error}
        </div>
      )}

      {/* Product Group (Company) Master */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
              Product Group Master · Companies ({groups.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Classification Master: one Company (e.g. Apple, OPPO, Samsung, Vivo) can have multiple Model Groups and exist across multiple Boxes &amp; Racks.
            </p>
          </div>
          {companyFilter && (
            <button
              type="button"
              onClick={() => setCompanyFilter("")}
              className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Show All Companies
            </button>
          )}
        </div>

        <form onSubmit={handleCreateGroup} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
          <input
            type="text"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Company / Product Group (e.g. Apple, OPPO, Samsung)"
            className="px-3 py-2 text-xs rounded-xl border border-slate-200"
          />
          <input
            type="text"
            value={newGroupCode}
            onChange={(e) => setNewGroupCode(e.target.value)}
            placeholder="Short Code (optional, e.g. APL)"
            className="px-3 py-2 text-xs rounded-xl border border-slate-200 uppercase font-mono"
          />
          <button
            type="submit"
            disabled={savingGroup || !newGroupName.trim()}
            className="px-4 py-2 rounded-xl bg-navy-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {savingGroup ? "Adding..." : "+ Add Company Group"}
          </button>
        </form>

        {groups.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {groups.map((g) => (
              <div
                key={g.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs transition ${
                  companyFilter === g.name
                    ? "bg-emerald-50 border-emerald-500 text-emerald-900 font-bold"
                    : "bg-slate-50 border-slate-200 text-slate-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    const next = companyFilter === g.name ? "" : g.name;
                    setCompanyFilter(next);
                    if (next) setBrand(next);
                  }}
                  className="cursor-pointer font-bold"
                >
                  {g.name}
                  <span className="ml-1 text-[10px] text-slate-500 font-normal">
                    ({g.model_count || 0} models · {g.product_count || 0} SKUs)
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteGroup(g)}
                  className="text-slate-400 hover:text-rose-600 text-[11px] cursor-pointer"
                  title="Delete or deactivate company"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Mobile Model Form */}
      <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Company / Brand *</label>
          <input
            type="text"
            list="product-group-options"
            required
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="e.g. Apple, OPPO, Samsung, Vivo"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
          />
          <datalist id="product-group-options">
            {groups.map((g) => (
              <option key={g.id} value={g.name} />
            ))}
          </datalist>
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Mobile Model Name *</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. iPhone 15, Galaxy S24"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">Model Code (Optional)</label>
          <input
            type="text"
            value={modelCode}
            onChange={(e) => setModelCode(e.target.value)}
            placeholder="e.g. A3090"
            className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 font-mono"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          {saving ? "Adding..." : "+ Add Mobile Model"}
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Models List */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">Mobile Model Master ({models.length})</h3>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search models..."
              className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 w-48"
            />
          </div>
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">Loading mobile models...</div>
          ) : models.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">No mobile models added yet. Add models like iPhone 15, iPhone 16, Galaxy S24 above.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                <tr>
                  <th className="p-3">Brand</th>
                  <th className="p-3">Model Name</th>
                  <th className="p-3 text-center">Compatible SKUs</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {models.map((m) => (
                  <tr key={m.id} className={selectedModel?.id === m.id ? "bg-emerald-50/50" : "hover:bg-slate-50/70"}>
                    <td className="p-3 font-semibold text-slate-700">{m.brand}</td>
                    <td className="p-3 font-bold text-slate-900">
                      {m.name}
                      {m.model_code && <span className="ml-1.5 text-[10px] font-mono text-slate-400">({m.model_code})</span>}
                    </td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleViewCompatible(m)}
                        className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[11px] cursor-pointer hover:bg-emerald-100"
                      >
                        {m.compatible_product_count || 0} products
                      </button>
                    </td>
                    <td className="p-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(m)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase cursor-pointer ${
                          m.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {m.status}
                      </button>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => handleViewCompatible(m)}
                        className="text-emerald-700 font-bold hover:underline cursor-pointer"
                      >
                        Compatible
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(m)}
                        className="text-rose-600 font-bold hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Compatible Products Side Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
            {selectedModel ? `Compatible with ${selectedModel.name}` : "Compatible Products"}
          </h3>
          {!selectedModel ? (
            <p className="text-xs text-slate-400">Click any mobile model on the left to inspect all compatible Tempered Glass, Folders, and shared SKU stock.</p>
          ) : loadingCompat ? (
            <p className="text-xs text-slate-400">Loading compatible SKUs...</p>
          ) : compatibleProducts.length === 0 ? (
            <p className="text-xs text-slate-400">No compatible products linked to {selectedModel.name} yet.</p>
          ) : (
            <div className="space-y-2.5">
              {compatibleProducts.map((p) => (
                <div key={p.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{p.name}</span>
                    <span className="font-mono text-[10px] bg-white px-2 py-0.5 rounded border border-slate-200">{p.sku}</span>
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-600">
                    <span>{p.category?.name || "Accessory"}</span>
                    <span className="font-bold text-emerald-700">
                      Shared Stock: {p.current_stock ?? p.stocks?.[0]?.current_stock ?? 0} {p.unit || "PCS"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
