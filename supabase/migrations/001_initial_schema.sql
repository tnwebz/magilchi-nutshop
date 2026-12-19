-- Migration 001: Initial Schema for NutShop POS
-- All monetary values stored as integer paise (1 INR = 100 paise)
-- All weights stored as integer grams

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- SHOPS
-- ============================================================
CREATE TABLE shops (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL DEFAULT 'My Nuts Shop',
  address TEXT,
  phone TEXT,
  email TEXT,
  receipt_footer TEXT DEFAULT 'Thank You! Visit Again',
  currency TEXT NOT NULL DEFAULT 'INR',
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  logo_url TEXT,
  tax_registration TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE shop_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  value JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shop_id, key)
);

-- ============================================================
-- PROFILES & ROLES
-- ============================================================
CREATE TYPE user_role AS ENUM ('owner', 'admin', 'cashier', 'inventory_staff');

CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  shop_id UUID REFERENCES shops(id) ON DELETE SET NULL,
  full_name TEXT,
  role user_role NOT NULL DEFAULT 'cashier',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- DEVICES
-- ============================================================
CREATE TABLE devices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'web',
  bill_prefix TEXT NOT NULL DEFAULT 'POS',
  last_seen_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- CATEGORIES
-- ============================================================
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shop_id, name)
);

CREATE INDEX idx_categories_shop_id ON categories(shop_id);
CREATE INDEX idx_categories_display_order ON categories(shop_id, display_order);

-- ============================================================
-- PRODUCTS
-- ============================================================
CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  sku TEXT,
  barcode TEXT,
  description TEXT,
  selling_price_per_kg_paise INTEGER CHECK (selling_price_per_kg_paise > 0),
  image_url TEXT,
  min_stock_alert_grams INTEGER NOT NULL DEFAULT 500,
  is_available BOOLEAN NOT NULL DEFAULT true,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  display_order INT NOT NULL DEFAULT 0,
  price_version INTEGER NOT NULL DEFAULT 1,
  current_stock_grams INTEGER NOT NULL DEFAULT 0 CHECK (current_stock_grams >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shop_id, name)
);

CREATE INDEX idx_products_shop_id ON products(shop_id);
CREATE INDEX idx_products_category_id ON products(category_id);
CREATE INDEX idx_products_is_available ON products(shop_id, is_available, is_archived);

-- Product price history
CREATE TABLE product_price_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  old_price_paise INTEGER,
  new_price_paise INTEGER,
  price_version INTEGER NOT NULL,
  changed_by UUID REFERENCES profiles(id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_price_history_product ON product_price_history(product_id, changed_at DESC);

-- ============================================================
-- CUSTOMERS
-- ============================================================
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_customers_shop_id ON customers(shop_id);
CREATE INDEX idx_customers_phone ON customers(shop_id, phone);

-- ============================================================
-- ORDERS
-- ============================================================
CREATE TYPE order_status AS ENUM ('draft', 'completed', 'cancelled', 'refunded');
CREATE TYPE payment_method AS ENUM ('cash', 'upi', 'credit');
CREATE TYPE payment_status AS ENUM ('pending', 'partial', 'paid');
CREATE TYPE sync_status AS ENUM ('pending', 'syncing', 'synced', 'retry_required', 'conflict', 'rejected');

CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  client_order_id TEXT NOT NULL,
  bill_number TEXT NOT NULL,
  device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
  cashier_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  customer_name_snapshot TEXT,
  customer_phone_snapshot TEXT,
  status order_status NOT NULL DEFAULT 'completed',
  payment_status payment_status NOT NULL DEFAULT 'paid',
  payment_method payment_method,
  subtotal_paise INTEGER NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
  total_rounding_adj_paise INTEGER NOT NULL DEFAULT 0,
  grand_total_paise INTEGER NOT NULL DEFAULT 0 CHECK (grand_total_paise >= 0),
  amount_paid_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid_paise >= 0),
  amount_outstanding_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_outstanding_paise >= 0),
  notes TEXT,
  sync_status sync_status NOT NULL DEFAULT 'synced',
  sale_date_ist DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shop_id, client_order_id),
  UNIQUE(shop_id, bill_number)
);

CREATE INDEX idx_orders_shop_id ON orders(shop_id);
CREATE INDEX idx_orders_sale_date ON orders(shop_id, sale_date_ist DESC);
CREATE INDEX idx_orders_status ON orders(shop_id, status);
CREATE INDEX idx_orders_payment_status ON orders(shop_id, payment_status);
CREATE INDEX idx_orders_cashier ON orders(cashier_id);

CREATE TABLE order_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  category_id_snapshot UUID NOT NULL,
  category_name_snapshot TEXT NOT NULL,
  quantity_grams INTEGER NOT NULL CHECK (quantity_grams > 0),
  price_per_kg_paise_snapshot INTEGER NOT NULL CHECK (price_per_kg_paise_snapshot > 0),
  price_version_snapshot INTEGER NOT NULL,
  raw_amount_paise INTEGER NOT NULL CHECK (raw_amount_paise > 0),
  rounding_adj_paise INTEGER NOT NULL DEFAULT 0,
  final_amount_paise INTEGER NOT NULL CHECK (final_amount_paise > 0),
  allocated_cost_paise INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id);

-- ============================================================
-- PAYMENTS
-- ============================================================
CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  method payment_method NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reference TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_payments_order_id ON payments(order_id);
CREATE INDEX idx_payments_shop_method ON payments(shop_id, method, created_at DESC);

CREATE TABLE payment_refunds (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reason TEXT,
  authorized_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- SUPPLIERS
-- ============================================================
CREATE TABLE suppliers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  address TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INVENTORY
-- ============================================================
CREATE TYPE movement_type AS ENUM ('opening', 'purchase', 'sale', 'wastage', 'adjustment', 'sale_reversal', 'return');

CREATE TABLE inventory_movements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  movement_type movement_type NOT NULL,
  quantity_grams INTEGER NOT NULL CHECK (quantity_grams > 0),
  direction SMALLINT NOT NULL CHECK (direction IN (1, -1)),
  unit_cost_paise INTEGER,
  total_cost_paise INTEGER,
  reference_id UUID,
  reference_type TEXT,
  notes TEXT,
  idempotency_key TEXT,
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(idempotency_key) WHERE idempotency_key IS NOT NULL
);

CREATE INDEX idx_inv_movements_shop ON inventory_movements(shop_id, created_at DESC);
CREATE INDEX idx_inv_movements_product ON inventory_movements(product_id, created_at DESC);

CREATE TABLE stock_purchases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  supplier_name_snapshot TEXT,
  invoice_number TEXT,
  quantity_grams INTEGER NOT NULL CHECK (quantity_grams > 0),
  cost_per_kg_paise INTEGER NOT NULL CHECK (cost_per_kg_paise > 0),
  total_cost_paise INTEGER NOT NULL CHECK (total_cost_paise > 0),
  batch_number TEXT,
  expiry_date DATE,
  notes TEXT,
  purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recorded_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stock_purchases_product ON stock_purchases(product_id, purchase_date DESC);
CREATE INDEX idx_stock_purchases_shop ON stock_purchases(shop_id, purchase_date DESC);

CREATE TABLE stock_batches (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  purchase_id UUID NOT NULL REFERENCES stock_purchases(id) ON DELETE RESTRICT,
  original_quantity_grams INTEGER NOT NULL CHECK (original_quantity_grams > 0),
  remaining_quantity_grams INTEGER NOT NULL DEFAULT 0 CHECK (remaining_quantity_grams >= 0),
  cost_per_kg_paise INTEGER NOT NULL CHECK (cost_per_kg_paise > 0),
  purchase_date DATE NOT NULL,
  expiry_date DATE,
  is_depleted BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stock_batches_product ON stock_batches(product_id, purchase_date ASC) WHERE NOT is_depleted;

CREATE TABLE stock_batch_allocations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  batch_id UUID NOT NULL REFERENCES stock_batches(id) ON DELETE RESTRICT,
  order_item_id UUID REFERENCES order_items(id) ON DELETE SET NULL,
  movement_id UUID REFERENCES inventory_movements(id) ON DELETE RESTRICT,
  quantity_grams INTEGER NOT NULL CHECK (quantity_grams > 0),
  cost_per_kg_paise INTEGER NOT NULL,
  allocated_cost_paise INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- INVENTORY REGISTERS
-- ============================================================
CREATE TYPE register_status AS ENUM ('open', 'draft', 'finalized');

CREATE TABLE inventory_registers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  register_date DATE NOT NULL,
  status register_status NOT NULL DEFAULT 'open',
  finalized_by UUID REFERENCES profiles(id),
  finalized_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(shop_id, register_date)
);

CREATE TABLE inventory_register_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  register_id UUID NOT NULL REFERENCES inventory_registers(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  opening_stock_grams INTEGER NOT NULL DEFAULT 0,
  purchased_grams INTEGER NOT NULL DEFAULT 0,
  sold_grams INTEGER NOT NULL DEFAULT 0,
  wastage_grams INTEGER NOT NULL DEFAULT 0,
  adjustment_grams INTEGER NOT NULL DEFAULT 0,
  expected_closing_grams INTEGER GENERATED ALWAYS AS (
    opening_stock_grams + purchased_grams - sold_grams - wastage_grams + adjustment_grams
  ) STORED,
  actual_closing_grams INTEGER,
  variance_grams INTEGER GENERATED ALWAYS AS (
    CASE WHEN actual_closing_grams IS NOT NULL
      THEN actual_closing_grams - (opening_stock_grams + purchased_grams - sold_grams - wastage_grams + adjustment_grams)
      ELSE NULL END
  ) STORED,
  notes TEXT,
  counted_by UUID REFERENCES profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(register_id, product_id)
);

-- ============================================================
-- SYNC & AUDIT
-- ============================================================
CREATE TABLE synchronization_operations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  device_id UUID REFERENCES devices(id) ON DELETE SET NULL,
  client_order_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  operation_type TEXT NOT NULL DEFAULT 'create_order',
  status sync_status NOT NULL DEFAULT 'pending',
  payload JSONB NOT NULL DEFAULT '{}',
  error_message TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_attempted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sync_ops_pending ON synchronization_operations(shop_id, status) WHERE status IN ('pending', 'retry_required');

CREATE TABLE print_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  print_type TEXT NOT NULL DEFAULT 'receipt',
  status TEXT NOT NULL DEFAULT 'pending',
  printer_name TEXT,
  paper_width TEXT DEFAULT '80mm',
  error_message TEXT,
  is_reprint BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_data JSONB,
  new_data JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at DESC);

-- ============================================================
-- TRIGGERS: Updated At
-- ============================================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_shops_updated BEFORE UPDATE ON shops FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_categories_updated BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_products_updated BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_orders_updated BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_stock_batches_updated BEFORE UPDATE ON stock_batches FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_stock_purchases_updated BEFORE UPDATE ON stock_purchases FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_inv_registers_updated BEFORE UPDATE ON inventory_registers FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_inv_register_entries_updated BEFORE UPDATE ON inventory_register_entries FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_sync_ops_updated BEFORE UPDATE ON synchronization_operations FOR EACH ROW EXECUTE FUNCTION update_updated_at();
