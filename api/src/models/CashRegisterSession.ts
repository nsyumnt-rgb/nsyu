import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface CashRegisterSessionAttributes {
  id: number;
  shop_id: number;
  owner_id: number;
  session_date: string; // YYYY-MM-DD
  opening_cash: number;
  cash_sales: number;
  upi_sales: number;
  card_sales: number;
  khata_sales: number;
  returns_amount: number;
  expected_cash: number;
  actual_cash: number;
  difference: number;
  bills_count: number;
  status: "open" | "closed";
  notes?: string | null;
  closed_at?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface CashRegisterSessionCreationAttributes
  extends Optional<
    CashRegisterSessionAttributes,
    | "id"
    | "opening_cash"
    | "cash_sales"
    | "upi_sales"
    | "card_sales"
    | "khata_sales"
    | "returns_amount"
    | "expected_cash"
    | "actual_cash"
    | "difference"
    | "bills_count"
    | "status"
    | "notes"
    | "closed_at"
    | "createdAt"
    | "updatedAt"
  > {}

export class CashRegisterSession
  extends Model<CashRegisterSessionAttributes, CashRegisterSessionCreationAttributes>
  implements CashRegisterSessionAttributes
{
  public id!: number;
  public shop_id!: number;
  public owner_id!: number;
  public session_date!: string;
  public opening_cash!: number;
  public cash_sales!: number;
  public upi_sales!: number;
  public card_sales!: number;
  public khata_sales!: number;
  public returns_amount!: number;
  public expected_cash!: number;
  public actual_cash!: number;
  public difference!: number;
  public bills_count!: number;
  public status!: "open" | "closed";
  public notes?: string | null;
  public closed_at?: Date | null;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

CashRegisterSession.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    session_date: { type: DataTypes.STRING(10), allowNull: false },
    opening_cash: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    cash_sales: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    upi_sales: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    card_sales: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    khata_sales: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    returns_amount: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    expected_cash: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    actual_cash: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    difference: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
    bills_count: { type: DataTypes.INTEGER, defaultValue: 0 },
    status: { type: DataTypes.ENUM("open", "closed"), defaultValue: "open" },
    notes: { type: DataTypes.TEXT, allowNull: true },
    closed_at: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize,
    modelName: "CashRegisterSession",
    tableName: "cash_register_sessions",
    underscored: true,
    indexes: [
      { fields: ["shop_id", "session_date"] },
      { fields: ["owner_id"] },
    ],
  }
);
