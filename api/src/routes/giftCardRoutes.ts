import { Router } from "express";
import { authenticate, requireShop } from "../middleware/auth";
import { issueGiftCard, listShopGiftCards } from "../controllers/giftCardController";

const router = Router();

router.use(authenticate, requireShop);

router.get("/", listShopGiftCards);
router.post("/", issueGiftCard);

export default router;
