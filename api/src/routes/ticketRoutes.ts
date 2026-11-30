import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import {
  listShopTickets,
  getShopTicketDetail,
  replyShopTicket,
} from "../controllers/ticketController";

const router = Router();

router.use(authenticate);

router.get("/", requirePermission("customers", "view"), listShopTickets);
router.get("/:id", requirePermission("customers", "view"), getShopTicketDetail);
router.post("/:id/reply", requirePermission("customers", "edit"), replyShopTicket);

export default router;
