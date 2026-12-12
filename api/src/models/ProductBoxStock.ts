import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

/**
 * Tracks physical Box & Rack storage locations per (shop, product).
 * Multiple boxes per product and multiple products per box are supported.
 * Invariant: when box tracking is used for a product in a shop, sum(quantity)
 * across boxes matches ProductStock.current_stock.
 */
export interface ProductBoxStockAttributes {
  id: number;
  owner_id: number;
  shop_id: number;
  product_id: number;
  box_id?: number | null;
  rack_id?: number | null;
  box_number: string;
  rack_number: string;
  quantity: number;
  created_at?: Date;
  updated_at?: Date;
}

export interface ProductBoxStockCreationAttributes
  extends Optional<ProductBoxStockAttributes, "id" | "box_id" | "rack_id" | "rack_number" | "quantity" | "created_at" | "updated_at"> {}

export class ProductBoxStock
  extends Model<ProductBoxStockAttributes, ProductBoxStockCreationAttributes>
  implements ProductBoxStockAttributes
{
  public id!: number;
  public owner_id!: number;
  public shop_id!: number;
  public product_id!: number;
  public box_id?: number | null;
  public rack_id?: number | null;
  public box_number!: string;
  public rack_number!: string;
  public quantity!: number;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

ProductBoxStock.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
    box_id: { type: DataTypes.INTEGER, allowNull: true },
    rack_id: { type: DataTypes.INTEGER, allowNull: true },
    box_number: { type: DataTypes.STRING(60), allowNull: false },
    rack_number: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "" },
    quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  {
    sequelize,
    modelName: "ProductBoxStock",
    tableName: "product_box_stocks",
    underscored: true,
    indexes: [
      { unique: true, fields: ["shop_id", "product_id", "box_number", "rack_number"] },
      { fields: ["owner_id", "shop_id"] },
      { fields: ["owner_id", "box_number"] },
      { fields: ["product_id", "shop_id"] },
    ],
  }
);
