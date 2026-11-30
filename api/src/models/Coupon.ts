import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface CouponAttributes {
  id: number;
  shop_id?: number | null;
  owner_id?: number | null;
  code: string;
  description?: string | null;
  discount_type: "percentage" | "flat";
  discount_value: number;
  min_order_value: number;
  max_discount?: number | null;
  valid_from: Date;
  valid_until: Date;
  usage_limit?: number | null;
  used_count: number;
  status: "active" | "inactive";
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CouponCreationAttributes
  extends Optional<
    CouponAttributes,
    | "id"
    | "shop_id"
    | "owner_id"
    | "description"
    | "min_order_value"
    | "max_discount"
    | "usage_limit"
    | "used_count"
    | "status"
    | "createdAt"
    | "updatedAt"
  > {}

export class Coupon
  extends Model<CouponAttributes, CouponCreationAttributes>
  implements CouponAttributes
{
  public id!: number;
  public shop_id?: number | null;
  public owner_id?: number | null;
  public code!: string;
  public description?: string | null;
  public discount_type!: "percentage" | "flat";
  public discount_value!: number;
  public min_order_value!: number;
  public max_discount?: number | null;
  public valid_from!: Date;
  public valid_until!: Date;
  public usage_limit?: number | null;
  public used_count!: number;
  public status!: "active" | "inactive";
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

Coupon.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    shop_id: { type: DataTypes.INTEGER, allowNull: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: true },
    code: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    description: { type: DataTypes.STRING(255), allowNull: true },
    discount_type: { type: DataTypes.ENUM("percentage", "flat"), allowNull: false, defaultValue: "percentage" },
    discount_value: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    min_order_value: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    max_discount: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    valid_from: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    valid_until: { type: DataTypes.DATE, allowNull: false },
    usage_limit: { type: DataTypes.INTEGER, allowNull: true },
    used_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.ENUM("active", "inactive"), defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "Coupon",
    tableName: "coupons",
    underscored: true,
    indexes: [
      { fields: ["code"] },
      { fields: ["shop_id"] },
      { fields: ["status", "valid_until"] },
    ],
  }
);
