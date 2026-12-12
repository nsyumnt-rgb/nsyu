import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface MobileModelAttributes {
  id: number;
  owner_id: number;
  brand: string;
  name: string;
  model_code?: string | null;
  status: "active" | "inactive";
  created_at?: Date;
  updated_at?: Date;
}

export interface MobileModelCreationAttributes
  extends Optional<MobileModelAttributes, "id" | "model_code" | "status" | "created_at" | "updated_at"> {}

export class MobileModel
  extends Model<MobileModelAttributes, MobileModelCreationAttributes>
  implements MobileModelAttributes
{
  public id!: number;
  public owner_id!: number;
  public brand!: string;
  public name!: string;
  public model_code?: string | null;
  public status!: "active" | "inactive";
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

MobileModel.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    brand: { type: DataTypes.STRING(80), allowNull: false, defaultValue: "Generic" },
    name: { type: DataTypes.STRING(120), allowNull: false },
    model_code: { type: DataTypes.STRING(60), allowNull: true },
    status: { type: DataTypes.ENUM("active", "inactive"), allowNull: false, defaultValue: "active" },
  },
  {
    sequelize,
    modelName: "MobileModel",
    tableName: "mobile_models",
    underscored: true,
    indexes: [
      { unique: true, fields: ["owner_id", "name"] },
      { fields: ["owner_id", "brand"] },
      { fields: ["owner_id", "status"] },
    ],
  }
);
