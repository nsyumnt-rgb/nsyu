import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface GiftCardAttributes {
  id: number;
  code: string;
  card_type: "gift_card" | "store_credit";
  shop_id?: number | null;
  customer_id?: number | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  initial_balance: number;
  current_balance: number;
  status: "active" | "redeemed" | "expired" | "disabled";
  expiry_date?: Date | null;
  notes?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface GiftCardCreationAttributes
  extends Optional<
    GiftCardAttributes,
    | "id"
    | "shop_id"
    | "customer_id"
    | "customer_email"
    | "customer_phone"
    | "status"
    | "expiry_date"
    | "notes"
    | "createdAt"
    | "updatedAt"
  > {}

export class GiftCard
  extends Model<GiftCardAttributes, GiftCardCreationAttributes>
  implements GiftCardAttributes
{
  public id!: number;
  public code!: string;
  public card_type!: "gift_card" | "store_credit";
  public shop_id?: number | null;
  public customer_id?: number | null;
  public customer_email?: string | null;
  public customer_phone?: string | null;
  public initial_balance!: number;
  public current_balance!: number;
  public status!: "active" | "redeemed" | "expired" | "disabled";
  public expiry_date?: Date | null;
  public notes?: string | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

GiftCard.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    code: { type: DataTypes.STRING(50), allowNull: false, unique: true },
    card_type: {
      type: DataTypes.ENUM("gift_card", "store_credit"),
      allowNull: false,
      defaultValue: "gift_card",
    },
    shop_id: { type: DataTypes.INTEGER, allowNull: true },
    customer_id: { type: DataTypes.INTEGER, allowNull: true },
    customer_email: { type: DataTypes.STRING(150), allowNull: true },
    customer_phone: { type: DataTypes.STRING(30), allowNull: true },
    initial_balance: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    current_balance: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    status: {
      type: DataTypes.ENUM("active", "redeemed", "expired", "disabled"),
      allowNull: false,
      defaultValue: "active",
    },
    expiry_date: { type: DataTypes.DATE, allowNull: true },
    notes: { type: DataTypes.STRING(255), allowNull: true },
  },
  {
    sequelize,
    tableName: "gift_cards",
    indexes: [
      { fields: ["code"], unique: true },
      { fields: ["customer_id"] },
      { fields: ["shop_id"] },
      { fields: ["status"] },
    ],
  }
);
