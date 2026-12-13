import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  listCategories,
  createCategory,
  updateCategory,
  uploadCategoryImage,
  deleteCategory,
  setCategoryStatus,
  createSubcategory,
  updateSubcategory,
  uploadSubcategoryImage,
  deleteSubcategory,
  setSubcategoryStatus,
  seedMobileCategories,
} from "../api/categories";
import { apiErrorMessage, resolveAssetUrl } from "../api/client";
import { getCategoryAlias } from "../utils/categoryAlias";
import type { Category, Subcategory } from "../types";

const PRESET_ICONS = [
  { icon: "📱", label: "Mobiles" },
  { icon: "💻", label: "Computers / Tech" },
  { icon: "🎧", label: "Accessories" },
  { icon: "🔌", label: "Chargers & Cables" },
  { icon: "🛡️", label: "Tempered & Cases" },
  { icon: "🔋", label: "Power & Battery" },
  { icon: "👕", label: "Fashion / Apparel" },
  { icon: "🛋️", label: "Home & Furniture" },
  { icon: "🧴", label: "Beauty & Personal" },
  { icon: "🍎", label: "Groceries & Food" },
  { icon: "🚗", label: "Automotive" },
  { icon: "📦", label: "General Goods" },
];

export default function Categories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [expandedCatIds, setExpandedCatIds] = useState<number[]>([]);

  // Category Add/Edit/Delete modal states
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [catName, setCatName] = useState("");
  const [catAlias, setCatAlias] = useState("");
  const [catIcon, setCatIcon] = useState("📦");
  const [catStatus, setCatStatus] = useState<"active" | "inactive">("active");
  const [catImageFile, setCatImageFile] = useState<File | null>(null);
  const [catImagePreview, setCatImagePreview] = useState<string | null>(null);
  const [catSaving, setCatSaving] = useState(false);

  // Subcategory Add/Edit/Delete modal states
  const [showSubModal, setShowSubModal] = useState(false);
  const [subParentCatId, setSubParentCatId] = useState<number | null>(null);
  const [editingSub, setEditingSub] = useState<Subcategory | null>(null);
  const [subcategoryToDelete, setSubcategoryToDelete] = useState<{
    category: Category;
    sub: Subcategory;
  } | null>(null);
  const [subName, setSubName] = useState("");
  const [subAlias, setSubAlias] = useState("");
  const [subIcon, setSubIcon] = useState("📦");
  const [subStatus, setSubStatus] = useState<"active" | "inactive">("active");
  const [subImageFile, setSubImageFile] = useState<File | null>(null);
  const [subImagePreview, setSubImagePreview] = useState<string | null>(null);
  const [subSaving, setSubSaving] = useState(false);

  // Direct inline image upload refs (for both Category rows and Subcategory rows)
  const imageUploadInputRef = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<{
    kind: "category" | "subcategory";
    id: number;
  } | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  useEffect(() => {
    loadCategories(true);
  }, []);

  async function loadCategories(expandFirstIfEmpty = false) {
    setLoading(true);
    try {
      const res = await listCategories();
      const list = res.data?.data || [];
      setCategories(list);
      if (expandFirstIfEmpty) {
        const firstWithSubs = list.find((c) => (c.subcategories || []).length > 0) || list[0];
        if (firstWithSubs) {
          setExpandedCatIds([firstWithSubs.id]);
        }
      }
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to load categories"));
    } finally {
      setLoading(false);
    }
  }

  function showToast(msg: string) {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg((cur) => (cur === msg ? null : cur)), 3200);
  }

  function toggleExpand(catId: number) {
    setExpandedCatIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  }

  /* ---------------- Category Modal Handlers ---------------- */

  function openAddCategoryModal() {
    setEditingCategory(null);
    setCatName("");
    setCatAlias("");
    setCatIcon("📦");
    setCatStatus("active");
    setCatImageFile(null);
    setCatImagePreview(null);
    setShowCatModal(true);
  }

  function openEditCategoryModal(c: Category) {
    setEditingCategory(c);
    setCatName(c.name);
    setCatAlias(c.alias || getCategoryAlias(c.name));
    setCatIcon(c.icon || "📦");
    setCatStatus(c.status);
    setCatImageFile(null);
    setCatImagePreview(c.image_url ? resolveAssetUrl(c.image_url) : null);
    setShowCatModal(true);
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catName.trim()) {
      alert("Please enter a category name");
      return;
    }

    setCatSaving(true);
    try {
      const resolvedAlias = catAlias.trim()
        ? catAlias.trim().toUpperCase()
        : getCategoryAlias(catName.trim());

      if (editingCategory) {
        await updateCategory(editingCategory.id, {
          name: catName.trim(),
          alias: resolvedAlias,
          icon: catIcon.trim() || null,
          status: catStatus,
        });
        if (catImageFile) {
          await uploadCategoryImage(editingCategory.id, catImageFile);
        }
        showToast(`✓ Category "${catName.trim()}" updated`);
      } else {
        const res = await createCategory({
          name: catName.trim(),
          alias: resolvedAlias,
          icon: catIcon.trim() || null,
          status: catStatus,
        });
        const created = res.data?.data;
        if (catImageFile && created?.id) {
          await uploadCategoryImage(created.id, catImageFile);
        }
        if (created?.id) {
          setExpandedCatIds((prev) => Array.from(new Set([...prev, created.id])));
        }
        showToast(`✓ Category "${catName.trim()}" created`);
      }

      setShowCatModal(false);
      await loadCategories();
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to save category"));
    } finally {
      setCatSaving(false);
    }
  }

  async function handleToggleCategoryStatus(c: Category) {
    const next = c.status === "active" ? "inactive" : "active";
    try {
      await setCategoryStatus(c.id, next);
      setCategories((prev) => prev.map((x) => (x.id === c.id ? { ...x, status: next } : x)));
      showToast(`✓ Category "${c.name}" ${next === "active" ? "activated" : "deactivated"}`);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to update category status"));
    }
  }

  async function handleConfirmDeleteCategory() {
    if (!categoryToDelete) return;
    try {
      await deleteCategory(categoryToDelete.id);
      setCategories((prev) => prev.filter((c) => c.id !== categoryToDelete.id));
      setExpandedCatIds((prev) => prev.filter((id) => id !== categoryToDelete.id));
      showToast(`✓ Category "${categoryToDelete.name}" deleted`);
      setCategoryToDelete(null);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to delete category"));
    }
  }

  /* ---------------- Subcategory Modal Handlers ---------------- */

  function openAddSubcategoryModal(parentCategory: Category) {
    setEditingSub(null);
    setSubParentCatId(parentCategory.id);
    setSubName("");
    setSubAlias("");
    setSubIcon(parentCategory.icon || "📦");
    setSubStatus("active");
    setSubImageFile(null);
    setSubImagePreview(null);
    setShowSubModal(true);
    setExpandedCatIds((prev) =>
      prev.includes(parentCategory.id) ? prev : [...prev, parentCategory.id]
    );
  }

  function openEditSubcategoryModal(parentCategory: Category, sub: Subcategory) {
    setEditingSub(sub);
    setSubParentCatId(sub.category_id || parentCategory.id);
    setSubName(sub.name);
    setSubAlias(sub.alias || getCategoryAlias(sub.name));
    setSubIcon(sub.icon || parentCategory.icon || "📦");
    setSubStatus(sub.status);
    setSubImageFile(null);
    setSubImagePreview(sub.image_url ? resolveAssetUrl(sub.image_url) : null);
    setShowSubModal(true);
  }

  async function handleSaveSubcategory(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = subName.trim();
    if (!trimmed || !subParentCatId) {
      alert("Please select a parent category and enter a subcategory name");
      return;
    }

    setSubSaving(true);
    try {
      const resolvedAlias = subAlias.trim()
        ? subAlias.trim().toUpperCase().slice(0, 20)
        : getCategoryAlias(trimmed);

      if (editingSub) {
        await updateSubcategory(editingSub.id, {
          categoryId: subParentCatId,
          name: trimmed,
          alias: resolvedAlias,
          icon: subIcon.trim() || null,
          status: subStatus,
        });
        if (subImageFile) {
          await uploadSubcategoryImage(editingSub.id, subImageFile);
        }
        showToast(`✓ Subcategory "${trimmed}" updated`);
      } else {
        const res = await createSubcategory({
          categoryId: subParentCatId,
          name: trimmed,
          alias: resolvedAlias,
          icon: subIcon.trim() || null,
          status: subStatus,
        });
        const created = res.data?.data;
        if (subImageFile && created?.id) {
          await uploadSubcategoryImage(created.id, subImageFile);
        }
        showToast(`✓ Subcategory "${trimmed}" created`);
      }

      setShowSubModal(false);
      await loadCategories();
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to save subcategory"));
    } finally {
      setSubSaving(false);
    }
  }

  async function handleToggleSubcategoryStatus(categoryId: number, sub: Subcategory) {
    const next = sub.status === "active" ? "inactive" : "active";
    try {
      await setSubcategoryStatus(sub.id, next);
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
      showToast(`✓ Subcategory "${sub.name}" ${next === "active" ? "activated" : "deactivated"}`);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to update subcategory status"));
    }
  }

  async function handleConfirmDeleteSubcategory() {
    if (!subcategoryToDelete) return;
    const { category, sub } = subcategoryToDelete;
    try {
      await deleteSubcategory(sub.id);
      setCategories((prev) =>
        prev.map((c) =>
          c.id === category.id
            ? { ...c, subcategories: (c.subcategories || []).filter((s) => s.id !== sub.id) }
            : c
        )
      );
      setSubcategoryToDelete(null);
      showToast(`✓ Subcategory "${sub.name}" deleted`);
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to delete subcategory"));
    }
  }

  /* ---------------- Direct Image Upload from Row ---------------- */

  function triggerRowImageUpload(kind: "category" | "subcategory", id: number) {
    setUploadTarget({ kind, id });
    if (imageUploadInputRef.current) {
      imageUploadInputRef.current.value = "";
      imageUploadInputRef.current.click();
    }
  }

  async function handleRowImageFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !uploadTarget) return;

    const busyKey = `${uploadTarget.kind}-${uploadTarget.id}`;
    setUploadingId(busyKey);
    try {
      if (uploadTarget.kind === "category") {
        await uploadCategoryImage(uploadTarget.id, file);
        showToast("✓ Category image updated");
      } else {
        await uploadSubcategoryImage(uploadTarget.id, file);
        showToast("✓ Subcategory image updated");
      }
      await loadCategories();
    } catch (err: any) {
      alert(apiErrorMessage(err, "Failed to upload image"));
    } finally {
      setUploadingId(null);
      setUploadTarget(null);
    }
  }

  /* ---------------- Derived Lists & Stats ---------------- */

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => {
      const catMatch =
        c.name.toLowerCase().includes(q) ||
        String(c.alias || getCategoryAlias(c.name)).toLowerCase().includes(q);
      const subMatch = (c.subcategories || []).some(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          String(s.alias || getCategoryAlias(s.name)).toLowerCase().includes(q)
      );
      return catMatch || subMatch;
    });
  }, [categories, search]);

  const allExpanded =
    filteredCategories.length > 0 &&
    filteredCategories.every((c) => expandedCatIds.includes(c.id));

  const totalProducts = categories.reduce((sum, c) => sum + (c.product_count || 0), 0);
  const totalSubcategories = categories.reduce((sum, c) => sum + (c.subcategories?.length || 0), 0);
  const activeCount = categories.filter((c) => c.status === "active").length;

  return (
    <div className="space-y-4 pb-10">
      {toastMsg && (
        <div className="fixed top-5 right-5 z-50 bg-[#0B1E36] text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2">
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Hidden shared image upload input for inline category & subcategory uploads */}
      <input
        type="file"
        ref={imageUploadInputRef}
        onChange={handleRowImageFileChange}
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
      />

      {/* Breadcrumb + Title Header */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
          <Link to="/app/products" className="hover:text-[#0B1E36] flex items-center gap-1 transition">
            <svg className="w-3.5 h-3.5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
            </svg>
            <span>Products</span>
          </Link>
          <span>&gt;</span>
          <span className="text-[#0D8A58] font-semibold">Categories &amp; Subcategories</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[#0D8A58] flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
              </svg>
            </div>
            <h1 className="text-[20px] sm:text-[22px] font-extrabold text-[#0B1E36] tracking-tight">
              Categories &amp; Subcategories
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] ml-1">
              <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 font-semibold tabular">
                Categories <b>{categories.length}</b>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold tabular">
                Subcategories <b>{totalSubcategories}</b>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-semibold tabular">
                Active <b>{activeCount}</b>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 font-semibold tabular">
                Products <b>{totalProducts}</b>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  const res = await seedMobileCategories();
                  showToast(res.data?.message || "Mobile categories loaded");
                  loadCategories();
                } catch (err: any) {
                  alert(apiErrorMessage(err, "Failed to load mobile categories"));
                }
              }}
              className="px-3 py-2 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-900 font-bold rounded-xl text-xs transition cursor-pointer"
            >
              📱 Load Mobile Categories
            </button>
            <button
              type="button"
              onClick={openAddCategoryModal}
              className="px-4 py-2 bg-[#0D8A58] hover:bg-[#0A7047] text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <span className="text-sm font-black leading-none">+</span>
              <span>Add Category</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search categories or subcategories…"
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-[#0D8A58] focus:bg-white transition"
          />
          <svg
            className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (allExpanded) setExpandedCatIds([]);
              else setExpandedCatIds(filteredCategories.map((c) => c.id));
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer transition"
          >
            {allExpanded ? "Collapse All" : "Expand All"}
          </button>
          <span className="text-xs text-slate-400 font-semibold hidden sm:inline">
            Showing {filteredCategories.length} of {categories.length}
          </span>
        </div>
      </div>

      {/* Expandable Parent-Child Category Accordion List */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs text-slate-500 font-medium">
          <div className="w-8 h-8 rounded-full border-2 border-[#0D8A58] border-t-transparent animate-spin mx-auto mb-3" />
          Loading categories &amp; subcategories...
        </div>
      ) : filteredCategories.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center text-xs text-slate-500 font-medium">
          <div className="text-3xl mb-2">📂</div>
          <p className="font-bold text-slate-800 text-sm">No categories found</p>
          <p className="text-slate-400 mt-1 max-w-sm mx-auto">
            {search
              ? "No categories or subcategories match your search."
              : "Create your first parent category and add subcategories with their own images."}
          </p>
          {!search && (
            <button
              type="button"
              onClick={openAddCategoryModal}
              className="mt-4 px-4 py-2 bg-[#0D8A58] text-white font-bold rounded-xl text-xs hover:bg-[#0A7047] transition cursor-pointer"
            >
              + Add Category
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCategories.map((c) => {
            const subs = c.subcategories || [];
            const q = search.trim().toLowerCase();
            const isExpanded = Boolean(q) || expandedCatIds.includes(c.id);
            const visibleSubs = q
              ? subs.filter(
                  (s) =>
                    c.name.toLowerCase().includes(q) ||
                    s.name.toLowerCase().includes(q) ||
                    String(s.alias || getCategoryAlias(s.name)).toLowerCase().includes(q)
                )
              : subs;
            const catImg = resolveAssetUrl(c.image_url);
            const catAliasText = c.alias || getCategoryAlias(c.name);
            const catUploading = uploadingId === `category-${c.id}`;

            return (
              <div
                key={c.id}
                className={`rounded-2xl border bg-white shadow-2xs transition overflow-hidden ${
                  isExpanded ? "border-emerald-300/90 ring-1 ring-emerald-500/15" : "border-slate-200/90 hover:border-slate-300"
                }`}
              >
                {/* Parent Category Row */}
                <div className="px-4 py-3 flex flex-wrap lg:flex-nowrap items-center justify-between gap-3">
                  {/* Left: Arrow + Image + Category Name & Subcategory Count */}
                  <div className="flex items-center gap-3 min-w-[230px] flex-1">
                    <button
                      type="button"
                      onClick={() => toggleExpand(c.id)}
                      aria-expanded={isExpanded}
                      aria-label={isExpanded ? `Collapse ${c.name}` : `Expand ${c.name}`}
                      className={`w-7 h-7 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
                        isExpanded
                          ? "bg-emerald-50 text-[#0D8A58] border border-emerald-200"
                          : "text-slate-500 hover:bg-slate-100"
                      }`}
                    >
                      <svg
                        viewBox="0 0 20 20"
                        fill="currentColor"
                        className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`}
                      >
                        <path
                          fillRule="evenodd"
                          d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </button>

                    {/* Category Image Thumbnail (clickable to upload) */}
                    <button
                      type="button"
                      onClick={() => triggerRowImageUpload("category", c.id)}
                      disabled={catUploading}
                      title="Click to upload / change category image"
                      className="relative group w-12 h-12 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
                    >
                      {catImg ? (
                        <img
                          loading="lazy"
                          decoding="async"
                          src={catImg}
                          alt={c.name}
                          className="w-full h-full object-contain p-0.5"
                        />
                      ) : (
                        <span className="text-xl">{c.icon || "📦"}</span>
                      )}
                      <span className="absolute inset-0 bg-slate-900/55 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center text-[9px] font-bold transition">
                        {catUploading ? "…" : "Photo"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleExpand(c.id)}
                      className="text-left min-w-0 cursor-pointer"
                    >
                      <div className="font-bold text-[#0B1E36] text-[15px] leading-snug truncate">
                        {c.name}
                      </div>
                      <div className="text-xs text-slate-500 font-medium">
                        {subs.length} {subs.length === 1 ? "Subcategory" : "Subcategories"}
                      </div>
                    </button>
                  </div>

                  {/* Middle Columns: Alias · Subcategories Count · Product Count · Status */}
                  <div className="flex flex-wrap items-center gap-4 sm:gap-7">
                    <div className="text-center min-w-[70px]">
                      <span className="inline-block font-mono font-bold text-xs px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200">
                        {catAliasText}
                      </span>
                    </div>

                    <div className="text-center min-w-[85px] hidden sm:block">
                      <div className="text-sm font-bold text-slate-800 tabular">{subs.length}</div>
                      <div className="text-[11px] text-slate-400 font-medium">Subcategories</div>
                    </div>

                    <div className="text-center min-w-[85px]">
                      <span className="text-xs font-semibold text-slate-700 tabular">
                        {c.product_count || 0} Products
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleCategoryStatus(c)}
                      title={`Click to ${c.status === "active" ? "deactivate" : "activate"} ${c.name}`}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition cursor-pointer ${
                        c.status === "active"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                          : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          c.status === "active" ? "bg-[#0D8A58]" : "bg-slate-400"
                        }`}
                      />
                      <span>{c.status === "active" ? "Active" : "Inactive"}</span>
                    </button>
                  </div>

                  {/* Right Actions: Edit & Delete */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditCategoryModal(c)}
                      title="Edit Category"
                      className="w-8 h-8 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/70 text-[#0D8A58] flex items-center justify-center transition cursor-pointer"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCategoryToDelete(c)}
                      title="Delete Category"
                      className="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200/70 text-rose-600 flex items-center justify-center transition cursor-pointer"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Expanded Subcategories Table Directly Underneath */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-1 border-t border-slate-100 bg-slate-50/40">
                    <div className="mt-2 rounded-xl border border-emerald-200/80 bg-white overflow-hidden shadow-2xs">
                      {/* Mint Green Banner Header */}
                      <div className="px-4 py-2.5 bg-emerald-50/90 border-b border-emerald-100 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-[#064E3B]">
                          <svg className="w-4 h-4 text-[#0D8A58]" viewBox="0 0 24 24" fill="currentColor">
                            <rect x="3" y="3" width="8" height="8" rx="1.5" />
                            <rect x="13" y="3" width="8" height="8" rx="1.5" />
                            <rect x="3" y="13" width="8" height="8" rx="1.5" />
                            <rect x="13" y="13" width="8" height="8" rx="1.5" />
                          </svg>
                          <span>Subcategories of {c.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openAddSubcategoryModal(c)}
                          className="px-3 py-1.5 rounded-lg bg-[#0D8A58] hover:bg-[#0A7047] text-white text-[11px] font-bold flex items-center gap-1 shadow-2xs cursor-pointer transition"
                        >
                          <span>+</span>
                          <span>Add Subcategory</span>
                        </button>
                      </div>

                      {visibleSubs.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-400">
                          No subcategories added under <b>{c.name}</b> yet.{" "}
                          <button
                            type="button"
                            onClick={() => openAddSubcategoryModal(c)}
                            className="text-[#0D8A58] font-bold hover:underline cursor-pointer"
                          >
                            + Add first subcategory
                          </button>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-slate-100 bg-slate-50/60 text-[11px] font-bold text-slate-600">
                                <th className="py-2.5 px-4 w-10">#</th>
                                <th className="py-2.5 px-4 w-20 text-center">Image</th>
                                <th className="py-2.5 px-4">Subcategory Name</th>
                                <th className="py-2.5 px-4 text-center">Alias</th>
                                <th className="py-2.5 px-4 text-center">Products</th>
                                <th className="py-2.5 px-4 text-center">Status</th>
                                <th className="py-2.5 px-4 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {visibleSubs.map((sub, idx) => {
                                const subImg = resolveAssetUrl(sub.image_url);
                                const subAliasText = sub.alias || getCategoryAlias(sub.name);
                                const subUploading = uploadingId === `subcategory-${sub.id}`;

                                return (
                                  <tr key={sub.id} className="hover:bg-slate-50/70 transition-colors">
                                    <td className="py-2.5 px-4 font-mono text-slate-500 font-semibold">
                                      {idx + 1}
                                    </td>
                                    <td className="py-2.5 px-4">
                                      <div className="flex justify-center">
                                        <button
                                          type="button"
                                          onClick={() => triggerRowImageUpload("subcategory", sub.id)}
                                          disabled={subUploading}
                                          title="Click to upload / change subcategory image"
                                          className="relative group w-10 h-10 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden cursor-pointer shadow-2xs"
                                        >
                                          {subImg ? (
                                            <img
                                              loading="lazy"
                                              decoding="async"
                                              src={subImg}
                                              alt={sub.name}
                                              className="w-full h-full object-contain p-0.5"
                                            />
                                          ) : (
                                            <span className="text-base">{sub.icon || c.icon || "📦"}</span>
                                          )}
                                          <span className="absolute inset-0 bg-slate-900/55 text-white opacity-0 group-hover:opacity-100 flex items-center justify-center text-[8.5px] font-bold transition">
                                            {subUploading ? "…" : "Photo"}
                                          </span>
                                        </button>
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-4">
                                      <div className="font-semibold text-slate-900 text-[13px]">{sub.name}</div>
                                    </td>
                                    <td className="py-2.5 px-4 text-center">
                                      <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200/80">
                                        {subAliasText}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-4 text-center text-slate-700 font-medium tabular">
                                      {sub.product_count || 0} Products
                                    </td>
                                    <td className="py-2.5 px-4 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleToggleSubcategoryStatus(c.id, sub)}
                                        title={`Click to ${sub.status === "active" ? "deactivate" : "activate"} subcategory`}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                                          sub.status === "active"
                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                                            : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                                        }`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full ${
                                            sub.status === "active" ? "bg-[#0D8A58]" : "bg-slate-400"
                                          }`}
                                        />
                                        <span>{sub.status === "active" ? "Active" : "Inactive"}</span>
                                      </button>
                                    </td>
                                    <td className="py-2.5 px-4 text-right">
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => openEditSubcategoryModal(c, sub)}
                                          title="Edit Subcategory"
                                          className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/70 text-[#0D8A58] flex items-center justify-center transition cursor-pointer"
                                        >
                                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                                            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                                          </svg>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setSubcategoryToDelete({ category: c, sub })}
                                          title="Delete Subcategory"
                                          className="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200/70 text-rose-600 flex items-center justify-center transition cursor-pointer"
                                        >
                                          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <polyline points="3 6 5 6 21 6" />
                                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                                            <line x1="10" y1="11" x2="10" y2="17" />
                                            <line x1="14" y1="11" x2="14" y2="17" />
                                          </svg>
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Parent Category Modal */}
      {showCatModal &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-pop max-h-[92dvh] overflow-y-auto border border-border space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="font-black text-slate-900 text-base">
                  {editingCategory ? "Edit Category" : "Add New Category"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCatModal(false)}
                  className="text-slate-400 hover:text-slate-600 font-bold text-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveCategory} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Category Name *</label>
                    <input
                      type="text"
                      value={catName}
                      onChange={(e) => {
                        setCatName(e.target.value);
                        if (!editingCategory && !catAlias.trim()) {
                          setCatAlias(getCategoryAlias(e.target.value));
                        }
                      }}
                      placeholder="e.g. Mobile Phones"
                      className="input text-xs"
                      required
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Alias / Code</label>
                    <input
                      type="text"
                      value={catAlias}
                      onChange={(e) => setCatAlias(e.target.value.toUpperCase())}
                      placeholder="e.g. MP"
                      maxLength={12}
                      className="input text-xs font-mono uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Category Image (PNG / JPG)</label>
                  <div className="flex items-center gap-3">
                    {catImagePreview ? (
                      <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
                        <img src={catImagePreview} alt="Preview" className="w-full h-full object-contain p-1" />
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-2xl shrink-0">
                        {catIcon || "📦"}
                      </div>
                    )}
                    <label className="flex-1 cursor-pointer">
                      <div className="px-3.5 py-2.5 border border-dashed border-slate-300 hover:border-[#0D8A58] rounded-xl text-center bg-slate-50/60 hover:bg-emerald-50/30 transition">
                        <span className="text-xs font-bold text-[#0D8A58]">Choose Image File</span>
                        <p className="text-[10.5px] text-slate-400 mt-0.5">PNG, JPG, WebP up to 5MB</p>
                      </div>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setCatImageFile(file);
                          const reader = new FileReader();
                          reader.onload = () => setCatImagePreview(reader.result as string);
                          reader.readAsDataURL(file);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Fallback Icon</label>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_ICONS.map((p) => (
                      <button
                        key={p.icon}
                        type="button"
                        onClick={() => setCatIcon(p.icon)}
                        title={p.label}
                        className={`w-8 h-8 rounded-lg border text-base flex items-center justify-center cursor-pointer transition ${
                          catIcon === p.icon
                            ? "border-[#0D8A58] bg-emerald-50"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        {p.icon}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
                  <div className="flex items-center gap-4 text-xs font-semibold">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="cat-status"
                        checked={catStatus === "active"}
                        onChange={() => setCatStatus("active")}
                        className="text-[#0D8A58]"
                      />
                      <span>Active</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="cat-status"
                        checked={catStatus === "inactive"}
                        onChange={() => setCatStatus("inactive")}
                        className="text-[#0D8A58]"
                      />
                      <span>Inactive</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowCatModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={catSaving}
                    className="px-5 py-2 bg-[#0D8A58] hover:bg-[#0A7047] text-white font-bold rounded-xl text-xs transition shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {catSaving ? "Saving…" : editingCategory ? "Save Category" : "Create Category"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Add / Edit Subcategory Modal */}
      {showSubModal &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-pop max-h-[92dvh] overflow-y-auto border border-border space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="font-black text-slate-900 text-base">
                  {editingSub ? "Edit Subcategory" : "Add Subcategory"}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSubModal(false)}
                  className="text-slate-400 hover:text-slate-600 font-bold text-lg cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveSubcategory} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Parent Category *</label>
                  <select
                    value={subParentCatId || ""}
                    onChange={(e) => setSubParentCatId(Number(e.target.value) || null)}
                    className="input text-xs font-semibold"
                    required
                  >
                    <option value="">Select parent category</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Subcategory Name *</label>
                    <input
                      type="text"
                      value={subName}
                      onChange={(e) => setSubName(e.target.value)}
                      placeholder="e.g. Smartphones"
                      className="input text-xs"
                      required
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Alias</label>
                    <input
                      type="text"
                      value={subAlias}
                      onChange={(e) => setSubAlias(e.target.value.toUpperCase())}
                      placeholder={subName.trim() ? getCategoryAlias(subName.trim()) : "e.g. SPH"}
                      maxLength={12}
                      className="input text-xs font-mono uppercase"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Subcategory Image (PNG / JPG)</label>
                  <div className="flex items-center gap-3">
                    {subImagePreview ? (
                      <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
                        <img src={subImagePreview} alt="Preview" className="w-full h-full object-contain p-1" />
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center text-2xl shrink-0">
                        {subIcon || "📦"}
                      </div>
                    )}
                    <label className="flex-1 cursor-pointer">
                      <div className="px-3.5 py-2.5 border border-dashed border-slate-300 hover:border-[#0D8A58] rounded-xl text-center bg-slate-50/60 hover:bg-emerald-50/30 transition">
                        <span className="text-xs font-bold text-[#0D8A58]">Choose Subcategory Image</span>
                        <p className="text-[10.5px] text-slate-400 mt-0.5">PNG, JPG, WebP up to 5MB</p>
                      </div>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setSubImageFile(file);
                          const reader = new FileReader();
                          reader.onload = () => setSubImagePreview(reader.result as string);
                          reader.readAsDataURL(file);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
                  <div className="flex items-center gap-4 text-xs font-semibold">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="sub-status"
                        checked={subStatus === "active"}
                        onChange={() => setSubStatus("active")}
                        className="text-[#0D8A58]"
                      />
                      <span>Active</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="sub-status"
                        checked={subStatus === "inactive"}
                        onChange={() => setSubStatus("inactive")}
                        className="text-[#0D8A58]"
                      />
                      <span>Inactive</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowSubModal(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={subSaving}
                    className="px-5 py-2 bg-[#0D8A58] hover:bg-[#0A7047] text-white font-bold rounded-xl text-xs transition shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {subSaving ? "Saving…" : editingSub ? "Save Subcategory" : "Create Subcategory"}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Category Modal */}
      {categoryToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-pop border border-border space-y-4">
              <div className="flex items-center gap-3 text-rose-600">
                <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center text-lg">⚠️</div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Delete Category</h3>
                  <p className="text-xs text-slate-500">Are you sure you want to delete this category?</p>
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                <p className="font-bold text-slate-800">{categoryToDelete.name}</p>
                <p className="text-slate-500 mt-1">
                  {categoryToDelete.product_count || 0} linked products will become uncategorized.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCategoryToDelete(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteCategory}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs cursor-pointer"
                >
                  Delete Category
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Subcategory Modal */}
      {subcategoryToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-navy-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
            <div className="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-pop border border-border space-y-4">
              <div className="flex items-center gap-3 text-rose-600">
                <div className="w-10 h-10 rounded-full bg-rose-50 flex items-center justify-center text-lg">⚠️</div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Delete Subcategory</h3>
                  <p className="text-xs text-slate-500">Are you sure you want to delete this subcategory?</p>
                </div>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs">
                <p className="font-bold text-slate-800">{subcategoryToDelete.sub.name}</p>
                <p className="text-slate-500 mt-1">
                  Parent Category: <b>{subcategoryToDelete.category.name}</b> ({subcategoryToDelete.sub.product_count || 0} products)
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubcategoryToDelete(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteSubcategory}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs cursor-pointer"
                >
                  Delete Subcategory
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
