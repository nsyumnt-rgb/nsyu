import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface TicketMessage {
  sender: "customer" | "support";
  senderName: string;
  text: string;
  timestamp: string;
}

export interface CustomerSupportTicketAttributes {
  id: number;
  ticket_number: string;
  shop_id: number;
  customer_id: number;
  customer_name: string;
  customer_phone?: string | null;
  customer_email?: string | null;
  order_id?: number | null;
  category: "order_status" | "delivery_delay" | "payment_issue" | "return_refund" | "product_defect" | "general";
  priority: "low" | "medium" | "high" | "urgent";
  status: "open" | "in_progress" | "resolved" | "closed";
  subject: string;
  message: string;
  messages?: TicketMessage[] | null;
  resolved_at?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CustomerSupportTicketCreationAttributes
  extends Optional<
    CustomerSupportTicketAttributes,
    "id" | "customer_phone" | "customer_email" | "order_id" | "priority" | "status" | "messages" | "resolved_at" | "createdAt" | "updatedAt"
  > {}

export class CustomerSupportTicket
  extends Model<CustomerSupportTicketAttributes, CustomerSupportTicketCreationAttributes>
  implements CustomerSupportTicketAttributes
{
  public id!: number;
  public ticket_number!: string;
  public shop_id!: number;
  public customer_id!: number;
  public customer_name!: string;
  public customer_phone?: string | null;
  public customer_email?: string | null;
  public order_id?: number | null;
  public category!: "order_status" | "delivery_delay" | "payment_issue" | "return_refund" | "product_defect" | "general";
  public priority!: "low" | "medium" | "high" | "urgent";
  public status!: "open" | "in_progress" | "resolved" | "closed";
  public subject!: string;
  public message!: string;
  public messages?: TicketMessage[] | null;
  public resolved_at?: Date | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

CustomerSupportTicket.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    ticket_number: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    customer_id: { type: DataTypes.INTEGER, allowNull: false },
    customer_name: { type: DataTypes.STRING(120), allowNull: false },
    customer_phone: { type: DataTypes.STRING(30), allowNull: true },
    customer_email: { type: DataTypes.STRING(150), allowNull: true },
    order_id: { type: DataTypes.INTEGER, allowNull: true },
    category: {
      type: DataTypes.ENUM(
        "order_status",
        "delivery_delay",
        "payment_issue",
        "return_refund",
        "product_defect",
        "general"
      ),
      allowNull: false,
      defaultValue: "general",
    },
    priority: {
      type: DataTypes.ENUM("low", "medium", "high", "urgent"),
      allowNull: false,
      defaultValue: "medium",
    },
    status: {
      type: DataTypes.ENUM("open", "in_progress", "resolved", "closed"),
      allowNull: false,
      defaultValue: "open",
    },
    subject: { type: DataTypes.STRING(255), allowNull: false },
    message: { type: DataTypes.TEXT, allowNull: false },
    messages: { type: DataTypes.JSONB, allowNull: true, defaultValue: [] },
    resolved_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    tableName: "customer_support_tickets",
    indexes: [
      { fields: ["ticket_number"], unique: true },
      { fields: ["customer_id"] },
      { fields: ["shop_id"] },
      { fields: ["status"] },
      { fields: ["order_id"] },
    ],
  }
);
