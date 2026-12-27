/**
 * Catalog cache management — syncs categories and products to IndexedDB.
 * IMPORTANT: IndexedDB does NOT coerce boolean `false` to integer `0`.
 * Always filter `!item.is_archived` in JS instead of `.where("is_archived").equals(0)`.
 */

import { getDB, type CachedCategory, type CachedProduct } from "./db";
import type { Category, Product } from "@/lib/supabase/types";

const CATALOG_STALE_MS = 5 * 60 * 1000; // 5 minutes

export async function getCachedCategories(): Promise<CachedCategory[]> {
  if (typeof window === "undefined") return [];
  const db = getDB();
  const all = await db.categories.toArray();
  return all
    .filter((c) => !c.is_archived)
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
}

export async function getCachedProducts(categoryId?: string): Promise<CachedProduct[]> {
  if (typeof window === "undefined") return [];
  const db = getDB();
  const all = await db.products.toArray();
  const active = all.filter((p) => !p.is_archived);
  const filtered = categoryId
    ? active.filter((p) => p.category_id === categoryId)
    : active;
  return filtered.sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
}

export async function updateCatalogCache(
  categories: Category[],
  products: Product[]
): Promise<void> {
  if (typeof window === "undefined") return;
  // Never wipe existing offline cache with empty server response (e.g. when unauthenticated or flaky network)
  if (!categories.length && !products.length) return;

  const db = getDB();
  const now = Date.now();

  await db.transaction("rw", [db.categories, db.products], async () => {
    if (categories.length > 0) {
      await db.categories.clear();
      await db.categories.bulkPut(
        categories.map((c) => ({
          ...c,
          cached_at: now,
        } as CachedCategory))
      );
    }

    if (products.length > 0) {
      await db.products.clear();
      await db.products.bulkPut(
        products.map((p) => ({
          ...p,
          cached_at: now,
        } as CachedProduct))
      );
    }
  });
}

export async function isCatalogStale(): Promise<boolean> {
  if (typeof window === "undefined") return true;
  const db = getDB();
  const sample = await db.categories.limit(1).toArray();
  if (!sample.length) return true;
  return Date.now() - sample[0].cached_at > CATALOG_STALE_MS;
}
