import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface ProductVariantAttributes {
  id: number;
  product_id: number;
  sku: string;
  barcode?: string | null;
  title: string;
  option1_name?: string | null;
  option1_value?: string | null;
  option2_name?: string | null;
  option2_value?: string | null;
  option3_name?: string | null;
  option3_value?: string | null;
  selling_price: number;
  mrp: number;
  current_stock: number;
  image_url?: string | null;
  status: "active" | "inactive";
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProductVariantCreationAttributes
  extends Optional<
    ProductVariantAttributes,
    | "id"
    | "barcode"
    | "option1_name"
    | "option1_value"
    | "option2_name"
    | "option2_value"
    | "option3_name"
    | "option3_value"
    | "image_url"
    | "status"
    | "createdAt"
    | "updatedAt"
  > {}

export class ProductVariant
  extends Model<ProductVariantAttributes, ProductVariantCreationAttributes>
  implements ProductVariantAttributes
{
  public id!: number;
  public product_id!: number;
  public sku!: string;
  public barcode?: string | null;
  public title!: string;
  public option1_name?: string | null;
  public option1_value?: string | null;
  public option2_name?: string | null;
  public option2_value?: string | null;
  public option3_name?: string | null;
  public option3_value?: string | null;
  public selling_price!: number;
  public mrp!: number;
  public current_stock!: number;
  public image_url?: string | null;
  public status!: "active" | "inactive";
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

ProductVariant.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
    sku: { type: DataTypes.STRING(60), allowNull: false },
    barcode: { type: DataTypes.STRING(60), allowNull: true },
    title: { type: DataTypes.STRING(150), allowNull: false },
    option1_name: { type: DataTypes.STRING(50), allowNull: true },
    option1_value: { type: DataTypes.STRING(50), allowNull: true },
    option2_name: { type: DataTypes.STRING(50), allowNull: true },
    option2_value: { type: DataTypes.STRING(50), allowNull: true },
    option3_name: { type: DataTypes.STRING(50), allowNull: true },
    option3_value: { type: DataTypes.STRING(50), allowNull: true },
    selling_price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    mrp: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    current_stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    image_url: { type: DataTypes.STRING(500), allowNull: true },
    status: { type: DataTypes.ENUM("active", "inactive"), defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "ProductVariant",
    tableName: "product_variants",
    underscored: true,
    indexes: [
      { fields: ["product_id"] },
      { fields: ["sku"] },
      { fields: ["status"] },
    ],
  }
);
