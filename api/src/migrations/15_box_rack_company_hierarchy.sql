-- Migration 15: Separate Storage Location Masters (Box -> Rack) & Product Classification Masters (Product Group -> Model Group)
-- Additive & idempotent. Safe on existing production data.

CREATE TABLE IF NOT EXISTS public.storage_boxes (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  shop_id INTEGER NOT NULL,
  box_number VARCHAR(60) NOT NULL,
  label VARCHAR(120),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS storage_boxes_shop_num_uidx ON public.storage_boxes (shop_id, box_number);
CREATE INDEX IF NOT EXISTS storage_boxes_owner_shop_idx ON public.storage_boxes (owner_id, shop_id);

CREATE TABLE IF NOT EXISTS public.storage_racks (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  shop_id INTEGER NOT NULL,
  box_id INTEGER NOT NULL REFERENCES public.storage_boxes(id) ON DELETE CASCADE,
  rack_number VARCHAR(60) NOT NULL,
  label VARCHAR(120),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS storage_racks_box_num_uidx ON public.storage_racks (box_id, rack_number);
CREATE INDEX IF NOT EXISTS storage_racks_owner_shop_idx ON public.storage_racks (owner_id, shop_id);

CREATE TABLE IF NOT EXISTS public.product_groups (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL,
  name VARCHAR(100) NOT NULL,
  code VARCHAR(40),
  description VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS product_groups_owner_name_uidx ON public.product_groups (owner_id, name);
CREATE INDEX IF NOT EXISTS product_groups_owner_status_idx ON public.product_groups (owner_id, status);

ALTER TABLE public.mobile_models ADD COLUMN IF NOT EXISTS product_group_id INTEGER;
CREATE INDEX IF NOT EXISTS mobile_models_group_idx ON public.mobile_models (owner_id, product_group_id);
DROP INDEX IF EXISTS public.mobile_models_owner_name_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS mobile_models_owner_brand_name_uidx ON public.mobile_models (owner_id, brand, name);

ALTER TABLE public.products ADD COLUMN IF NOT EXISTS product_group_id INTEGER;
CREATE INDEX IF NOT EXISTS products_group_idx ON public.products (product_group_id);

ALTER TABLE public.product_box_stocks ADD COLUMN IF NOT EXISTS box_id INTEGER;
ALTER TABLE public.product_box_stocks ADD COLUMN IF NOT EXISTS rack_id INTEGER;
