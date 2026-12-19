-- Migration 003: Database functions for atomic operations

-- ============================================================
-- FUNCTION: create_order (idempotent)
-- ============================================================
CREATE OR REPLACE FUNCTION create_order(
  p_client_order_id TEXT,
  p_shop_id UUID,
  p_bill_number TEXT,
  p_device_id UUID,
  p_cashier_id UUID,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_payment_method payment_method,
  p_subtotal_paise INTEGER,
  p_total_rounding_adj_paise INTEGER,
  p_grand_total_paise INTEGER,
  p_amount_paid_paise INTEGER,
  p_sale_date_ist DATE,
  p_items JSONB,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id UUID;
  v_existing JSONB;
  v_item JSONB;
  v_payment_status payment_status;
  v_outstanding INTEGER;
  v_movement_id UUID;
  v_item_id UUID;
  v_remaining_grams INTEGER;
  v_batch_record RECORD;
  v_alloc_grams INTEGER;
BEGIN
  -- Idempotency check
  SELECT jsonb_build_object('order_id', o.id, 'bill_number', o.bill_number, 'status', 'existing')
  INTO v_existing
  FROM orders o
  WHERE o.shop_id = p_shop_id AND o.client_order_id = p_client_order_id
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  -- Calculate payment status
  v_outstanding := p_grand_total_paise - p_amount_paid_paise;
  v_payment_status := CASE
    WHEN v_outstanding <= 0 THEN 'paid'::payment_status
    WHEN p_amount_paid_paise > 0 THEN 'partial'::payment_status
    ELSE 'pending'::payment_status
  END;

  -- Create order
  INSERT INTO orders (
    shop_id, client_order_id, bill_number, device_id, cashier_id,
    customer_name_snapshot, customer_phone_snapshot,
    status, payment_status, payment_method,
    subtotal_paise, total_rounding_adj_paise, grand_total_paise,
    amount_paid_paise, amount_outstanding_paise, sync_status, sale_date_ist
  ) VALUES (
    p_shop_id, p_client_order_id, p_bill_number, p_device_id, p_cashier_id,
    p_customer_name, p_customer_phone,
    'completed', v_payment_status, p_payment_method,
    p_subtotal_paise, p_total_rounding_adj_paise, p_grand_total_paise,
    p_amount_paid_paise, GREATEST(0, v_outstanding), 'synced', p_sale_date_ist
  )
  RETURNING id INTO v_order_id;

  -- Create order items
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    INSERT INTO order_items (
      order_id, product_id, product_name_snapshot,
      category_id_snapshot, category_name_snapshot,
      quantity_grams, price_per_kg_paise_snapshot, price_version_snapshot,
      raw_amount_paise, rounding_adj_paise, final_amount_paise
    ) VALUES (
      v_order_id,
      (v_item->>'product_id')::UUID,
      v_item->>'product_name',
      (v_item->>'category_id')::UUID,
      v_item->>'category_name',
      (v_item->>'quantity_grams')::INTEGER,
      (v_item->>'price_per_kg_paise')::INTEGER,
      (v_item->>'price_version')::INTEGER,
      (v_item->>'raw_amount_paise')::INTEGER,
      (v_item->>'rounding_adj_paise')::INTEGER,
      (v_item->>'final_amount_paise')::INTEGER
    );

    -- Deduct stock
    UPDATE products
    SET current_stock_grams = GREATEST(0, current_stock_grams - (v_item->>'quantity_grams')::INTEGER)
    WHERE id = (v_item->>'product_id')::UUID AND shop_id = p_shop_id;

    -- Record inventory movement (SALE)
    INSERT INTO inventory_movements (
      shop_id, product_id, movement_type, quantity_grams, direction,
      reference_id, reference_type, created_by
    ) VALUES (
      p_shop_id,
      (v_item->>'product_id')::UUID,
      'sale',
      (v_item->>'quantity_grams')::INTEGER,
      -1,
      v_order_id,
      'order',
      p_cashier_id
    )
    RETURNING id INTO v_movement_id;

    -- Get the order_item id just inserted
    SELECT id INTO v_item_id
    FROM order_items
    WHERE order_id = v_order_id AND product_id = (v_item->>'product_id')::UUID
    ORDER BY created_at DESC LIMIT 1;

    -- FIFO batch allocation: consume oldest non-depleted batches first
    v_remaining_grams := (v_item->>'quantity_grams')::INTEGER;

    FOR v_batch_record IN
      SELECT id, remaining_quantity_grams, cost_per_kg_paise
      FROM stock_batches
      WHERE product_id = (v_item->>'product_id')::UUID
        AND shop_id = p_shop_id
        AND NOT is_depleted
        AND remaining_quantity_grams > 0
      ORDER BY purchase_date ASC, created_at ASC
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining_grams <= 0;

      v_alloc_grams := LEAST(v_remaining_grams, v_batch_record.remaining_quantity_grams);

      -- Record allocation
      INSERT INTO stock_batch_allocations (
        batch_id, order_item_id, movement_id,
        quantity_grams, cost_per_kg_paise,
        allocated_cost_paise
      ) VALUES (
        v_batch_record.id,
        v_item_id,
        v_movement_id,
        v_alloc_grams,
        v_batch_record.cost_per_kg_paise,
        ROUND(v_batch_record.cost_per_kg_paise::NUMERIC * v_alloc_grams / 1000)::INTEGER
      );

      -- Deduct from batch
      UPDATE stock_batches
      SET remaining_quantity_grams = remaining_quantity_grams - v_alloc_grams,
          is_depleted = (remaining_quantity_grams - v_alloc_grams = 0)
      WHERE id = v_batch_record.id;

      v_remaining_grams := v_remaining_grams - v_alloc_grams;
    END LOOP;
  END LOOP;

  -- Create payment record
  IF p_amount_paid_paise > 0 THEN
    INSERT INTO payments (order_id, shop_id, method, amount_paise)
    VALUES (v_order_id, p_shop_id, p_payment_method, p_amount_paid_paise);
  END IF;

  RETURN jsonb_build_object('order_id', v_order_id, 'bill_number', p_bill_number, 'status', 'created');
END;
$$;

-- ============================================================
-- FUNCTION: record_stock_purchase
-- ============================================================
CREATE OR REPLACE FUNCTION record_stock_purchase(
  p_shop_id UUID,
  p_product_id UUID,
  p_supplier_id UUID,
  p_supplier_name TEXT,
  p_invoice_number TEXT,
  p_quantity_grams INTEGER,
  p_cost_per_kg_paise INTEGER,
  p_purchase_date DATE,
  p_notes TEXT,
  p_recorded_by UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_purchase_id UUID;
  v_batch_id UUID;
  v_total_cost INTEGER;
BEGIN
  v_total_cost := ROUND(p_cost_per_kg_paise::NUMERIC * p_quantity_grams / 1000)::INTEGER;

  -- Create purchase record
  INSERT INTO stock_purchases (
    shop_id, product_id, supplier_id, supplier_name_snapshot,
    invoice_number, quantity_grams, cost_per_kg_paise, total_cost_paise,
    purchase_date, notes, recorded_by
  ) VALUES (
    p_shop_id, p_product_id, p_supplier_id, p_supplier_name,
    p_invoice_number, p_quantity_grams, p_cost_per_kg_paise, v_total_cost,
    p_purchase_date, p_notes, p_recorded_by
  )
  RETURNING id INTO v_purchase_id;

  -- Create FIFO batch
  INSERT INTO stock_batches (
    shop_id, product_id, purchase_id,
    original_quantity_grams, remaining_quantity_grams,
    cost_per_kg_paise, purchase_date
  ) VALUES (
    p_shop_id, p_product_id, v_purchase_id,
    p_quantity_grams, p_quantity_grams,
    p_cost_per_kg_paise, p_purchase_date
  )
  RETURNING id INTO v_batch_id;

  -- Increase stock
  UPDATE products
  SET current_stock_grams = current_stock_grams + p_quantity_grams
  WHERE id = p_product_id AND shop_id = p_shop_id;

  -- Record inventory movement
  INSERT INTO inventory_movements (
    shop_id, product_id, movement_type, quantity_grams, direction,
    unit_cost_paise, total_cost_paise, reference_id, reference_type, created_by
  ) VALUES (
    p_shop_id, p_product_id, 'purchase', p_quantity_grams, 1,
    p_cost_per_kg_paise, v_total_cost, v_purchase_id, 'stock_purchase', p_recorded_by
  );

  RETURN jsonb_build_object('purchase_id', v_purchase_id, 'batch_id', v_batch_id);
END;
$$;

-- ============================================================
-- FUNCTION: get_analytics_summary
-- ============================================================
CREATE OR REPLACE FUNCTION get_analytics_summary(
  p_shop_id UUID,
  p_start_at TIMESTAMPTZ,
  p_end_at TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_build_object(
    'gross_sales_paise', COALESCE(SUM(grand_total_paise), 0),
    'total_bills', COUNT(*),
    'cash_collected_paise', COALESCE(SUM(CASE WHEN payment_method = 'cash' AND payment_status = 'paid' THEN grand_total_paise ELSE 0 END), 0),
    'upi_collected_paise', COALESCE(SUM(CASE WHEN payment_method = 'upi' AND payment_status = 'paid' THEN grand_total_paise ELSE 0 END), 0),
    'credit_outstanding_paise', COALESCE(SUM(amount_outstanding_paise), 0),
    'total_items', COALESCE((SELECT SUM(oi.quantity_grams) FROM order_items oi JOIN orders o2 ON o2.id = oi.order_id WHERE o2.shop_id = p_shop_id AND o2.created_at >= p_start_at AND o2.created_at < p_end_at AND o2.status = 'completed'), 0)
  )
  INTO v_result
  FROM orders
  WHERE shop_id = p_shop_id
    AND created_at >= p_start_at
    AND created_at < p_end_at
    AND status = 'completed';

  RETURN v_result;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION create_order TO authenticated;
GRANT EXECUTE ON FUNCTION record_stock_purchase TO authenticated;
GRANT EXECUTE ON FUNCTION get_analytics_summary TO authenticated;
GRANT EXECUTE ON FUNCTION get_current_shop_id TO authenticated;
GRANT EXECUTE ON FUNCTION get_current_user_role TO authenticated;
GRANT EXECUTE ON FUNCTION has_role TO authenticated;
