import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface ProductImportHistoryAttributes {
  id: number;
  owner_id: number;
  shop_id: number;
  actor_type: "owner" | "employee";
  actor_id: number;
  actor_name?: string | null;
  filename: string;
  file_format: string;
  import_mode: "create_only" | "create_and_update" | "update_only";
  target_category?: string | null;
  total_rows: number;
  valid_rows: number;
  inserted_count: number;
  updated_count: number;
  failed_count: number;
  duplicate_count: number;
  status: "completed" | "partial" | "failed";
  client_request_id?: string | null;
  error_report?: any[] | null;
  summary_data?: Record<string, any> | null;
  created_at?: Date;
  updated_at?: Date;
}

export interface ProductImportHistoryCreationAttributes
  extends Optional<
    ProductImportHistoryAttributes,
    | "id"
    | "actor_name"
    | "target_category"
    | "client_request_id"
    | "error_report"
    | "summary_data"
    | "created_at"
    | "updated_at"
  > {}

export class ProductImportHistory
  extends Model<ProductImportHistoryAttributes, ProductImportHistoryCreationAttributes>
  implements ProductImportHistoryAttributes
{
  public id!: number;
  public owner_id!: number;
  public shop_id!: number;
  public actor_type!: "owner" | "employee";
  public actor_id!: number;
  public actor_name?: string | null;
  public filename!: string;
  public file_format!: string;
  public import_mode!: "create_only" | "create_and_update" | "update_only";
  public target_category?: string | null;
  public total_rows!: number;
  public valid_rows!: number;
  public inserted_count!: number;
  public updated_count!: number;
  public failed_count!: number;
  public duplicate_count!: number;
  public status!: "completed" | "partial" | "failed";
  public client_request_id?: string | null;
  public error_report?: any[] | null;
  public summary_data?: Record<string, any> | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

ProductImportHistory.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    actor_type: { type: DataTypes.STRING(20), allowNull: false },
    actor_id: { type: DataTypes.INTEGER, allowNull: false },
    actor_name: { type: DataTypes.STRING(150), allowNull: true },
    filename: { type: DataTypes.STRING(255), allowNull: false },
    file_format: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "xlsx" },
    import_mode: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "create_only" },
    target_category: { type: DataTypes.STRING(120), allowNull: true },
    total_rows: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    valid_rows: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    inserted_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    updated_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    failed_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    duplicate_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "completed" },
    client_request_id: { type: DataTypes.STRING(120), allowNull: true },
    error_report: { type: DataTypes.JSON, allowNull: true },
    summary_data: { type: DataTypes.JSON, allowNull: true },
  },
  {
    sequelize,
    modelName: "ProductImportHistory",
    tableName: "product_import_histories",
    underscored: true,
    indexes: [
      { fields: ["owner_id", "created_at"] },
      { fields: ["owner_id", "client_request_id"] },
    ],
  }
);
