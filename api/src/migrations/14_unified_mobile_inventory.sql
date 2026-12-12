-- Migration 14: Unified Mobile Shop Inventory, Compatibility, Boxes & Import History
-- Additive & idempotent. Safe on existing production data.

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS product_code VARCHAR(60);
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS unit VARCHAR(20) NOT NULL DEFAULT 'PCS';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS opening_stock INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS max_stock INTEGER;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS category_attributes JSONB;

ALTER TABLE public.purchase_items ADD COLUMN IF NOT EXISTS box_number VARCHAR(60);
ALTER TABLE public.purchase_items ADD COLUMN IF NOT EXISTS rack_number VARCHAR(60);

ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS box_number VARCHAR(60);
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS rack_number VARCHAR(60);
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS mobile_model_id INTEGER;
ALTER TABLE public.sale_items ADD COLUMN IF NOT EXISTS mobile_model_name VARCHAR(120);

ALTER TABLE public.inventory_transactions ADD COLUMN IF NOT EXISTS box_number VARCHAR(60);
ALTER TABLE public.inventory_transactions ADD COLUMN IF NOT EXISTS rack_number VARCHAR(60);

CREATE TABLE IF NOT EXISTS public.mobile_models (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  brand VARCHAR(80) NOT NULL DEFAULT 'Generic',
  name VARCHAR(120) NOT NULL,
  model_code VARCHAR(60),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS mobile_models_owner_name_uidx ON public.mobile_models (owner_id, name);
CREATE INDEX IF NOT EXISTS mobile_models_owner_brand_idx ON public.mobile_models (owner_id, brand);

CREATE TABLE IF NOT EXISTS public.product_mobile_models (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  mobile_model_id INTEGER NOT NULL REFERENCES public.mobile_models(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS product_mobile_models_pair_uidx ON public.product_mobile_models (product_id, mobile_model_id);
CREATE INDEX IF NOT EXISTS product_mobile_models_owner_model_idx ON public.product_mobile_models (owner_id, mobile_model_id);

CREATE TABLE IF NOT EXISTS public.product_box_stocks (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  shop_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  box_number VARCHAR(60) NOT NULL,
  rack_number VARCHAR(60) NOT NULL DEFAULT '',
  quantity INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS product_box_stocks_uniq ON public.product_box_stocks (shop_id, product_id, box_number, rack_number);
CREATE INDEX IF NOT EXISTS product_box_stocks_owner_box_idx ON public.product_box_stocks (owner_id, box_number);

CREATE TABLE IF NOT EXISTS public.box_movements (
  id BIGSERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  shop_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  box_number VARCHAR(60) NOT NULL,
  rack_number VARCHAR(60) NOT NULL DEFAULT '',
  type VARCHAR(30) NOT NULL,
  signed_quantity INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reference_type VARCHAR(50),
  reference_id INTEGER,
  notes VARCHAR(255),
  actor_type VARCHAR(20) NOT NULL,
  actor_id INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS box_movements_owner_shop_idx ON public.box_movements (owner_id, shop_id);
CREATE INDEX IF NOT EXISTS box_movements_product_shop_idx ON public.box_movements (product_id, shop_id);

CREATE TABLE IF NOT EXISTS public.product_import_histories (
  id BIGSERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  shop_id INTEGER NOT NULL,
  actor_type VARCHAR(20) NOT NULL,
  actor_id INTEGER NOT NULL,
  actor_name VARCHAR(150),
  filename VARCHAR(255) NOT NULL,
  file_format VARCHAR(20) NOT NULL DEFAULT 'xlsx',
  import_mode VARCHAR(30) NOT NULL DEFAULT 'create_only',
  target_category VARCHAR(120),
  total_rows INTEGER NOT NULL DEFAULT 0,
  valid_rows INTEGER NOT NULL DEFAULT 0,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  duplicate_count INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'completed',
  client_request_id VARCHAR(120),
  error_report JSONB,
  summary_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS product_import_histories_owner_idx ON public.product_import_histories (owner_id, created_at);
