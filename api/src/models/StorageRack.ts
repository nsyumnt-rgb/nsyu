import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

/**
 * Separate Storage Location Master: Rack inside a StorageBox.
 * Box -> Multiple Racks. One Rack can hold products from multiple ProductGroups (Companies).
 */
export interface StorageRackAttributes {
  id: number;
  owner_id: number;
  shop_id: number;
  box_id: number;
  rack_number: string;
  label?: string | null;
  status: "active" | "inactive";
  created_at?: Date;
  updated_at?: Date;
}

export interface StorageRackCreationAttributes
  extends Optional<StorageRackAttributes, "id" | "label" | "status" | "created_at" | "updated_at"> {}

export class StorageRack
  extends Model<StorageRackAttributes, StorageRackCreationAttributes>
  implements StorageRackAttributes
{
  public id!: number;
  public owner_id!: number;
  public shop_id!: number;
  public box_id!: number;
  public rack_number!: string;
  public label?: string | null;
  public status!: "active" | "inactive";
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

StorageRack.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    box_id: { type: DataTypes.INTEGER, allowNull: false },
    rack_number: { type: DataTypes.STRING(60), allowNull: false },
    label: { type: DataTypes.STRING(120), allowNull: true },
    status: { type: DataTypes.ENUM("active", "inactive"), allowNull: false, defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "StorageRack",
    tableName: "storage_racks",
    underscored: true,
    indexes: [
      { unique: true, fields: ["box_id", "rack_number"] },
      { fields: ["owner_id", "shop_id"] },
      { fields: ["shop_id", "rack_number"] },
    ],
  }
);
