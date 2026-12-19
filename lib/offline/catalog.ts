/**
 * Catalog cache management — syncs categories and products to IndexedDB.
 */

import { getDB, type CachedCategory, type CachedProduct } from "./db";
import type { Category, Product } from "@/lib/supabase/types";

const CATALOG_STALE_MS = 5 * 60 * 1000; // 5 minutes

export async function getCachedCategories(): Promise<CachedCategory[]> {
  if (typeof window === "undefined") return [];
  const db = getDB();
  return db.categories.where("is_archived").equals(0).sortBy("display_order");
}

export async function getCachedProducts(categoryId?: string): Promise<CachedProduct[]> {
  if (typeof window === "undefined") return [];
  const db = getDB();
  let query = db.products.where("is_archived").equals(0);
  const all = await query.toArray();
  const active = all.filter((p) => !p.is_archived);
  if (categoryId) {
    return active.filter((p) => p.category_id === categoryId).sort((a, b) => a.display_order - b.display_order);
  }
  return active.sort((a, b) => a.display_order - b.display_order);
}

export async function updateCatalogCache(
  categories: Category[],
  products: Product[]
): Promise<void> {
  if (typeof window === "undefined") return;
  const db = getDB();
  const now = Date.now();

  await db.transaction("rw", [db.categories, db.products], async () => {
    // Clear and repopulate
    await db.categories.clear();
    await db.categories.bulkPut(
      categories.map((c) => ({
        ...c,
        cached_at: now,
      } as CachedCategory))
    );

    await db.products.clear();
    await db.products.bulkPut(
      products.map((p) => ({
        ...p,
        cached_at: now,
      } as CachedProduct))
    );
  });
}

export async function isCatalogStale(): Promise<boolean> {
  if (typeof window === "undefined") return true;
  const db = getDB();
  const sample = await db.categories.limit(1).toArray();
  if (!sample.length) return true;
  return Date.now() - sample[0].cached_at > CATALOG_STALE_MS;
}
