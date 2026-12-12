import { Router } from "express";
import { authenticate, requireShop } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import { productImageUpload, csvFileUpload } from "../middleware/upload";
import { validate, createProductRules } from "../middleware/validate";
import {
  createProduct,
  updateProduct,
  listProductsOwnerView,
  getProductOwnerView,
  deleteProduct,
  uploadProductImages,
  setPrimaryProductImage,
  replaceProductImage,
  deleteProductImage,
  reorderProductImages,
  setProductLocation,
  getProductLocationHistory,
  listProductsCustomerView,
  importProducts,
  previewProductImportController,
  listProductVariants,
  createProductVariant,
  updateProductVariant,
  deleteProductVariant,
  bulkUpdateProducts,
} from "../controllers/productController";
import { answerProductQuestion } from "../controllers/productQaController";
import {
  downloadImportTemplateController,
  inspectImportFileController,
  validateImportPreviewController,
  executeImportCommitController,
  downloadPreviewErrorReportController,
  listImportHistoryController,
  downloadHistoryErrorReportController,
  downloadHistorySummaryController,
} from "../controllers/mobileImportController";

const router = Router();

/**
 * PUBLIC customer-facing storefront route — no auth required, since
 * customers browsing a shop's catalog aren't logged into the business
 * system. This MUST stay before router.use(authenticate) below. Only
 * redacted fields are ever returned — see productController for the
 * exact allow-list.
 */
router.get("/public/shop/:shopId", listProductsCustomerView);

router.use(authenticate);
router.use(requireShop);

router.get("/", requirePermission("products", "view"), listProductsOwnerView);
router.post("/bulk-update", requirePermission("products", "edit"), bulkUpdateProducts);
router.get("/import/template", requirePermission("products", "view"), downloadImportTemplateController);
router.post("/import/inspect", requirePermission("products", "create"), csvFileUpload.single("file"), inspectImportFileController);
router.post("/import/validate", requirePermission("products", "create"), csvFileUpload.single("file"), validateImportPreviewController);
router.post("/import/commit", requirePermission("products", "create"), csvFileUpload.single("file"), executeImportCommitController);
router.post("/import/error-report", requirePermission("products", "view"), downloadPreviewErrorReportController);
router.get("/import/history", requirePermission("products", "view"), listImportHistoryController);
router.get("/import/history/:historyId/error-report", requirePermission("products", "view"), downloadHistoryErrorReportController);
router.get("/import/history/:historyId/summary", requirePermission("products", "view"), downloadHistorySummaryController);
router.post("/import/preview", requirePermission("products", "create"), csvFileUpload.single("file"), previewProductImportController);
router.post("/import", requirePermission("products", "create"), csvFileUpload.single("file"), importProducts);
router.get("/:productId", requirePermission("products", "view"), getProductOwnerView);
router.post("/", requirePermission("products", "create"), validate(createProductRules), createProduct);
router.put("/:productId", requirePermission("products", "edit"), updateProduct);
router.delete("/:productId", requirePermission("products", "delete"), deleteProduct);

// Variants (Size, Color, Weight, Options)
router.get("/:productId/variants", requirePermission("products", "view"), listProductVariants);
router.post("/:productId/variants", requirePermission("products", "edit"), createProductVariant);
router.put("/:productId/variants/:variantId", requirePermission("products", "edit"), updateProductVariant);
router.delete("/:productId/variants/:variantId", requirePermission("products", "edit"), deleteProductVariant);

// Q&A Answers (Feature 51)
router.post("/questions/:id/answer", requirePermission("products", "edit"), answerProductQuestion);

// Images
router.post("/:productId/images", requirePermission("products", "edit"), productImageUpload.array("images", 10), uploadProductImages);
router.put("/:productId/images/reorder", requirePermission("products", "edit"), reorderProductImages);
router.put("/images/:imageId", requirePermission("products", "edit"), productImageUpload.single("image"), replaceProductImage);
router.delete("/images/:imageId", requirePermission("products", "edit"), deleteProductImage);
router.put("/images/:imageId/primary", requirePermission("products", "edit"), setPrimaryProductImage);

// Location (shop -> rack -> shelf -> bin, with history)
router.post("/:productId/location", requirePermission("inventory", "edit"), setProductLocation);
router.get("/:productId/location/history", requirePermission("inventory", "view"), getProductLocationHistory);

export default router;
