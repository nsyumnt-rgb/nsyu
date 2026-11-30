import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface ProductAlertAttributes {
  id: number;
  product_id: number;
  shop_id: number;
  customer_id?: number | null;
  email?: string | null;
  phone?: string | null;
  alert_type: "back_in_stock" | "price_drop";
  target_price?: number | null;
  status: "active" | "notified" | "cancelled";
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ProductAlertCreationAttributes
  extends Optional<
    ProductAlertAttributes,
    "id" | "customer_id" | "email" | "phone" | "target_price" | "status" | "createdAt" | "updatedAt"
  > {}

export class ProductAlert
  extends Model<ProductAlertAttributes, ProductAlertCreationAttributes>
  implements ProductAlertAttributes
{
  public id!: number;
  public product_id!: number;
  public shop_id!: number;
  public customer_id?: number | null;
  public email?: string | null;
  public phone?: string | null;
  public alert_type!: "back_in_stock" | "price_drop";
  public target_price?: number | null;
  public status!: "active" | "notified" | "cancelled";
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

ProductAlert.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    customer_id: { type: DataTypes.INTEGER, allowNull: true },
    email: { type: DataTypes.STRING(150), allowNull: true },
    phone: { type: DataTypes.STRING(30), allowNull: true },
    alert_type: { type: DataTypes.ENUM("back_in_stock", "price_drop"), allowNull: false },
    target_price: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
    status: { type: DataTypes.ENUM("active", "notified", "cancelled"), defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "ProductAlert",
    tableName: "product_alerts",
    underscored: true,
    indexes: [
      { fields: ["product_id", "shop_id", "alert_type", "status"] },
      { fields: ["customer_id"] },
    ],
  }
);
