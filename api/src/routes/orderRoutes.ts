import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import {
  getOrderStats,
  getOrders,
  getOrderById,
  createOrder,
  updateOrderStatus,
  convertOrderToBill,
  verifyOrderDelivery,
  getShippingLabel,
} from "../controllers/orderController";

const router = Router();

router.use(authenticate);

router.get("/stats", requirePermission("orders", "view"), getOrderStats);
router.get("/:id/shipping-label", requirePermission("orders", "view"), getShippingLabel);
router.get("/", requirePermission("orders", "view"), getOrders);
router.get("/:id", requirePermission("orders", "view"), getOrderById);
router.post("/", requirePermission("orders", "create"), createOrder);
router.put("/:id/status", requirePermission("orders", "edit"), updateOrderStatus);
router.patch("/:id/status", requirePermission("orders", "edit"), updateOrderStatus);
router.post("/:id/verify-delivery", requirePermission("orders", "edit"), verifyOrderDelivery);
router.post("/:id/convert", requirePermission("billing", "create"), convertOrderToBill);
router.post("/:id/convert-to-bill", requirePermission("billing", "create"), convertOrderToBill);

export default router;
