import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

interface SubcategoryAttributes {
  id: number;
  owner_id: number;
  category_id: number;
  name: string;
  status: "active" | "inactive";
  reference_code?: string | null;
  alias?: string | null;
  image_url?: string | null;
  icon?: string | null;
}

interface SubcategoryCreationAttributes
  extends Optional<SubcategoryAttributes, "id" | "status" | "reference_code" | "alias" | "image_url" | "icon"> {}

export class Subcategory
  extends Model<SubcategoryAttributes, SubcategoryCreationAttributes>
  implements SubcategoryAttributes
{
  public id!: number;
  public owner_id!: number;
  public category_id!: number;
  public name!: string;
  public status!: "active" | "inactive";
  public reference_code?: string | null;
  public alias?: string | null;
  public image_url?: string | null;
  public icon?: string | null;
}

Subcategory.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    category_id: { type: DataTypes.INTEGER, allowNull: false },
    name: { type: DataTypes.STRING(100), allowNull: false },
    status: { type: DataTypes.ENUM("active", "inactive"), defaultValue: "active" },
    reference_code: { type: DataTypes.STRING(50), allowNull: true },
    alias: { type: DataTypes.STRING(20), allowNull: true },
    image_url: { type: DataTypes.TEXT, allowNull: true },
    icon: { type: DataTypes.STRING(100), allowNull: true },
  },
  {
    sequelize,
    modelName: "Subcategory",
    tableName: "subcategories",
    indexes: [
      { unique: true, fields: ["category_id", "name"] },
      { fields: ["owner_id"] },
      { fields: ["reference_code"] },
    ],
  }
);
