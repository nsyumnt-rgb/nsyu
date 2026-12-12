import fs from "fs";
import path from "path";
import { Request, Response } from "express";
import { Owner, Employee, ProductImportHistory } from "../models";
import { hasModulePermission } from "../middleware/permission";
import {
  buildErrorReportBuffer,
  buildImportSummaryBuffer,
  buildImportTemplateBuffer,
  executeValidatedImport,
  inspectSpreadsheetForMapping,
  validateAndPreviewImport,
  type ImportMode,
  type ImportPreviewReport,
} from "../utils/mobileImportEngine";

function resolveBuffer(req: Request): { buffer: Buffer | null; filename: string; fileFormat: string } {
  if (req.file) {
    const ext = path.extname(req.file.originalname || "").replace(".", "").toLowerCase() || "xlsx";
    return {
      buffer: fs.readFileSync(req.file.path),
      filename: req.file.originalname || `import.${ext}`,
      fileFormat: ext,
    };
  }
  if (req.body.csvText) {
    return {
      buffer: Buffer.from(String(req.body.csvText), "utf-8"),
      filename: String(req.body.filename || "pasted-import.csv"),
      fileFormat: "csv",
    };
  }
  return { buffer: null, filename: "", fileFormat: "" };
}

function cleanupTempFile(req: Request) {
  if (req.file?.path) {
    try {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    } catch {
      /* ignore cleanup errors */
    }
  }
}

/** GET /api/products/import/template?format=xlsx|csv */
export function downloadImportTemplateController(req: Request, res: Response) {
  const format = String(req.query.format || "xlsx").toLowerCase() === "csv" ? "csv" : "xlsx";
  const buf = buildImportTemplateBuffer(format);
  if (format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="nsyu_mobile_inventory_template.csv"');
  } else {
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="nsyu_mobile_inventory_template.xlsx"');
  }
  return res.send(buf);
}

/** POST /api/products/import/inspect — extracts headers, auto-detected mapping, and sample rows */
export async function inspectImportFileController(req: Request, res: Response) {
  try {
    const { buffer, filename, fileFormat } = resolveBuffer(req);
    if (!buffer) {
      return res.status(400).json({ success: false, message: "Upload an .xlsx, .xls, or .csv file" });
    }
    const inspected = inspectSpreadsheetForMapping(buffer);
    if (inspected.headers.length === 0) {
      return res.status(400).json({ success: false, message: "The uploaded file has no readable columns or rows" });
    }
    return res.json({
      success: true,
      data: {
        filename,
        fileFormat,
        ...inspected,
      },
    });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: `Could not read file: ${err.message || String(err)}` });
  } finally {
    cleanupTempFile(req);
  }
}

/** POST /api/products/import/validate — runs full validation and returns color-coded preview */
export async function validateImportPreviewController(req: Request, res: Response) {
  try {
    const { buffer, filename, fileFormat } = resolveBuffer(req);
    if (!buffer) {
      return res.status(400).json({ success: false, message: "Upload an .xlsx, .xls, or .csv file" });
    }

    let columnMapping: Record<string, string> | undefined;
    if (req.body.columnMapping) {
      columnMapping =
        typeof req.body.columnMapping === "string"
          ? JSON.parse(req.body.columnMapping)
          : req.body.columnMapping;
    }

    const importModeRaw = String(req.body.importMode || "create_only") as ImportMode;
    const importMode: ImportMode = ["create_only", "create_and_update", "update_only"].includes(importModeRaw)
      ? importModeRaw
      : "create_only";

    if (importMode !== "create_only") {
      const perm = await hasModulePermission(req, "products", "edit");
      if (!perm.allowed) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission to update existing products during import",
        });
      }
    }

    const shopId = Number(req.body.shopId || req.auth!.shopId || 1);
    const targetCategoryId = req.body.targetCategoryId ? Number(req.body.targetCategoryId) : null;
    const targetCategoryName = req.body.targetCategoryName ? String(req.body.targetCategoryName) : null;

    const preview = await validateAndPreviewImport({
      ownerId: req.auth!.ownerId,
      shopId,
      buffer,
      columnMapping,
      targetCategoryId,
      targetCategoryName,
      importMode,
    });

    return res.json({
      success: true,
      data: {
        filename,
        fileFormat,
        importMode,
        ...preview,
      },
    });
  } catch (err: any) {
    return res.status(err.status || 400).json({
      success: false,
      message: err.message || "Validation failed",
    });
  } finally {
    cleanupTempFile(req);
  }
}

/** POST /api/products/import/commit — safe transactional execution of validated rows */
export async function executeImportCommitController(req: Request, res: Response) {
  try {
    const ownerId = req.auth!.ownerId;
    const shopId = Number(req.body.shopId || req.auth!.shopId || 1);
    const importModeRaw = String(req.body.importMode || "create_only") as ImportMode;
    const importMode: ImportMode = ["create_only", "create_and_update", "update_only"].includes(importModeRaw)
      ? importModeRaw
      : "create_only";
    const confirmOverwrite = Boolean(req.body.confirmOverwrite);
    const filename = String(req.body.filename || "import.xlsx");
    const fileFormat = String(req.body.fileFormat || "xlsx");
    const targetCategory = req.body.targetCategoryName ? String(req.body.targetCategoryName) : null;
    const clientRequestId =
      String(req.headers["x-idempotency-key"] || req.body.clientRequestId || "").trim() || null;

    if (importMode !== "create_only") {
      const perm = await hasModulePermission(req, "products", "edit");
      if (!perm.allowed) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission to update existing products",
        });
      }
    }

    let preview: ImportPreviewReport | null = null;
    const { buffer } = resolveBuffer(req);

    if (buffer) {
      let columnMapping: Record<string, string> | undefined;
      if (req.body.columnMapping) {
        columnMapping =
          typeof req.body.columnMapping === "string"
            ? JSON.parse(req.body.columnMapping)
            : req.body.columnMapping;
      }
      preview = await validateAndPreviewImport({
        ownerId,
        shopId,
        buffer,
        columnMapping,
        targetCategoryId: req.body.targetCategoryId ? Number(req.body.targetCategoryId) : null,
        targetCategoryName: targetCategory,
        importMode,
      });
    } else if (req.body.preview && Array.isArray(req.body.preview.rows)) {
      preview = req.body.preview as ImportPreviewReport;
    }

    if (!preview || !Array.isArray(preview.rows) || preview.rows.length === 0) {
      return res.status(400).json({ success: false, message: "No import rows provided" });
    }

    const actorType = req.auth!.isOwner ? "owner" : "employee";
    const actorId = req.auth!.isOwner ? req.auth!.ownerId : req.auth!.employeeId!;
    let actorName: string | null = null;
    try {
      if (actorType === "owner") {
        const o = await Owner.findByPk(actorId, { attributes: ["name"] });
        actorName = o?.name || "Owner";
      } else {
        const e = await Employee.findByPk(actorId, { attributes: ["name"] });
        actorName = e?.name || `Employee #${actorId}`;
      }
    } catch {
      actorName = null;
    }

    const result = await executeValidatedImport({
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
      confirmOverwrite,
      clientRequestId,
    });

    return res.json({
      success: true,
      message: `Import complete: ${result.inserted} created, ${result.updated} updated, ${result.failed} invalid, ${result.duplicate} duplicate`,
      data: result,
    });
  } catch (err: any) {
    return res.status(err.status || 500).json({
      success: false,
      message: err.message || "Import commit failed",
    });
  } finally {
    cleanupTempFile(req);
  }
}

/** POST /api/products/import/error-report — generates downloadable Excel/CSV error report from preview rows */
export function downloadPreviewErrorReportController(req: Request, res: Response) {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  const format = String(req.query.format || req.body.format || "xlsx").toLowerCase() === "csv" ? "csv" : "xlsx";

  const errorRows = rows
    .filter((r: any) => !r.readyToImport || (Array.isArray(r.errors) && r.errors.length > 0))
    .map((r: any) => ({
      rowNumber: Number(r.rowNumber || 0),
      status: String(r.status || "invalid"),
      sku: r.normalized?.sku || "",
      name: r.normalized?.name || "",
      errorReason: [...(r.errors || []), ...(r.warnings || [])].join("; ") || "Validation error",
      originalValues: r.rawValues || {},
    }));

  const buf = buildErrorReportBuffer(errorRows, format);
  if (format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="import_error_report.csv"');
  } else {
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="import_error_report.xlsx"');
  }
  return res.send(buf);
}

/** GET /api/products/import/history */
export async function listImportHistoryController(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  const rows = await ProductImportHistory.findAll({
    where: { owner_id: ownerId },
    order: [["created_at", "DESC"], ["id", "DESC"]],
    limit: Math.min(Number(req.query.limit) || 50, 200),
  });
  return res.json({ success: true, data: rows });
}

/** GET /api/products/import/history/:historyId/error-report */
export async function downloadHistoryErrorReportController(req: Request, res: Response) {
  const history = await ProductImportHistory.findOne({
    where: { id: Number(req.params.historyId), owner_id: req.auth!.ownerId },
  });
  if (!history) return res.status(404).json({ success: false, message: "Import record not found" });

  const format = String(req.query.format || "xlsx").toLowerCase() === "csv" ? "csv" : "xlsx";
  const errList = Array.isArray(history.error_report) ? history.error_report : [];
  const buf = buildErrorReportBuffer(errList, format);

  if (format === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="import_${history.id}_errors.csv"`);
  } else {
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="import_${history.id}_errors.xlsx"`);
  }
  return res.send(buf);
}

/** GET /api/products/import/history/:historyId/summary */
export async function downloadHistorySummaryController(req: Request, res: Response) {
  const history = await ProductImportHistory.findOne({
    where: { id: Number(req.params.historyId), owner_id: req.auth!.ownerId },
  });
  if (!history) return res.status(404).json({ success: false, message: "Import record not found" });

  const buf = buildImportSummaryBuffer(history);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="import_${history.id}_summary.xlsx"`);
  return res.send(buf);
}
