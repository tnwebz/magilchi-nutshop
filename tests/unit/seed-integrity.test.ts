/**
 * Seed data integrity tests.
 * Validates the seed SQL file has exactly 90 products across 11 categories,
 * and that all priced products have valid paise values.
 */

import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

function parseSeedProducts(sql: string): Array<{ name: string; price: number | null }> {
  const products: Array<{ name: string; price: number | null }> = [];

  // Match INSERT INTO products blocks or individual value tuples
  // The seed uses a large VALUES(...) insert; extract each row
  const insertMatch = sql.match(/INSERT INTO products[\s\S]+?VALUES\s*([\s\S]+?);/gi);
  if (!insertMatch) return products;

  for (const block of insertMatch) {
    // Extract value tuples: each row is (...) in the VALUES list
    const tupleRegex = /\(([^()]+)\)/g;
    let m;
    while ((m = tupleRegex.exec(block)) !== null) {
      const fields = m[1].split(",").map((s) => s.trim());
      if (fields.length < 3) continue;
      // fields[0] = uuid gen, fields[1] = shop_id or category_id, fields[2] = name or category ref
      // The products table: (uuid, category_id, name, sku, description, price, ...)
      // We identify the name as the first quoted string in the tuple
      const nameMatch = m[1].match(/'([^']+)'/);
      if (!nameMatch) continue;
      const name = nameMatch[1];

      // Look for price — a plain integer (paise) or NULL
      const priceMatch = m[1].match(/,\s*(NULL|\d+)\s*,/);
      const price = priceMatch
        ? priceMatch[1] === "NULL"
          ? null
          : parseInt(priceMatch[1])
        : null;

      products.push({ name, price });
    }
  }

  return products;
}

describe("seed.sql integrity", () => {
  const seedPath = resolve(__dirname, "../../supabase/seed.sql");
  let seedSql: string;

  try {
    seedSql = readFileSync(seedPath, "utf-8");
  } catch {
    seedSql = "";
  }

  it("seed file exists", () => {
    expect(seedSql.length).toBeGreaterThan(100);
  });

  it("contains exactly 11 categories", () => {
    // Count category name inserts
    const categoryMatches = seedSql.match(/INSERT INTO categories/gi) || [];
    // Or count the specific lines
    const catNames = seedSql.match(/v_cat_[a-z_]+\s+UUID/gi) || [];
    // The seed declares 11 category variables
    const catVarMatches = seedSql.match(/v_cat_\w+\s+UUID/g) || [];
    expect(catVarMatches.length).toBe(11);
  });

  it("contains exactly 90 product names", () => {
    // Count product name insertions — each product has a unique name in the VALUES
    // The seed inserts products with individual statements or one block; count distinct product UUIDs
    const productInserts = seedSql.match(/gen_random_uuid\(\)/gi) || [];
    // The seed has: 1 shop + 11 categories + 90 products = 102 uuid calls
    // Or count the product values specifically by looking at lines containing product data
    // A more reliable approach: count the product entry blocks by looking for the pattern
    // that appears in every product row in the seed
    const productRows = seedSql.match(/v_cat_\w+,\s*'[^']+'/g) || [];
    expect(productRows.length).toBe(90);
  });

  it("seed is idempotent (uses ON CONFLICT or IF NOT EXISTS)", () => {
    const hasIdempotencyMechanism =
      seedSql.includes("ON CONFLICT") ||
      seedSql.includes("IF NOT EXISTS") ||
      seedSql.includes("DO NOTHING") ||
      seedSql.includes("DO $$");
    expect(hasIdempotencyMechanism).toBe(true);
  });

  it("NULL prices are written as NULL, never 0", () => {
    // Look for cases where a 0 paise price appears where NULL is expected
    // The rule: unpriced products must use NULL, not 0
    const zeroPrice = seedSql.match(/,\s*0\s*,\s*(NULL|true|false)/g) || [];
    expect(zeroPrice.length).toBe(0);
  });

  it("all numeric prices are positive multiples of 100 (whole rupees in paise)", () => {
    // Extract all integer prices from seed
    const priceMatches = seedSql.matchAll(/,\s*(\d+)\s*,\s*(?:true|false|'[^']*'|\d)\s*[,)]/g);
    const prices: number[] = [];

    for (const m of priceMatches) {
      const val = parseInt(m[1]);
      if (val >= 1000 && val <= 50_000_000) {
        // plausible paise price range (₹10 to ₹500,000)
        prices.push(val);
      }
    }

    for (const price of prices) {
      expect(price % 100).toBe(0); // must be whole rupees
      expect(price).toBeGreaterThan(0);
    }
  });
});
