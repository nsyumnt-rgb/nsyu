import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export type WalletTransactionType =
  | "cashback_credit"
  | "cashback_debit"
  | "points_earned"
  | "points_redeemed"
  | "referral_bonus"
  | "welcome_bonus";

export interface CustomerWalletTransactionAttributes {
  id: number;
  wallet_id: number;
  customer_id: number;
  type: WalletTransactionType;
  amount: number;
  points: number;
  balance_after: number;
  points_after: number;
  reference_type?: string | null;
  reference_id?: number | null;
  description: string;
  created_at?: Date;
  updated_at?: Date;
}

export interface CustomerWalletTransactionCreationAttributes
  extends Optional<
    CustomerWalletTransactionAttributes,
    "id" | "amount" | "points" | "reference_type" | "reference_id" | "created_at" | "updated_at"
  > {}

export class CustomerWalletTransaction
  extends Model<CustomerWalletTransactionAttributes, CustomerWalletTransactionCreationAttributes>
  implements CustomerWalletTransactionAttributes
{
  public id!: number;
  public wallet_id!: number;
  public customer_id!: number;
  public type!: WalletTransactionType;
  public amount!: number;
  public points!: number;
  public balance_after!: number;
  public points_after!: number;
  public reference_type?: string | null;
  public reference_id?: number | null;
  public description!: string;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

CustomerWalletTransaction.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    wallet_id: { type: DataTypes.BIGINT, allowNull: false },
    customer_id: { type: DataTypes.INTEGER, allowNull: false },
    type: { type: DataTypes.STRING(32), allowNull: false },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    balance_after: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    points_after: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    reference_type: { type: DataTypes.STRING(50), allowNull: true },
    reference_id: { type: DataTypes.BIGINT, allowNull: true },
    description: { type: DataTypes.STRING(255), allowNull: false },
  },
  {
    sequelize,
    modelName: "CustomerWalletTransaction",
    tableName: "customer_wallet_transactions",
    indexes: [
      { fields: ["wallet_id"] },
      { fields: ["customer_id"] },
      { fields: ["type"] },
      { fields: ["created_at"] },
    ],
  }
);
