import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export type ReturnRequestType = "return" | "replacement";
export type ReturnReason =
  | "defective"
  | "wrong_item"
  | "size_fit_issue"
  | "not_as_described"
  | "damaged_in_transit"
  | "other";
export type ReturnRequestStatus =
  | "requested"
  | "under_review"
  | "approved"
  | "rejected"
  | "pickup_scheduled"
  | "completed";

export interface OrderReturnRequestAttributes {
  id: number;
  order_id: number;
  shop_id: number;
  customer_id: number;
  request_type: ReturnRequestType;
  reason: ReturnReason;
  item_details: {
    product_id: number;
    product_name: string;
    quantity: number;
    amount: number;
  }[];
  customer_comments?: string | null;
  image_url?: string | null;
  status: ReturnRequestStatus;
  admin_notes?: string | null;
  refund_amount?: number | null;
  created_at?: Date;
  updated_at?: Date;
}

export interface OrderReturnRequestCreationAttributes
  extends Optional<
    OrderReturnRequestAttributes,
    "id" | "customer_comments" | "image_url" | "status" | "admin_notes" | "refund_amount" | "created_at" | "updated_at"
  > {}

export class OrderReturnRequest
  extends Model<OrderReturnRequestAttributes, OrderReturnRequestCreationAttributes>
  implements OrderReturnRequestAttributes
{
  public id!: number;
  public order_id!: number;
  public shop_id!: number;
  public customer_id!: number;
  public request_type!: ReturnRequestType;
  public reason!: ReturnReason;
  public item_details!: {
    product_id: number;
    product_name: string;
    quantity: number;
    amount: number;
  }[];
  public customer_comments?: string | null;
  public image_url?: string | null;
  public status!: ReturnRequestStatus;
  public admin_notes?: string | null;
  public refund_amount?: number | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

OrderReturnRequest.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    order_id: { type: DataTypes.BIGINT, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    customer_id: { type: DataTypes.INTEGER, allowNull: false },
    request_type: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "return" },
    reason: { type: DataTypes.STRING(50), allowNull: false },
    item_details: { type: DataTypes.JSON, allowNull: false },
    customer_comments: { type: DataTypes.TEXT, allowNull: true },
    image_url: { type: DataTypes.STRING(500), allowNull: true },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "requested" },
    admin_notes: { type: DataTypes.TEXT, allowNull: true },
    refund_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  },
  {
    sequelize,
    modelName: "OrderReturnRequest",
    tableName: "order_return_requests",
    indexes: [
      { fields: ["order_id"] },
      { fields: ["shop_id"] },
      { fields: ["customer_id"] },
      { fields: ["status"] },
    ],
  }
);
