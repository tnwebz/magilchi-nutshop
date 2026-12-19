/**
 * Supabase Database type definitions.
 * Generated from schema — keep in sync with migrations.
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type NoRelationships = { Relationships: [] };

export interface Database {
  public: {
    Tables: {
      shops: {
        Row: Shop;
        Insert: Omit<Shop, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<Shop, "id" | "created_at">>;
      } & NoRelationships;
      categories: {
        Row: Category;
        Insert: Omit<Category, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<Category, "id" | "created_at">>;
      } & NoRelationships;
      products: {
        Row: Product;
        Insert: Omit<Product, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<Product, "id" | "created_at">>;
      } & NoRelationships;
      orders: {
        Row: Order;
        Insert: Omit<Order, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<Order, "id" | "created_at">>;
      } & NoRelationships;
      order_items: {
        Row: OrderItem;
        Insert: Omit<OrderItem, "id" | "created_at">;
        Update: Partial<Omit<OrderItem, "id" | "created_at">>;
      } & NoRelationships;
      payments: {
        Row: Payment;
        Insert: Omit<Payment, "id" | "created_at">;
        Update: Partial<Omit<Payment, "id" | "created_at">>;
      } & NoRelationships;
      inventory_movements: {
        Row: InventoryMovement;
        Insert: Omit<InventoryMovement, "id" | "created_at">;
        Update: Partial<Omit<InventoryMovement, "id" | "created_at">>;
      } & NoRelationships;
      stock_purchases: {
        Row: StockPurchase;
        Insert: Omit<StockPurchase, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<StockPurchase, "id" | "created_at">>;
      } & NoRelationships;
      stock_batches: {
        Row: StockBatch;
        Insert: Omit<StockBatch, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<StockBatch, "id" | "created_at">>;
      } & NoRelationships;
      profiles: {
        Row: Profile;
        Insert: Omit<Profile, "created_at" | "updated_at">;
        Update: Partial<Omit<Profile, "id" | "created_at">>;
      } & NoRelationships;
      customers: {
        Row: Customer;
        Insert: Omit<Customer, "id" | "created_at" | "updated_at">;
        Update: Partial<Omit<Customer, "id" | "created_at">>;
      } & NoRelationships;
      product_price_history: {
        Row: {
          id: string;
          product_id: string;
          shop_id: string;
          old_price_paise: number | null;
          new_price_paise: number | null;
          price_version: number;
          changed_by: string | null;
          created_at: string;
        };
        Insert: {
          product_id: string;
          shop_id: string;
          old_price_paise?: number | null;
          new_price_paise?: number | null;
          price_version?: number;
          changed_by?: string | null;
        };
        Update: Partial<{
          old_price_paise: number | null;
          new_price_paise: number | null;
        }>;
      } & NoRelationships;
    };
    Views: Record<string, never>;
    Functions: {
      create_order: {
        Args: Record<string, unknown>;
        Returns: { order_id: string; bill_number: string; status: string };
      };
      record_stock_purchase: {
        Args: Record<string, unknown>;
        Returns: { purchase_id: string; batch_id: string };
      };
      get_analytics_summary: {
        Args: Record<string, unknown>;
        Returns: Record<string, unknown>;
      };
    };
    Enums: {
      order_status: "draft" | "completed" | "cancelled" | "refunded";
      payment_method: "cash" | "upi" | "credit";
      payment_status: "pending" | "partial" | "paid";
      sync_status: "pending" | "syncing" | "synced" | "retry_required" | "conflict" | "rejected";
      movement_type: "opening" | "purchase" | "sale" | "wastage" | "adjustment" | "sale_reversal" | "return";
      user_role: "owner" | "admin" | "cashier" | "inventory_staff";
    };
  };
}

export interface Shop {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  receipt_footer: string | null;
  currency: string;
  timezone: string;
  logo_url: string | null;
  tax_registration: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  shop_id: string;
  name: string;
  display_order: number;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  id: string;
  shop_id: string;
  category_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  description: string | null;
  selling_price_per_kg_paise: number | null;
  image_url: string | null;
  min_stock_alert_grams: number;
  is_available: boolean;
  is_archived: boolean;
  display_order: number;
  price_version: number;
  current_stock_grams: number;
  created_at: string;
  updated_at: string;
}

export interface ProductWithCategory extends Product {
  categories: Pick<Category, "id" | "name">;
}

export interface Order {
  id: string;
  shop_id: string;
  client_order_id: string;
  bill_number: string;
  device_id: string | null;
  cashier_id: string | null;
  customer_id: string | null;
  customer_name_snapshot: string | null;
  customer_phone_snapshot: string | null;
  status: "draft" | "completed" | "cancelled" | "refunded";
  payment_status: "pending" | "partial" | "paid";
  payment_method: "cash" | "upi" | "credit" | null;
  subtotal_paise: number;
  total_rounding_adj_paise: number;
  grand_total_paise: number;
  amount_paid_paise: number;
  amount_outstanding_paise: number;
  notes: string | null;
  sync_status: "pending" | "syncing" | "synced" | "retry_required" | "conflict" | "rejected";
  sale_date_ist: string;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string;
  product_name_snapshot: string;
  category_id_snapshot: string;
  category_name_snapshot: string;
  quantity_grams: number;
  price_per_kg_paise_snapshot: number;
  price_version_snapshot: number;
  raw_amount_paise: number;
  rounding_adj_paise: number;
  final_amount_paise: number;
  allocated_cost_paise: number | null;
  created_at: string;
}

export interface Payment {
  id: string;
  order_id: string;
  shop_id: string;
  method: "cash" | "upi" | "credit";
  amount_paise: number;
  reference: string | null;
  notes: string | null;
  created_at: string;
}

export interface InventoryMovement {
  id: string;
  shop_id: string;
  product_id: string;
  movement_type: "opening" | "purchase" | "sale" | "wastage" | "adjustment" | "sale_reversal" | "return";
  quantity_grams: number;
  direction: 1 | -1;
  unit_cost_paise: number | null;
  total_cost_paise: number | null;
  reference_id: string | null;
  reference_type: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface StockPurchase {
  id: string;
  shop_id: string;
  product_id: string;
  supplier_id: string | null;
  supplier_name_snapshot: string | null;
  invoice_number: string | null;
  quantity_grams: number;
  cost_per_kg_paise: number;
  total_cost_paise: number;
  batch_number: string | null;
  expiry_date: string | null;
  notes: string | null;
  purchase_date: string;
  recorded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface StockBatch {
  id: string;
  shop_id: string;
  product_id: string;
  purchase_id: string;
  original_quantity_grams: number;
  remaining_quantity_grams: number;
  cost_per_kg_paise: number;
  purchase_date: string;
  expiry_date: string | null;
  is_depleted: boolean;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  shop_id: string | null;
  full_name: string | null;
  role: "owner" | "admin" | "cashier" | "inventory_staff";
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  shop_id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

// Local (IndexedDB) types — may differ from server types
export interface LocalOrder extends Omit<Order, "id"> {
  local_id: string;
  server_id: string | null;
  items: LocalOrderItem[];
  payments_local: LocalPayment[];
}

export interface LocalOrderItem extends Omit<OrderItem, "id" | "order_id"> {
  local_id: string;
}

export interface LocalPayment extends Omit<Payment, "id" | "order_id"> {
  local_id: string;
}

export interface CartItem {
  local_id: string;
  product_id: string;
  product_name: string;
  category_id: string;
  category_name: string;
  price_per_kg_paise: number;
  price_version: number;
  quantity_grams: number;
  raw_amount_paise: number;
  rounding_adj_paise: number;
  final_amount_paise: number;
  keep_separate?: boolean;
}
