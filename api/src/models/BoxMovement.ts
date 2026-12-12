import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export const BOX_MOVEMENT_TYPES = [
  "opening",
  "purchase",
  "sale",
  "sale_return",
  "adjustment",
  "box_transfer_in",
  "box_transfer_out",
  "allocate",
] as const;
export type BoxMovementType = (typeof BOX_MOVEMENT_TYPES)[number];

export interface BoxMovementAttributes {
  id: number;
  owner_id: number;
  shop_id: number;
  product_id: number;
  box_number: string;
  rack_number: string;
  type: BoxMovementType;
  signed_quantity: number;
  balance_after: number;
  reference_type?: string | null;
  reference_id?: number | null;
  notes?: string | null;
  actor_type: "owner" | "employee";
  actor_id: number;
  created_at?: Date;
}

export interface BoxMovementCreationAttributes
  extends Optional<
    BoxMovementAttributes,
    "id" | "rack_number" | "reference_type" | "reference_id" | "notes" | "created_at"
  > {}

export class BoxMovement
  extends Model<BoxMovementAttributes, BoxMovementCreationAttributes>
  implements BoxMovementAttributes
{
  public id!: number;
  public owner_id!: number;
  public shop_id!: number;
  public product_id!: number;
  public box_number!: string;
  public rack_number!: string;
  public type!: BoxMovementType;
  public signed_quantity!: number;
  public balance_after!: number;
  public reference_type?: string | null;
  public reference_id?: number | null;
  public notes?: string | null;
  public actor_type!: "owner" | "employee";
  public actor_id!: number;
  public readonly created_at!: Date;
}

BoxMovement.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    product_id: { type: DataTypes.INTEGER, allowNull: false },
    box_number: { type: DataTypes.STRING(60), allowNull: false },
    rack_number: { type: DataTypes.STRING(60), allowNull: false, defaultValue: "" },
    type: { type: DataTypes.STRING(30), allowNull: false },
    signed_quantity: { type: DataTypes.INTEGER, allowNull: false },
    balance_after: { type: DataTypes.INTEGER, allowNull: false },
    reference_type: { type: DataTypes.STRING(50), allowNull: true },
    reference_id: { type: DataTypes.INTEGER, allowNull: true },
    notes: { type: DataTypes.STRING(255), allowNull: true },
    actor_type: { type: DataTypes.STRING(20), allowNull: false },
    actor_id: { type: DataTypes.INTEGER, allowNull: false },
  },
  {
    sequelize,
    modelName: "BoxMovement",
    tableName: "box_movements",
    underscored: true,
    updatedAt: false,
    indexes: [
      { fields: ["owner_id", "shop_id"] },
      { fields: ["product_id", "shop_id"] },
      { fields: ["box_number"] },
    ],
  }
);
