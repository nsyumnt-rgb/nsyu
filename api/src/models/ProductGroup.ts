import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

/**
 * Product Classification Master: Product Group (Company / Brand e.g. Apple, OPPO, Samsung, Vivo, Realme).
 * Kept separate from Storage Locations (StorageBox / StorageRack) so the same Company can exist
 * across multiple Boxes and Racks and have multiple MobileModel (Model Group) items.
 */
export interface ProductGroupAttributes {
  id: number;
  owner_id: number;
  name: string;
  code?: string | null;
  description?: string | null;
  status: "active" | "inactive";
  created_at?: Date;
  updated_at?: Date;
}

export interface ProductGroupCreationAttributes
  extends Optional<ProductGroupAttributes, "id" | "code" | "description" | "status" | "created_at" | "updated_at"> {}

export class ProductGroup
  extends Model<ProductGroupAttributes, ProductGroupCreationAttributes>
  implements ProductGroupAttributes
{
  public id!: number;
  public owner_id!: number;
  public name!: string;
  public code?: string | null;
  public description?: string | null;
  public status!: "active" | "inactive";
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

ProductGroup.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(100), allowNull: false },
    code: { type: DataTypes.STRING(40), allowNull: true },
    description: { type: DataTypes.STRING(255), allowNull: true },
    status: { type: DataTypes.ENUM("active", "inactive"), allowNull: false, defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "ProductGroup",
    tableName: "product_groups",
    underscored: true,
    indexes: [
      { unique: true, fields: ["owner_id", "name"] },
      { fields: ["owner_id", "status"] },
    ],
  }
);
