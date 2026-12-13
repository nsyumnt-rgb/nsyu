import { Router } from "express";
import { authenticate, requireShop } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import { validate, createSaleRules } from "../middleware/validate";
import {
  createSale,
  listSales,
  getSale,
  recordSalePayment,
  recordSaleRefund,
  cancelSale,
  returnSale,
  downloadBillPdf,
  sendSaleEmail,
  updateSale,
  getCashRegisterDailySummary,
  closeCashRegister,
} from "../controllers/saleController";

const router = Router();

router.use(authenticate, requireShop);

// Cash Register & Shift Closing (Feature 182)
router.get("/register/summary", requirePermission("billing", "view"), getCashRegisterDailySummary);
router.post("/register/close", requirePermission("billing", "create"), closeCashRegister);

router.get("/", requirePermission("sales", "view"), listSales);
router.get("/:saleId", requirePermission("sales", "view"), getSale);
router.post("/", requirePermission("sales", "create"), validate(createSaleRules), createSale);
router.put("/:saleId", requirePermission("sales", "edit"), updateSale);
router.patch("/:saleId", requirePermission("sales", "edit"), updateSale);
router.post("/:saleId/payments", requirePermission("billing", "create"), recordSalePayment);
router.post("/:saleId/payment", requirePermission("billing", "create"), recordSalePayment); // alias
router.post("/:saleId/refunds", requirePermission("billing", "create"), recordSaleRefund);
router.post("/:saleId/refund", requirePermission("billing", "create"), recordSaleRefund); // alias
router.post("/:saleId/cancel", requirePermission("sales", "delete"), cancelSale);
router.post("/:saleId/returns", requirePermission("sales", "edit"), returnSale);
router.post("/:saleId/return", requirePermission("sales", "edit"), returnSale); // alias
router.get("/:saleId/bill/pdf", requirePermission("billing", "view"), downloadBillPdf);
router.get("/:saleId/pdf", requirePermission("billing", "view"), downloadBillPdf); // alias
router.post("/:saleId/send-email", requirePermission("billing", "view"), sendSaleEmail);
router.post("/:saleId/email", requirePermission("billing", "view"), sendSaleEmail); // alias

export default router;
