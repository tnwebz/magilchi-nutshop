-- Seed data: 11 categories and 90 products for NutShop POS
-- Idempotent: safe to run multiple times
-- All prices are in paise (1 INR = 100 paise)

DO $$
DECLARE
  v_shop_id UUID;
  v_cat_dryfruits UUID;
  v_cat_driedfruits UUID;
  v_cat_seeds UUID;
  v_cat_pulses UUID;
  v_cat_spices UUID;
  v_cat_aromatic UUID;
  v_cat_bangalore_bis UUID;
  v_cat_magilchi_special UUID;
  v_cat_roasted_dryfruits UUID;
  v_cat_podi UUID;
  v_cat_dates UUID;
BEGIN
  -- Get or create the default shop
  SELECT id INTO v_shop_id FROM shops LIMIT 1;
  IF v_shop_id IS NULL THEN
    INSERT INTO shops (name, address, phone, receipt_footer, currency, timezone)
    VALUES ('NutShop', 'Your Shop Address', '+91 00000 00000', 'Thank You! Visit Again', 'INR', 'Asia/Kolkata')
    RETURNING id INTO v_shop_id;
  END IF;

  -- ============================================================
  -- CATEGORIES (idempotent upsert)
  -- ============================================================
  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Dryfruits', 1)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_dryfruits;
  IF v_cat_dryfruits IS NULL THEN SELECT id INTO v_cat_dryfruits FROM categories WHERE shop_id = v_shop_id AND name = 'Dryfruits'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Dried Fruits', 2)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_driedfruits;
  IF v_cat_driedfruits IS NULL THEN SELECT id INTO v_cat_driedfruits FROM categories WHERE shop_id = v_shop_id AND name = 'Dried Fruits'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Seeds', 3)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_seeds;
  IF v_cat_seeds IS NULL THEN SELECT id INTO v_cat_seeds FROM categories WHERE shop_id = v_shop_id AND name = 'Seeds'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Pulses', 4)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_pulses;
  IF v_cat_pulses IS NULL THEN SELECT id INTO v_cat_pulses FROM categories WHERE shop_id = v_shop_id AND name = 'Pulses'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Spices', 5)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_spices;
  IF v_cat_spices IS NULL THEN SELECT id INTO v_cat_spices FROM categories WHERE shop_id = v_shop_id AND name = 'Spices'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Aromatic Spices', 6)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_aromatic;
  IF v_cat_aromatic IS NULL THEN SELECT id INTO v_cat_aromatic FROM categories WHERE shop_id = v_shop_id AND name = 'Aromatic Spices'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Bangalore bis', 7)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_bangalore_bis;
  IF v_cat_bangalore_bis IS NULL THEN SELECT id INTO v_cat_bangalore_bis FROM categories WHERE shop_id = v_shop_id AND name = 'Bangalore bis'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Magilchi Special', 8)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_magilchi_special;
  IF v_cat_magilchi_special IS NULL THEN SELECT id INTO v_cat_magilchi_special FROM categories WHERE shop_id = v_shop_id AND name = 'Magilchi Special'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Roasted Dryfruits', 9)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_roasted_dryfruits;
  IF v_cat_roasted_dryfruits IS NULL THEN SELECT id INTO v_cat_roasted_dryfruits FROM categories WHERE shop_id = v_shop_id AND name = 'Roasted Dryfruits'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Podi', 10)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_podi;
  IF v_cat_podi IS NULL THEN SELECT id INTO v_cat_podi FROM categories WHERE shop_id = v_shop_id AND name = 'Podi'; END IF;

  INSERT INTO categories (shop_id, name, display_order)
  VALUES (v_shop_id, 'Dates', 11)
  ON CONFLICT (shop_id, name) DO UPDATE SET display_order = EXCLUDED.display_order
  RETURNING id INTO v_cat_dates;
  IF v_cat_dates IS NULL THEN SELECT id INTO v_cat_dates FROM categories WHERE shop_id = v_shop_id AND name = 'Dates'; END IF;

  -- ============================================================
  -- CATEGORY 1: Dryfruits (9 products)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_dryfruits, 'Almonds',               110000, 1),
    (v_shop_id, v_cat_dryfruits, 'Cashews',                98000, 2),
    (v_shop_id, v_cat_dryfruits, 'Walnuts',               140000, 3),
    (v_shop_id, v_cat_dryfruits, 'S.Pistachios',          175000, 4),
    (v_shop_id, v_cat_dryfruits, 'Raisins',                55000, 5),
    (v_shop_id, v_cat_dryfruits, 'Dried fig',             110000, 6),
    (v_shop_id, v_cat_dryfruits, 'Black Grapes Seeded',    58000, 7),
    (v_shop_id, v_cat_dryfruits, 'Black Grapes Seedless',  56000, 8),
    (v_shop_id, v_cat_dryfruits, 'P.Pistachiaos',         300000, 9)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 2: Dried Fruits (13 products, 7 with NULL prices)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_driedfruits, 'Apricots',              35000,  1),
    (v_shop_id, v_cat_driedfruits, 'Dried plums',           72000,  2),
    (v_shop_id, v_cat_driedfruits, 'Dried cranberries',     80000,  3),
    (v_shop_id, v_cat_driedfruits, 'Dried blueberries',     NULL,   4),
    (v_shop_id, v_cat_driedfruits, 'Dried cherries',        NULL,   5),
    (v_shop_id, v_cat_driedfruits, 'Dried coconut',         NULL,   6),
    (v_shop_id, v_cat_driedfruits, 'Dried mango toffee',    50000,  7),
    (v_shop_id, v_cat_driedfruits, 'Dried apple',           NULL,   8),
    (v_shop_id, v_cat_driedfruits, 'Dried pineapple',       75000,  9),
    (v_shop_id, v_cat_driedfruits, 'Hazelnuts',             NULL,  10),
    (v_shop_id, v_cat_driedfruits, 'Pecans',                NULL,  11),
    (v_shop_id, v_cat_driedfruits, 'Brazil nuts',           NULL,  12),
    (v_shop_id, v_cat_driedfruits, 'Macadamia nuts',        NULL,  13)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 3: Seeds (12 products, 5 with NULL prices)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_seeds, 'Pumpkin Seeds',           70000,  1),
    (v_shop_id, v_cat_seeds, 'Sunflower Seeds',         35000,  2),
    (v_shop_id, v_cat_seeds, 'Chia Seeds',              40000,  3),
    (v_shop_id, v_cat_seeds, 'Flax Seeds',              25000,  4),
    (v_shop_id, v_cat_seeds, 'Sesame Seeds (White)',    NULL,   5),
    (v_shop_id, v_cat_seeds, 'Black Sesame Seeds',      NULL,   6),
    (v_shop_id, v_cat_seeds, 'Sabja Seeds',             40000,  7),
    (v_shop_id, v_cat_seeds, 'Watermelon Seeds',        90000,  8),
    (v_shop_id, v_cat_seeds, 'Cucumber Seeds',         100000,  9),
    (v_shop_id, v_cat_seeds, 'Muskmelon Seeds',         NULL,  10),
    (v_shop_id, v_cat_seeds, 'Halim Seeds',             50000, 11),
    (v_shop_id, v_cat_seeds, 'Cress Seeds',             NULL,  12)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 4: Pulses (11 products)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_pulses, 'Toor Dal / Thuvaram Paruppu', 14000,  1),
    (v_shop_id, v_cat_pulses, 'Moong Dal / Pasi Paruppu',    11500,  2),
    (v_shop_id, v_cat_pulses, 'Chana Dal / Kadalai Paruppu',  9000,  3),
    (v_shop_id, v_cat_pulses, 'Urad Dal / Ulundu',           14000,  4),
    (v_shop_id, v_cat_pulses, 'Moong Whole / Pacha Payaru',  35000,  5),
    (v_shop_id, v_cat_pulses, 'Tharamani',                   35000,  6),
    (v_shop_id, v_cat_pulses, 'Pacha Verkadalai',            22000,  7),
    (v_shop_id, v_cat_pulses, 'Vartha Verkadalai',           26000,  8),
    (v_shop_id, v_cat_pulses, 'Odacha Kadala',               14000,  9),
    (v_shop_id, v_cat_pulses, 'White kadala',                14000, 10),
    (v_shop_id, v_cat_pulses, 'Black Kadala',                12000, 11)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 5: Spices (10 products, 4 with NULL prices)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_spices, 'Jeeragam',                     45000,  1),
    (v_shop_id, v_cat_spices, 'Milagu',                        95000,  2),
    (v_shop_id, v_cat_spices, 'Coriander Seeds (Dhaniya)',     14000,  3),
    (v_shop_id, v_cat_spices, 'Fennel Seeds (Sombu)',          30000,  4),
    (v_shop_id, v_cat_spices, 'Mustard Seeds (Kadugu)',        15000,  5),
    (v_shop_id, v_cat_spices, 'Fenugreek Seeds (Vendhayam)',   20000,  6),
    (v_shop_id, v_cat_spices, 'Ajwain',                        NULL,   7),
    (v_shop_id, v_cat_spices, 'Carom Seeds',                   NULL,   8),
    (v_shop_id, v_cat_spices, 'Nigella Seeds / Karunjeeragam', NULL,   9),
    (v_shop_id, v_cat_spices, 'Sesame Seeds (Ellu)',           NULL,  10)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 6: Aromatic Spices (9 products, 2 with NULL prices)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_aromatic, 'Cinnamon (Pattai)',          60000,  1),
    (v_shop_id, v_cat_aromatic, 'Cloves (Kirambu)',           90000,  2),
    (v_shop_id, v_cat_aromatic, 'Cardamom (Elakkai)',        450000,  3),
    (v_shop_id, v_cat_aromatic, 'Star Anise (Annasi Poo)',   100000,  4),
    (v_shop_id, v_cat_aromatic, 'Bay Leaf (Brinji Ilai)',     75000,  5),
    (v_shop_id, v_cat_aromatic, 'Mace (Javithri)',            NULL,   6),
    (v_shop_id, v_cat_aromatic, 'Nutmeg (Jadhikai)',          NULL,   7),
    (v_shop_id, v_cat_aromatic, 'Stone Flower (Kalpasi)',    100000,  8),
    (v_shop_id, v_cat_aromatic, 'Marathi Moggu',             100000,  9)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 7: Bangalore bis (6 products)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_bangalore_bis, 'Sweet and salt', 42000, 1),
    (v_shop_id, v_cat_bangalore_bis, 'Milk bis',       50000, 2),
    (v_shop_id, v_cat_bangalore_bis, 'Rusk',           44000, 3),
    (v_shop_id, v_cat_bangalore_bis, 'Coconut bis',    76000, 4),
    (v_shop_id, v_cat_bangalore_bis, 'Fruit bis',     100000, 5),
    (v_shop_id, v_cat_bangalore_bis, 'Puff Bis',       40000, 6)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 8: Magilchi Special (9 products, 3 with NULL prices)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_magilchi_special, 'Thirukovilur Kamarcut',   10000, 1),
    (v_shop_id, v_cat_magilchi_special, 'Kovilpatti kadalamittai', NULL,  2),
    (v_shop_id, v_cat_magilchi_special, 'Madurai Appalam',         20000, 3),
    (v_shop_id, v_cat_magilchi_special, 'Thirunalveli Alwa',       60000, 4),
    (v_shop_id, v_cat_magilchi_special, 'Kesari Tea Powder',       42000, 5),
    (v_shop_id, v_cat_magilchi_special, 'Tea Powder',              NULL,  6),
    (v_shop_id, v_cat_magilchi_special, 'Coffee Powder',           NULL,  7),
    (v_shop_id, v_cat_magilchi_special, 'Honey 300ml',             18500, 8),
    (v_shop_id, v_cat_magilchi_special, 'Honey 700ml',             46000, 9)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 9: Roasted Dryfruits (3 products, 1 with NULL price)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_roasted_dryfruits, 'Roasted Almonds', 110000, 1),
    (v_shop_id, v_cat_roasted_dryfruits, 'Roasted Cashew',  110000, 2),
    (v_shop_id, v_cat_roasted_dryfruits, 'Roasted Walnuts', NULL,   3)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 10: Podi (3 products, 3 with NULL prices)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_podi, 'Karuvepillai podi', NULL, 1),
    (v_shop_id, v_cat_podi, 'Parupu Podi',       NULL, 2),
    (v_shop_id, v_cat_podi, 'Idli podi',         NULL, 3)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  -- ============================================================
  -- CATEGORY 11: Dates (5 products, 2 with NULL prices)
  -- ============================================================
  INSERT INTO products (shop_id, category_id, name, selling_price_per_kg_paise, display_order) VALUES
    (v_shop_id, v_cat_dates, 'Black Dates',          NULL,  1),
    (v_shop_id, v_cat_dates, 'Sawafi Dates',         67500, 2),
    (v_shop_id, v_cat_dates, 'Kimia Dates',          22000, 3), -- 220 per box
    (v_shop_id, v_cat_dates, 'Brown Seedless Dates', 28000, 4),
    (v_shop_id, v_cat_dates, 'Brown Seeded dates',   NULL,  5)
  ON CONFLICT (shop_id, name) DO UPDATE SET
    selling_price_per_kg_paise = EXCLUDED.selling_price_per_kg_paise,
    category_id = EXCLUDED.category_id,
    display_order = EXCLUDED.display_order;

  RAISE NOTICE 'Seed complete. Categories: 11, Products: 90 (63 with prices, 27 requiring prices)';
END;
$$;

-- Verification query (run separately to confirm)
-- SELECT COUNT(*) as total_products, COUNT(selling_price_per_kg_paise) as priced, COUNT(*) - COUNT(selling_price_per_kg_paise) as unpriced FROM products;
-- SELECT name, COUNT(*) as product_count FROM categories c JOIN products p ON p.category_id = c.id GROUP BY c.name ORDER BY c.display_order;
