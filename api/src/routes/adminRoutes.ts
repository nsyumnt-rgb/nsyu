import { Router } from "express";
import { authenticate, requireSuperAdmin } from "../middleware/auth";
import { productImageUpload } from "../middleware/upload";
import {
  getAdminDashboard,
  getAdminShops,
  createAdminShop,
  updateAdminShop,
  toggleAdminShopStatus,
  approveAdminShop,
  rejectAdminShop,
  getAdminOwners,
  createAdminOwner,
  resetAdminOwnerPassword,
  toggleAdminOwnerStatus,
  getAdminAuditLogs,
  getAdminShopSupportData,
  getAdminCategories,
  createAdminCategory,
  updateAdminCategory,
  deleteAdminCategory,
  uploadAdminCategoryImage,
  createAdminSubcategory,
  updateAdminSubcategory,
  deleteAdminSubcategory,
  getAdminNotifications,
  broadcastAdminNotification,
} from "../controllers/adminController";
import {
  updateAdminOwner,
  getAdminOwnerShops,
  getAdminUsers,
  setAdminUserStatus,
  getAdminProducts,
  setAdminProductBlock,
  getAdminTransactions,
  getAdminMenus,
  setAdminGlobalMenus,
  setAdminShopMenus,
  getAdminTickets,
  updateAdminTicket,
  getAdminAnalytics,
  getAdminPlatformSettings,
  updateAdminPlatformSettings,
  changeAdminPassword,
  getAdminPlans,
  seedAdminPlans,
  createAdminPlan,
  updateAdminPlan,
  getAdminSubscriptions,
  assignAdminSubscription,
  cancelAdminSubscription,
  getAdminSubscriptionPayments,
  recordAdminSubscriptionPayment,
} from "../controllers/adminPlatformController";

const router = Router();

// Strictly authenticate and require Super Admin role on all admin routes
router.use(authenticate);
router.use(requireSuperAdmin);

// Platform Dashboard
router.get("/dashboard", getAdminDashboard);

// Shop Management & Approval Process
router.get("/shops", getAdminShops);
router.post("/shops", createAdminShop);
router.put("/shops/:id", updateAdminShop);
router.patch("/shops/:id/status", toggleAdminShopStatus);
router.post("/shops/:id/approve", approveAdminShop);
router.post("/shops/:id/reject", rejectAdminShop);

// Owner Management
router.get("/owners", getAdminOwners);
router.post("/owners", createAdminOwner);
router.patch("/owners/:id/password", resetAdminOwnerPassword);
router.patch("/owners/:id/status", toggleAdminOwnerStatus);

// Master Platform Categories Management
router.get("/categories", getAdminCategories);
router.post("/categories", createAdminCategory);
router.put("/categories/:id", updateAdminCategory);
router.delete("/categories/:id", deleteAdminCategory);
router.post("/categories/:id/image", productImageUpload.single("image"), uploadAdminCategoryImage);
router.post("/categories/:id/subcategories", createAdminSubcategory);
router.put("/subcategories/:subId", updateAdminSubcategory);
router.delete("/subcategories/:subId", deleteAdminSubcategory);

// Platform Notifications & Broadcasts
router.get("/notifications", getAdminNotifications);
router.post("/notifications/broadcast", broadcastAdminNotification);

// Platform Audit Log
router.get("/audit-logs", getAdminAuditLogs);

// Read-only Shop Data Viewer for Support
router.get("/shops/:id/data", getAdminShopSupportData);

// Users: owners (edit + shops), staff and customer accounts
router.put("/owners/:id", updateAdminOwner);
router.get("/owners/:id/shops", getAdminOwnerShops);
router.get("/users", getAdminUsers);
router.patch("/users/:type/:id/status", setAdminUserStatus);

// Products across all shops
router.get("/products", getAdminProducts);
router.patch("/products/:id/block", setAdminProductBlock);

// Orders & Transactions
router.get("/transactions", getAdminTransactions);

// Menu Management
router.get("/menus", getAdminMenus);
router.put("/menus", setAdminGlobalMenus);
router.put("/menus/shops/:shopId", setAdminShopMenus);

// Support & Complaints
router.get("/tickets", getAdminTickets);
router.patch("/tickets/:id", updateAdminTicket);

// Reports & Analytics
router.get("/analytics", getAdminAnalytics);

// Platform Settings
router.get("/settings", getAdminPlatformSettings);
router.put("/settings", updateAdminPlatformSettings);
router.patch("/me/password", changeAdminPassword);

// Subscriptions & Billing
router.get("/plans", getAdminPlans);
router.post("/plans/seed-defaults", seedAdminPlans);
router.post("/plans", createAdminPlan);
router.put("/plans/:id", updateAdminPlan);
router.get("/subscriptions", getAdminSubscriptions);
router.post("/subscriptions", assignAdminSubscription);
router.patch("/subscriptions/:id/cancel", cancelAdminSubscription);
router.get("/subscription-payments", getAdminSubscriptionPayments);
router.post("/subscription-payments", recordAdminSubscriptionPayment);

export default router;


