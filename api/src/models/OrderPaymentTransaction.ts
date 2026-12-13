import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export type OrderTransactionType = "payment" | "refund";
export type OrderTransactionStatus = "completed" | "failed" | "pending" | "reversed";

export interface OrderPaymentTransactionAttributes {
  id: number;
  owner_id: number;
  shop_id: number;
  order_id: number;
  sale_id?: number | null;
  customer_id?: number | null;
  transaction_type: OrderTransactionType;
  amount: number;
  payment_method: string;
  reference_number?: string | null;
  status: OrderTransactionStatus;
  notes?: string | null;
  actor_type: "customer" | "user" | "owner" | "employee";
  actor_id: number;
  actor_name?: string | null;
  transaction_date: Date;
  created_at?: Date;
  updated_at?: Date;
}

export interface OrderPaymentTransactionCreationAttributes
  extends Optional<
    OrderPaymentTransactionAttributes,
    "id" | "sale_id" | "customer_id" | "reference_number" | "status" | "notes" | "actor_name" | "transaction_date" | "created_at" | "updated_at"
  > {}

export class OrderPaymentTransaction
  extends Model<OrderPaymentTransactionAttributes, OrderPaymentTransactionCreationAttributes>
  implements OrderPaymentTransactionAttributes
{
  public id!: number;
  public owner_id!: number;
  public shop_id!: number;
  public order_id!: number;
  public sale_id?: number | null;
  public customer_id?: number | null;
  public transaction_type!: OrderTransactionType;
  public amount!: number;
  public payment_method!: string;
  public reference_number?: string | null;
  public status!: OrderTransactionStatus;
  public notes?: string | null;
  public actor_type!: "customer" | "user" | "owner" | "employee";
  public actor_id!: number;
  public actor_name?: string | null;
  public transaction_date!: Date;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

OrderPaymentTransaction.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    order_id: { type: DataTypes.BIGINT, allowNull: false },
    sale_id: { type: DataTypes.BIGINT, allowNull: true },
    customer_id: { type: DataTypes.INTEGER, allowNull: true },
    transaction_type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "payment" },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    payment_method: { type: DataTypes.STRING(50), allowNull: false, defaultValue: "cash" },
    reference_number: { type: DataTypes.STRING(100), allowNull: true },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "completed" },
    notes: { type: DataTypes.TEXT, allowNull: true },
    actor_type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "owner" },
    actor_id: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    actor_name: { type: DataTypes.STRING(150), allowNull: true },
    transaction_date: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  {
    sequelize,
    modelName: "OrderPaymentTransaction",
    tableName: "order_payment_transactions",
    indexes: [
      { fields: ["order_id"] },
      { fields: ["owner_id", "shop_id"] },
      { fields: ["transaction_type"] },
    ],
  }
);

export default OrderPaymentTransaction;
