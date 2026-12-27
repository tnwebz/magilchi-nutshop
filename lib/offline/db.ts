/**
 * IndexedDB schema using Dexie for offline-first POS operations.
 * Versioned migrations ensure data integrity across app updates.
 */

import Dexie, { type Table } from "dexie";
import type {
  Category, Product, CartItem, LocalOrder, LocalOrderItem,
  LocalPayment
} from "@/lib/supabase/types";

export interface LocalOrderRecord {
  local_id: string;
  server_id: string | null;
  client_order_id: string;
  bill_number: string;
  shop_id: string;
  device_id: string | null;
  cashier_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  payment_method: "cash" | "upi" | "credit" | null;
  payment_status: "pending" | "partial" | "paid";
  subtotal_paise: number;
  total_rounding_adj_paise: number;
  grand_total_paise: number;
  amount_paid_paise: number;
  amount_outstanding_paise: number;
  sync_status: "pending" | "syncing" | "synced" | "retry_required" | "conflict" | "rejected";
  sale_date_ist: string;
  created_at: string;
  items: LocalOrderItemRecord[];
  payments: LocalPaymentRecord[];
}

export interface LocalOrderItemRecord {
  local_id: string;
  product_id: string;
  product_name: string;
  category_id: string;
  category_name: string;
  quantity_grams: number;
  price_per_kg_paise: number;
  price_version: number;
  raw_amount_paise: number;
  rounding_adj_paise: number;
  final_amount_paise: number;
}

export interface LocalPaymentRecord {
  local_id: string;
  method: "cash" | "upi" | "credit";
  amount_paise: number;
  reference: string | null;
}

export interface SyncQueueItem {
  id?: number;
  local_id: string;
  operation_type: "create_order" | "settle_credit" | "update_order";
  idempotency_key: string;
  payload: string; // JSON stringified
  status: "pending" | "syncing" | "synced" | "retry_required" | "conflict" | "rejected" | "exhausted";
  retry_count: number;
  next_retry_at: number; // timestamp ms
  error_message: string | null;
  created_at: number; // timestamp ms
  updated_at: number; // timestamp ms
}

export interface PrintQueueItem {
  id?: number;
  order_local_id: string;
  print_type: "receipt" | "packing_slip";
  status: "pending" | "sending" | "sent_to_printer" | "failed" | "unknown" | "reprinted";
  printer_name: string | null;
  paper_width: "58mm" | "80mm";
  receipt_data: string; // JSON stringified receipt
  is_reprint: boolean;
  error_message: string | null;
  created_at: number;
  updated_at: number;
}

export interface CachedCategory extends Omit<Category, "created_at" | "updated_at"> {
  cached_at: number;
}

export interface CachedProduct extends Omit<Product, "created_at" | "updated_at"> {
  cached_at: number;
}

export interface CartDraft {
  id: "current";
  items: CartItem[];
  customer_name: string | null;
  customer_phone: string | null;
  updated_at: number;
}

export interface DeviceConfig {
  id: "config";
  device_id: string;
  device_name: string;
  shop_id: string;
  bill_prefix: string;
  local_counter: number;
  paper_width: "58mm" | "80mm";
  printer_name: string | null;
  cashier_id: string | null;
  cashier_name: string | null;
  last_sync_at: number | null;
}

export interface SyncMeta {
  id: "sync";
  last_catalog_sync: number | null;
  last_orders_sync: number | null;
  pending_orders_count: number;
  failed_ops_count: number;
}

class NutShopDB extends Dexie {
  categories!: Table<CachedCategory>;
  products!: Table<CachedProduct>;
  orders!: Table<LocalOrderRecord>;
  syncQueue!: Table<SyncQueueItem>;
  printQueue!: Table<PrintQueueItem>;
  cart!: Table<CartDraft>;
  deviceConfig!: Table<DeviceConfig>;
  syncMeta!: Table<SyncMeta>;

  constructor() {
    super("nutshop-pos");

    this.version(1).stores({
      categories: "id, shop_id, is_archived",
      products: "id, shop_id, category_id, is_available, is_archived",
      orders: "local_id, client_order_id, sync_status, sale_date_ist, created_at",
      syncQueue: "++id, local_id, status, next_retry_at, operation_type",
      printQueue: "++id, order_local_id, status, created_at",
      cart: "id",
      deviceConfig: "id",
      syncMeta: "id",
    });
  }
}

let _db: NutShopDB | null = null;

export function getDB(): NutShopDB {
  if (typeof window === "undefined") {
    throw new Error("IndexedDB is only available in the browser");
  }
  if (!_db) {
    _db = new NutShopDB();
  }
  return _db;
}

// Generate a client-side UUID
export function generateUUID(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// Generate a short, clean bill number: M-001, M-002, ...
export async function generateBillNumber(prefix: string = "M", _dateIST?: string): Promise<string> {
  const db = getDB();
  const config = await db.deviceConfig.get("config");
  const existingCount = !config ? await db.orders.count() : 0;
  const counter = (config?.local_counter ?? existingCount) + 1;

  if (config) {
    await db.deviceConfig.update("config", { local_counter: counter });
  } else {
    await db.deviceConfig.put({
      id: "config",
      device_id: generateUUID(),
      device_name: "Web Browser",
      shop_id: "",
      bill_prefix: prefix,
      local_counter: counter,
      paper_width: "80mm",
      printer_name: null,
      cashier_id: null,
      cashier_name: null,
      last_sync_at: null,
    });
  }

  return `${prefix}-${String(counter).padStart(3, "0")}`;
}
