import { Router } from "express";
import { authenticate } from "../middleware/auth";
import { requirePermission } from "../middleware/permission";
import { productImageUpload } from "../middleware/upload";
import {
  createCategory,
  listCategories,
  updateCategory,
  uploadCategoryImage,
  deleteCategory,
  setCategoryStatus,
  createSubcategory,
  updateSubcategory,
  uploadSubcategoryImage,
  deleteSubcategory,
  setSubcategoryStatus,
  seedMobileCategories,
} from "../controllers/categoryController";

const router = Router();

router.use(authenticate);

router.get("/", requirePermission("products", "view"), listCategories);
router.post("/seed-mobile-defaults", requirePermission("products", "create"), seedMobileCategories);
router.post("/", requirePermission("products", "create"), createCategory);
router.put("/:categoryId", requirePermission("products", "edit"), updateCategory);
router.post("/:categoryId/image", requirePermission("products", "edit"), productImageUpload.single("image"), uploadCategoryImage);
router.delete("/:categoryId", requirePermission("products", "delete"), deleteCategory);
router.patch("/:categoryId/status", requirePermission("products", "edit"), setCategoryStatus);

router.post("/subcategories", requirePermission("products", "create"), createSubcategory);
router.put("/subcategories/:subcategoryId", requirePermission("products", "edit"), updateSubcategory);
router.post("/subcategories/:subcategoryId/image", requirePermission("products", "edit"), productImageUpload.single("image"), uploadSubcategoryImage);
router.delete("/subcategories/:subcategoryId", requirePermission("products", "delete"), deleteSubcategory);
router.patch("/subcategories/:subcategoryId/status", requirePermission("products", "edit"), setSubcategoryStatus);

export default router;
