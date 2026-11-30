import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface ProductReviewAttributes {
  id: number;
  product_id: number;
  shop_id: number;
  customer_id?: number | null;
  customer_name: string;
  rating: number; // 1 to 5
  review_title?: string | null;
  comment?: string | null;
  is_verified_purchase: boolean;
  status: "approved" | "pending" | "rejected";
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProductReviewCreationAttributes
  extends Optional<
    ProductReviewAttributes,
    "id" | "customer_id" | "review_title" | "comment" | "is_verified_purchase" | "status" | "createdAt" | "updatedAt"
  > {}

export class ProductReview
  extends Model<ProductReviewAttributes, ProductReviewCreationAttributes>
  implements ProductReviewAttributes
{
  public id!: number;
  public product_id!: number;
  public shop_id!: number;
  public customer_id?: number | null;
  public customer_name!: string;
  public rating!: number;
  public review_title?: string | null;
  public comment?: string | null;
  public is_verified_purchase!: boolean;
  public status!: "approved" | "pending" | "rejected";
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

ProductReview.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    customer_id: { type: DataTypes.INTEGER, allowNull: true },
    customer_name: { type: DataTypes.STRING(150), allowNull: false },
    rating: { type: DataTypes.INTEGER, allowNull: false },
    review_title: { type: DataTypes.STRING(200), allowNull: true },
    comment: { type: DataTypes.TEXT, allowNull: true },
    is_verified_purchase: { type: DataTypes.BOOLEAN, defaultValue: false },
    status: { type: DataTypes.ENUM("approved", "pending", "rejected"), defaultValue: "approved" },
  },
  {
    sequelize,
    modelName: "ProductReview",
    tableName: "product_reviews",
    underscored: true,
    indexes: [
      { fields: ["product_id", "shop_id"] },
      { fields: ["customer_id"] },
      { fields: ["status"] },
    ],
  }
);
