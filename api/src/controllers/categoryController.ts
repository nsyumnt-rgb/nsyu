import { Request, Response } from "express";
import { Category, Product, Subcategory, sequelize } from "../models";
import { logAudit } from "../utils/audit";
import { removeImage, saveImage } from "../utils/mediaStorage";
import { getCategoryAlias } from "../utils/categoryAlias";
import { ensureDefaultMobileCategories, getCategorySpecByName } from "../utils/mobileInventoryConfig";

export async function createCategory(req: Request, res: Response) {
  const { name, status, icon, image_url, alias } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ success: false, message: "Category name is required" });

  const trimmedName = String(name).trim();
  const existing = await Category.findOne({ where: { owner_id: req.auth!.ownerId, name: trimmedName } });
  if (existing) return res.status(409).json({ success: false, message: "Category already exists" });

  const resolvedAlias = alias && String(alias).trim()
    ? String(alias).trim().toUpperCase()
    : getCategoryAlias(trimmedName);

  const category = await Category.create({
    owner_id: req.auth!.ownerId,
    name: trimmedName,
    status: status === "inactive" ? "inactive" : "active",
    icon: icon ? String(icon).trim() : null,
    image_url: image_url ? String(image_url).trim() : null,
    alias: resolvedAlias,
  });

  await logAudit({ req, module: "products", action: "create_category", entityType: "Category", entityId: category.id });
  return res.status(201).json({ success: true, data: category });
}

export async function listCategories(req: Request, res: Response) {
  const ownerId = req.auth!.ownerId;
  let categories = await Category.findAll({
    where: { owner_id: ownerId },
    include: [{ model: Subcategory, as: "subcategories" }],
    order: [["name", "ASC"]],
  });

  // If super admin has no personal categories, show master platform categories
  if (categories.length === 0 && req.auth?.isSuperAdmin) {
    categories = await Category.findAll({
      include: [{ model: Subcategory, as: "subcategories" }],
      order: [["name", "ASC"]],
    });
  }

  const categoryIds = categories.map((c) => c.id);
  const subIds = categories.flatMap((c: any) => (c.subcategories || []).map((s: any) => Number(s.id)).filter(Boolean));
  const countMap: Record<number, number> = {};
  const subCountMap: Record<number, number> = {};
  if (categoryIds.length > 0) {
    const counts = (await Product.findAll({
      attributes: ["category_id", [sequelize.fn("COUNT", sequelize.col("id")), "product_count"]],
      where: { category_id: categoryIds },
      group: ["category_id"],
      raw: true,
    })) as any[];

    for (const r of counts) {
      if (r.category_id) countMap[Number(r.category_id)] = Number(r.product_count);
    }
  }
  if (subIds.length > 0) {
    const subCounts = (await Product.findAll({
      attributes: ["subcategory_id", [sequelize.fn("COUNT", sequelize.col("id")), "product_count"]],
      where: { subcategory_id: subIds },
      group: ["subcategory_id"],
      raw: true,
    })) as any[];

    for (const r of subCounts) {
      if (r.subcategory_id) subCountMap[Number(r.subcategory_id)] = Number(r.product_count);
    }
  }

  const data = categories.map((c) => {
    const json = c.toJSON() as any;
    const spec = getCategorySpecByName(json.name);
    json.alias = json.alias || getCategoryAlias(json.name);
    json.product_count = countMap[c.id] || 0;
    json.supports_compatibility = Boolean(spec?.supportsCompatibility);
    json.attributes_schema = spec?.fields || [];
    json.subcategories = (json.subcategories || [])
      .map((s: any) => ({
        ...s,
        alias: s.alias || getCategoryAlias(s.name),
        product_count: subCountMap[Number(s.id)] || 0,
      }))
      .sort((a: any, b: any) => String(a.name || "").localeCompare(String(b.name || "")));
    return json;
  });

  return res.json({ success: true, data });
}

export async function seedMobileCategories(req: Request, res: Response) {
  const result = await ensureDefaultMobileCategories(req.auth!.ownerId);
  await logAudit({
    req,
    module: "products",
    action: "seed_mobile_categories",
    entityType: "Category",
    entityId: 0,
    details: { createdCount: result.createdCount },
  });
  return res.json({
    success: true,
    message: result.createdCount > 0 ? `Added ${result.createdCount} mobile shop categories` : "All standard mobile categories are already configured",
    data: result,
  });
}

export async function updateCategory(req: Request, res: Response) {
  const categoryId = Number(req.params.categoryId);
  const where: any = { id: categoryId };
  if (!req.auth?.isSuperAdmin) {
    where.owner_id = req.auth!.ownerId;
  }
  const category = await Category.findOne({ where });
  if (!category) return res.status(404).json({ success: false, message: "Category not found" });

  const { name, icon, image_url, status, alias } = req.body;
  if (name && String(name).trim()) category.name = String(name).trim();
  if (icon !== undefined) category.icon = icon ? String(icon).trim() : null;
  if (image_url !== undefined) category.image_url = image_url ? String(image_url).trim() : null;
  if (status && (status === "active" || status === "inactive")) category.status = status;
  if (alias !== undefined) {
    category.alias = alias && String(alias).trim()
      ? String(alias).trim().toUpperCase()
      : getCategoryAlias(category.name);
  }

  await category.save();

  await logAudit({ req, module: "products", action: "update_category", entityType: "Category", entityId: categoryId });
  return res.json({ success: true, data: category });
}

export async function uploadCategoryImage(req: Request, res: Response) {
  const categoryId = Number(req.params.categoryId);
  const category = await Category.findOne({ where: { id: categoryId, owner_id: req.auth!.ownerId } });
  if (!category) return res.status(404).json({ success: false, message: "Category not found" });

  const file = req.file as Express.Multer.File | undefined;
  if (!file) return res.status(400).json({ success: false, message: "Choose an image file to upload" });

  let url: string;
  try {
    url = await saveImage(file, `owners/${req.auth!.ownerId}/categories/${category.id}`);
  } catch (err: any) {
    return res.status(err?.status || 500).json({ success: false, message: err?.message || "Could not store the category image" });
  }

  const oldUrl = category.image_url;
  category.image_url = url;
  await category.save();
  await removeImage(oldUrl);

  await logAudit({ req, module: "products", action: "upload_category_image", entityType: "Category", entityId: category.id });
  return res.json({ success: true, data: { imageUrl: url, category } });
}

export async function deleteCategory(req: Request, res: Response) {
  const categoryId = Number(req.params.categoryId);
  const category = await Category.findOne({ where: { id: categoryId, owner_id: req.auth!.ownerId } });
  if (!category) return res.status(404).json({ success: false, message: "Category not found" });

  await Product.update({ category_id: null }, { where: { category_id: categoryId } });
  await Subcategory.destroy({ where: { category_id: categoryId } });
  const oldUrl = category.image_url;
  await category.destroy();
  await removeImage(oldUrl);

  await logAudit({ req, module: "products", action: "delete_category", entityType: "Category", entityId: categoryId });
  return res.json({ success: true, message: "Category deleted successfully", data: { id: categoryId } });
}

export async function setCategoryStatus(req: Request, res: Response) {
  const categoryId = Number(req.params.categoryId);
  const { status } = req.body; // "active" | "inactive"

  const category = await Category.findOne({ where: { id: categoryId, owner_id: req.auth!.ownerId } });
  if (!category) return res.status(404).json({ success: false, message: "Category not found" });

  category.status = status;
  await category.save();

  await logAudit({ req, module: "products", action: "set_category_status", entityType: "Category", entityId: categoryId, details: { status } });
  return res.json({ success: true, data: category });
}

/* ---------------- Subcategory ---------------- */

export async function createSubcategory(req: Request, res: Response) {
  const { categoryId, name, alias, icon, image_url, status } = req.body;
  const trimmedName = String(name ?? "").trim();
  if (!categoryId || !trimmedName) {
    return res.status(400).json({ success: false, message: "categoryId and name are required" });
  }

  const catWhere: any = { id: Number(categoryId) };
  if (!req.auth?.isSuperAdmin) {
    catWhere.owner_id = req.auth!.ownerId;
  }
  const category = await Category.findOne({ where: catWhere });
  if (!category) return res.status(404).json({ success: false, message: "Category not found" });

  const existing = await Subcategory.findAll({ where: { category_id: category.id } });
  const duplicate = existing.find((s) => s.name.trim().toLowerCase() === trimmedName.toLowerCase());
  if (duplicate) {
    return res.status(409).json({ success: false, message: "Subcategory already exists in this category" });
  }

  const resolvedAlias = alias && String(alias).trim()
    ? String(alias).trim().toUpperCase().slice(0, 20)
    : getCategoryAlias(trimmedName);

  const subcategory = await Subcategory.create({
    owner_id: category.owner_id,
    category_id: category.id,
    name: trimmedName,
    alias: resolvedAlias,
    icon: icon ? String(icon).trim() : null,
    image_url: image_url ? String(image_url).trim() : null,
    status: status === "inactive" ? "inactive" : "active",
  });
  await logAudit({ req, module: "products", action: "create_subcategory", entityType: "Subcategory", entityId: subcategory.id });
  return res.status(201).json({
    success: true,
    data: { ...subcategory.toJSON(), alias: subcategory.alias || resolvedAlias, product_count: 0 },
  });
}

export async function updateSubcategory(req: Request, res: Response) {
  const subcategoryId = Number(req.params.subcategoryId);
  const where: any = { id: subcategoryId };
  if (!req.auth?.isSuperAdmin) {
    where.owner_id = req.auth!.ownerId;
  }

  const subcategory = await Subcategory.findOne({ where });
  if (!subcategory) return res.status(404).json({ success: false, message: "Subcategory not found" });

  const { name, alias, icon, image_url, status, categoryId } = req.body;
  if (categoryId !== undefined && Number(categoryId) !== subcategory.category_id) {
    const catWhere: any = { id: Number(categoryId) };
    if (!req.auth?.isSuperAdmin) catWhere.owner_id = req.auth!.ownerId;
    const cat = await Category.findOne({ where: catWhere });
    if (!cat) return res.status(404).json({ success: false, message: "Target category not found" });
    subcategory.category_id = cat.id;
  }

  if (name !== undefined) {
    const trimmedName = String(name).trim();
    if (!trimmedName) {
      return res.status(400).json({ success: false, message: "Subcategory name cannot be empty" });
    }
    const siblings = await Subcategory.findAll({ where: { category_id: subcategory.category_id } });
    const clash = siblings.find((s) => s.id !== subcategory.id && s.name.trim().toLowerCase() === trimmedName.toLowerCase());
    if (clash) {
      return res.status(409).json({ success: false, message: "Subcategory already exists in this category" });
    }
    subcategory.name = trimmedName;
  }

  if (alias !== undefined) {
    subcategory.alias = alias && String(alias).trim()
      ? String(alias).trim().toUpperCase().slice(0, 20)
      : getCategoryAlias(subcategory.name);
  }
  if (icon !== undefined) subcategory.icon = icon ? String(icon).trim() : null;
  if (image_url !== undefined) subcategory.image_url = image_url ? String(image_url).trim() : null;

  if (status === "active" || status === "inactive") {
    subcategory.status = status;
  }

  await subcategory.save();
  await logAudit({ req, module: "products", action: "update_subcategory", entityType: "Subcategory", entityId: subcategoryId });
  return res.json({ success: true, data: subcategory });
}

export async function uploadSubcategoryImage(req: Request, res: Response) {
  const subcategoryId = Number(req.params.subcategoryId);
  const where: any = { id: subcategoryId };
  if (!req.auth?.isSuperAdmin) {
    where.owner_id = req.auth!.ownerId;
  }
  const subcategory = await Subcategory.findOne({ where });
  if (!subcategory) return res.status(404).json({ success: false, message: "Subcategory not found" });

  const file = req.file as Express.Multer.File | undefined;
  if (!file) return res.status(400).json({ success: false, message: "Choose an image file to upload" });

  let url: string;
  try {
    url = await saveImage(file, `owners/${subcategory.owner_id}/subcategories/${subcategory.id}`);
  } catch (err: any) {
    return res.status(err?.status || 500).json({ success: false, message: err?.message || "Could not store the subcategory image" });
  }

  const oldUrl = subcategory.image_url;
  subcategory.image_url = url;
  await subcategory.save();
  await removeImage(oldUrl);

  await logAudit({ req, module: "products", action: "upload_subcategory_image", entityType: "Subcategory", entityId: subcategory.id });
  return res.json({ success: true, data: { imageUrl: url, subcategory } });
}

export async function deleteSubcategory(req: Request, res: Response) {
  const subcategoryId = Number(req.params.subcategoryId);
  const where: any = { id: subcategoryId };
  if (!req.auth?.isSuperAdmin) {
    where.owner_id = req.auth!.ownerId;
  }

  const subcategory = await Subcategory.findOne({ where });
  if (!subcategory) return res.status(404).json({ success: false, message: "Subcategory not found" });

  await Product.update({ subcategory_id: null }, { where: { subcategory_id: subcategoryId } });
  const oldUrl = subcategory.image_url;
  await subcategory.destroy();
  await removeImage(oldUrl);

  await logAudit({ req, module: "products", action: "delete_subcategory", entityType: "Subcategory", entityId: subcategoryId });
  return res.json({ success: true, message: "Subcategory deleted successfully", data: { id: subcategoryId } });
}

export async function setSubcategoryStatus(req: Request, res: Response) {
  const subcategoryId = Number(req.params.subcategoryId);
  const { status } = req.body;

  const where: any = { id: subcategoryId };
  if (!req.auth?.isSuperAdmin) {
    where.owner_id = req.auth!.ownerId;
  }
  const subcategory = await Subcategory.findOne({ where });
  if (!subcategory) return res.status(404).json({ success: false, message: "Subcategory not found" });

  subcategory.status = status === "inactive" ? "inactive" : "active";
  await subcategory.save();

  await logAudit({ req, module: "products", action: "set_subcategory_status", entityType: "Subcategory", entityId: subcategoryId, details: { status: subcategory.status } });
  return res.json({ success: true, data: subcategory });
}
