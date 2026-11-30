import { Router } from "express";
import {
  searchListings,
  listMarketCategories,
  listMarketShops,
  getMarketShop,
  getListing,
  getFrequentlyBoughtTogether,
} from "../controllers/marketplaceController";
import { getProductReviews, submitProductReview, subscribeProductAlert } from "../controllers/reviewController";
import { getAvailableCoupons, applyCoupon } from "../controllers/couponController";
import { getProductQuestions, askProductQuestion, upvoteProductQuestion } from "../controllers/productQaController";
import { validateGiftCard } from "../controllers/giftCardController";

/** Public, read-only marketplace endpoints (no authentication). */
const router = Router();

router.get("/products", searchListings);
router.get("/categories", listMarketCategories);
router.get("/shops", listMarketShops);
router.get("/shops/:code", getMarketShop);
router.get("/shops/:shopId/products/:productId", getListing);
router.get("/shops/:shopId/products/:productId/frequently-bought-together", getFrequentlyBoughtTogether);

// Product Reviews & Back-in-stock / Price-drop Alerts
router.get("/shops/:shopId/products/:productId/reviews", getProductReviews);
router.post("/reviews", submitProductReview);
router.post("/alerts/subscribe", subscribeProductAlert);

// Product Q&A (Feature 51)
router.get("/products/:productId/questions", getProductQuestions);
router.post("/products/:productId/questions", askProductQuestion);
router.post("/questions/:id/upvote", upvoteProductQuestion);

// Promotional Coupons
router.get("/coupons", getAvailableCoupons);
router.post("/coupons/apply", applyCoupon);

// Gift Cards & Store Credit (Features 62, 103, 242)
router.post("/gift-cards/validate", validateGiftCard);

export default router;
