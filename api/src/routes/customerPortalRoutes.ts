import { getMyPreferences, updateMyPreferences } from "../controllers/messagingController";
import { Router } from "express";
import { requireCustomer } from "../middleware/auth";
import {
  requestOtp,
  verifyOtp,
  refreshCustomerToken,
  logoutCustomer,
  selfRegisterCustomer,
  loginWithPassword,
  forgotPassword,
  resetPasswordWithOtp,
  changeCustomerPassword,
  getPortalDashboard,
} from "../controllers/customerAuthController";
import {
  getPortalCategories,
  getPortalProducts,
  getPortalProduct,
  getPortalShopPolicies,
} from "../controllers/customerCatalogController";
import {
  getCart,
  setCartItem,
  removeCartItem,
  clearCart,
} from "../controllers/customerCartController";
import {
  placeOrder,
  listPortalOrders,
  getPortalOrder,
  cancelPortalOrder,
  getPortalCheckoutOptions,
  payPortalOrder,
} from "../controllers/customerOrderController";
import {
  listAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  listWishlist,
  addWishlistItem,
  removeWishlistItem,
  listPortalShops,
  switchPortalShop,
  deleteMyAccount,
} from "../controllers/customerEngagementController";
import {
  listPortalBills,
  getPortalBill,
  downloadPortalBillPdf,
  requestPortalBillReturn,
  listPortalLedger,
  getPortalLedgerSummary,
  listPortalPayments,
  listPortalNotifications,
  getPortalUnreadCount,
  markPortalNotificationRead,
  markAllPortalNotificationsRead,
  getPortalProfile,
  updatePortalProfile,
} from "../controllers/customerFinancialsController";
import {
  getCustomerWallet,
  redeemLoyaltyPoints,
  applyReferralCode,
  getCustomerMembership,
} from "../controllers/walletController";
import {
  createCustomerTicket,
  listCustomerTickets,
  getCustomerTicketDetail,
  replyCustomerTicket,
} from "../controllers/ticketController";
import { listCustomerGiftCards } from "../controllers/giftCardController";
import {
  createOrderReturnRequest,
  getOrderReturnRequests,
  listCustomerReturns,
} from "../controllers/orderReturnController";

const router = Router();

/* ---------------- Auth (Public) ---------------- */
router.post("/auth/login", loginWithPassword);
router.post("/auth/request-otp", requestOtp);
router.post("/auth/verify-otp", verifyOtp);
router.post("/auth/forgot-password", forgotPassword);
router.post("/auth/reset-password", resetPasswordWithOtp);
router.post("/auth/refresh", refreshCustomerToken);
router.post("/auth/logout", logoutCustomer);
router.post("/auth/register", selfRegisterCustomer);

/* ---------------- Protected Customer Routes ---------------- */
router.use(requireCustomer);

// Signed-in password change (needs the current password)
router.post("/auth/change-password", changeCustomerPassword);

// Dashboard & Shop Info
router.get("/dashboard", getPortalDashboard);
router.get("/shop/policies", getPortalShopPolicies);
router.get("/shops", listPortalShops);
router.post("/shops/switch", switchPortalShop);

// Catalog
router.get("/catalog/categories", getPortalCategories);
router.get("/catalog/products", getPortalProducts);
router.get("/catalog/products/:id", getPortalProduct);

// Wishlist
router.get("/wishlist", listWishlist);
router.post("/wishlist/:productId", addWishlistItem);
router.delete("/wishlist/:productId", removeWishlistItem);

// Saved Addresses
router.get("/addresses", listAddresses);
router.post("/addresses", createAddress);
router.put("/addresses/:id", updateAddress);
router.delete("/addresses/:id", deleteAddress);

// Cart
router.get("/cart", getCart);
router.put("/cart/items/:productId", setCartItem);
router.delete("/cart/items/:productId", removeCartItem);
router.delete("/cart", clearCart);

// Checkout & Orders
router.get("/checkout/options", getPortalCheckoutOptions);
router.post("/orders", placeOrder);
router.get("/orders", listPortalOrders);
router.get("/orders/:id", getPortalOrder);
router.post("/orders/:id/cancel", cancelPortalOrder);
router.post("/orders/:id/pay", payPortalOrder);
router.post("/orders/:orderId/returns", createOrderReturnRequest);
router.get("/orders/:orderId/returns", getOrderReturnRequests);
router.get("/returns", listCustomerReturns);

// Wallet, Cashback & Loyalty Rewards (Features 104, 105, 107)
router.get("/wallet", getCustomerWallet);
router.get("/membership", getCustomerMembership);
router.post("/wallet/redeem-points", redeemLoyaltyPoints);
router.post("/wallet/apply-referral", applyReferralCode);
router.get("/gift-cards", listCustomerGiftCards);

// Customer Support Tickets (Feature 108)
router.get("/tickets", listCustomerTickets);
router.post("/tickets", createCustomerTicket);
router.get("/tickets/:id", getCustomerTicketDetail);
router.post("/tickets/:id/reply", replyCustomerTicket);

// Bills
router.get("/bills", listPortalBills);
router.get("/bills/:id", getPortalBill);
router.get("/bills/:id/pdf", downloadPortalBillPdf);
router.post("/bills/:id/return-request", requestPortalBillReturn);

// Ledger & Payments
router.get("/ledger", listPortalLedger);
router.get("/ledger/summary", getPortalLedgerSummary);
router.get("/payments", listPortalPayments);

// Notifications
router.get("/notifications", listPortalNotifications);
router.get("/notifications/unread-count", getPortalUnreadCount);
router.patch("/notifications/:id/read", markPortalNotificationRead);
router.post("/notifications/read-all", markAllPortalNotificationsRead);

// Profile
router.get("/me", getPortalProfile);
router.patch("/me", updatePortalProfile);
router.delete("/me", deleteMyAccount);
router.get("/me/message-preferences", getMyPreferences);
router.put("/me/message-preferences", updateMyPreferences);

export default router;

