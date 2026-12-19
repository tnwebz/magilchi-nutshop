/**
 * Cart management — persists current bill draft to IndexedDB.
 */

import { getDB, generateUUID } from "./db";
import { calculateLineTotal } from "@/lib/pricing/calculations";
import type { CartItem } from "@/lib/supabase/types";

export async function getCart(): Promise<CartItem[]> {
  if (typeof window === "undefined") return [];
  const db = getDB();
  const draft = await db.cart.get("current");
  return draft?.items ?? [];
}

export async function saveCart(items: CartItem[], customerName?: string | null, customerPhone?: string | null): Promise<void> {
  if (typeof window === "undefined") return;
  const db = getDB();
  await db.cart.put({
    id: "current",
    items,
    customer_name: customerName ?? null,
    customer_phone: customerPhone ?? null,
    updated_at: Date.now(),
  });
}

export async function clearCart(): Promise<void> {
  if (typeof window === "undefined") return;
  const db = getDB();
  await db.cart.delete("current");
}

export function addItemToCart(
  items: CartItem[],
  product: {
    id: string;
    name: string;
    category_id: string;
    category_name: string;
    selling_price_per_kg_paise: number;
    price_version: number;
  },
  quantityGrams: number,
  keepSeparate: boolean = false
): CartItem[] {
  // Check if we can merge
  if (!keepSeparate) {
    const existingIdx = items.findIndex(
      (item) =>
        item.product_id === product.id &&
        item.price_per_kg_paise === product.selling_price_per_kg_paise &&
        item.price_version === product.price_version &&
        !item.keep_separate
    );

    if (existingIdx !== -1) {
      const existing = items[existingIdx];
      const mergedGrams = existing.quantity_grams + quantityGrams;
      const totals = calculateLineTotal(product.selling_price_per_kg_paise, mergedGrams);
      const updated = [...items];
      updated[existingIdx] = {
        ...existing,
        quantity_grams: mergedGrams,
        raw_amount_paise: totals.rawPaise,
        rounding_adj_paise: totals.roundingAdjPaise,
        final_amount_paise: totals.roundedPaise,
      };
      return updated;
    }
  }

  const totals = calculateLineTotal(product.selling_price_per_kg_paise, quantityGrams);
  const newItem: CartItem = {
    local_id: generateUUID(),
    product_id: product.id,
    product_name: product.name,
    category_id: product.category_id,
    category_name: product.category_name,
    price_per_kg_paise: product.selling_price_per_kg_paise,
    price_version: product.price_version,
    quantity_grams: quantityGrams,
    raw_amount_paise: totals.rawPaise,
    rounding_adj_paise: totals.roundingAdjPaise,
    final_amount_paise: totals.roundedPaise,
    keep_separate: keepSeparate,
  };

  return [...items, newItem];
}

export function updateCartItemGrams(
  items: CartItem[],
  localId: string,
  newGrams: number
): CartItem[] {
  return items.map((item) => {
    if (item.local_id !== localId) return item;
    const totals = calculateLineTotal(item.price_per_kg_paise, newGrams);
    return {
      ...item,
      quantity_grams: newGrams,
      raw_amount_paise: totals.rawPaise,
      rounding_adj_paise: totals.roundingAdjPaise,
      final_amount_paise: totals.roundedPaise,
    };
  });
}

export function removeCartItem(items: CartItem[], localId: string): CartItem[] {
  return items.filter((item) => item.local_id !== localId);
}

export function getCartTotals(items: CartItem[]): {
  itemCount: number;
  totalWeightGrams: number;
  subtotalPaise: number;
  totalRoundingAdjPaise: number;
  grandTotalPaise: number;
} {
  const itemCount = items.length;
  const totalWeightGrams = items.reduce((s, i) => s + i.quantity_grams, 0);
  const subtotalPaise = items.reduce((s, i) => s + i.raw_amount_paise, 0);
  const totalRoundingAdjPaise = items.reduce((s, i) => s + i.rounding_adj_paise, 0);
  const grandTotalPaise = items.reduce((s, i) => s + i.final_amount_paise, 0);
  return { itemCount, totalWeightGrams, subtotalPaise, totalRoundingAdjPaise, grandTotalPaise };
}
