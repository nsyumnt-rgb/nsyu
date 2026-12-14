import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

export interface CustomerAddressAttributes {
  id: number;
  customer_id: number;
  shop_id: number;
  owner_id: number;
  label: string;
  contact_name: string;
  contact_phone: string;
  house_building: string;
  street_area: string;
  city: string;
  state: string;
  pincode: string;
  landmark?: string | null;
  is_default: boolean;
  created_at?: Date;
  updated_at?: Date;
}

export interface CustomerAddressCreationAttributes
  extends Optional<
    CustomerAddressAttributes,
    "id" | "label" | "landmark" | "is_default" | "created_at" | "updated_at"
  > {}

export class CustomerAddress
  extends Model<CustomerAddressAttributes, CustomerAddressCreationAttributes>
  implements CustomerAddressAttributes
{
  public id!: number;
  public customer_id!: number;
  public shop_id!: number;
  public owner_id!: number;
  public label!: string;
  public contact_name!: string;
  public contact_phone!: string;
  public house_building!: string;
  public street_area!: string;
  public city!: string;
  public state!: string;
  public pincode!: string;
  public landmark?: string | null;
  public is_default!: boolean;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}

CustomerAddress.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    customer_id: { type: DataTypes.INTEGER, allowNull: false },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    label: { type: DataTypes.STRING(40), allowNull: false, defaultValue: "Home" },
    contact_name: { type: DataTypes.STRING(100), allowNull: false },
    contact_phone: { type: DataTypes.STRING(20), allowNull: false },
    house_building: { type: DataTypes.STRING(150), allowNull: false },
    street_area: { type: DataTypes.STRING(200), allowNull: false },
    city: { type: DataTypes.STRING(80), allowNull: false },
    state: { type: DataTypes.STRING(80), allowNull: false },
    pincode: { type: DataTypes.STRING(20), allowNull: false },
    landmark: { type: DataTypes.STRING(150), allowNull: true },
    is_default: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  },
  {
    sequelize,
    modelName: "CustomerAddress",
    tableName: "customer_addresses",
    indexes: [
      { fields: ["customer_id", "shop_id"] },
      { fields: ["owner_id"] },
    ],
  }
);

export default CustomerAddress;
