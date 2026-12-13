import { useEffect, useMemo, useState } from "react";
import {
  fetchAdminCategories,
  createAdminCategory,
  updateAdminCategory,
  deleteAdminCategory,
  uploadAdminCategoryImage,
  createAdminSubcategory,
  updateAdminSubcategory,
  deleteAdminSubcategory,
  type AdminCategoryItem,
  type AdminSubcategoryItem,
} from "../../api/admin";
import { resolveAssetUrl } from "../../api/client";
import { getCategoryAlias } from "../../utils/categoryAlias";
import { Empty, Loading, Modal, Notice, PageHead, Pill, TableWrap, td, th } from "../../components/admin/AdminUi";

const ICON_PRESETS = ["📱", "🔌", "🎧", "🛡️", "🔋", "📦", "💻", "⌚", "🔊", "🛒"];

export default function AdminCategories() {
  const [categories, setCategories] = useState<AdminCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");

  // Category Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedCat, setSelectedCat] = useState<AdminCategoryItem | null>(null);

  // Category Form states
  const [formName, setFormName] = useState("");
  const [formAlias, setFormAlias] = useState("");
  const [formIcon, setFormIcon] = useState("");
  const [formStatus, setFormStatus] = useState<"active" | "inactive">("active");
  const [formInitialSubs, setFormInitialSubs] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);

  // Inline Subcategory management states
  const [addingSubCatId, setAddingSubCatId] = useState<number | null>(null);
  const [newSubName, setNewSubName] = useState("");
  const [subSaving, setSubSaving] = useState(false);
  const [editingSub, setEditingSub] = useState<{ id: number; categoryId: number; name: string } | null>(null);
  const [subToDelete, setSubToDelete] = useState<{ category: AdminCategoryItem; sub: AdminSubcategoryItem } | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminCategories();
      setCategories(res.data?.data || []);
    } catch (err: any) {
      setError(err.response?.data?.message || err.message || "Failed to load master categories");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const ownerOptions = useMemo(() => {
    const map = new Map<number, string>();
    for (const c of categories) {
      if (c.owner?.id) map.set(c.owner.id, c.owner.name);
      else if (c.owner_id) map.set(c.owner_id, `Owner #${c.owner_id}`);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [categories]);

  const openCreateModal = () => {
    setFormName("");
    setFormAlias("");
    setFormIcon("");
    setFormStatus("active");
    setFormInitialSubs("");
    setFormError(null);
    setShowCreateModal(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError("Category Name is required");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await createAdminCategory({
        name: cleanName,
        alias: formAlias.trim() ? formAlias.trim().toUpperCase() : getCategoryAlias(cleanName),
        icon: formIcon.trim() || undefined,
        status: formStatus,
      });
      const createdCat = res.data?.data;

      // Optionally create initial subcategories entered comma/line-separated
      const subNames = Array.from(
        new Set(
          formInitialSubs
            .split(/[\n,]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        )
      );
      if (createdCat?.id && subNames.length > 0) {
        for (const subName of subNames) {
          await createAdminSubcategory(createdCat.id, { name: subName, status: formStatus });
        }
      }

      setShowCreateModal(false);
      await loadData();
      showToast(
        subNames.length > 0
          ? `Created "${cleanName}" with ${subNames.length} subcategor${subNames.length === 1 ? "y" : "ies"}`
          : `Created category "${cleanName}"`
      );
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || "Failed to create category");
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (cat: AdminCategoryItem) => {
    setSelectedCat(cat);
    setFormName(cat.name);
    setFormAlias(cat.alias || getCategoryAlias(cat.name));
    setFormIcon(cat.icon || "");
    setFormStatus(cat.status);
    setFormError(null);
    setShowEditModal(true);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCat) return;
    if (!formName.trim()) {
      setFormError("Category Name is required");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await updateAdminCategory(selectedCat.id, {
        name: formName.trim(),
        alias: formAlias.trim() ? formAlias.trim().toUpperCase() : null,
        icon: formIcon.trim() || null,
        status: formStatus,
      });
      setShowEditModal(false);
      await loadData();
      showToast(`Updated category "${formName.trim()}"`);
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || "Failed to update category");
    } finally {
      setSubmitting(false);
    }
  };

  const openUploadModal = (cat: AdminCategoryItem) => {
    setSelectedCat(cat);
    setUploadFile(null);
    setUploadPreview(cat.image_url ? resolveAssetUrl(cat.image_url) : null);
    setFormError(null);
    setShowUploadModal(true);
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCat || !uploadFile) {
      setFormError("Please select an icon image or PNG to upload");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await uploadAdminCategoryImage(selectedCat.id, uploadFile);
      setShowUploadModal(false);
      await loadData();
      showToast(`Updated icon for "${selectedCat.name}"`);
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || "Failed to upload icon");
    } finally {
      setSubmitting(false);
    }
  };

  const openDeleteModal = (cat: AdminCategoryItem) => {
    setSelectedCat(cat);
    setFormError(null);
    setShowDeleteModal(true);
  };

  const handleDeleteSubmit = async () => {
    if (!selectedCat) return;
    setSubmitting(true);
    try {
      await deleteAdminCategory(selectedCat.id);
      setShowDeleteModal(false);
      await loadData();
      showToast(`Deleted category "${selectedCat.name}"`);
    } catch (err: any) {
      setFormError(err.response?.data?.message || err.message || "Failed to delete category");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (cat: AdminCategoryItem) => {
    const nextStatus = cat.status === "active" ? "inactive" : "active";
    try {
      await updateAdminCategory(cat.id, { status: nextStatus });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? { ...c, status: nextStatus } : c)));
      showToast(`Category "${cat.name}" marked ${nextStatus}`);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to change status");
    }
  };

  // Subcategory Handlers
  const handleAddSubcategory = async (categoryId: number) => {
    const clean = newSubName.trim();
    if (!clean) return;
    setSubSaving(true);
    setError(null);
    try {
      const res = await createAdminSubcategory(categoryId, { name: clean, status: "active" });
      const created = res.data?.data;
      if (created) {
        setCategories((prev) =>
          prev.map((c) =>
            c.id === categoryId
              ? {
                  ...c,
                  subcategories: [...(c.subcategories || []), { ...created, product_count: 0 }].sort((a, b) =>
                    a.name.localeCompare(b.name)
                  ),
                }
              : c
          )
        );
      }
      setNewSubName("");
      setAddingSubCatId(null);
      showToast(`Added subcategory "${clean}"`);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to add subcategory");
    } finally {
      setSubSaving(false);
    }
  };

  const handleSaveEditSubcategory = async () => {
    if (!editingSub) return;
    const clean = editingSub.name.trim();
    if (!clean) return;
    setSubSaving(true);
    setError(null);
    try {
      await updateAdminSubcategory(editingSub.id, { name: clean });
      setCategories((prev) =>
        prev.map((c) =>
          c.id === editingSub.categoryId
            ? {
                ...c,
                subcategories: (c.subcategories || [])
                  .map((s) => (s.id === editingSub.id ? { ...s, name: clean } : s))
                  .sort((a, b) => a.name.localeCompare(b.name)),
              }
            : c
        )
      );
      setEditingSub(null);
      showToast(`Renamed subcategory to "${clean}"`);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to update subcategory");
    } finally {
      setSubSaving(false);
    }
  };

  const handleToggleSubStatus = async (categoryId: number, sub: AdminSubcategoryItem) => {
    const next = sub.status === "active" ? "inactive" : "active";
    try {
      await updateAdminSubcategory(sub.id, { status: next });
      setCategories((prev) =>
        prev.map((c) =>
          c.id === categoryId
            ? {
                ...c,
                subcategories: (c.subcategories || []).map((s) =>
                  s.id === sub.id ? { ...s, status: next } : s
                ),
              }
            : c
        )
      );
      showToast(`Subcategory "${sub.name}" marked ${next}`);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to update subcategory status");
    }
  };

  const handleConfirmDeleteSubcategory = async () => {
    if (!subToDelete) return;
    const { category, sub } = subToDelete;
    setSubmitting(true);
    try {
      await deleteAdminSubcategory(sub.id);
      setCategories((prev) =>
        prev.map((c) =>
          c.id === category.id
            ? { ...c, subcategories: (c.subcategories || []).filter((s) => s.id !== sub.id) }
            : c
        )
      );
      setSubToDelete(null);
      showToast(`Deleted subcategory "${sub.name}"`);
    } catch (err: any) {
      setError(err.response?.data?.message || "Failed to delete subcategory");
    } finally {
      setSubmitting(false);
    }
  };

  function renderSubcategories(cat: AdminCategoryItem) {
    const subs = cat.subcategories || [];
    const isAddingHere = addingSubCatId === cat.id;

    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {subs.map((sub) =>
            editingSub && editingSub.id === sub.id ? (
              <div
                key={sub.id}
                className="inline-flex items-center gap-1 bg-white border border-brand-500 rounded-lg px-2 py-0.5 shadow-2xs"
              >
                <input
                  type="text"
                  value={editingSub.name}
                  onChange={(e) => setEditingSub({ ...editingSub, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveEditSubcategory();
                    } else if (e.key === "Escape") {
                      setEditingSub(null);
                    }
                  }}
                  autoFocus
                  className="w-28 text-[11px] font-semibold text-navy-900 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={subSaving}
                  onClick={handleSaveEditSubcategory}
                  className="text-[10px] font-bold text-brand-700 hover:text-brand-900 px-1"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSub(null)}
                  className="text-[10px] font-bold text-slate-400 hover:text-slate-600 px-0.5"
                >
                  ✕
                </button>
              </div>
            ) : (
              <div
                key={sub.id}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition ${
                  sub.status === "active"
                    ? "bg-indigo-50/70 border-indigo-200/80 text-indigo-950"
                    : "bg-slate-100 border-slate-200 text-slate-500 line-through"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleToggleSubStatus(cat.id, sub)}
                  title={`Click to ${sub.status === "active" ? "deactivate" : "activate"} subcategory`}
                  className="inline-flex items-center gap-1 cursor-pointer"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      sub.status === "active" ? "bg-emerald-600" : "bg-slate-400"
                    }`}
                  />
                  <span>{sub.name}</span>
                  {(sub.product_count ?? 0) > 0 && (
                    <span className="text-[9.5px] font-bold px-1 rounded bg-white/80 text-slate-600 tabular">
                      {sub.product_count}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingSub({ id: sub.id, categoryId: cat.id, name: sub.name })}
                  title="Rename subcategory"
                  className="text-slate-400 hover:text-brand-700 text-[10px] leading-none"
                >
                  ✎
                </button>
                <button
                  type="button"
                  onClick={() => setSubToDelete({ category: cat, sub })}
                  title="Delete subcategory"
                  className="text-slate-400 hover:text-rose-600 text-xs leading-none"
                >
                  ×
                </button>
              </div>
            )
          )}

          {isAddingHere ? (
            <div className="inline-flex items-center gap-1 bg-white border border-brand-500 rounded-lg px-2 py-0.5 shadow-2xs">
              <input
                type="text"
                value={newSubName}
                onChange={(e) => setNewSubName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSubcategory(cat.id);
                  } else if (e.key === "Escape") {
                    setAddingSubCatId(null);
                    setNewSubName("");
                  }
                }}
                placeholder="Subcategory name..."
                autoFocus
                className="w-32 text-[11px] text-navy-900 focus:outline-none"
              />
              <button
                type="button"
                disabled={subSaving || !newSubName.trim()}
                onClick={() => handleAddSubcategory(cat.id)}
                className="text-[10px] font-bold text-white bg-brand-600 hover:bg-brand-700 rounded px-1.5 py-0.5 disabled:opacity-50"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingSubCatId(null);
                  setNewSubName("");
                }}
                className="text-[10px] font-bold text-slate-400 hover:text-slate-600 px-0.5"
              >
                ✕
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setAddingSubCatId(cat.id);
                setNewSubName("");
                setEditingSub(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-dashed border-slate-300 text-[11px] font-bold text-slate-600 hover:border-brand-500 hover:text-brand-700 hover:bg-emerald-50/40 transition cursor-pointer"
            >
              + Subcategory
            </button>
          )}
        </div>
        {subs.length === 0 && !isAddingHere && (
          <div className="text-[10.5px] text-slate-400">No subcategories configured</div>
        )}
      </div>
    );
  }

  // Metrics
  const totalCategories = categories.length;
  const totalSubcategories = categories.reduce((sum, c) => sum + (c.subcategories?.length || 0), 0);
  const activeCount = categories.filter((c) => c.status === "active").length;
  const inactiveCount = categories.filter((c) => c.status === "inactive").length;
  const totalProductsMapped = categories.reduce((sum, c) => sum + (c.product_count || 0), 0);

  const filtered = categories.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (ownerFilter !== "all" && String(c.owner_id) !== ownerFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const mName = c.name.toLowerCase().includes(q);
      const mAlias = (c.alias || getCategoryAlias(c.name)).toLowerCase().includes(q);
      const mOwner = (c.owner?.name || "").toLowerCase().includes(q);
      const mSub = (c.subcategories || []).some((s) => s.name.toLowerCase().includes(q));
      return mName || mAlias || mOwner || mSub;
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-navy-900 text-white px-4 py-2.5 rounded-xl shadow-pop text-xs font-bold">
          {toast}
        </div>
      )}

      <PageHead
        eyebrow="Catalog Governance"
        title="Master Platform Categories"
        subtitle="Centrally manage global & shop categories, nested subcategories, short aliases, and category artwork"
        actions={
          <button
            type="button"
            onClick={openCreateModal}
            className="btn-primary text-xs font-bold px-4 py-2.5 shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
            </svg>
            <span>New Master Category</span>
          </button>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Categories</div>
          <div className="text-2xl font-black text-navy-900 tabular mt-1">{totalCategories}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {activeCount} active · {inactiveCount} inactive
          </div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Subcategories</div>
          <div className="text-2xl font-black text-indigo-800 tabular mt-1">{totalSubcategories}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Nested across categories</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Active Categories</div>
          <div className="text-2xl font-black text-emerald-700 tabular mt-1">{activeCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Available to catalog & POS</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Mapped Products</div>
          <div className="text-2xl font-black text-blue-900 tabular mt-1">{totalProductsMapped}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Assigned platform-wide</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["all", "active", "inactive"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition capitalize cursor-pointer ${
                statusFilter === tab
                  ? "bg-brand-600 text-white shadow-brand"
                  : "bg-white text-slate-600 border border-border hover:border-brand-300 hover:text-brand-700"
              }`}
            >
              {tab === "all"
                ? `All (${totalCategories})`
                : tab === "active"
                ? `Active (${activeCount})`
                : `Inactive (${inactiveCount})`}
            </button>
          ))}

          {ownerOptions.length > 1 && (
            <select
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="input h-8 py-0 px-2.5 text-xs font-semibold bg-white w-auto"
              aria-label="Filter by owner"
            >
              <option value="all">All Owners ({ownerOptions.length})</option>
              {ownerOptions.map((o) => (
                <option key={o.id} value={String(o.id)}>
                  {o.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="relative w-full lg:w-80">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search category, subcategory, alias, or owner..."
            className="input h-9 pl-9 pr-3 text-xs bg-slate-50 focus:bg-white w-full"
          />
          <svg
            className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </div>
      </div>

      {error && <Notice kind="error">{error}</Notice>}

      {/* Categories Table & Mobile List */}
      <div className="card overflow-hidden">
        {loading ? (
          <Loading />
        ) : filtered.length === 0 ? (
          <Empty>No categories match your current filter.</Empty>
        ) : (
          <>
            <div className="hidden md:block">
              <TableWrap>
                <table className="w-full text-left">
                  <thead>
                    <tr>
                      <th className={th}>Category</th>
                      <th className={th}>Subcategories</th>
                      <th className={`${th} text-center`}>Alias</th>
                      <th className={`${th} text-center`}>Products</th>
                      <th className={`${th} text-center`}>Status</th>
                      <th className={`${th} text-right`}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((cat) => {
                      const resolvedImg = cat.image_url ? resolveAssetUrl(cat.image_url) : null;
                      const displayAlias = cat.alias || getCategoryAlias(cat.name);

                      return (
                        <tr key={cat.id} className="hover:bg-slate-50/60 transition">
                          {/* Category + Artwork + Owner Scope */}
                          <td className={td}>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => openUploadModal(cat)}
                                className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 hover:border-brand-500 transition group cursor-pointer"
                                title="Click to upload category image / icon"
                              >
                                {resolvedImg ? (
                                  <img
                                    loading="lazy"
                                    decoding="async"
                                    src={resolvedImg}
                                    alt={cat.name}
                                    className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform"
                                  />
                                ) : cat.icon ? (
                                  <span className="text-lg">{cat.icon}</span>
                                ) : (
                                  <span className="font-black text-xs text-slate-400 font-mono">
                                    {displayAlias}
                                  </span>
                                )}
                              </button>
                              <div className="min-w-0">
                                <div className="font-bold text-navy-900 text-sm leading-tight">{cat.name}</div>
                                <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400">
                                  <span className="font-mono">#{cat.id}</span>
                                  <span>·</span>
                                  <span className="truncate max-w-[160px]" title={cat.owner?.email || undefined}>
                                    {cat.owner?.name || `Owner #${cat.owner_id}`}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Subcategories */}
                          <td className={`${td} max-w-md`}>{renderSubcategories(cat)}</td>

                          {/* Alias */}
                          <td className={`${td} text-center`}>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-black font-mono tracking-wider bg-emerald-50 text-emerald-900 border border-emerald-200">
                              {displayAlias}
                            </span>
                          </td>

                          {/* Products */}
                          <td className={`${td} text-center whitespace-nowrap`}>
                            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 tabular">
                              {cat.product_count || 0}
                            </span>
                          </td>

                          {/* Status */}
                          <td className={`${td} text-center whitespace-nowrap`}>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(cat)}
                              className="cursor-pointer"
                              title="Click to toggle category status"
                            >
                              <Pill value={cat.status} label={cat.status === "active" ? "Active" : "Inactive"} />
                            </button>
                          </td>

                          {/* Actions */}
                          <td className={`${td} text-right whitespace-nowrap`}>
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openUploadModal(cat)}
                                className="btn-secondary btn-sm text-xs flex items-center gap-1"
                                title="Upload Image"
                              >
                                <svg className="w-3.5 h-3.5 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                                  <circle cx="8.5" cy="8.5" r="1.5" />
                                  <polyline points="21 15 16 10 5 21" />
                                </svg>
                                <span>Image</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(cat)}
                                className="btn-secondary btn-sm text-xs"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => openDeleteModal(cat)}
                                className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer"
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableWrap>
            </div>

            {/* Mobile Card View */}
            <div className="md:hidden divide-y divide-border">
              {filtered.map((cat) => {
                const resolvedImg = cat.image_url ? resolveAssetUrl(cat.image_url) : null;
                const displayAlias = cat.alias || getCategoryAlias(cat.name);
                return (
                  <div key={cat.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
                          {resolvedImg ? (
                            <img src={resolvedImg} alt={cat.name} className="w-full h-full object-contain p-1" />
                          ) : cat.icon ? (
                            <span className="text-lg">{cat.icon}</span>
                          ) : (
                            <span className="font-black text-xs text-slate-400 font-mono">{displayAlias}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-navy-900 text-sm truncate">{cat.name}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            #{cat.id} · {cat.owner?.name || `Owner #${cat.owner_id}`} · {cat.product_count || 0} products
                          </div>
                        </div>
                      </div>
                      <button type="button" onClick={() => handleToggleStatus(cat)}>
                        <Pill value={cat.status} label={cat.status === "active" ? "Active" : "Inactive"} />
                      </button>
                    </div>
                    <div>{renderSubcategories(cat)}</div>
                    <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                      <button type="button" onClick={() => openUploadModal(cat)} className="btn-secondary btn-sm text-xs">
                        Image
                      </button>
                      <button type="button" onClick={() => openEditModal(cat)} className="btn-secondary btn-sm text-xs">
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openDeleteModal(cat)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* CREATE MODAL */}
      {showCreateModal && (
        <Modal title="New Master Category" onClose={() => setShowCreateModal(false)}>
          <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
            {formError && <Notice kind="error">{formError}</Notice>}
            <div>
              <label className="block text-slate-700 font-bold mb-1">
                Category Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (!formAlias) setFormAlias(getCategoryAlias(e.target.value));
                }}
                placeholder="e.g. Tempered Glass"
                className="input h-10 text-xs bg-white w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Alias Code</label>
                <input
                  type="text"
                  value={formAlias}
                  onChange={(e) => setFormAlias(e.target.value)}
                  placeholder="e.g. TG"
                  className="input h-10 text-xs bg-white font-mono uppercase w-full"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-bold mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as any)}
                  className="input h-10 text-xs bg-white cursor-pointer w-full"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">Icon Emoji (optional)</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {ICON_PRESETS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setFormIcon(formIcon === ic ? "" : ic)}
                    className={`w-8 h-8 rounded-lg border text-sm flex items-center justify-center transition ${
                      formIcon === ic ? "border-brand-600 bg-emerald-50" : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    {ic}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">
                Initial Subcategories (optional)
              </label>
              <textarea
                value={formInitialSubs}
                onChange={(e) => setFormInitialSubs(e.target.value)}
                placeholder="Comma or newline separated, e.g. 9H Clear, Privacy Glass, Matte Anti-Glare"
                className="input text-xs bg-white w-full min-h-[70px] py-2"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setShowCreateModal(false)} className="btn-secondary btn-sm text-xs font-bold">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn-primary btn-sm text-xs font-bold disabled:opacity-50">
                {submitting ? "Creating..." : "Create Category"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* EDIT MODAL */}
      {showEditModal && selectedCat && (
        <Modal title={`Edit Category: ${selectedCat.name}`} onClose={() => setShowEditModal(false)}>
          <form onSubmit={handleEditSubmit} className="space-y-4 text-xs">
            {formError && <Notice kind="error">{formError}</Notice>}
            <div>
              <label className="block text-slate-700 font-bold mb-1">Category Name *</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="input h-10 text-xs bg-white w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Category Alias</label>
                <input
                  type="text"
                  value={formAlias}
                  onChange={(e) => setFormAlias(e.target.value)}
                  className="input h-10 text-xs bg-white font-mono uppercase w-full"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-bold mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as any)}
                  className="input h-10 text-xs bg-white cursor-pointer w-full"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-700 font-bold mb-1">Icon Emoji (optional)</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {ICON_PRESETS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setFormIcon(formIcon === ic ? "" : ic)}
                    className={`w-8 h-8 rounded-lg border text-sm flex items-center justify-center transition ${
                      formIcon === ic ? "border-brand-600 bg-emerald-50" : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    {ic}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setShowEditModal(false)} className="btn-secondary btn-sm text-xs font-bold">
                Cancel
              </button>
              <button type="submit" disabled={submitting} className="btn-primary btn-sm text-xs font-bold disabled:opacity-50">
                {submitting ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* UPLOAD ICON MODAL */}
      {showUploadModal && selectedCat && (
        <Modal title={`Category Image: ${selectedCat.name}`} onClose={() => setShowUploadModal(false)}>
          <form onSubmit={handleUploadSubmit} className="space-y-4 text-xs">
            {formError && <Notice kind="error">{formError}</Notice>}
            <div className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-300 rounded-2xl bg-slate-50">
              {uploadPreview ? (
                <img
                  loading="lazy"
                  decoding="async"
                  src={uploadPreview}
                  alt="Preview"
                  className="w-20 h-20 object-contain p-2 bg-white rounded-xl border border-slate-200 shadow-2xs mb-3"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 font-mono font-bold mb-3">
                  {selectedCat.alias || getCategoryAlias(selectedCat.name)}
                </div>
              )}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setUploadFile(file);
                    setUploadPreview(URL.createObjectURL(file));
                  }
                }}
                className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100 cursor-pointer"
              />
              <span className="text-[10px] text-slate-400 mt-2">
                Supports PNG, JPG, WebP images up to 10MB
              </span>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setShowUploadModal(false)} className="btn-secondary btn-sm text-xs font-bold">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !uploadFile}
                className="btn-primary btn-sm text-xs font-bold disabled:opacity-50"
              >
                {submitting ? "Uploading..." : "Save Image"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* DELETE CATEGORY MODAL */}
      {showDeleteModal && selectedCat && (
        <Modal title="Delete Category" onClose={() => setShowDeleteModal(false)}>
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 leading-relaxed">
              Are you sure you want to permanently delete <strong className="text-navy-900">{selectedCat.name}</strong> and its{" "}
              <strong>{selectedCat.subcategories?.length || 0}</strong> subcategor{(selectedCat.subcategories?.length || 0) === 1 ? "y" : "ies"}?
              Products linked to this category will become unassigned.
            </p>
            {formError && <Notice kind="error">{formError}</Notice>}
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setShowDeleteModal(false)} className="btn-secondary btn-sm text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteSubmit}
                disabled={submitting}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs shadow-xs disabled:opacity-50 transition"
              >
                {submitting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* DELETE SUBCATEGORY MODAL */}
      {subToDelete && (
        <Modal title="Delete Subcategory" onClose={() => setSubToDelete(null)}>
          <div className="space-y-4 text-xs">
            <p className="text-slate-600 leading-relaxed">
              Delete subcategory <strong className="text-navy-900">{subToDelete.sub.name}</strong> from{" "}
              <strong className="text-navy-900">{subToDelete.category.name}</strong>? Linked products will stay in the parent category.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setSubToDelete(null)} className="btn-secondary btn-sm text-xs font-bold">
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSubcategory}
                disabled={submitting}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs shadow-xs disabled:opacity-50 transition"
              >
                {submitting ? "Deleting..." : "Confirm Delete"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
