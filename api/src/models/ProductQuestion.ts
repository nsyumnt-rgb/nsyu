import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface ProductQuestionAttributes {
  id: number;
  product_id: number;
  shop_id: number;
  customer_id?: number | null;
  customer_name: string;
  question: string;
  answer?: string | null;
  answered_by?: string | null;
  answered_at?: Date | null;
  status: "approved" | "pending" | "rejected";
  upvotes: number;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProductQuestionCreationAttributes
  extends Optional<
    ProductQuestionAttributes,
    "id" | "customer_id" | "answer" | "answered_by" | "answered_at" | "status" | "upvotes" | "createdAt" | "updatedAt"
  > {}

export class ProductQuestion
  extends Model<ProductQuestionAttributes, ProductQuestionCreationAttributes>
  implements ProductQuestionAttributes
{
  public id!: number;
  public product_id!: number;
  public shop_id!: number;
  public customer_id?: number | null;
  public customer_name!: string;
  public question!: string;
  public answer?: string | null;
  public answered_by?: string | null;
  public answered_at?: Date | null;
  public status!: "approved" | "pending" | "rejected";
  public upvotes!: number;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

ProductQuestion.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    customer_id: { type: DataTypes.INTEGER, allowNull: true },
    customer_name: { type: DataTypes.STRING(120), allowNull: false },
    question: { type: DataTypes.TEXT, allowNull: false },
    answer: { type: DataTypes.TEXT, allowNull: true },
    answered_by: { type: DataTypes.STRING(120), allowNull: true },
    answered_at: { type: DataTypes.DATE, allowNull: true },
    status: {
      type: DataTypes.ENUM("approved", "pending", "rejected"),
      allowNull: false,
      defaultValue: "approved",
    },
    upvotes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  {
    sequelize,
    tableName: "product_questions",
    indexes: [
      { fields: ["product_id"] },
      { fields: ["shop_id"] },
      { fields: ["status"] },
    ],
  }
);
