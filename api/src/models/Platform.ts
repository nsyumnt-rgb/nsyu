import { DataTypes, Model, Optional } from "sequelize";
import sequelize from "../config/database";

/* ─── Platform settings: one row per key, value stored as JSON text ─── */
export interface PlatformSettingAttributes {
  key: string;
  value: string;
  updated_by?: number | null;
  created_at?: Date;
  updated_at?: Date;
}
export class PlatformSetting
  extends Model<PlatformSettingAttributes, Optional<PlatformSettingAttributes, "updated_by">>
  implements PlatformSettingAttributes
{
  public key!: string;
  public value!: string;
  public updated_by!: number | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}
PlatformSetting.init(
  {
    key: { type: DataTypes.STRING(80), primaryKey: true },
    value: { type: DataTypes.TEXT, allowNull: false },
    updated_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  { sequelize, modelName: "PlatformSetting", tableName: "platform_settings", timestamps: true, underscored: true }
);

/* ─── Subscription plans the platform offers to shops ─── */
export const BILLING_PERIODS = ["monthly", "quarterly", "yearly", "lifetime"] as const;
export type BillingPeriod = (typeof BILLING_PERIODS)[number];

export interface SubscriptionPlanAttributes {
  id: number;
  name: string;
  description: string | null;
  price: number;
  billing_period: BillingPeriod;
  features: string | null;
  is_active: boolean;
  sort_order: number;
  created_at?: Date;
  updated_at?: Date;
}
export class SubscriptionPlan
  extends Model<
    SubscriptionPlanAttributes,
    Optional<SubscriptionPlanAttributes, "id" | "description" | "features" | "is_active" | "sort_order">
  >
  implements SubscriptionPlanAttributes
{
  public id!: number;
  public name!: string;
  public description!: string | null;
  public price!: number;
  public billing_period!: BillingPeriod;
  public features!: string | null;
  public is_active!: boolean;
  public sort_order!: number;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}
SubscriptionPlan.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: true },
    price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    billing_period: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "monthly" },
    features: { type: DataTypes.TEXT, allowNull: true },
    is_active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    sort_order: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  },
  { sequelize, modelName: "SubscriptionPlan", tableName: "subscription_plans", timestamps: true, underscored: true }
);

/* ─── A shop's subscription (one current row per shop; history kept) ─── */
export const SUBSCRIPTION_STATUSES = ["active", "cancelled"] as const;
export interface ShopSubscriptionAttributes {
  id: number;
  shop_id: number;
  owner_id: number;
  plan_id: number;
  plan_name: string;
  price: number;
  billing_period: BillingPeriod;
  start_date: string;
  end_date: string | null;
  status: (typeof SUBSCRIPTION_STATUSES)[number];
  notes: string | null;
  created_by: number | null;
  created_at?: Date;
  updated_at?: Date;
}
export class ShopSubscription
  extends Model<
    ShopSubscriptionAttributes,
    Optional<ShopSubscriptionAttributes, "id" | "end_date" | "status" | "notes" | "created_by">
  >
  implements ShopSubscriptionAttributes
{
  public id!: number;
  public shop_id!: number;
  public owner_id!: number;
  public plan_id!: number;
  public plan_name!: string;
  public price!: number;
  public billing_period!: BillingPeriod;
  public start_date!: string;
  public end_date!: string | null;
  public status!: (typeof SUBSCRIPTION_STATUSES)[number];
  public notes!: string | null;
  public created_by!: number | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}
ShopSubscription.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    plan_id: { type: DataTypes.INTEGER, allowNull: false },
    plan_name: { type: DataTypes.STRING(100), allowNull: false },
    price: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    billing_period: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "monthly" },
    start_date: { type: DataTypes.DATEONLY, allowNull: false },
    end_date: { type: DataTypes.DATEONLY, allowNull: true },
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "active" },
    notes: { type: DataTypes.TEXT, allowNull: true },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    sequelize,
    modelName: "ShopSubscription",
    tableName: "shop_subscriptions",
    timestamps: true,
    underscored: true,
    indexes: [{ fields: ["shop_id"] }, { fields: ["status"] }],
  }
);

/* ─── Payments a shop made to the platform for its subscription ─── */
export interface SubscriptionPaymentAttributes {
  id: number;
  subscription_id: number | null;
  shop_id: number;
  owner_id: number;
  amount: number;
  method: string;
  reference: string | null;
  paid_on: string;
  notes: string | null;
  recorded_by: number | null;
  created_at?: Date;
  updated_at?: Date;
}
export class SubscriptionPayment
  extends Model<
    SubscriptionPaymentAttributes,
    Optional<SubscriptionPaymentAttributes, "id" | "subscription_id" | "reference" | "notes" | "recorded_by">
  >
  implements SubscriptionPaymentAttributes
{
  public id!: number;
  public subscription_id!: number | null;
  public shop_id!: number;
  public owner_id!: number;
  public amount!: number;
  public method!: string;
  public reference!: string | null;
  public paid_on!: string;
  public notes!: string | null;
  public recorded_by!: number | null;
  public readonly created_at!: Date;
  public readonly updated_at!: Date;
}
SubscriptionPayment.init(
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    subscription_id: { type: DataTypes.INTEGER, allowNull: true },
    shop_id: { type: DataTypes.INTEGER, allowNull: false },
    owner_id: { type: DataTypes.INTEGER, allowNull: false },
    amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    method: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "upi" },
    reference: { type: DataTypes.STRING(120), allowNull: true },
    paid_on: { type: DataTypes.DATEONLY, allowNull: false },
    notes: { type: DataTypes.TEXT, allowNull: true },
    recorded_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    sequelize,
    modelName: "SubscriptionPayment",
    tableName: "subscription_payments",
    timestamps: true,
    underscored: true,
    indexes: [{ fields: ["shop_id"] }],
  }
);
