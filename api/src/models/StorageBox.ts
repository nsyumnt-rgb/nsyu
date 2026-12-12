import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

/**
 * Separate Storage Location Master: Box
 * One Box belongs to a shop and can contain multiple StorageRacks and products across many ProductGroups (Companies).
 */
export interface StorageBoxAttributes {
  id: number;
  owner_id: number;
  shop_id: number;
  box_number: string;
  label?: string | null;
  status: "active" | "inactive";
  created_at?: Date;
  updated_at?: Date;
}

export interface StorageBoxCreationAttributes
  extends Optional<StorageBoxAttributes, "id" | "label" | "status" | "created_at" | "updated_at"> {}

export class StorageBox
  extends Model<StorageBoxAttributes, StorageBoxCreationAttributes>
  implements StorageBoxAttributes
{
  public id!: number;
  public owner_id!: number;
  public shop_id!: number;
  public box_number!: string;
  public label?: string | null;
  public status!: "active" | "inactive";
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

StorageBox.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    box_number: { type: DataTypes.STRING(60), allowNull: false },
    label: { type: DataTypes.STRING(120), allowNull: true },
    status: { type: DataTypes.ENUM("active", "inactive"), allowNull: false, defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "StorageBox",
    tableName: "storage_boxes",
    underscored: true,
    indexes: [
      { unique: true, fields: ["shop_id", "box_number"] },
      { fields: ["owner_id", "shop_id"] },
      { fields: ["status"] },
    ],
  }
);
