import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

/**
 * Many-to-many compatibility link between a catalog Product (e.g. TG-001 Tempered Glass)
 * and MobileModel (e.g. iPhone 15, iPhone 15 Plus, iPhone 16).
 * Stock remains shared at the Product SKU level in product_stocks.
 */
export interface ProductMobileModelAttributes {
  id: number;
  owner_id: number;
  product_id: number;
  mobile_model_id: number;
  created_at?: Date;
}

export interface ProductMobileModelCreationAttributes
  extends Optional<ProductMobileModelAttributes, "id" | "created_at"> {}

export class ProductMobileModel
  extends Model<ProductMobileModelAttributes, ProductMobileModelCreationAttributes>
  implements ProductMobileModelAttributes
{
  public id!: number;
  public owner_id!: number;
  public product_id!: number;
  public mobile_model_id!: number;
  public readonly created_at!: Date;
}

ProductMobileModel.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
    mobile_model_id: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    sequelize,
    modelName: "ProductMobileModel",
    tableName: "product_mobile_models",
    underscored: true,
    updatedAt: false,
    indexes: [
      { unique: true, fields: ["product_id", "mobile_model_id"] },
      { fields: ["owner_id", "mobile_model_id"] },
      { fields: ["owner_id", "product_id"] },
    ],
  }
);
