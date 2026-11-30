import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface CustomerWalletAttributes {
  id: number;
  customer_id: number;
  cashback_balance: number;
  loyalty_points: number;
  referral_code: string;
  referred_by_id?: number | null;
  status: "active" | "suspended";
  created_at?: Date;
  updated_at?: Date;
}

export interface CustomerWalletCreationAttributes
  extends Optional<
    CustomerWalletAttributes,
    "id" | "cashback_balance" | "loyalty_points" | "referred_by_id" | "status" | "created_at" | "updated_at"
  > {}

export class CustomerWallet
  extends Model<CustomerWalletAttributes, CustomerWalletCreationAttributes>
  implements CustomerWalletAttributes
{
  public id!: number;
  public customer_id!: number;
  public cashback_balance!: number;
  public loyalty_points!: number;
  public referral_code!: string;
  public referred_by_id?: number | null;
  public status!: "active" | "suspended";
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

CustomerWallet.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    customer_id: { type: DataTypes.INTEGER, allowNull: false, unique: true },
    cashback_balance: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    loyalty_points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 50 },
    referral_code: { type: DataTypes.STRING(32), allowNull: false, unique: true },
    referred_by_id: { type: DataTypes.INTEGER, allowNull: true },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "CustomerWallet",
    tableName: "customer_wallets",
    indexes: [
      { unique: true, fields: ["customer_id"] },
      { unique: true, fields: ["referral_code"] },
    ],
  }
);
