import { Router } from "express";
import { authenticate, requireOwner, requireShop } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import { getCustomerLedger, listOutstandingBalances, recordLedgerPayment, recordQuickLedgerEntry, removeLedgerEntryPhoto, repairLedger, editLedgerEntry, deleteLedgerEntry } from "../controllers/ledgerController";
import { productImageUpload } from "../middleware/upload";

const router = Router();

router.use(authenticate, requireShop);

router.post("/repair", requireOwner, repairLedger);
router.get("/outstanding", requirePermission("ledger", "view"), listOutstandingBalances);
router.get("/customer/:customerId", requirePermission("ledger", "view"), getCustomerLedger);
router.get("/:customerId", requirePermission("ledger", "view"), getCustomerLedger);
router.post("/payment", requirePermission("ledger", "create"), recordLedgerPayment);
router.post("/:customerId/payment", requirePermission("ledger", "create"), recordLedgerPayment);
router.delete("/entry/:entryId/photo", requirePermission("ledger", "edit"), removeLedgerEntryPhoto);
router.patch("/entry/:entryId", requirePermission("ledger", "edit"), editLedgerEntry);
// Owner only, and the owner must confirm with their password.
router.post("/entry/:entryId/delete", requireOwner, deleteLedgerEntry);
// Received / Give with amount, notes, date and an optional photo ("photo").
router.post(
  "/:customerId/entry",
  requirePermission("ledger", "create"),
  (req, res, next) =>
    productImageUpload.single("photo")(req, res, (err: any) =>
      err ? res.status(400).json({ success: false, message: err.message || "Photo could not be read" }) : next()
    ),
  recordQuickLedgerEntry
);

export default router;
