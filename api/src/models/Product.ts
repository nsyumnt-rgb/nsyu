import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

/**
 * CHANGED from the foundation pass: Product is now an OWNER-LEVEL
 * catalog entry (no shop_id on this table) instead of being scoped
 * to a single shop.
 *
 * Why this had to change: the spec requires transferring stock
 * between shops for "the same product" (Shop A: 100 -> transfer 20
 * -> Shop A: 80, Shop B: 20). That's only coherent if there is ONE
 * catalog record and stock is tracked per shop — see ProductStock.ts.
 * If Product stayed shop-scoped, a transfer would mean matching or
 * duplicating a SKU row in the destination shop, which is fragile
 * and duplicates catalog data (images, description, pricing) per shop.
 *
 * purchase_price / selling_price / mrp here are the catalog's
 * default prices. If a future requirement needs shop-specific
 * pricing overrides, add optional columns to ProductStock — this
 * schema doesn't need to change for that.
 */
interface ProductAttributes {
  id: number;
  owner_id: number;
  name: string;
  product_code?: string | null;
  sku: string;
  barcode?: string;
  category_id?: number | null;
  subcategory_id?: number | null;
  product_group_id?: number | null;
  brand?: string;
  unit?: string;
  description?: string;
  purchase_price: number;
  selling_price: number;
  live_price?: number | null;
  mrp: number;
  discount: number; // percentage, 0-100
  tax_percent: number; // GST %, 0 if not applicable
  opening_stock?: number;
  min_stock: number; // default reorder threshold; ProductStock can override per shop
  max_stock?: number | null;
  supplier_id?: number | null;
  status: "active" | "inactive";
  visibility: "both" | "marketplace" | "pos" | "hidden";
  reference_code?: string | null;
  video_url?: string | null;
  category_attributes?: Record<string, any> | null;
  /** Hidden from the marketplace by the super admin (the shop can't undo this). */
  admin_blocked?: boolean;
  admin_block_reason?: string | null;
}

interface ProductCreationAttributes
  extends Optional<
    ProductAttributes,
    | "id"
    | "product_code"
    | "barcode"
    | "category_id"
    | "subcategory_id"
    | "product_group_id"
    | "brand"
    | "unit"
    | "description"
    | "live_price"
    | "discount"
    | "tax_percent"
    | "opening_stock"
    | "min_stock"
    | "max_stock"
    | "supplier_id"
    | "status"
    | "visibility"
    | "reference_code"
    | "video_url"
    | "category_attributes"
  > {}

export class Product
  extends Model<ProductAttributes, ProductCreationAttributes>
  implements ProductAttributes
{
  public id!: number;
  public owner_id!: number;
  public name!: string;
  public product_code?: string | null;
  public sku!: string;
  public barcode?: string;
  public category_id?: number | null;
  public subcategory_id?: number | null;
  public product_group_id?: number | null;
  public brand?: string;
  public unit?: string;
  public description?: string;
  public purchase_price!: number;
  public selling_price!: number;
  public live_price?: number | null;
  public mrp!: number;
  public discount!: number;
  public tax_percent!: number;
  public opening_stock?: number;
  public min_stock!: number;
  public max_stock?: number | null;
  public supplier_id?: number | null;
  public status!: "active" | "inactive";
  public visibility!: "both" | "marketplace" | "pos" | "hidden";
  public reference_code?: string | null;
  public video_url?: string | null;
  public category_attributes?: Record<string, any> | null;
  public admin_blocked?: boolean;
  public admin_block_reason?: string | null;
}

Product.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(150), allowNull: false },
    product_code: { type: DataTypes.STRING(60), allowNull: true },
    sku: { type: DataTypes.STRING(60), allowNull: false },
    barcode: { type: DataTypes.STRING(60) },
    category_id: { type: DataTypes.INTEGER, allowNull: true },
    subcategory_id: { type: DataTypes.INTEGER, allowNull: true },
    product_group_id: { type: DataTypes.INTEGER, allowNull: true },
    brand: { type: DataTypes.STRING(100) },
    unit: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "PCS" },
    description: { type: DataTypes.TEXT },
    purchase_price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    selling_price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    live_price: { type: DataTypes.DECIMAL(12, 2), allowNull: true, defaultValue: null },
    mrp: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    discount: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
    tax_percent: { type: DataTypes.DECIMAL(5, 2), allowNull: false, defaultValue: 0 },
    opening_stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    min_stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    max_stock: { type: DataTypes.INTEGER, allowNull: true },
    supplier_id: { type: DataTypes.INTEGER, allowNull: true },
    status: { type: DataTypes.ENUM("active", "inactive"), defaultValue: "active" },
    reference_code: { type: DataTypes.STRING(50), allowNull: true },
    // both | marketplace | pos | hidden — see utils/productVisibility.ts
    visibility: { type: DataTypes.STRING(12), allowNull: false, defaultValue: "both" },
    video_url: { type: DataTypes.STRING(500), allowNull: true, defaultValue: null },
    category_attributes: { type: DataTypes.JSON, allowNull: true, defaultValue: null },
    admin_blocked: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    admin_block_reason: { type: DataTypes.STRING(255), allowNull: true, defaultValue: null },
  },
  {
    sequelize,
    modelName: "Product",
    tableName: "products",
    indexes: [
      { unique: true, fields: ["owner_id", "sku"] },
      { fields: ["owner_id"] },
      { fields: ["category_id"] },
      { fields: ["product_group_id"] },
      { fields: ["supplier_id"] },
      { fields: ["reference_code"] },
    ],
  }
);
