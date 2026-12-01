import { Router } from "express";
import { authenticate, requireOwner, requireShop } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import { getCustomerLedger, listOutstandingBalances, recordLedgerPayment, repairLedger } from "../controllers/ledgerController";

const router = Router();

router.use(authenticate, requireShop);

router.post("/repair", requireOwner, repairLedger);
router.get("/outstanding", requirePermission("ledger", "view"), listOutstandingBalances);
router.get("/customer/:customerId", requirePermission("ledger", "view"), getCustomerLedger);
router.get("/:customerId", requirePermission("ledger", "view"), getCustomerLedger);
router.post("/payment", requirePermission("ledger", "create"), recordLedgerPayment);
router.post("/:customerId/payment", requirePermission("ledger", "create"), recordLedgerPayment);

export default router;
