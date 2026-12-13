import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  commitProductImportApi,
  downloadHistoryErrorReportApi,
  downloadHistorySummaryApi,
  downloadImportTemplateApi,
  downloadPreviewErrorReportApi,
  inspectImportFileApi,
  listImportHistoryApi,
  validateImportPreviewApi,
  type InspectImportResult,
  type UnifiedImportMode,
  type UnifiedImportPreviewResult,
  type ValidatedImportRow,
} from "../api/products";
import { apiErrorMessage } from "../api/client";
import { useAuthStore } from "../store/authStore";
import type { Category, ProductImportHistory } from "../types";

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  categories: Category[];
  shopId?: number;
}

type Step = "upload" | "mapping" | "preview" | "confirm" | "result" | "history";

const CORE_SYSTEM_IMPORT_FIELDS: Array<{ key: string; label: string; display: string }> = [
  { key: "name", label: "Product Name", display: "Product Name (name)" },
  { key: "category", label: "Category", display: "Category (category)" },
  { key: "subcategory", label: "Subcategory", display: "Subcategory (subcategory)" },
  { key: "sku", label: "SKU", display: "SKU * (sku — required)" },
  { key: "box_number", label: "Box", display: "Box (box_number)" },
  { key: "rack_number", label: "Rack", display: "Rack (rack_number)" },
  { key: "brand", label: "Company", display: "Company (brand — single or comma-separated)" },
  { key: "model", label: "Model", display: "Model (model — single or comma-separated)" },
  { key: "status", label: "Show", display: "Show (status — BOTH, MKT, POS, HIDE)" },
  { key: "opening_stock", label: "Stock", display: "Stock (opening_stock — Stock, Current/Opening Stock, Qty)" },
  { key: "purchase_price", label: "Purchase Price", display: "Purchase Price * (purchase_price — required for new items)" },
  { key: "selling_price", label: "Selling Price", display: "Selling Price (selling_price)" },
  { key: "live_price", label: "Live Price", display: "Live Price (live_price)" },
];
const CORE_FIELD_KEYS = new Set(CORE_SYSTEM_IMPORT_FIELDS.map((f) => f.key));

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function ProductImportWizardModal({ open, onClose, onSuccess, categories, shopId }: Props) {
  const canEditProducts = useAuthStore((s) => s.can("products", "edit"));

  const [step, setStep] = useState<Step>("upload");
  const [uploadMode, setUploadMode] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState("");
  const [targetCategoryId, setTargetCategoryId] = useState<string>("");
  const [importMode, setImportMode] = useState<UnifiedImportMode>(() =>
    canEditProducts ? "create_and_update" : "create_only"
  );

  const [inspectResult, setInspectResult] = useState<InspectImportResult | null>(null);
  const [fieldMapping, setFieldMapping] = useState<Record<string, string[]>>({});
  const [previewResult, setPreviewResult] = useState<UnifiedImportPreviewResult | null>(null);
  const [previewFilter, setPreviewFilter] = useState<"all" | "valid" | "yellow" | "invalid">("all");
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const [commitResult, setCommitResult] = useState<{
    historyId: number;
    inserted: number;
    updated: number;
    failed: number;
    duplicate: number;
    openingStockEntries: number;
    totalRows: number;
  } | null>(null);

  const [historyList, setHistoryList] = useState<ProductImportHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => `imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    if (!open) return;
    setError(null);
  }, [open]);

  function resetAll() {
    setStep("upload");
    setFile(null);
    setCsvText("");
    setImportMode(canEditProducts ? "create_and_update" : "create_only");
    setInspectResult(null);
    setFieldMapping({});
    setPreviewResult(null);
    setPreviewFilter("all");
    setConfirmOverwrite(false);
    setCommitResult(null);
    setError(null);
    setIdempotencyKey(`imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  }

  async function loadHistory() {
    setLoadingHistory(true);
    try {
      const res = await listImportHistoryApi(50);
      setHistoryList(res.data?.data || []);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load import history"));
    } finally {
      setLoadingHistory(false);
    }
  }

  async function handleDownloadTemplate(format: "xlsx" | "csv") {
    try {
      const res = await downloadImportTemplateApi(format);
      saveBlob(res.data, format === "csv" ? "nsyu_mobile_inventory_template.csv" : "nsyu_mobile_inventory_template.xlsx");
    } catch (err) {
      setError(apiErrorMessage(err, "Failed to download template"));
    }
  }

  async function handleInspectFile(selectedFile?: File, textOverride?: string) {
    const f = selectedFile !== undefined ? selectedFile : file;
    const t = textOverride !== undefined ? textOverride : csvText;

    if (!f && !t.trim()) {
      setError("Select an Excel (.xlsx, .xls) or CSV (.csv) file, or paste CSV rows first.");
      return;
    }
    if (f) {
      const ext = f.name.toLowerCase();
      if (!ext.endsWith(".xlsx") && !ext.endsWith(".xls") && !ext.endsWith(".csv")) {
        setError("Unsupported file format. Please upload .xlsx, .xls, or .csv.");
        return;
      }
    }

    setBusy(true);
    setError(null);
    try {
      const res = await inspectImportFileApi({
        file: f || undefined,
        csvText: !f ? t : undefined,
      });
      const data = res.data?.data;
      if (!data) throw new Error("Failed to read spreadsheet");
      const nextFieldMapping: Record<string, string[]> = {};
      for (const f of CORE_SYSTEM_IMPORT_FIELDS) {
        nextFieldMapping[f.key] = [];
      }
      for (const [hdr, rawKey] of Object.entries(data.autoMapping || {})) {
        const mapped = rawKey === "current_stock" ? "opening_stock" : rawKey;
        if (CORE_FIELD_KEYS.has(mapped) && !nextFieldMapping[mapped].includes(hdr)) {
          nextFieldMapping[mapped].push(hdr);
        }
      }
      setInspectResult({
        ...data,
        systemFields: CORE_SYSTEM_IMPORT_FIELDS.map((f) => ({
          key: f.key,
          label: f.label,
          required: f.key === "sku" || f.key === "purchase_price",
          group: "core",
          aliases: [],
        })),
      });
      setFieldMapping(nextFieldMapping);
      setStep("mapping");
    } catch (err) {
      setError(apiErrorMessage(err, "Could not inspect uploaded file"));
    } finally {
      setBusy(false);
    }
  }

  // Convert fixed database-field mapping (fieldKey -> header[]) into header -> fieldKey(s) for API
  const compiledColumnMapping = useMemo(() => {
    const out: Record<string, string | string[]> = {};
    for (const f of CORE_SYSTEM_IMPORT_FIELDS) {
      const hdrs = fieldMapping[f.key] || [];
      for (const hdr of hdrs) {
        if (!hdr) continue;
        const prev = out[hdr];
        if (!prev) {
          out[hdr] = f.key;
        } else if (Array.isArray(prev)) {
          if (!prev.includes(f.key)) prev.push(f.key);
        } else if (prev !== f.key) {
          out[hdr] = [prev, f.key];
        }
      }
    }
    return out;
  }, [fieldMapping]);

  // Required mappings: SKU always required; Purchase Price required unless updating existing SKUs only
  const requiredFieldStatus = useMemo(() => {
    const requiredKeys = importMode === "update_only" ? ["sku"] : ["sku", "purchase_price"];
    const missing = requiredKeys.filter((k) => (fieldMapping[k] || []).length === 0);
    return {
      missing,
      isComplete: missing.length === 0,
    };
  }, [fieldMapping, importMode]);

  async function handleRunValidation(overrideMode?: UnifiedImportMode) {
    const effectiveMode = typeof overrideMode === "string" ? overrideMode : importMode;
    if (typeof overrideMode !== "string" && !requiredFieldStatus.isComplete) {
      setError(`Map required fields before validating: ${requiredFieldStatus.missing.join(", ")} (all other fields are optional).`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const targetCatObj = targetCategoryId ? categories.find((c) => c.id === Number(targetCategoryId)) : undefined;
      const res = await validateImportPreviewApi({
        file: file || undefined,
        csvText: !file ? csvText : undefined,
        columnMapping: compiledColumnMapping,
        targetCategoryId: targetCatObj ? targetCatObj.id : null,
        targetCategoryName: targetCatObj ? targetCatObj.name : null,
        importMode: effectiveMode,
        shopId,
      });
      if (res.data?.success && res.data.data) {
        setPreviewResult(res.data.data);
        setConfirmOverwrite(false);
        setStep("preview");
      } else {
        setError(res.data?.message || "Validation failed");
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Validation failed"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadPreviewErrors(format: "xlsx" | "csv") {
    if (!previewResult) return;
    try {
      const res = await downloadPreviewErrorReportApi(previewResult.rows, format);
      saveBlob(res.data, `import_error_report.${format}`);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not generate error report"));
    }
  }

  async function handleCommitImport() {
    if (!previewResult || previewResult.summary.readyToImport === 0) {
      setError("No valid rows are ready to import.");
      return;
    }
    const hasExistingUpdates = previewResult.rows.some((r) => r.status === "existing" && r.readyToImport);
    if (hasExistingUpdates && !confirmOverwrite) {
      setError("Please confirm overwriting existing product records before importing.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const targetCatObj = targetCategoryId ? categories.find((c) => c.id === Number(targetCategoryId)) : undefined;
      const res = await commitProductImportApi({
        filename: previewResult.filename || file?.name || "import.xlsx",
        fileFormat: previewResult.fileFormat || "xlsx",
        importMode,
        targetCategoryName: targetCatObj?.name || null,
        shopId,
        confirmOverwrite: hasExistingUpdates ? confirmOverwrite : true,
        clientRequestId: idempotencyKey,
        preview: previewResult,
      });

      if (res.data?.success && res.data.data) {
        setCommitResult(res.data.data);
        setStep("result");
        onSuccess();
      } else {
        setError(res.data?.message || "Import commit failed");
      }
    } catch (err) {
      setError(apiErrorMessage(err, "Import commit failed"));
    } finally {
      setBusy(false);
    }
  }

  const filteredPreviewRows = useMemo(() => {
    if (!previewResult) return [];
    if (previewFilter === "all") return previewResult.rows;
    if (previewFilter === "valid") return previewResult.rows.filter((r) => r.status === "valid");
    if (previewFilter === "yellow") return previewResult.rows.filter((r) => r.status === "duplicate" || r.status === "existing");
    return previewResult.rows.filter((r) => r.status === "invalid");
  }, [previewResult, previewFilter]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] bg-navy-950/55 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-pop border border-border w-full max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden animate-scale-in">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-emerald-50/70 to-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center text-lg shadow-xs">
              📥
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">Import Mobile Shop Products (.xlsx, .xls, .csv)</h2>
              <p className="text-xs text-slate-500">
                Download templates, map columns, validate categories &amp; mobile models, and import safely with stock ledger entries.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStep("history");
                loadHistory();
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                step === "history"
                  ? "bg-emerald-700 text-white border-emerald-700"
                  : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
              }`}
            >
              📜 Import History
            </button>
            <button
              type="button"
              onClick={() => {
                resetAll();
                onClose();
              }}
              className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold flex items-center justify-center cursor-pointer"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Stepper Bar */}
        {step !== "history" && (
          <div className="px-6 py-2.5 bg-slate-50/80 border-b border-slate-100 flex items-center gap-2 overflow-x-auto text-[11px] font-bold">
            {[
              { id: "upload", label: "1. Upload & Template" },
              { id: "mapping", label: "2. Column Mapping" },
              { id: "preview", label: "3. Preview & Validate" },
              { id: "confirm", label: "4. Confirm Import" },
              { id: "result", label: "5. Complete" },
            ].map((s, idx) => (
              <div key={s.id} className="flex items-center gap-2 shrink-0">
                <span
                  className={`px-2.5 py-1 rounded-lg ${
                    step === s.id
                      ? "bg-emerald-700 text-white"
                      : "bg-white text-slate-500 border border-slate-200"
                  }`}
                >
                  {s.label}
                </span>
                {idx < 4 && <span className="text-slate-300">→</span>}
              </div>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
              <span>⚠️</span>
              <span className="flex-1">{error}</span>
              <button type="button" onClick={() => setError(null)} className="text-rose-500 font-bold">✕</button>
            </div>
          )}

          {/* STEP 1: UPLOAD & TEMPLATES */}
          {step === "upload" && (
            <div className="space-y-5">
              {/* Template Downloads */}
              <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black text-emerald-950">Standard Mobile Shop Templates</div>
                  <div className="text-[11px] text-emerald-800 mt-0.5">
                    Includes sample rows (Mobile, Tempered Glass, Folder, Charger) + Instructions sheet explaining accepted formats.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate("xlsx")}
                    className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    ⬇ Download Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate("csv")}
                    className="px-3.5 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-50 text-xs font-bold cursor-pointer"
                  >
                    ⬇ Download CSV (.csv)
                  </button>
                </div>
              </div>

              {/* Options */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    Target Product Category (Optional)
                  </label>
                  <select
                    value={targetCategoryId}
                    onChange={(e) => setTargetCategoryId(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="">Use Category Column from File (Mixed Categories)</option>
                    {categories.filter((c) => c.status === "active").map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                    Import Mode
                  </label>
                  <select
                    value={importMode}
                    onChange={(e) => setImportMode(e.target.value as UnifiedImportMode)}
                    className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="create_only">Create New Products Only (Flag Existing SKUs)</option>
                    {canEditProducts && (
                      <>
                        <option value="create_and_update">Create New + Update Existing SKUs (Preserve Empty Fields)</option>
                        <option value="update_only">Update Existing SKUs Only (Preserve Empty Fields)</option>
                      </>
                    )}
                  </select>
                </div>
              </div>

              {/* Mode Switcher */}
              <div className="flex items-center gap-2 p-1 bg-slate-100 rounded-xl w-fit">
                <button
                  type="button"
                  onClick={() => setUploadMode("file")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    uploadMode === "file" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  📁 Upload Excel / CSV File
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode("paste")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    uploadMode === "paste" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                  }`}
                >
                  📋 Paste CSV Data
                </button>
              </div>

              {uploadMode === "file" ? (
                <label className="block border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-2xl p-10 text-center bg-slate-50/70 hover:bg-emerald-50/20 cursor-pointer transition">
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setFile(f);
                        setCsvText("");
                        handleInspectFile(f, "");
                      }
                    }}
                  />
                  <div className="text-3xl mb-2">📊</div>
                  <div className="text-sm font-black text-slate-800">
                    {file ? `Selected: ${file.name}` : "Click to choose .xlsx, .xls, or .csv file"}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    After uploading, you can map custom column headings before validation.
                  </p>
                </label>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={7}
                    value={csvText}
                    onChange={(e) => {
                      setCsvText(e.target.value);
                      setFile(null);
                    }}
                    placeholder={"Product Name,SKU,Category,Purchase Price,Selling Price,Opening Stock\niPhone 15 Glass,TG-001,Tempered Glass,35,149,50"}
                    className="w-full p-3 text-xs font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-emerald-600"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy || !csvText.trim()}
                      onClick={() => handleInspectFile(undefined, csvText)}
                      className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? "Analyzing..." : "Next: Map Columns →"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: COLUMN MAPPING */}
          {step === "mapping" && inspectResult && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-black text-slate-900">Map Uploaded Columns to System Fields</h3>
                  <p className="text-xs text-slate-500">
                    File: <strong>{inspectResult.filename}</strong> ({inspectResult.totalRawRows} data rows detected on sheet "{inspectResult.sheetName}").
                  </p>
                </div>
                {!requiredFieldStatus.isComplete && (
                  <div className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                    Missing required mappings:{" "}
                    {requiredFieldStatus.missing
                      .map((k) => CORE_SYSTEM_IMPORT_FIELDS.find((f) => f.key === k)?.label || k)
                      .join(", ")}{" "}
                    (all other fields are optional)
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="p-3 w-[34%]">Database Field (Fixed)</th>
                      <th className="p-3 w-[44%]">Uploaded File Column(s)</th>
                      <th className="p-3 w-[22%]">Row 1 Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {CORE_SYSTEM_IMPORT_FIELDS.map((f) => {
                      const selectedHeaders = fieldMapping[f.key] || [];
                      const primaryHeader = selectedHeaders[0] || "";
                      const extraHeaders = selectedHeaders.slice(1);
                      const remainingHeaders = inspectResult.headers.filter((h) => !selectedHeaders.includes(h));
                      const isReq = f.key === "sku" || (f.key === "purchase_price" && importMode !== "update_only");

                      const previewParts = selectedHeaders
                        .map((hdr) => {
                          const v = inspectResult.sampleRows[0]?.values?.[hdr];
                          return v !== undefined && v !== null ? String(v).trim() : "";
                        })
                        .filter(Boolean);
                      const samplePreview =
                        previewParts.length === 0
                          ? ""
                          : previewParts.length === 1
                          ? previewParts[0]
                          : f.key === "name"
                          ? previewParts.join(" ")
                          : f.key === "brand" || f.key === "model" || f.key === "box_number" || f.key === "rack_number"
                          ? previewParts.join(", ")
                          : previewParts[0];

                      return (
                        <tr key={f.key} className="hover:bg-slate-50/70 align-top">
                          <td className="p-3">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span>{f.label}</span>
                              {isReq ? (
                                <span className="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-black uppercase">
                                  Required
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400 font-semibold">Optional</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">{f.display}</div>
                          </td>
                          <td className="p-3 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <select
                                value={primaryHeader}
                                onChange={(e) => {
                                  const nextHdr = e.target.value;
                                  setFieldMapping((prev) => {
                                    if (!nextHdr) {
                                      return { ...prev, [f.key]: [] };
                                    }
                                    const keptExtras = (prev[f.key] || []).slice(1).filter((h) => h !== nextHdr);
                                    return { ...prev, [f.key]: [nextHdr, ...keptExtras] };
                                  });
                                }}
                                className={`flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                  primaryHeader
                                    ? "border-emerald-300 bg-emerald-50/40 text-emerald-950"
                                    : "border-slate-200 text-slate-500 bg-white"
                                }`}
                              >
                                <option value="">— Do not import (Skip) —</option>
                                {inspectResult.headers.map((hdr) => {
                                  const val = inspectResult.sampleRows[0]?.values?.[hdr];
                                  const shortVal =
                                    val !== undefined && val !== null && String(val).trim() !== ""
                                      ? ` (e.g. ${String(val).trim().slice(0, 24)})`
                                      : "";
                                  return (
                                    <option key={hdr} value={hdr}>
                                      {hdr}
                                      {shortVal}
                                    </option>
                                  );
                                })}
                              </select>

                              {primaryHeader && remainingHeaders.length > 0 && (
                                <select
                                  value=""
                                  onChange={(e) => {
                                    const addHdr = e.target.value;
                                    if (!addHdr) return;
                                    setFieldMapping((prev) => ({
                                      ...prev,
                                      [f.key]: [...(prev[f.key] || []), addHdr],
                                    }));
                                  }}
                                  className="px-2 py-1.5 rounded-lg border border-dashed border-emerald-400 bg-white text-[11px] font-bold text-emerald-800 hover:bg-emerald-50 cursor-pointer"
                                  title="Select an additional uploaded column to merge into this database field"
                                >
                                  <option value="">+ Add column</option>
                                  {remainingHeaders.map((hdr) => (
                                    <option key={hdr} value={hdr}>
                                      + {hdr}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>

                            {extraHeaders.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-bold text-slate-400">Merged:</span>
                                {extraHeaders.map((hdr) => (
                                  <span
                                    key={hdr}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-semibold"
                                  >
                                    <span>{hdr}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setFieldMapping((prev) => ({
                                          ...prev,
                                          [f.key]: (prev[f.key] || []).filter((x) => x !== hdr),
                                        }))
                                      }
                                      className="text-emerald-700 hover:text-rose-700 font-bold leading-none"
                                      title={`Remove ${hdr}`}
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="p-3 font-mono text-[11px] text-slate-600 break-words">
                            {samplePreview || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep("upload")}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  ← Change File
                </button>
                <button
                  type="button"
                  disabled={busy || !requiredFieldStatus.isComplete}
                  onClick={() => handleRunValidation()}
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Validating Rows..." : "Validate & Preview Rows →"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: PREVIEW & VALIDATION */}
          {step === "preview" && previewResult && (
            <div className="space-y-4">
              {/* Summary KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-center">
                {[
                  { label: "Total Rows", val: previewResult.summary.totalRows, cls: "bg-slate-50 border-slate-200 text-slate-900" },
                  { label: "Valid (Green)", val: previewResult.summary.validRows, cls: "bg-emerald-50 border-emerald-200 text-emerald-800" },
                  { label: "Invalid (Red)", val: previewResult.summary.invalidRows, cls: "bg-rose-50 border-rose-200 text-rose-800" },
                  { label: "Duplicate (Yellow)", val: previewResult.summary.duplicateRows, cls: "bg-amber-50 border-amber-200 text-amber-800" },
                  { label: "New Products", val: previewResult.summary.newProducts, cls: "bg-emerald-50/70 border-emerald-200 text-emerald-900" },
                  { label: "Existing SKUs", val: previewResult.summary.existingProducts, cls: "bg-amber-50/70 border-amber-200 text-amber-900" },
                  { label: "Ready to Import", val: previewResult.summary.readyToImport, cls: "bg-blue-50 border-blue-200 text-blue-900" },
                ].map((k) => (
                  <div key={k.label} className={`p-2.5 rounded-xl border ${k.cls}`}>
                    <div className="text-[10px] font-bold uppercase opacity-75">{k.label}</div>
                    <div className="text-lg font-black tabular mt-0.5">{k.val}</div>
                  </div>
                ))}
              </div>

              {/* Filter & Error Report Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
                  {[
                    { id: "all", label: `All (${previewResult.summary.totalRows})` },
                    { id: "valid", label: `Valid (${previewResult.summary.validRows})` },
                    { id: "yellow", label: `Duplicate / Review (${previewResult.summary.duplicateRows + previewResult.summary.existingProducts})` },
                    { id: "invalid", label: `Invalid (${previewResult.summary.invalidRows})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPreviewFilter(tab.id as any)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                        previewFilter === tab.id ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {(previewResult.summary.invalidRows > 0 || previewResult.summary.duplicateRows > 0) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {canEditProducts && importMode === "create_only" && previewResult.summary.duplicateRows > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setImportMode("create_and_update");
                          handleRunValidation("create_and_update");
                        }}
                        className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100 text-xs font-bold cursor-pointer"
                      >
                        ↻ Switch to Create + Update Existing
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDownloadPreviewErrors("xlsx")}
                      className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-bold cursor-pointer"
                    >
                      ⬇ Error Report (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadPreviewErrors("csv")}
                      className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer"
                    >
                      ⬇ Error Report (.csv)
                    </button>
                  </div>
                )}
              </div>

              {/* Preview Table */}
              <div className="border border-slate-200 rounded-2xl overflow-x-auto max-h-[38vh]">
                <table className="w-full text-left text-xs min-w-[820px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600 sticky top-0">
                    <tr>
                      <th className="p-2.5">Row</th>
                      <th className="p-2.5">Product</th>
                      <th className="p-2.5">SKU</th>
                      <th className="p-2.5">Category</th>
                      <th className="p-2.5 text-right">Purchase</th>
                      <th className="p-2.5 text-right">Selling</th>
                      <th className="p-2.5 text-center">Stock</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5">Validation Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPreviewRows.map((row: ValidatedImportRow) => (
                      <tr
                        key={row.rowNumber}
                        className={
                          row.badgeColor === "red"
                            ? "bg-rose-50/40"
                            : row.badgeColor === "yellow"
                            ? "bg-amber-50/40"
                            : "bg-white"
                        }
                      >
                        <td className="p-2.5 font-mono text-slate-500">{row.rowNumber}</td>
                        <td className="p-2.5 font-bold text-slate-900">
                          <div>{row.normalized.name || "—"}</div>
                        </td>
                        <td className="p-2.5 font-mono">{row.normalized.sku || "Empty"}</td>
                        <td className="p-2.5">
                          <div>{row.normalized.category_name || "—"}</div>
                          {row.normalized.subcategory_name && (
                            <div className="text-[10px] text-indigo-700 font-semibold">↳ {row.normalized.subcategory_name}</div>
                          )}
                        </td>
                        <td className="p-2.5 text-right tabular">₹{row.normalized.purchase_price}</td>
                        <td className="p-2.5 text-right tabular font-bold">₹{row.normalized.selling_price}</td>
                        <td className="p-2.5 text-center tabular">
                          {row.normalized.opening_stock} {row.normalized.unit}
                        </td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              row.badgeColor === "green"
                                ? "bg-emerald-100 text-emerald-800"
                                : row.badgeColor === "yellow"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {row.status === "valid"
                              ? "Valid"
                              : row.status === "existing"
                              ? "Existing (Update)"
                              : row.status === "duplicate"
                              ? "Duplicate"
                              : "Invalid"}
                          </span>
                        </td>
                        <td className="p-2.5 text-[11px]">
                          {row.errors.length > 0 && (
                            <div className="text-rose-700 font-semibold">{row.errors.join("; ")}</div>
                          )}
                          {row.warnings.length > 0 && (
                            <div className="text-amber-700 font-medium">{row.warnings.join("; ")}</div>
                          )}
                          {row.existingMatch && row.status === "existing" && (
                            <div className="text-amber-800">
                              Updates existing "{row.existingMatch.name}" (Old Cost ₹{row.existingMatch.oldPurchasePrice} → ₹{row.normalized.purchase_price}, Old Sell ₹{row.existingMatch.oldSellingPrice} → ₹{row.normalized.selling_price})
                            </div>
                          )}
                          {row.errors.length === 0 && row.warnings.length === 0 && row.status === "valid" && (
                            <span className="text-emerald-700 font-semibold">Ready ({row.normalized.margin_percent}% margin)</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep("upload")}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    ↻ Re-upload Corrected File
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep("mapping")}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                  >
                    ← Adjust Mapping
                  </button>
                </div>
                <button
                  type="button"
                  disabled={previewResult.summary.readyToImport === 0}
                  onClick={() => setStep("confirm")}
                  className="px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  Continue to Confirm ({previewResult.summary.readyToImport} rows) →
                </button>
              </div>
            </div>
          )}

          {/* STEP 4: EXPLICIT IMPORT CONFIRMATION */}
          {step === "confirm" && previewResult && (
            <div className="space-y-5 max-w-2xl mx-auto py-3">
              <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <h3 className="text-base font-black text-slate-900">Confirm Safe Product Import</h3>
                <p className="text-xs text-slate-600">
                  Only valid rows will be committed in an atomic database transaction. Invalid and duplicate rows are excluded.
                </p>
                <div className="grid grid-cols-2 gap-3 pt-2 text-xs">
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-emerald-800 font-bold">New Products to Create</div>
                    <div className="text-2xl font-black text-emerald-950">{previewResult.summary.newProducts}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-amber-800 font-bold">Existing Products to Update</div>
                    <div className="text-2xl font-black text-amber-950">{previewResult.summary.existingProducts}</div>
                  </div>
                </div>
                <div className="text-xs text-slate-500">
                  Skipped (Invalid / Duplicate): <strong>{previewResult.summary.invalidRows + previewResult.summary.duplicateRows}</strong> row(s).
                </div>
              </div>

              {previewResult.summary.existingProducts > 0 && (
                <label className="flex items-start gap-3 p-4 rounded-2xl bg-amber-50 border border-amber-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmOverwrite}
                    onChange={(e) => setConfirmOverwrite(e.target.checked)}
                    className="mt-0.5 rounded text-amber-600"
                  />
                  <div className="text-xs text-amber-950">
                    <strong className="block">Confirm updating {previewResult.summary.existingProducts} existing SKU(s)</strong>
                    <span>
                      I have reviewed the old vs. new prices and details on the preview screen and confirm overwriting those existing records.
                    </span>
                  </div>
                </label>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep("preview")}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  ← Back to Preview
                </button>
                <button
                  type="button"
                  disabled={busy || (previewResult.summary.existingProducts > 0 && !confirmOverwrite)}
                  onClick={handleCommitImport}
                  className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "Importing Safely..." : `Confirm & Import ${previewResult.summary.readyToImport} Row(s)`}
                </button>
              </div>
            </div>
          )}

          {/* STEP 5: RESULT */}
          {step === "result" && commitResult && (
            <div className="space-y-5 max-w-xl mx-auto py-4 text-center">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 mx-auto flex items-center justify-center text-2xl">
                ✓
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Import Completed</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Created <strong>{commitResult.inserted}</strong> new products, updated <strong>{commitResult.updated}</strong> existing products, and recorded <strong>{commitResult.openingStockEntries}</strong> opening stock ledger entries.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const res = await downloadHistorySummaryApi(commitResult.historyId);
                    saveBlob(res.data, `import_${commitResult.historyId}_summary.xlsx`);
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold cursor-pointer"
                >
                  ⬇ Download Import Summary (.xlsx)
                </button>
                {(commitResult.failed > 0 || commitResult.duplicate > 0) && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await downloadHistoryErrorReportApi(commitResult.historyId, "xlsx");
                      saveBlob(res.data, `import_${commitResult.historyId}_errors.xlsx`);
                    }}
                    className="px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    ⬇ Download Error Report (.xlsx)
                  </button>
                )}
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetAll}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Import Another File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetAll();
                    onClose();
                  }}
                  className="px-5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  Done & View Inventory
                </button>
              </div>
            </div>
          )}

          {/* IMPORT HISTORY */}
          {step === "history" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-slate-900">Product Import History</h3>
                <button
                  type="button"
                  onClick={() => setStep("upload")}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  + New Import
                </button>
              </div>
              {loadingHistory ? (
                <div className="py-12 text-center text-xs text-slate-400">Loading import history...</div>
              ) : historyList.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">No imports recorded yet.</div>
              ) : (
                <div className="border border-slate-200 rounded-2xl overflow-x-auto">
                  <table className="w-full text-left text-xs min-w-[760px]">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-600">
                      <tr>
                        <th className="p-3">Date</th>
                        <th className="p-3">Filename</th>
                        <th className="p-3">User</th>
                        <th className="p-3 text-center">Total</th>
                        <th className="p-3 text-center">Inserted</th>
                        <th className="p-3 text-center">Updated</th>
                        <th className="p-3 text-center">Failed / Dup</th>
                        <th className="p-3 text-right">Downloads</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyList.map((h) => (
                        <tr key={h.id} className="hover:bg-slate-50/70">
                          <td className="p-3 text-slate-500 font-mono text-[11px]">
                            {new Date(h.created_at).toLocaleString("en-IN")}
                          </td>
                          <td className="p-3 font-bold text-slate-900">{h.filename}</td>
                          <td className="p-3 text-slate-600">{h.actor_name || `${h.actor_type} #${h.actor_id}`}</td>
                          <td className="p-3 text-center tabular">{h.total_rows}</td>
                          <td className="p-3 text-center tabular font-bold text-emerald-700">{h.inserted_count}</td>
                          <td className="p-3 text-center tabular font-bold text-amber-700">{h.updated_count}</td>
                          <td className="p-3 text-center tabular text-rose-600">
                            {h.failed_count} / {h.duplicate_count}
                          </td>
                          <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await downloadHistorySummaryApi(h.id);
                                saveBlob(res.data, `import_${h.id}_summary.xlsx`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                            >
                              Summary
                            </button>
                            {(h.failed_count > 0 || h.duplicate_count > 0) && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await downloadHistoryErrorReportApi(h.id, "xlsx");
                                  saveBlob(res.data, `import_${h.id}_errors.xlsx`);
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] cursor-pointer"
                              >
                                Errors
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
