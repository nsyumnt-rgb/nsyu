import { Router } from "express";
import { authenticate, requireShop } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import {
  createCustomer,
  markCustomerReminded,
  listCustomers,
  getCustomer,
  updateCustomer,
  inviteCustomerToPortal,
  disableCustomerPortal,
  enableCustomerPortal,
  listPortalRequests,
  approvePortalRequest,
  rejectPortalRequest,
  sendCustomerPaymentReminder,
  setCustomerPassword,
} from "../controllers/customerController";

const router = Router();

router.use(authenticate, requireShop);

router.get("/portal-requests", requirePermission("customers", "view"), listPortalRequests);
router.post("/portal-requests/:id/approve", requirePermission("customers", "edit"), approvePortalRequest);
router.post("/portal-requests/:id/reject", requirePermission("customers", "edit"), rejectPortalRequest);

router.get("/", requirePermission("customers", "view"), listCustomers);
router.get("/:customerId", requirePermission("customers", "view"), getCustomer);
router.post("/", requirePermission("customers", "create"), createCustomer);
router.put("/:customerId", requirePermission("customers", "edit"), updateCustomer);

router.post("/:customerId/portal/invite", requirePermission("customers", "edit"), inviteCustomerToPortal);
router.post("/:customerId/portal/disable", requirePermission("customers", "edit"), disableCustomerPortal);
router.post("/:customerId/portal/enable", requirePermission("customers", "edit"), enableCustomerPortal);
router.post("/:customerId/password", requirePermission("customers", "edit"), setCustomerPassword);
router.post("/:customerId/send-reminder", requirePermission("customers", "edit"), sendCustomerPaymentReminder);
router.post("/:customerId/reminded", requirePermission("customers", "view"), markCustomerReminded);

export default router;
