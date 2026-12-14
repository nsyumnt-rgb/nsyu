import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface CustomerWishlistAttributes {
  id: number;
  customer_id: number;
  shop_id: number;
  owner_id: number;
  product_id: number;
  created_at?: Date;
  updated_at?: Date;
}

export interface CustomerWishlistCreationAttributes
  extends Optional<CustomerWishlistAttributes, "id" | "created_at" | "updated_at"> {}

export class CustomerWishlist
  extends Model<CustomerWishlistAttributes, CustomerWishlistCreationAttributes>
  implements CustomerWishlistAttributes
{
  public id!: number;
  public customer_id!: number;
  public shop_id!: number;
  public owner_id!: number;
  public product_id!: number;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

CustomerWishlist.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    customer_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    sequelize,
    modelName: "CustomerWishlist",
    tableName: "customer_wishlists",
    indexes: [
      { unique: true, fields: ["customer_id", "product_id"] },
      { fields: ["shop_id", "customer_id"] },
    ],
  }
);

export default CustomerWishlist;
