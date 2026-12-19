-- Migration 002: Row Level Security Policies

-- Enable RLS on all tables
ALTER TABLE shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_batch_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_register_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE synchronization_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE print_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function: get current user's shop_id
CREATE OR REPLACE FUNCTION get_current_shop_id()
RETURNS UUID AS $$
  SELECT shop_id FROM profiles WHERE id = auth.uid() AND is_active = true LIMIT 1;
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- Helper function: get current user's role
CREATE OR REPLACE FUNCTION get_current_user_role()
RETURNS user_role AS $$
  SELECT role FROM profiles WHERE id = auth.uid() AND is_active = true LIMIT 1;
$$ LANGUAGE SQL STABLE SECURITY DEFINER;

-- Helper: check if current user has at least minimum role
CREATE OR REPLACE FUNCTION has_role(min_role user_role)
RETURNS BOOLEAN AS $$
DECLARE
  r user_role;
BEGIN
  SELECT role INTO r FROM profiles WHERE id = auth.uid() AND is_active = true LIMIT 1;
  IF r IS NULL THEN RETURN false; END IF;
  RETURN CASE min_role
    WHEN 'cashier' THEN r IN ('cashier', 'inventory_staff', 'admin', 'owner')
    WHEN 'inventory_staff' THEN r IN ('inventory_staff', 'admin', 'owner')
    WHEN 'admin' THEN r IN ('admin', 'owner')
    WHEN 'owner' THEN r = 'owner'
    ELSE false
  END;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================
-- SHOPS
-- ============================================================
CREATE POLICY "shop_read_own" ON shops
  FOR SELECT USING (id = get_current_shop_id());

CREATE POLICY "shop_update_admin" ON shops
  FOR UPDATE USING (id = get_current_shop_id() AND has_role('admin'));

-- ============================================================
-- SHOP SETTINGS
-- ============================================================
CREATE POLICY "shop_settings_read" ON shop_settings
  FOR SELECT USING (shop_id = get_current_shop_id());

CREATE POLICY "shop_settings_write_admin" ON shop_settings
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('admin'));

-- ============================================================
-- PROFILES
-- ============================================================
CREATE POLICY "profiles_read_own" ON profiles
  FOR SELECT USING (id = auth.uid() OR shop_id = get_current_shop_id());

CREATE POLICY "profiles_update_own" ON profiles
  FOR UPDATE USING (id = auth.uid());

CREATE POLICY "profiles_manage_admin" ON profiles
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('admin'));

-- ============================================================
-- CATEGORIES
-- ============================================================
CREATE POLICY "categories_read" ON categories
  FOR SELECT USING (shop_id = get_current_shop_id());

CREATE POLICY "categories_write_admin" ON categories
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('admin'));

-- ============================================================
-- PRODUCTS
-- ============================================================
CREATE POLICY "products_read" ON products
  FOR SELECT USING (shop_id = get_current_shop_id());

CREATE POLICY "products_write_admin" ON products
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('admin'));

-- ============================================================
-- PRODUCT PRICE HISTORY
-- ============================================================
CREATE POLICY "price_history_read" ON product_price_history
  FOR SELECT USING (shop_id = get_current_shop_id());

CREATE POLICY "price_history_insert_admin" ON product_price_history
  FOR INSERT WITH CHECK (shop_id = get_current_shop_id() AND has_role('admin'));

-- ============================================================
-- CUSTOMERS
-- ============================================================
CREATE POLICY "customers_read" ON customers
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "customers_write" ON customers
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('cashier'));

-- ============================================================
-- ORDERS
-- ============================================================
CREATE POLICY "orders_read" ON orders
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "orders_insert" ON orders
  FOR INSERT WITH CHECK (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "orders_update_cashier" ON orders
  FOR UPDATE USING (shop_id = get_current_shop_id() AND has_role('cashier'));

-- ============================================================
-- ORDER ITEMS
-- ============================================================
CREATE POLICY "order_items_read" ON order_items
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM orders o WHERE o.id = order_items.order_id AND o.shop_id = get_current_shop_id())
    AND has_role('cashier')
  );

CREATE POLICY "order_items_insert" ON order_items
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM orders o WHERE o.id = order_items.order_id AND o.shop_id = get_current_shop_id())
    AND has_role('cashier')
  );

-- ============================================================
-- PAYMENTS
-- ============================================================
CREATE POLICY "payments_read" ON payments
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "payments_insert" ON payments
  FOR INSERT WITH CHECK (shop_id = get_current_shop_id() AND has_role('cashier'));

-- ============================================================
-- INVENTORY
-- ============================================================
CREATE POLICY "inv_movements_read" ON inventory_movements
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "inv_movements_insert" ON inventory_movements
  FOR INSERT WITH CHECK (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "stock_purchases_read" ON stock_purchases
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "stock_purchases_write" ON stock_purchases
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "stock_batches_read" ON stock_batches
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "stock_batches_write" ON stock_batches
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "stock_batch_alloc_read" ON stock_batch_allocations
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM stock_batches sb WHERE sb.id = stock_batch_allocations.batch_id AND sb.shop_id = get_current_shop_id())
  );

CREATE POLICY "inv_registers_read" ON inventory_registers
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "inv_registers_write" ON inventory_registers
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "inv_register_entries_read" ON inventory_register_entries
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM inventory_registers ir WHERE ir.id = inventory_register_entries.register_id AND ir.shop_id = get_current_shop_id())
  );

CREATE POLICY "inv_register_entries_write" ON inventory_register_entries
  FOR ALL USING (
    EXISTS (SELECT 1 FROM inventory_registers ir WHERE ir.id = inventory_register_entries.register_id AND ir.shop_id = get_current_shop_id())
    AND has_role('inventory_staff')
  );

-- ============================================================
-- SYNC & LOGS
-- ============================================================
CREATE POLICY "sync_ops_read" ON synchronization_operations
  FOR SELECT USING (shop_id = get_current_shop_id());

CREATE POLICY "sync_ops_insert" ON synchronization_operations
  FOR INSERT WITH CHECK (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "print_logs_read" ON print_logs
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "print_logs_insert" ON print_logs
  FOR INSERT WITH CHECK (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "audit_logs_read_admin" ON audit_logs
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('admin'));

CREATE POLICY "audit_logs_insert" ON audit_logs
  FOR INSERT WITH CHECK (shop_id = get_current_shop_id());

-- ============================================================
-- SUPPLIERS
-- ============================================================
CREATE POLICY "suppliers_read" ON suppliers
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('inventory_staff'));

CREATE POLICY "suppliers_write_admin" ON suppliers
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('admin'));

-- ============================================================
-- DEVICES
-- ============================================================
CREATE POLICY "devices_read" ON devices
  FOR SELECT USING (shop_id = get_current_shop_id() AND has_role('cashier'));

CREATE POLICY "devices_write_admin" ON devices
  FOR ALL USING (shop_id = get_current_shop_id() AND has_role('admin'));
