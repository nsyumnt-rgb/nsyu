import dotenv from "dotenv";
import fs from "fs";
import path from "path";
dotenv.config();

import app from "./app";
import { DataTypes } from "sequelize";
import { sequelize, Product } from "./models";
import { setVisibilityColumnReady, setAdminBlockColumnReady } from "./utils/productVisibility";
import { startMessagingWorker } from "./utils/messaging/engine";

const PORT = process.env.PORT || 5000;

async function ensureSingleLedgerSchema() {
  try {
    if (sequelize.getDialect() !== "postgres") return;
    await sequelize.query(`
      ALTER TABLE public.customer_ledger ADD COLUMN IF NOT EXISTS payment_method VARCHAR(50) DEFAULT 'cash';
      ALTER TABLE public.customer_ledger ADD COLUMN IF NOT EXISTS notes TEXT;
      ALTER TABLE public.customer_ledger ADD COLUMN IF NOT EXISTS attachment_url VARCHAR(500);
      ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS last_reminded_at TIMESTAMPTZ;
      ALTER TABLE public.customer_ledger ADD COLUMN IF NOT EXISTS sale_id BIGINT REFERENCES public.sales(id) ON DELETE SET NULL;
      ALTER TABLE public.customer_ledger ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(120);
      ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS order_id BIGINT REFERENCES public.orders(id) ON DELETE SET NULL;
      ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS payment_status VARCHAR(20) NOT NULL DEFAULT 'UNPAID';
      ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS client_request_id VARCHAR(120);
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS billed_at TIMESTAMPTZ;
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivery_slot VARCHAR(60);
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS preferred_delivery_date VARCHAR(30);
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivery_otp VARCHAR(10);
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivery_proof VARCHAR(50);
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS dispatched_at TIMESTAMPTZ;
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
      ALTER TABLE public.products ADD COLUMN IF NOT EXISTS live_price NUMERIC(12, 2);
      ALTER TABLE public.products ADD COLUMN IF NOT EXISTS video_url VARCHAR(500);
      ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS alias VARCHAR(20);
      CREATE UNIQUE INDEX IF NOT EXISTS sales_unique_order_id_uidx ON public.sales (order_id) WHERE order_id IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS sales_owner_client_request_uidx ON public.sales (owner_id, client_request_id) WHERE client_request_id IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS customer_ledger_idempotency_key_uidx ON public.customer_ledger (owner_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS customer_ledger_credit_ref_code_uidx ON public.customer_ledger (owner_id, reference_code) WHERE reference_code IS NOT NULL AND entry_type = 'credit' AND status = 'active';
      ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS shop_name VARCHAR(150);
      ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS supabase_uid UUID;
      CREATE UNIQUE INDEX IF NOT EXISTS customers_owner_email_uidx ON public.customers (owner_id, LOWER(TRIM(email))) WHERE email IS NOT NULL AND TRIM(email) != '';
      CREATE UNIQUE INDEX IF NOT EXISTS customers_owner_phone_uidx ON public.customers (owner_id, TRIM(phone)) WHERE phone IS NOT NULL AND TRIM(phone) != '';
      ALTER TABLE public.customer_accounts ADD COLUMN IF NOT EXISTS email VARCHAR(150);
      ALTER TABLE public.customer_accounts ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
      ALTER TABLE public.customer_accounts ADD COLUMN IF NOT EXISTS supabase_uid UUID;
      CREATE UNIQUE INDEX IF NOT EXISTS customer_accounts_owner_email_uidx ON public.customer_accounts (owner_id, LOWER(TRIM(email))) WHERE email IS NOT NULL AND TRIM(email) != '';
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'payments') THEN
          UPDATE public.customer_ledger cl
          SET
            reference_type = CASE WHEN p.sale_id IS NOT NULL THEN 'SalePayment' ELSE 'Payment' END,
            reference_id = COALESCE(p.sale_id, cl.reference_id),
            payment_method = COALESCE(p.method::text, cl.payment_method, 'cash'),
            notes = COALESCE(p.notes, cl.notes),
            reference_code = COALESCE(cl.reference_code, p.reference_code)
          FROM public.payments p
          WHERE cl.reference_type = 'Payment' AND cl.reference_id = p.id;
          DROP TABLE IF EXISTS public.payments CASCADE;
        END IF;
      END $$;
      CREATE TABLE IF NOT EXISTS public.email_notifications (
        id BIGSERIAL PRIMARY KEY,
        owner_id INTEGER NOT NULL,
        shop_id INTEGER,
        customer_id INTEGER REFERENCES public.customers(id) ON DELETE SET NULL,
        recipient_email VARCHAR(255) NOT NULL,
        recipient_name VARCHAR(150),
        notification_type VARCHAR(50) NOT NULL,
        subject VARCHAR(255) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 1,
        max_attempts INTEGER NOT NULL DEFAULT 3,
        last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        sent_at TIMESTAMPTZ,
        error_message TEXT,
        reference_type VARCHAR(50),
        reference_id BIGINT,
        payload JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS email_notif_owner_status_idx ON public.email_notifications (owner_id, status);
      CREATE INDEX IF NOT EXISTS email_notif_customer_idx ON public.email_notifications (customer_id);
      CREATE INDEX IF NOT EXISTS email_notif_type_idx ON public.email_notifications (notification_type);

      -- Independent Order Status & Payment Status schema (OrderPaymentTransaction + Order/Sale columns)
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_amount DECIMAL(12, 2) NOT NULL DEFAULT 0;
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS due_amount DECIMAL(12, 2) NOT NULL DEFAULT 0;
      ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS refunded_amount DECIMAL(12, 2) NOT NULL DEFAULT 0;
      ALTER TABLE public.order_status_history ADD COLUMN IF NOT EXISTS changed_by_name VARCHAR(150);
      ALTER TABLE public.order_status_history ADD COLUMN IF NOT EXISTS history_type VARCHAR(30) NOT NULL DEFAULT 'order_status';
      ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS refunded_amount DECIMAL(12, 2) NOT NULL DEFAULT 0;
      ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS refund_pending BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS payment_failed BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE public.sales ALTER COLUMN payment_status TYPE VARCHAR(32);

      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_sales_payment_method') THEN
          BEGIN
            ALTER TYPE "enum_sales_payment_method" ADD VALUE IF NOT EXISTS 'wallet';
          EXCEPTION WHEN duplicate_object THEN NULL;
          END;
          BEGIN
            ALTER TYPE "enum_sales_payment_method" ADD VALUE IF NOT EXISTS 'khata';
          EXCEPTION WHEN duplicate_object THEN NULL;
          END;
        END IF;
      END $$;

      CREATE TABLE IF NOT EXISTS public.order_payment_transactions (
        id BIGSERIAL PRIMARY KEY,
        owner_id INTEGER NOT NULL,
        shop_id INTEGER NOT NULL,
        order_id BIGINT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
        sale_id BIGINT,
        customer_id INTEGER,
        transaction_type VARCHAR(20) NOT NULL DEFAULT 'payment',
        amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
        payment_method VARCHAR(50) NOT NULL DEFAULT 'cash',
        reference_number VARCHAR(100),
        status VARCHAR(20) NOT NULL DEFAULT 'completed',
        notes TEXT,
        actor_type VARCHAR(20) NOT NULL DEFAULT 'owner',
        actor_id INTEGER NOT NULL DEFAULT 0,
        actor_name VARCHAR(150),
        transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS order_pay_tx_order_idx ON public.order_payment_transactions (order_id);
      CREATE INDEX IF NOT EXISTS order_pay_tx_owner_shop_idx ON public.order_payment_transactions (owner_id, shop_id);
      CREATE INDEX IF NOT EXISTS order_pay_tx_type_idx ON public.order_payment_transactions (transaction_type);

      -- Backfill order paid_amount / due_amount cleanly from advance_amount or linked sales where untouched
      UPDATE public.orders o
      SET
        paid_amount = CASE
          WHEN COALESCE(o.advance_amount, 0) > 0 THEN o.advance_amount
          WHEN LOWER(COALESCE(o.payment_status, '')) = 'paid' THEN COALESCE(o.total_amount, 0)
          ELSE 0
        END,
        due_amount = CASE
          WHEN LOWER(COALESCE(o.status, '')) IN ('cancelled', 'returned') THEN 0
          WHEN COALESCE(o.advance_amount, 0) > 0 THEN GREATEST(0, COALESCE(o.total_amount, 0) - o.advance_amount)
          WHEN LOWER(COALESCE(o.payment_status, '')) = 'paid' THEN 0
          ELSE COALESCE(o.total_amount, 0)
        END
      WHERE o.paid_amount = 0 AND o.due_amount = 0 AND o.total_amount > 0 AND o.converted_sale_id IS NULL;

      UPDATE public.orders o
      SET
        paid_amount = COALESCE(s.paid_amount, 0),
        due_amount = GREATEST(0, COALESCE(s.total_amount, 0) - COALESCE(s.paid_amount, 0)),
        refunded_amount = COALESCE(s.refunded_amount, 0)
      FROM public.sales s
      WHERE COALESCE(o.billed_bill_id, o.converted_sale_id) = s.id
        AND (o.paid_amount = 0 AND s.paid_amount > 0 OR o.due_amount = 0 AND s.due_amount > 0);
    `);
    console.log("✅ Single ledger schema verified");
  } catch (err) {
    console.warn("⚠️ Single ledger schema check warning:", err);
  }
}

/**
 * One-time fix (01 Dec 2026): an app build sent khata Received/Give dates without a
 * timezone, so those entries were saved 5h30m late. Only entries created in that
 * build's window whose date is exactly 5h30m after their save time are moved back;
 * once moved they no longer match, so this is safe to run on every start.
 */
async function fixKhataEntryTimezone() {
  try {
    if (sequelize.getDialect() !== "postgres") return;
    const [rows]: any = await sequelize.query(`
      UPDATE public.customer_ledger
      SET entry_date = entry_date - INTERVAL '5 hours 30 minutes'
      WHERE created_at BETWEEN '2026-12-01T07:00:00Z' AND '2026-12-01T10:00:00Z'
        AND reference_type IN ('ManualGive', 'Payment')
        AND entry_date - created_at BETWEEN INTERVAL '5 hours 29 minutes' AND INTERVAL '5 hours 31 minutes'
      RETURNING id`);
    if (rows?.length) console.log(`✅ Khata entry times corrected: ${rows.length}`);
  } catch (err) {
    console.warn("⚠️ Khata entry time fix warning:", err);
  }
}

/**
 * Phase A schema (suppliers, purchases, purchase_items, supplier_ledger).
 * Additive + idempotent — mirrors migrations/04_suppliers_purchases_supplier_ledger.sql.
 */
async function runSqlMigration(file: string, okMessage: string) {
  try {
    if (sequelize.getDialect() !== "postgres") return;
    // tsc doesn't copy .sql into dist/, so look next to this file first, then in src/.
    const candidates = [path.join(__dirname, "migrations", file), path.join(__dirname, "..", "src", "migrations", file)];
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) throw new Error(`Migration file not found: ${file}`);
    await sequelize.query(fs.readFileSync(found, "utf8"));
    console.log(`✅ ${okMessage}`);
  } catch (err) {
    console.warn(`⚠️ ${okMessage} — check warning:`, err);
  }
}

async function ensurePurchaseSchema() {
  await runSqlMigration("04_suppliers_purchases_supplier_ledger.sql", "Supplier & purchase schema verified");
}

/** MultiShop: customer identity groups (additive, idempotent). */
async function ensureIdentitySchema() {
  await runSqlMigration("05_customer_identity_groups.sql", "Customer identity schema verified");
}

/** MultiShop: shop admin approval status (additive, idempotent). */
async function ensureShopApprovalSchema() {
  await runSqlMigration("06_shop_approval.sql", "Shop approval schema verified");
}

/** Staff accounts: employees table + user_roles assignments (additive, idempotent). */
async function ensureEmployeeSchema() {
  await runSqlMigration("07_employee_accounts.sql", "Employee accounts schema verified");
}

/** Shop store policies: privacy policy, terms, return policy (additive, idempotent). */
async function ensureShopPoliciesSchema() {
  await runSqlMigration("08_shop_policies.sql", "Shop policies schema verified");
}

/** Promotional announcements and supplier authentication (additive, idempotent). */
async function ensurePromotionsAndSuppliersSchema() {
  await runSqlMigration("09_promotions_and_suppliers.sql", "Promotions and supplier auth schema verified");
}

/** Complete Returns Workflow (B2C & B2B) (additive, idempotent). */
async function ensureReturnsSchema() {
  await runSqlMigration("10_returns_workflow.sql", "Returns workflow schema verified");
}

/** Stock transfers between an owner's shops (adopts the legacy table; additive, idempotent). */
async function ensureStockTransferSchema() {
  if (sequelize.getDialect() === "postgres") {
    await runSqlMigration("13_stock_transfers.sql", "Stock transfer schema verified");
    return;
  }
  try {
    const { StockTransfer } = await import("./models/StockTransfer");
    await StockTransfer.sync();
    console.log("✅ Stock transfer schema verified");
  } catch (err) {
    console.warn("⚠️ Stock transfer schema — check warning:", err);
  }
}

/** WhatsApp + Email messaging tables (additive, idempotent). */
async function ensureMessagingSchema() {
  if (sequelize.getDialect() === "postgres") {
    await runSqlMigration("12_messaging.sql", "Messaging schema verified");
    return;
  }
  try {
    const { MessagingSettings, MessageTemplate, MessageCampaign, MessageDelivery, CustomerMessagePreference } = await import("./models/Messaging");
    for (const m of [MessagingSettings, MessageTemplate, MessageCampaign, MessageDelivery, CustomerMessagePreference]) await m.sync();
    console.log("✅ Messaging schema verified");
  } catch (err) {
    console.warn("⚠️ Messaging schema — check warning:", err);
  }
}

/** Per-shop email login columns (added after 12_messaging). Works on MySQL, Postgres and SQLite. */
async function ensureShopEmailColumns() {
  try {
    const qi = sequelize.getQueryInterface();
    const cols = await qi.describeTable("messaging_settings");
    const wanted: Record<string, any> = {
      email_smtp_host: { type: DataTypes.STRING(160), allowNull: true },
      email_smtp_port: { type: DataTypes.INTEGER, allowNull: true },
      email_smtp_secure: { type: DataTypes.BOOLEAN, allowNull: true },
      email_smtp_user: { type: DataTypes.STRING(160), allowNull: true },
      email_smtp_pass_enc: { type: DataTypes.TEXT, allowNull: true },
    };
    for (const [name, spec] of Object.entries(wanted)) {
      if (!cols[name]) await qi.addColumn("messaging_settings", name, spec);
    }
  } catch (err) {
    console.warn("⚠️ messaging_settings email columns — check warning:", err);
  }
}

/**
 * products.visibility (both | marketplace | pos | hidden). Works on MySQL,
 * Postgres and SQLite. If the column can't be added, the attribute is dropped
 * from the model so product queries keep working without it.
 */
async function ensureProductVisibilitySchema() {
  try {
    const qi = sequelize.getQueryInterface();
    const cols = await qi.describeTable("products");
    if (!cols.visibility) {
      await qi.addColumn("products", "visibility", {
        type: DataTypes.STRING(12),
        allowNull: false,
        defaultValue: "both",
      });
      console.log("✅ products.visibility column added");
    }
    setVisibilityColumnReady(true);
  } catch (err) {
    setVisibilityColumnReady(false);
    Product.removeAttribute("visibility");
    console.warn("⚠️ products.visibility unavailable — product visibility rules are off:", err);
  }
}

async function ensureProductReviewsAndAlertsSchema() {
  try {
    const { ProductReview } = await import("./models/ProductReview");
    const { ProductAlert } = await import("./models/ProductAlert");
    const { Coupon } = await import("./models/Coupon");
    const { CashRegisterSession } = await import("./models/CashRegisterSession");
    const { ProductVariant } = await import("./models/ProductVariant");
    const { CustomerWallet } = await import("./models/CustomerWallet");
    const { CustomerWalletTransaction } = await import("./models/CustomerWalletTransaction");
    const { OrderReturnRequest } = await import("./models/OrderReturnRequest");
    const { ProductQuestion } = await import("./models/ProductQuestion");
    const { CustomerSupportTicket } = await import("./models/CustomerSupportTicket");
    const { GiftCard } = await import("./models/GiftCard");
    await ProductReview.sync();
    await ProductAlert.sync();
    await Coupon.sync();
    await CashRegisterSession.sync();
    await ProductVariant.sync();
    await CustomerWallet.sync();
    await CustomerWalletTransaction.sync();
    await OrderReturnRequest.sync();
    await ProductQuestion.sync();
    await CustomerSupportTicket.sync();
    await GiftCard.sync();

    // Ensure customer_cart_items has variant columns
    try {
      const qi = sequelize.getQueryInterface();
      const cartCols = await qi.describeTable("customer_cart_items");
      if (!cartCols.variant_id) {
        await qi.addColumn("customer_cart_items", "variant_id", {
          type: DataTypes.INTEGER,
          allowNull: true,
        });
      }
      if (!cartCols.variant_title) {
        await qi.addColumn("customer_cart_items", "variant_title", {
          type: DataTypes.STRING(150),
          allowNull: true,
        });
      }
    } catch (colErr) {
      // ignore table describe if not created yet
    }

    // Seed welcoming coupons if none exist
    const count = await Coupon.count();
    if (count === 0) {
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      await Coupon.bulkCreate([
        {
          code: "WELCOME10",
          description: "10% OFF on your order (Up to ₹150 discount)",
          discount_type: "percentage",
          discount_value: 10,
          min_order_value: 199,
          max_discount: 150,
          valid_from: new Date(),
          valid_until: nextYear,
          status: "active",
        },
        {
          code: "FLAT50",
          description: "Flat ₹50 OFF on orders above ₹499",
          discount_type: "flat",
          discount_value: 50,
          min_order_value: 499,
          valid_from: new Date(),
          valid_until: nextYear,
          status: "active",
        },
        {
          code: "FESTIVAL100",
          description: "Special Festival Discount ₹100 OFF on orders above ₹999",
          discount_type: "flat",
          discount_value: 100,
          min_order_value: 999,
          valid_from: new Date(),
          valid_until: nextYear,
          status: "active",
        },
      ]);
      console.log("✅ Seeded promotional coupons");
    }

    // Seed demo gift cards if none exist
    const giftCardCount = await GiftCard.count();
    if (giftCardCount === 0) {
      const nextYear = new Date();
      nextYear.setFullYear(nextYear.getFullYear() + 1);
      await GiftCard.create({
        code: "GIFT-FESTIVE-500",
        card_type: "gift_card",
        initial_balance: 500,
        current_balance: 500,
        status: "active",
        expiry_date: nextYear,
        notes: "Festive celebration gift card ₹500 off",
      });
      console.log("✅ Seeded demo gift card GIFT-FESTIVE-500");
    }

    console.log("✅ Product reviews, alerts, coupons & cash register schema verified");
  } catch (err) {
    console.warn("⚠️ Retail extensions schema check warning:", err);
  }
}

/** Super admin: platform settings, subscriptions, and product blocking (additive, idempotent). */
async function ensurePlatformAdminSchema() {
  try {
    const { PlatformSetting, SubscriptionPlan, ShopSubscription, SubscriptionPayment } = await import("./models/Platform");
    for (const m of [PlatformSetting, SubscriptionPlan, ShopSubscription, SubscriptionPayment]) await m.sync();
    const { ensureDefaultSubscriptionPlans } = await import("./controllers/adminPlatformController");
    const seededPlans = await ensureDefaultSubscriptionPlans();
    if (seededPlans > 0) console.log(`✅ Seeded ${seededPlans} default subscription plans`);
    console.log("✅ Platform admin schema verified");
  } catch (err) {
    console.warn("⚠️ Platform admin schema — check warning:", err);
  }
  try {
    const qi = sequelize.getQueryInterface();
    const cols = await qi.describeTable("products");
    if (!cols.admin_blocked) {
      await qi.addColumn("products", "admin_blocked", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
      console.log("✅ products.admin_blocked column added");
    }
    if (!cols.admin_block_reason) {
      await qi.addColumn("products", "admin_block_reason", { type: DataTypes.STRING(255), allowNull: true });
    }
    setAdminBlockColumnReady(true);
  } catch (err) {
    setAdminBlockColumnReady(false);
    Product.removeAttribute("admin_blocked");
    Product.removeAttribute("admin_block_reason");
    console.warn("⚠️ products.admin_blocked unavailable — product blocking is off:", err);
  }
}

/** Unified mobile shop inventory: category attributes, mobile models, compatibility, boxes, import history. */
async function ensureUnifiedMobileInventorySchema() {
  if (sequelize.getDialect() === "postgres") {
    await runSqlMigration("14_unified_mobile_inventory.sql", "Unified mobile inventory schema verified");
    return;
  }
  try {
    const qi = sequelize.getQueryInterface();
    const addMissing = async (table: string, specs: Record<string, any>) => {
      const cols = await qi.describeTable(table);
      for (const [col, def] of Object.entries(specs)) {
        if (!cols[col]) await qi.addColumn(table, col, def);
      }
    };
    await addMissing("products", {
      product_code: { type: DataTypes.STRING(60), allowNull: true },
      unit: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "PCS" },
      opening_stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      max_stock: { type: DataTypes.INTEGER, allowNull: true },
      category_attributes: { type: DataTypes.JSON, allowNull: true },
    });
    await addMissing("purchase_items", {
      box_number: { type: DataTypes.STRING(60), allowNull: true },
      rack_number: { type: DataTypes.STRING(60), allowNull: true },
    });
    await addMissing("sale_items", {
      box_number: { type: DataTypes.STRING(60), allowNull: true },
      rack_number: { type: DataTypes.STRING(60), allowNull: true },
      mobile_model_id: { type: DataTypes.INTEGER, allowNull: true },
      mobile_model_name: { type: DataTypes.STRING(120), allowNull: true },
    });
    await addMissing("inventory_transactions", {
      box_number: { type: DataTypes.STRING(60), allowNull: true },
      rack_number: { type: DataTypes.STRING(60), allowNull: true },
    });

    const { MobileModel, ProductMobileModel, ProductBoxStock, BoxMovement, ProductImportHistory } = await import("./models");
    for (const m of [MobileModel, ProductMobileModel, ProductBoxStock, BoxMovement, ProductImportHistory]) {
      await m.sync();
    }
    console.log("✅ Unified mobile inventory schema verified");
  } catch (err) {
    console.warn("⚠️ Unified mobile inventory schema — check warning:", err);
  }
}

/** Separate Box/Rack location masters and ProductGroup (Company) masters. */
async function ensureHierarchyMastersSchema() {
  if (sequelize.getDialect() === "postgres") {
    await runSqlMigration("15_box_rack_company_hierarchy.sql", "Box/Rack & ProductGroup hierarchy schema verified");
    return;
  }
  try {
    const { StorageBox, StorageRack, ProductGroup } = await import("./models");
    for (const m of [ProductGroup, StorageBox, StorageRack]) {
      await m.sync();
    }
    const qi = sequelize.getQueryInterface();
    const addMissing = async (table: string, specs: Record<string, any>) => {
      const cols = await qi.describeTable(table);
      for (const [col, def] of Object.entries(specs)) {
        if (!cols[col]) await qi.addColumn(table, col, def);
      }
    };
    await addMissing("mobile_models", {
      product_group_id: { type: DataTypes.INTEGER, allowNull: true },
    });
    await addMissing("products", {
      product_group_id: { type: DataTypes.INTEGER, allowNull: true },
    });
    await addMissing("product_box_stocks", {
      box_id: { type: DataTypes.INTEGER, allowNull: true },
      rack_id: { type: DataTypes.INTEGER, allowNull: true },
    });
    // Allow same model name across different companies (owner_id, brand, name)
    if (sequelize.getDialect() === "mysql") {
      try {
        const idx = (await qi.showIndex("mobile_models")) as any[];
        const oldIdx = idx.find((i) => i.name === "mobile_models_owner_id_name" || (i.unique && i.fields?.length === 2));
        if (oldIdx) {
          await qi.removeIndex("mobile_models", oldIdx.name);
        }
        const newIdx = idx.find((i) => i.name === "mobile_models_owner_id_brand_name");
        if (!newIdx) {
          await qi.addIndex("mobile_models", ["owner_id", "brand", "name"], { unique: true, name: "mobile_models_owner_id_brand_name" });
        }
      } catch {
        // index update best-effort
      }
    }
    console.log("✅ Box/Rack & ProductGroup hierarchy schema verified");
  } catch (err) {
    console.warn("⚠️ Hierarchy masters schema — check warning:", err);
  }
}

/** Dialect-safe (MySQL + Postgres) columns & OrderPaymentTransaction table for independent Order/Payment Statuses. */
async function ensureOrderPaymentSchema() {
  try {
    const { OrderPaymentTransaction } = await import("./models");
    await OrderPaymentTransaction.sync();

    if (sequelize.getDialect() === "mysql") {
      const qi = sequelize.getQueryInterface();
      const addMissing = async (table: string, specs: Record<string, any>) => {
        const cols = await qi.describeTable(table);
        for (const [col, def] of Object.entries(specs)) {
          if (!cols[col]) await qi.addColumn(table, col, def);
        }
      };

      await addMissing("orders", {
        paid_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
        due_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
        refunded_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      });
      await addMissing("order_status_history", {
        changed_by_name: { type: DataTypes.STRING(150), allowNull: true },
        history_type: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "order_status" },
      });
      await addMissing("sales", {
        refunded_amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
        refund_pending: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
        payment_failed: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      });

      await sequelize.query(`ALTER TABLE sales MODIFY COLUMN payment_status VARCHAR(32) NOT NULL DEFAULT 'UNPAID'`).catch(() => {});
      await sequelize
        .query(
          `ALTER TABLE sales MODIFY COLUMN payment_method ENUM('cash','upi','bank_transfer','card','cheque','wallet','khata','other') NOT NULL DEFAULT 'cash'`
        )
        .catch(() => {});

      await sequelize.query(`
        UPDATE orders
        SET
          paid_amount = CASE
            WHEN COALESCE(advance_amount, 0) > 0 THEN advance_amount
            WHEN LOWER(COALESCE(payment_status, '')) = 'paid' THEN COALESCE(total_amount, 0)
            ELSE 0
          END,
          due_amount = CASE
            WHEN LOWER(COALESCE(status, '')) IN ('cancelled', 'returned') THEN 0
            WHEN COALESCE(advance_amount, 0) > 0 THEN GREATEST(0, COALESCE(total_amount, 0) - advance_amount)
            WHEN LOWER(COALESCE(payment_status, '')) = 'paid' THEN 0
            ELSE COALESCE(total_amount, 0)
          END
        WHERE paid_amount = 0 AND due_amount = 0 AND total_amount > 0 AND converted_sale_id IS NULL
      `).catch(() => {});

      await sequelize.query(`
        UPDATE orders o
        INNER JOIN sales s ON COALESCE(o.billed_bill_id, o.converted_sale_id) = s.id
        SET
          o.paid_amount = COALESCE(s.paid_amount, 0),
          o.due_amount = GREATEST(0, COALESCE(s.total_amount, 0) - COALESCE(s.paid_amount, 0)),
          o.refunded_amount = COALESCE(s.refunded_amount, 0)
        WHERE (o.paid_amount = 0 AND s.paid_amount > 0) OR (o.due_amount = 0 AND s.due_amount > 0)
      `).catch(() => {});
    }

    if (sequelize.getDialect() === "postgres") {
      await sequelize.query(`
        ALTER TABLE public.subcategories ADD COLUMN IF NOT EXISTS alias VARCHAR(20);
        ALTER TABLE public.subcategories ADD COLUMN IF NOT EXISTS image_url TEXT;
        ALTER TABLE public.subcategories ADD COLUMN IF NOT EXISTS icon VARCHAR(100);
      `).catch(() => {});
    } else if (sequelize.getDialect() === "mysql") {
      const qi = sequelize.getQueryInterface();
      const subCols = await qi.describeTable("subcategories");
      if (!subCols["alias"]) await qi.addColumn("subcategories", "alias", { type: DataTypes.STRING(20), allowNull: true });
      if (!subCols["image_url"]) await qi.addColumn("subcategories", "image_url", { type: DataTypes.TEXT, allowNull: true });
      if (!subCols["icon"]) await qi.addColumn("subcategories", "icon", { type: DataTypes.STRING(100), allowNull: true });
    }

    console.log("✅ Order & Payment Status schema verified");
  } catch (err) {
    console.warn("⚠️ Order & Payment Status schema warning:", err);
  }
}

async function start() {
  try {
    await sequelize.authenticate();
    console.log("✅ Database connected");
    await ensureSingleLedgerSchema();
  await fixKhataEntryTimezone();
    await ensurePurchaseSchema();
    await ensureIdentitySchema();
    await ensureShopApprovalSchema();
    await ensureEmployeeSchema();
    await ensureShopPoliciesSchema();
    await ensurePromotionsAndSuppliersSchema();
    await ensureReturnsSchema();
    await ensureProductVisibilitySchema();
    await ensureMessagingSchema();
    await ensureShopEmailColumns();
    await ensureStockTransferSchema();
    await ensureProductReviewsAndAlertsSchema();
    await ensurePlatformAdminSchema();
    await ensureUnifiedMobileInventorySchema();
    await ensureHierarchyMastersSchema();
    await ensureOrderPaymentSchema();

    app.listen(Number(PORT), "0.0.0.0", () => {
      console.log(`🚀 NSYU Business API running on port ${PORT} (0.0.0.0)`);
      startMessagingWorker();
    });
  } catch (err) {
    console.error("❌ Unable to start server:", err);
    process.exit(1);
  }
}

process.on("unhandledRejection", (reason, promise) => {
  console.error("⚠️ Unhandled Rejection at:", promise, "reason:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("⚠️ Uncaught Exception thrown:", error);
});

start();
