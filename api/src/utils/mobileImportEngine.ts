import xlsx from "xlsx";
import sequelize from "../config/database";
import {
  Category,
  Subcategory,
  Product,
  ProductStock,
  Supplier,
  MobileModel,
  ProductMobileModel,
  ProductImportHistory,
  AuditLog,
} from "../models";
import { recordStockMovement } from "./inventory";
import { ALLOWED_UNITS, UNIT_PRECISION, getCategorySpecByName, resolveOrCreateProductGroup } from "./mobileInventoryConfig";
import { normalizeBoxCode, normalizeRackCode } from "./boxStock";

export type ImportMode = "create_only" | "create_and_update" | "update_only";

export interface SystemImportField {
  key: string;
  label: string;
  required: boolean;
  group: "core" | "pricing" | "stock" | "attribute" | "location";
  aliases: string[];
}

export const SYSTEM_IMPORT_FIELDS: SystemImportField[] = [
  { key: "name", label: "Product Name", required: true, group: "core", aliases: ["product name", "product_name", "name", "item name", "item_name", "title", "product"] },
  { key: "sku", label: "SKU", required: true, group: "core", aliases: ["sku", "sku code", "sku_code", "item code", "item_code", "code no", "code no."] },
  { key: "product_code", label: "Product Code", required: false, group: "core", aliases: ["product code", "product_code", "prod code"] },
  { key: "category", label: "Category", required: false, group: "core", aliases: ["category", "category name", "category_name", "cat", "group"] },
  { key: "subcategory", label: "Subcategory", required: false, group: "core", aliases: ["subcategory", "sub category", "sub_category"] },
  { key: "brand", label: "Brand / Product Group (Company)", required: false, group: "core", aliases: ["brand", "make", "manufacturer", "company", "product group", "product_group", "company name"] },
  { key: "barcode", label: "Barcode", required: false, group: "core", aliases: ["barcode", "upc", "ean", "gtin"] },
  { key: "unit", label: "Unit of Measurement", required: false, group: "core", aliases: ["unit", "uom", "unit of measurement"] },
  { key: "purchase_price", label: "Purchase Price", required: true, group: "pricing", aliases: ["purchase price", "purchase_price", "purchase rate", "purchase_rate", "cost price", "cost", "buy price", "rate"] },
  { key: "selling_price", label: "Selling Price", required: true, group: "pricing", aliases: ["selling price", "selling_price", "selling rate", "selling_rate", "sale price", "retail price", "price"] },
  { key: "live_price", label: "Live Price", required: false, group: "pricing", aliases: ["live price", "live_price", "online price", "online rate"] },
  { key: "mrp", label: "MRP", required: false, group: "pricing", aliases: ["mrp", "list price", "max retail price"] },
  { key: "tax_percent", label: "Tax (%)", required: false, group: "pricing", aliases: ["tax", "tax %", "tax_percent", "gst", "gst %"] },
  { key: "opening_stock", label: "Opening Stock", required: false, group: "stock", aliases: ["opening stock", "opening_stock", "qty", "quantity", "initial stock"] },
  { key: "current_stock", label: "Current Stock", required: false, group: "stock", aliases: ["current stock", "current_stock", "stock", "on hand", "available stock"] },
  { key: "min_stock", label: "Minimum Stock", required: false, group: "stock", aliases: ["minimum stock", "min stock", "min_stock", "reorder level", "reorder"] },
  { key: "max_stock", label: "Maximum Stock", required: false, group: "stock", aliases: ["maximum stock", "max stock", "max_stock"] },
  { key: "supplier", label: "Supplier", required: false, group: "location", aliases: ["supplier", "supplier name", "vendor"] },
  { key: "box_number", label: "Box Number", required: false, group: "location", aliases: ["box number", "box_number", "box", "box no"] },
  { key: "rack_number", label: "Rack Number", required: false, group: "location", aliases: ["rack number", "rack_number", "rack", "rack no", "shelf"] },
  { key: "status", label: "Status", required: false, group: "core", aliases: ["status", "show status", "active", "state"] },
  { key: "description", label: "Description", required: false, group: "core", aliases: ["description", "desc", "notes", "details"] },
  { key: "created_date", label: "Created Date", required: false, group: "core", aliases: ["created date", "created_date", "date"] },
  // Category-specific & compatibility columns
  { key: "compatible_models", label: "Compatible Models", required: false, group: "attribute", aliases: ["compatible models", "compatible_models", "compatible mobile models", "models"] },
  { key: "model", label: "Model", required: false, group: "attribute", aliases: ["model", "model name", "device model"] },
  { key: "color", label: "Color", required: false, group: "attribute", aliases: ["color", "colour"] },
  { key: "ram", label: "RAM", required: false, group: "attribute", aliases: ["ram", "memory"] },
  { key: "storage", label: "Storage", required: false, group: "attribute", aliases: ["storage", "rom", "internal storage"] },
  { key: "imei", label: "IMEI / Serial Number", required: false, group: "attribute", aliases: ["imei", "imei / serial number", "serial", "serial number"] },
  { key: "warranty", label: "Warranty", required: false, group: "attribute", aliases: ["warranty", "warranty period"] },
  { key: "glass_type", label: "Glass Type", required: false, group: "attribute", aliases: ["glass type", "glass_type"] },
  { key: "finish", label: "Finish", required: false, group: "attribute", aliases: ["finish", "surface"] },
  { key: "thickness", label: "Thickness", required: false, group: "attribute", aliases: ["thickness"] },
  { key: "folder_type", label: "Folder Type", required: false, group: "attribute", aliases: ["folder type", "folder_type", "cover type"] },
  { key: "material", label: "Material", required: false, group: "attribute", aliases: ["material"] },
  { key: "wattage", label: "Wattage", required: false, group: "attribute", aliases: ["wattage", "watts", "power"] },
  { key: "connector_type", label: "Connector Type", required: false, group: "attribute", aliases: ["connector type", "connector_type", "connector"] },
  { key: "output", label: "Output", required: false, group: "attribute", aliases: ["output", "output spec"] },
  { key: "fast_charging", label: "Fast Charging Support", required: false, group: "attribute", aliases: ["fast charging", "fast charging support", "fast_charging"] },
  { key: "cable_type", label: "Cable Type", required: false, group: "attribute", aliases: ["cable type", "cable_type"] },
  { key: "length", label: "Length", required: false, group: "attribute", aliases: ["length", "cable length"] },
  { key: "capacity", label: "Capacity", required: false, group: "attribute", aliases: ["capacity", "mah"] },
  { key: "output_wattage", label: "Output Wattage", required: false, group: "attribute", aliases: ["output wattage", "output_wattage"] },
  { key: "ports", label: "Number of Ports", required: false, group: "attribute", aliases: ["number of ports", "ports", "port count"] },
];

/** Neutralizes spreadsheet formula injection (=, +, -, @, tab, cr) in text fields and exports. */
export function sanitizeSpreadsheetText(val: any): string {
  if (val === undefined || val === null) return "";
  const trimmed = String(val).trim();
  if (!trimmed) return "";
  // For formula prefixes in text fields, strip leading formula markers or neutralize on export
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return trimmed.replace(/^[=+\-@\t\r]+/, "").trim();
  }
  return trimmed;
}

export function escapeFormulaForExport(val: any): string {
  const s = String(val ?? "");
  if (/^[=+\-@\t\r]/.test(s)) {
    return `'${s}`;
  }
  return s;
}

function normalizeHeader(h: string): string {
  return String(h || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

export function autoDetectColumnMapping(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const usedFields = new Set<string>();

  for (const header of headers) {
    const norm = normalizeHeader(header);
    if (!norm) continue;
    // Exact alias match first
    let matchedField: SystemImportField | undefined;
    for (const f of SYSTEM_IMPORT_FIELDS) {
      if (usedFields.has(f.key)) continue;
      if (f.aliases.some((a) => normalizeHeader(a) === norm)) {
        matchedField = f;
        break;
      }
    }
    if (matchedField) {
      mapping[header] = matchedField.key;
      usedFields.add(matchedField.key);
    }
  }
  return mapping;
}

export function extractSpreadsheetMatrix(buffer: Buffer): {
  headers: string[];
  rows: Array<{ rowNumber: number; values: Record<string, any> }>;
  sheetName: string;
} {
  const wb = xlsx.read(buffer, { type: "buffer", cellDates: true, raw: false });
  // Prefer "Products" sheet if present, else first non-Instructions sheet
  const sheetName =
    wb.SheetNames.find((n) => n.toLowerCase() === "products") ||
    wb.SheetNames.find((n) => n.toLowerCase() !== "instructions") ||
    wb.SheetNames[0];

  if (!sheetName) {
    return { headers: [], rows: [], sheetName: "" };
  }

  const sheet = wb.Sheets[sheetName];
  const matrix: any[][] = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (!matrix || matrix.length === 0) {
    return { headers: [], rows: [], sheetName };
  }

  // Find header row (first non-empty row)
  let headerIdx = -1;
  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const nonEmpty = (matrix[i] || []).filter((c) => String(c ?? "").trim() !== "").length;
    if (nonEmpty >= 2) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) headerIdx = 0;

  const rawHeaders = (matrix[headerIdx] || []).map((c, idx) => {
    const clean = String(c ?? "").trim();
    return clean || `Column_${idx + 1}`;
  });

  // Ensure unique header names
  const seenHeader = new Map<string, number>();
  const headers = rawHeaders.map((h) => {
    const count = seenHeader.get(h) || 0;
    seenHeader.set(h, count + 1);
    return count === 0 ? h : `${h} (${count + 1})`;
  });

  const rows: Array<{ rowNumber: number; values: Record<string, any> }> = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || [];
    const hasContent = rowArr.some((c) => String(c ?? "").trim() !== "");
    if (!hasContent) continue; // safely skip blank rows
    const values: Record<string, any> = {};
    headers.forEach((h, idx) => {
      values[h] = rowArr[idx] !== undefined && rowArr[idx] !== null ? String(rowArr[idx]).trim() : "";
    });
    rows.push({ rowNumber: r + 1, values });
  }

  return { headers, rows, sheetName };
}

export function inspectSpreadsheetForMapping(buffer: Buffer) {
  const { headers, rows, sheetName } = extractSpreadsheetMatrix(buffer);
  const autoMapping = autoDetectColumnMapping(headers);
  return {
    sheetName,
    headers,
    autoMapping,
    sampleRows: rows.slice(0, 5),
    totalRawRows: rows.length,
    systemFields: SYSTEM_IMPORT_FIELDS,
  };
}

/** Strict numeric parser — rejects alphabetic/garbage text instead of silently coercing! */
function parseStrictNumber(raw: any): { valid: boolean; value: number | null; empty: boolean } {
  if (raw === undefined || raw === null) return { valid: true, value: null, empty: true };
  const s = String(raw).trim();
  if (s === "") return { valid: true, value: null, empty: true };
  // Allow optional currency symbols ₹, $, commas, and standard decimal notation
  const cleaned = s.replace(/[₹$,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return { valid: false, value: null, empty: false };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num)) {
    return { valid: false, value: null, empty: false };
  }
  return { valid: true, value: num, empty: false };
}

function countDecimals(num: number): number {
  const str = String(num);
  const parts = str.split(".");
  return parts[1] ? parts[1].length : 0;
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

export interface ImportPreviewReport {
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

export async function validateAndPreviewImport(params: {
  ownerId: number;
  shopId: number;
  buffer: Buffer;
  columnMapping?: Record<string, string>; // excelHeader -> systemFieldKey
  targetCategoryId?: number | null;
  targetCategoryName?: string | null;
  importMode?: ImportMode;
}): Promise<ImportPreviewReport> {
  const {
    ownerId,
    shopId,
    buffer,
    targetCategoryId,
    targetCategoryName,
    importMode = "create_only",
  } = params;

  const { headers, rows } = extractSpreadsheetMatrix(buffer);
  const mapping = params.columnMapping && Object.keys(params.columnMapping).length > 0
    ? params.columnMapping
    : autoDetectColumnMapping(headers);

  // Invert mapping: systemFieldKey -> excelHeader
  const fieldToHeader: Record<string, string> = {};
  for (const [excelHeader, sysField] of Object.entries(mapping)) {
    if (sysField && !fieldToHeader[sysField]) {
      fieldToHeader[sysField] = excelHeader;
    }
  }

  // Load reference tables once for fast validation
  const [categories, subcategories, suppliers, mobileModels, existingProducts, existingStocks] = await Promise.all([
    Category.findAll({ where: { owner_id: ownerId } }),
    Subcategory.findAll({ where: { owner_id: ownerId } }),
    Supplier.findAll({ where: { owner_id: ownerId } }),
    MobileModel.findAll({ where: { owner_id: ownerId } }),
    Product.findAll({ where: { owner_id: ownerId } }),
    ProductStock.findAll({ where: { owner_id: ownerId, shop_id: shopId } }),
  ]);

  const catByLower = new Map(categories.map((c) => [c.name.trim().toLowerCase(), c]));
  const catById = new Map(categories.map((c) => [c.id, c]));
  const subByCatAndLower = new Map(subcategories.map((s) => [`${s.category_id}|${s.name.trim().toLowerCase()}`, s]));
  const supplierByLower = new Map(suppliers.map((s) => [s.name.trim().toLowerCase(), s]));
  const modelByLower = new Map(mobileModels.map((m) => [m.name.trim().toLowerCase(), m]));
  const productBySkuUpper = new Map(existingProducts.map((p) => [p.sku.trim().toUpperCase(), p]));
  const stockByProductId = new Map(existingStocks.map((st) => [st.product_id, Number(st.current_stock || 0)]));

  const defaultCat = targetCategoryId
    ? catById.get(Number(targetCategoryId))
    : targetCategoryName
    ? catByLower.get(String(targetCategoryName).trim().toLowerCase())
    : undefined;

  const seenSkusInFile = new Map<string, number>();
  const validatedRows: ValidatedImportRow[] = [];

  const getRaw = (rowValues: Record<string, any>, sysKey: string): string => {
    const hdr = fieldToHeader[sysKey];
    if (!hdr) return "";
    return rowValues[hdr] !== undefined && rowValues[hdr] !== null ? String(rowValues[hdr]).trim() : "";
  };

  for (const row of rows) {
    const errors: string[] = [];
    const warnings: string[] = [];

    const rawName = sanitizeSpreadsheetText(getRaw(row.values, "name"));
    const rawSku = sanitizeSpreadsheetText(getRaw(row.values, "sku"));
    const rawProductCode = sanitizeSpreadsheetText(getRaw(row.values, "product_code"));
    const rawCat = sanitizeSpreadsheetText(getRaw(row.values, "category"));
    const rawSubcat = sanitizeSpreadsheetText(getRaw(row.values, "subcategory"));
    const rawBrand = sanitizeSpreadsheetText(getRaw(row.values, "brand"));
    const rawBarcode = sanitizeSpreadsheetText(getRaw(row.values, "barcode"));
    const rawUnit = sanitizeSpreadsheetText(getRaw(row.values, "unit")).toUpperCase() || "PCS";
    const rawStatus = sanitizeSpreadsheetText(getRaw(row.values, "status")).toLowerCase();
    const rawDesc = sanitizeSpreadsheetText(getRaw(row.values, "description"));
    const rawSupplier = sanitizeSpreadsheetText(getRaw(row.values, "supplier"));
    const rawBox = normalizeBoxCode(sanitizeSpreadsheetText(getRaw(row.values, "box_number")));
    const rawRack = normalizeRackCode(sanitizeSpreadsheetText(getRaw(row.values, "rack_number")));
    const rawCreatedDate = getRaw(row.values, "created_date");

    // 1. Required fields
    if (!rawName) errors.push("Product Name is required");
    if (!rawSku) errors.push("SKU is required");

    // 2. Category validation
    let resolvedCat: Category | undefined;
    if (rawCat) {
      resolvedCat = catByLower.get(rawCat.toLowerCase());
      if (!resolvedCat) {
        errors.push(`Category not found: "${rawCat}"`);
      } else if (resolvedCat.status !== "active") {
        errors.push(`Category "${resolvedCat.name}" is inactive`);
      }
    } else if (defaultCat) {
      resolvedCat = defaultCat;
      if (resolvedCat.status !== "active") {
        errors.push(`Target category "${resolvedCat.name}" is inactive`);
      }
    } else {
      errors.push("Category is required");
    }

    let resolvedSubcatId: number | null = null;
    if (rawSubcat && resolvedCat) {
      const sub = subByCatAndLower.get(`${resolvedCat.id}|${rawSubcat.toLowerCase()}`);
      if (sub) resolvedSubcatId = sub.id;
    }

    // 3. Unit validation
    if (!ALLOWED_UNITS.includes(rawUnit)) {
      errors.push(`Invalid Unit "${rawUnit}". Allowed: ${ALLOWED_UNITS.join(", ")}`);
    }

    // 4. Numeric fields validation
    const ppParse = parseStrictNumber(getRaw(row.values, "purchase_price"));
    const spParse = parseStrictNumber(getRaw(row.values, "selling_price"));
    const lpParse = parseStrictNumber(getRaw(row.values, "live_price"));
    const mrpParse = parseStrictNumber(getRaw(row.values, "mrp"));
    const taxParse = parseStrictNumber(getRaw(row.values, "tax_percent"));
    const openParse = parseStrictNumber(getRaw(row.values, "opening_stock"));
    const currParse = parseStrictNumber(getRaw(row.values, "current_stock"));
    const minParse = parseStrictNumber(getRaw(row.values, "min_stock"));
    const maxParse = parseStrictNumber(getRaw(row.values, "max_stock"));

    if (!ppParse.valid || ppParse.empty || Number(ppParse.value) < 0) {
      errors.push(
        ppParse.empty
          ? "Purchase Price is required"
          : !ppParse.valid
          ? `Invalid Purchase Price: "${getRaw(row.values, "purchase_price")}"`
          : `Purchase Price cannot be negative (${ppParse.value})`
      );
    }
    if (!spParse.valid || spParse.empty || Number(spParse.value) < 0) {
      errors.push(
        spParse.empty
          ? "Selling Price is required"
          : !spParse.valid
          ? `Invalid Selling Price: "${getRaw(row.values, "selling_price")}"`
          : `Selling Price cannot be negative (${spParse.value})`
      );
    }
    if (!lpParse.valid || (lpParse.value !== null && lpParse.value < 0)) {
      errors.push(`Invalid Live Price: "${getRaw(row.values, "live_price")}"`);
    }
    if (!mrpParse.valid || (mrpParse.value !== null && mrpParse.value < 0)) {
      errors.push(`Invalid MRP: "${getRaw(row.values, "mrp")}"`);
    }
    if (!taxParse.valid || (taxParse.value !== null && (taxParse.value < 0 || taxParse.value > 100))) {
      errors.push(`Invalid Tax (%): "${getRaw(row.values, "tax_percent")}"`);
    }
    if (!minParse.valid || (minParse.value !== null && minParse.value < 0)) {
      errors.push(`Invalid Minimum Stock: "${getRaw(row.values, "min_stock")}"`);
    }
    if (!maxParse.valid || (maxParse.value !== null && maxParse.value < 0)) {
      errors.push(`Invalid Maximum Stock: "${getRaw(row.values, "max_stock")}"`);
    }

    // Stock validation (Opening Stock or Current Stock)
    const stockInputRaw = !openParse.empty ? getRaw(row.values, "opening_stock") : getRaw(row.values, "current_stock");
    const stockParse = !openParse.empty ? openParse : currParse;
    if (!stockParse.valid) {
      errors.push(`Invalid stock quantity: "${stockInputRaw}"`);
    } else if (stockParse.value !== null) {
      if (stockParse.value < 0) {
        errors.push(`Stock quantity cannot be negative (${stockParse.value})`);
      } else {
        const maxPrecision = UNIT_PRECISION[rawUnit] ?? 0;
        if (countDecimals(stockParse.value) > maxPrecision) {
          errors.push(`Unit "${rawUnit}" allows at most ${maxPrecision} decimal places for stock (got ${stockParse.value})`);
        }
      }
    }

    // 5. Status validation
    let normalizedStatus: "active" | "inactive" = "active";
    if (rawStatus) {
      if (["active", "live", "show", "enabled", "yes", "1", "true"].includes(rawStatus)) {
        normalizedStatus = "active";
      } else if (["inactive", "offline", "hide", "hidden", "disabled", "no", "0", "false"].includes(rawStatus)) {
        normalizedStatus = "inactive";
      } else {
        errors.push(`Invalid status "${rawStatus}". Use Active or Inactive`);
      }
    }

    // 6. Date validation (if provided)
    if (rawCreatedDate) {
      const parsedDate = new Date(rawCreatedDate);
      if (isNaN(parsedDate.getTime())) {
        errors.push(`Invalid Created Date format: "${rawCreatedDate}"`);
      }
    }

    // 7. Supplier validation (if provided)
    let supplierId: number | null = null;
    if (rawSupplier) {
      const sup = supplierByLower.get(rawSupplier.toLowerCase());
      if (!sup) {
        errors.push(`Unknown supplier: "${rawSupplier}"`);
      } else {
        supplierId = sup.id;
      }
    }

    // 8. Box & Rack validation
    if (rawRack && !rawBox) {
      errors.push("Box Number is required when Rack Number is provided");
    }

    // 9. Mobile Model Compatibility validation
    const rawCompat = sanitizeSpreadsheetText(getRaw(row.values, "compatible_models"));
    const compatibleIds: number[] = [];
    const compatibleNames: string[] = [];
    if (rawCompat) {
      const parts = rawCompat
        .split(/[,;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const mName of parts) {
        const foundModel = modelByLower.get(mName.toLowerCase());
        if (!foundModel) {
          errors.push(`Unknown mobile model: "${mName}"`);
        } else if (foundModel.status !== "active") {
          errors.push(`Mobile model "${foundModel.name}" is inactive`);
        } else if (!compatibleIds.includes(foundModel.id)) {
          compatibleIds.push(foundModel.id);
          compatibleNames.push(foundModel.name);
        }
      }
    }

    // 10. Category-specific attribute extraction & validation
    const categoryAttributes: Record<string, any> = {};
    const catSpec = resolvedCat ? getCategorySpecByName(resolvedCat.name) : undefined;
    const attrKeys = [
      "model",
      "color",
      "ram",
      "storage",
      "imei",
      "warranty",
      "glass_type",
      "finish",
      "thickness",
      "folder_type",
      "material",
      "wattage",
      "connector_type",
      "output",
      "fast_charging",
      "cable_type",
      "length",
      "capacity",
      "output_wattage",
      "ports",
    ];
    for (const ak of attrKeys) {
      const v = sanitizeSpreadsheetText(getRaw(row.values, ak));
      if (v) {
        if (ak === "wattage" || ak === "output_wattage" || ak === "ports") {
          const n = parseStrictNumber(v);
          if (!n.valid || (n.value !== null && n.value < 0)) {
            errors.push(`Invalid numeric value for ${ak.replace(/_/g, " ")}: "${v}"`);
          } else {
            categoryAttributes[ak] = n.value;
          }
        } else {
          categoryAttributes[ak] = v;
        }
      }
    }
    if (catSpec) {
      for (const fieldDef of catSpec.fields) {
        if (fieldDef.required && !categoryAttributes[fieldDef.key]) {
          errors.push(`${fieldDef.label} is required for category "${resolvedCat!.name}"`);
        }
      }
    }

    // 11. Duplicate SKU in-file & DB existing SKU check
    const normSkuUpper = rawSku.toUpperCase();
    let isDuplicateInFile = false;
    if (normSkuUpper) {
      if (seenSkusInFile.has(normSkuUpper)) {
        isDuplicateInFile = true;
        errors.push(`Duplicate SKU "${rawSku}" in uploaded file (first seen at row ${seenSkusInFile.get(normSkuUpper)})`);
      } else {
        seenSkusInFile.set(normSkuUpper, row.rowNumber);
      }
    }

    const dbMatch = normSkuUpper ? productBySkuUpper.get(normSkuUpper) : undefined;
    let existingMatch: ValidatedImportRow["existingMatch"] | undefined;
    if (dbMatch) {
      existingMatch = {
        productId: dbMatch.id,
        sku: dbMatch.sku,
        name: dbMatch.name,
        oldPurchasePrice: Number(dbMatch.purchase_price || 0),
        oldSellingPrice: Number(dbMatch.selling_price || 0),
        oldStock: stockByProductId.get(dbMatch.id) ?? 0,
      };
      if (importMode === "create_only") {
        warnings.push(`SKU "${rawSku}" already exists in database (enable Update Existing mode to overwrite)`);
      }
    } else if (importMode === "update_only" && normSkuUpper) {
      errors.push(`SKU "${rawSku}" does not exist in database (update-only mode)`);
    }

    // Calculate margin & stock value strictly on backend
    const pp = ppParse.value !== null && ppParse.valid ? Math.max(0, ppParse.value) : 0;
    const sp = spParse.value !== null && spParse.valid ? Math.max(0, spParse.value) : 0;
    const lp = lpParse.value !== null && lpParse.valid ? Math.max(0, lpParse.value) : null;
    const mrpVal = mrpParse.value !== null && mrpParse.valid ? Math.max(0, mrpParse.value) : Math.round(sp * 1.25 * 100) / 100;
    const openingStockVal = stockParse.value !== null && stockParse.valid ? Math.max(0, Math.trunc(stockParse.value)) : 0;
    const marginPercent = sp > 0 ? Math.round(((sp - pp) / sp) * 1000) / 10 : 0;
    const stockValue = Math.round(openingStockVal * pp * 100) / 100;

    // Determine final row status & color
    let status: ValidatedImportRow["status"] = "valid";
    let badgeColor: ValidatedImportRow["badgeColor"] = "green";
    let readyToImport = true;

    if (isDuplicateInFile) {
      status = "duplicate";
      badgeColor = "yellow";
      readyToImport = false;
    } else if (errors.length > 0) {
      status = "invalid";
      badgeColor = "red";
      readyToImport = false;
    } else if (dbMatch) {
      if (importMode === "create_only") {
        status = "duplicate";
        badgeColor = "yellow";
        readyToImport = false;
      } else {
        status = "existing";
        badgeColor = "yellow";
        readyToImport = true;
      }
    }

    validatedRows.push({
      rowNumber: row.rowNumber,
      status,
      badgeColor,
      readyToImport,
      errors,
      warnings,
      rawValues: row.values,
      normalized: {
        name: rawName,
        sku: rawSku,
        product_code: rawProductCode || null,
        category_id: resolvedCat ? resolvedCat.id : null,
        category_name: resolvedCat ? resolvedCat.name : rawCat || "",
        subcategory_id: resolvedSubcatId,
        brand: rawBrand || undefined,
        barcode: rawBarcode || undefined,
        unit: ALLOWED_UNITS.includes(rawUnit) ? rawUnit : "PCS",
        purchase_price: pp,
        selling_price: sp,
        live_price: lp,
        mrp: mrpVal,
        margin_percent: marginPercent,
        tax_percent: taxParse.value ?? 0,
        opening_stock: openingStockVal,
        stock_value: stockValue,
        min_stock: minParse.value !== null && minParse.valid ? Math.trunc(minParse.value) : 5,
        max_stock: maxParse.value !== null && maxParse.valid ? Math.trunc(maxParse.value) : null,
        supplier_id: supplierId,
        supplier_name: rawSupplier || null,
        box_number: rawBox || null,
        rack_number: rawRack || null,
        status: normalizedStatus,
        description: rawDesc || undefined,
        compatible_model_ids: compatibleIds,
        compatible_model_names: compatibleNames,
        category_attributes: categoryAttributes,
      },
      existingMatch,
    });
  }

  const validRows = validatedRows.filter((r) => r.status === "valid").length;
  const invalidRows = validatedRows.filter((r) => r.status === "invalid").length;
  const duplicateRows = validatedRows.filter((r) => r.status === "duplicate").length;
  const existingProductsCount = validatedRows.filter((r) => r.status === "existing").length;
  const readyToImport = validatedRows.filter((r) => r.readyToImport).length;

  return {
    summary: {
      totalRows: validatedRows.length,
      validRows,
      invalidRows,
      duplicateRows,
      newProducts: validRows,
      existingProducts: existingProductsCount,
      readyToImport,
    },
    rows: validatedRows,
  };
}

/** Executes validated import inside a single DB transaction in controlled batches. */
export async function executeValidatedImport(params: {
  ownerId: number;
  shopId: number;
  actorType: "owner" | "employee";
  actorId: number;
  actorName?: string | null;
  filename: string;
  fileFormat: string;
  importMode: ImportMode;
  targetCategory?: string | null;
  preview: ImportPreviewReport;
  confirmOverwrite?: boolean;
  clientRequestId?: string | null;
}) {
  const {
    ownerId,
    shopId,
    actorType,
    actorId,
    actorName,
    filename,
    fileFormat,
    importMode,
    targetCategory,
    preview,
    confirmOverwrite = false,
    clientRequestId,
  } = params;

  if (clientRequestId) {
    const prev = await ProductImportHistory.findOne({ where: { owner_id: ownerId, client_request_id: clientRequestId } });
    if (prev) {
      return {
        idempotent: true,
        historyId: prev.id,
        inserted: prev.inserted_count,
        updated: prev.updated_count,
        failed: prev.failed_count,
        duplicate: prev.duplicate_count,
        totalRows: prev.total_rows,
      };
    }
  }

  const hasUpdates = preview.rows.some((r) => r.status === "existing" && r.readyToImport);
  if (hasUpdates && !confirmOverwrite) {
    throw Object.assign(
      new Error("Existing SKUs will be updated. Please confirm overwrite before importing."),
      { status: 400 }
    );
  }

  const rowsToCommit = preview.rows.filter((r) => r.readyToImport);
  const failedOrDupRows = preview.rows.filter((r) => !r.readyToImport);

  const BATCH_SIZE = 100;

  const txResult = await sequelize.transaction(async (t) => {
    let inserted = 0;
    let updated = 0;
    let openingStockEntries = 0;

    for (let i = 0; i < rowsToCommit.length; i += BATCH_SIZE) {
      const batch = rowsToCommit.slice(i, i + BATCH_SIZE);

      for (const row of batch) {
        const n = row.normalized;
        let product: Product | null = null;
        const resolvedGroup = n.brand
          ? await resolveOrCreateProductGroup({ ownerId, companyName: n.brand, transaction: t })
          : null;

        if (row.status === "existing" && row.existingMatch && (importMode === "create_and_update" || importMode === "update_only")) {
          product = await Product.findOne({
            where: { id: row.existingMatch.productId, owner_id: ownerId },
            transaction: t,
          });
          if (!product) continue;

          product.name = n.name;
          if (n.product_code) product.product_code = n.product_code;
          if (n.category_id) product.category_id = n.category_id;
          if (n.subcategory_id !== undefined) product.subcategory_id = n.subcategory_id ?? null;
          if (resolvedGroup) {
            product.product_group_id = resolvedGroup.id;
            product.brand = resolvedGroup.name;
          } else if (n.brand !== undefined) {
            product.brand = n.brand;
          }
          if (n.barcode !== undefined) product.barcode = n.barcode;
          product.unit = n.unit;
          product.purchase_price = n.purchase_price;
          product.selling_price = n.selling_price;
          if (n.live_price !== undefined) product.live_price = n.live_price;
          product.mrp = n.mrp;
          product.tax_percent = n.tax_percent;
          product.min_stock = n.min_stock;
          if (n.max_stock !== undefined) product.max_stock = n.max_stock;
          if (n.supplier_id !== undefined) product.supplier_id = n.supplier_id;
          product.status = n.status;
          if (n.description !== undefined) product.description = n.description;
          if (Object.keys(n.category_attributes).length > 0) {
            product.category_attributes = { ...(product.category_attributes || {}), ...n.category_attributes };
          }
          await product.save({ transaction: t });

          if (n.compatible_model_ids.length > 0) {
            await ProductMobileModel.destroy({ where: { owner_id: ownerId, product_id: product.id }, transaction: t });
            await ProductMobileModel.bulkCreate(
              n.compatible_model_ids.map((mId) => ({ owner_id: ownerId, product_id: product!.id, mobile_model_id: mId })),
              { transaction: t }
            );
          }

          updated++;
        } else if (row.status === "valid" && importMode !== "update_only") {
          product = await Product.create(
            {
              owner_id: ownerId,
              name: n.name,
              product_code: n.product_code || null,
              sku: n.sku,
              barcode: n.barcode,
              category_id: n.category_id,
              subcategory_id: n.subcategory_id ?? null,
              product_group_id: resolvedGroup?.id ?? null,
              brand: resolvedGroup?.name ?? n.brand,
              unit: n.unit,
              description: n.description,
              purchase_price: n.purchase_price,
              selling_price: n.selling_price,
              live_price: n.live_price ?? null,
              mrp: n.mrp,
              discount: 0,
              tax_percent: n.tax_percent,
              opening_stock: n.opening_stock,
              min_stock: n.min_stock,
              max_stock: n.max_stock ?? null,
              supplier_id: n.supplier_id ?? null,
              status: n.status,
              category_attributes: Object.keys(n.category_attributes).length > 0 ? n.category_attributes : null,
            },
            { transaction: t }
          );

          if (!product.product_code) {
            product.product_code = `PRD-${String(product.id).padStart(6, "0")}`;
            await product.save({ transaction: t });
          }

          if (n.compatible_model_ids.length > 0) {
            await ProductMobileModel.bulkCreate(
              n.compatible_model_ids.map((mId) => ({ owner_id: ownerId, product_id: product!.id, mobile_model_id: mId })),
              { transaction: t }
            );
          }

          // Opening stock MUST go through stock ledger (never bypass ledger!)
          if (n.opening_stock > 0) {
            await recordStockMovement({
              ownerId,
              shopId,
              productId: product.id,
              type: "opening",
              quantity: n.opening_stock,
              actorType,
              actorId,
              referenceType: "ProductImport",
              notes: `Opening stock imported from ${filename}`,
              boxNumber: n.box_number || null,
              rackNumber: n.rack_number || null,
              externalTransaction: t,
            });
            openingStockEntries++;
          } else {
            await ProductStock.findOrCreate({
              where: { product_id: product.id, shop_id: shopId },
              defaults: { owner_id: ownerId, product_id: product.id, shop_id: shopId, current_stock: 0 },
              transaction: t,
            });
          }

          inserted++;
        }
      }
    }

    const errorReportRows = failedOrDupRows.map((r) => ({
      rowNumber: r.rowNumber,
      status: r.status,
      sku: r.normalized.sku || r.rawValues["SKU"] || "",
      name: r.normalized.name || r.rawValues["Product Name"] || "",
      errorReason: [...r.errors, ...r.warnings].join("; ") || "Skipped",
      originalValues: r.rawValues,
    }));

    const history = await ProductImportHistory.create(
      {
        owner_id: ownerId,
        shop_id: shopId,
        actor_type: actorType,
        actor_id: actorId,
        actor_name: actorName || null,
        filename,
        file_format: fileFormat,
        import_mode: importMode,
        target_category: targetCategory || null,
        total_rows: preview.summary.totalRows,
        valid_rows: preview.summary.readyToImport,
        inserted_count: inserted,
        updated_count: updated,
        failed_count: preview.summary.invalidRows,
        duplicate_count: preview.summary.duplicateRows,
        status:
          inserted + updated === 0 && preview.summary.totalRows > 0
            ? "failed"
            : preview.summary.invalidRows > 0 || preview.summary.duplicateRows > 0
            ? "partial"
            : "completed",
        client_request_id: clientRequestId || null,
        error_report: errorReportRows,
        summary_data: {
          ...preview.summary,
          openingStockEntries,
          inserted,
          updated,
        },
      },
      { transaction: t }
    );

    await AuditLog.create(
      {
        owner_id: ownerId,
        shop_id: shopId,
        actor_type: actorType,
        actor_id: actorId,
        module: "products",
        action: "import",
        entity_type: "ProductImportHistory",
        entityId: history.id as any,
        entity_id: Number(history.id),
        details: JSON.stringify({
          filename,
          importMode,
          inserted,
          updated,
          failed: preview.summary.invalidRows,
          duplicates: preview.summary.duplicateRows,
          openingStockEntries,
        }),
      } as any,
      { transaction: t }
    );

    return {
      idempotent: false,
      historyId: Number(history.id),
      inserted,
      updated,
      failed: preview.summary.invalidRows,
      duplicate: preview.summary.duplicateRows,
      openingStockEntries,
      totalRows: preview.summary.totalRows,
    };
  });

  return txResult;
}

/** Generates downloadable standard Excel (.xlsx) or CSV (.csv) import template with sample rows & Instructions sheet. */
export function buildImportTemplateBuffer(format: "xlsx" | "csv" = "xlsx"): Buffer {
  const headers = [
    "Product Name",
    "SKU",
    "Product Code",
    "Category",
    "Subcategory",
    "Brand",
    "Model",
    "Color",
    "Compatible Models",
    "Unit",
    "Purchase Price",
    "Selling Price",
    "Live Price",
    "Opening Stock",
    "Minimum Stock",
    "Maximum Stock",
    "Supplier",
    "Box Number",
    "Rack Number",
    "Status",
    "Description",
    "RAM",
    "Storage",
    "IMEI / Serial Number",
    "Warranty",
    "Glass Type",
    "Finish",
    "Thickness",
    "Folder Type",
    "Material",
    "Wattage",
    "Connector Type",
    "Output",
    "Fast Charging Support",
  ];

  const sampleRows = [
    [
      "iPhone 15 128GB Black",
      "MOB-IP15-128",
      "PRD-MOB-001",
      "Mobile Phones",
      "",
      "Apple",
      "iPhone 15",
      "Black",
      "",
      "PCS",
      62000,
      72999,
      71999,
      5,
      2,
      20,
      "",
      "B-MOB-1",
      "R1",
      "Active",
      "Brand new sealed iPhone 15 128GB",
      "6GB",
      "128GB",
      "356789012345678",
      "1 Year Apple Warranty",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
    ],
    [
      "iPhone 15 Tempered Glass",
      "TG-001",
      "PRD-TG-001",
      "Tempered Glass",
      "",
      "Spigen",
      "",
      "",
      "iPhone 15, iPhone 15 Plus, iPhone 16",
      "PCS",
      35,
      149,
      129,
      50,
      10,
      200,
      "",
      "B-TG-1",
      "R2",
      "Active",
      "9D Edge-to-Edge Clear Tempered Glass",
      "",
      "",
      "",
      "",
      "9D",
      "Clear",
      "0.33mm",
      "",
      "",
      "",
      "",
      "",
      "",
    ],
    [
      "Galaxy S24 Armor Back Cover",
      "FL-001",
      "PRD-FL-001",
      "Folder / Back Cover",
      "",
      "Ringke",
      "",
      "Matte Black",
      "Samsung Galaxy S24",
      "PCS",
      110,
      399,
      349,
      25,
      5,
      100,
      "",
      "B-FL-1",
      "R2",
      "Active",
      "Shockproof TPU Armor Back Cover",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "Armor Case",
      "TPU",
      "",
      "",
      "",
      "",
    ],
    [
      "20W USB-C PD Fast Charger",
      "CH-001",
      "PRD-CH-001",
      "Charger",
      "",
      "Anker",
      "PowerPort III 20W",
      "White",
      "",
      "PCS",
      320,
      699,
      649,
      30,
      8,
      150,
      "",
      "B-CH-1",
      "R3",
      "Active",
      "20W Power Delivery Wall Adapter",
      "",
      "",
      "",
      "1 Year",
      "",
      "",
      "",
      "",
      "",
      "20",
      "USB-C",
      "5V/3A, 9V/2.22A",
      "PD 3.0",
    ],
  ];

  const wb = xlsx.utils.book_new();
  const wsProducts = xlsx.utils.aoa_to_sheet([headers, ...sampleRows]);
  xlsx.utils.book_append_sheet(wb, wsProducts, "Products");

  if (format === "csv") {
    const csv = xlsx.utils.sheet_to_csv(wsProducts);
    return Buffer.from(csv, "utf-8");
  }

  const instructionsRows = [
    ["NSYU Mobile Shop Inventory Import Template — Instructions"],
    [""],
    ["Field", "Mandatory?", "Accepted Values / Format", "Notes"],
    ["Product Name", "Yes", "Text (max 150 chars)", "Required on every row"],
    ["SKU", "Yes", "Unique text code (e.g. TG-001)", "Must be unique per shop owner. Duplicate SKUs in file are flagged."],
    ["Category", "Yes (or select target category)", "Active category name (Mobile Phones, Tempered Glass, Privacy Glass, Camera Glass, Folder / Back Cover, Charger, Data Cable, Earphones, Power Bank, Mobile Accessories, Other Products)", "Must match an active category in your shop."],
    ["Purchase Price", "Yes", "Non-negative number (e.g. 120 or 120.50)", "Text or negative numbers are rejected."],
    ["Selling Price", "Yes", "Non-negative number (e.g. 299)", "Margin % and Stock Value are calculated automatically on backend."],
    ["Opening Stock", "No (defaults to 0)", "Non-negative integer for PCS/BOX/SET", "Generates an auditable Opening Stock ledger entry."],
    ["Unit", "No (defaults to PCS)", "PCS, BOX, SET, PAIR, KG, MTR, LTR", "PCS/BOX/SET/PAIR require whole numbers."],
    ["Compatible Models", "Optional (for Glass / Folder)", "Comma-separated Mobile Model names (e.g. iPhone 15, iPhone 15 Plus, iPhone 16)", "Models must exist in your Mobile Model Master."],
    ["Box Number & Rack Number", "Optional", "e.g. B-TG-1 and R2", "Allocates opening stock directly into physical box & rack."],
    ["Status", "No (defaults to Active)", "Active or Inactive", "Controls Show/Hide status."],
    ["Category-Specific Columns", "Optional (Model required for Mobile Phones)", "Fill only columns relevant to that row's category.", "Leave irrelevant columns blank."],
  ];
  const wsInstructions = xlsx.utils.aoa_to_sheet(instructionsRows);
  xlsx.utils.book_append_sheet(wb, wsInstructions, "Instructions");

  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** Generates downloadable Excel (.xlsx) or CSV error report for failed/duplicate import rows. */
export function buildErrorReportBuffer(
  errorRows: Array<{
    rowNumber: number;
    status: string;
    sku?: string;
    name?: string;
    errorReason: string;
    originalValues: Record<string, any>;
  }>,
  format: "xlsx" | "csv" = "xlsx"
): Buffer {
  const originalKeys = Array.from(
    new Set(errorRows.flatMap((r) => Object.keys(r.originalValues || {})))
  );
  const headers = ["Row Number", "Validation Status", "Error Reason", ...originalKeys];

  const dataRows = errorRows.map((r) => [
    r.rowNumber,
    r.status.toUpperCase(),
    escapeFormulaForExport(r.errorReason),
    ...originalKeys.map((k) => escapeFormulaForExport(r.originalValues?.[k] ?? "")),
  ]);

  const wb = xlsx.utils.book_new();
  const ws = xlsx.utils.aoa_to_sheet([headers, ...dataRows]);
  xlsx.utils.book_append_sheet(wb, ws, "Error Report");

  if (format === "csv") {
    return Buffer.from(xlsx.utils.sheet_to_csv(ws), "utf-8");
  }
  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

/** Generates downloadable Excel (.xlsx) import summary report. */
export function buildImportSummaryBuffer(history: ProductImportHistory): Buffer {
  const wb = xlsx.utils.book_new();
  const summaryRows = [
    ["NSYU Product Import Summary"],
    ["Import ID", Number(history.id)],
    ["Filename", escapeFormulaForExport(history.filename)],
    ["Imported By", escapeFormulaForExport(history.actor_name || `${history.actor_type} #${history.actor_id}`)],
    ["Date", new Date(history.created_at || Date.now()).toISOString()],
    ["Mode", history.import_mode],
    ["Status", history.status],
    ["Total Rows", history.total_rows],
    ["Valid Rows", history.valid_rows],
    ["Inserted New Products", history.inserted_count],
    ["Updated Existing Products", history.updated_count],
    ["Invalid Rows", history.failed_count],
    ["Duplicate Rows", history.duplicate_count],
  ];
  xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(summaryRows), "Summary");

  const errList = Array.isArray(history.error_report) ? history.error_report : [];
  if (errList.length > 0) {
    const originalKeys = Array.from(new Set(errList.flatMap((r: any) => Object.keys(r.originalValues || {}))));
    const headers = ["Row Number", "Validation Status", "Error Reason", ...originalKeys];
    const rows = errList.map((r: any) => [
      r.rowNumber,
      String(r.status || "").toUpperCase(),
      escapeFormulaForExport(r.errorReason || ""),
      ...originalKeys.map((k) => escapeFormulaForExport(r.originalValues?.[k] ?? "")),
    ]);
    xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([headers, ...rows]), "Errors");
  }

  return xlsx.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
