/**
 * Cart management tests.
 * Tests the client-side cart operations including add, merge, update, remove, and totals.
 */

import { describe, it, expect } from "vitest";
import {
  addItemToCart,
  updateCartItemGrams,
  removeCartItem,
  getCartTotals,
} from "@/lib/offline/cart";
import type { CartItem } from "@/lib/supabase/types";

const ALMONDS_PRICE_PAISE = 110_000; // ₹1100/kg

function makeItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    local_id: "test-id-1",
    product_id: "prod-almonds",
    product_name: "Almonds",
    category_id: "cat-1",
    category_name: "Dryfruits",
    price_per_kg_paise: ALMONDS_PRICE_PAISE,
    price_version: 1,
    quantity_grams: 100,
    raw_amount_paise: 11_000,
    rounding_adj_paise: 0,
    final_amount_paise: 11_000, // ₹110 (100g × ₹1100/kg) — already on ₹10 boundary
    keep_separate: false,
    ...overrides,
  };
}

describe("addItemToCart", () => {
  it("adds a new product to empty cart", () => {
    const result = addItemToCart(
      [],
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: ALMONDS_PRICE_PAISE, price_version: 1 },
      100
    );
    expect(result).toHaveLength(1);
    expect(result[0].product_id).toBe("prod-almonds");
    expect(result[0].quantity_grams).toBe(100);
    // 100g × ₹1100/kg = ₹110 exact
    expect(result[0].final_amount_paise).toBe(11_000);
  });

  it("merges same product at same price version by default", () => {
    const cart: CartItem[] = [makeItem({ local_id: "id-1" })];
    const result = addItemToCart(
      cart,
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: ALMONDS_PRICE_PAISE, price_version: 1 },
      50
    );
    expect(result).toHaveLength(1);
    expect(result[0].quantity_grams).toBe(150);
    // 150g × ₹1100/kg = ₹165 → rounds up to ₹170
    expect(result[0].final_amount_paise).toBe(17_000);
  });

  it("keeps separate lines when keepSeparate=true", () => {
    const cart: CartItem[] = [makeItem({ local_id: "id-1" })];
    const result = addItemToCart(
      cart,
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: ALMONDS_PRICE_PAISE, price_version: 1 },
      50,
      true
    );
    expect(result).toHaveLength(2);
  });

  it("does not merge products with different price versions", () => {
    const cart: CartItem[] = [makeItem({ local_id: "id-1", price_version: 1 })];
    const result = addItemToCart(
      cart,
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: ALMONDS_PRICE_PAISE, price_version: 2 },
      50
    );
    expect(result).toHaveLength(2);
  });

  it("does not merge different products", () => {
    const cart: CartItem[] = [makeItem({ local_id: "id-1", product_id: "prod-cashews" })];
    const result = addItemToCart(
      cart,
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: ALMONDS_PRICE_PAISE, price_version: 1 },
      100
    );
    expect(result).toHaveLength(2);
  });

  it("calculates correct price for newly added item with rounding", () => {
    // 150g × ₹1100/kg = ₹165 → rounds up to ₹170
    const result = addItemToCart(
      [],
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: ALMONDS_PRICE_PAISE, price_version: 1 },
      150
    );
    expect(result[0].final_amount_paise).toBe(17_000); // ₹170
    expect(result[0].raw_amount_paise).toBe(16_500);   // ₹165
    expect(result[0].rounding_adj_paise).toBe(500);    // ₹5
  });
});

describe("updateCartItemGrams", () => {
  it("updates quantity and recalculates price", () => {
    const cart: CartItem[] = [makeItem({ local_id: "id-1", quantity_grams: 100 })];
    const result = updateCartItemGrams(cart, "id-1", 250);
    expect(result[0].quantity_grams).toBe(250);
    // 250g × ₹1100/kg = ₹275 → rounds up to ₹280
    expect(result[0].final_amount_paise).toBe(28_000);
  });

  it("does not modify other cart items", () => {
    const cart: CartItem[] = [
      makeItem({ local_id: "id-1", product_id: "prod-1" }),
      makeItem({ local_id: "id-2", product_id: "prod-2", quantity_grams: 500, raw_amount_paise: 55_000, final_amount_paise: 55_000 }),
    ];
    const result = updateCartItemGrams(cart, "id-1", 200);
    expect(result[1].quantity_grams).toBe(500);
    expect(result[1].final_amount_paise).toBe(55_000);
  });
});

describe("removeCartItem", () => {
  it("removes item from cart", () => {
    const cart: CartItem[] = [
      makeItem({ local_id: "id-1" }),
      makeItem({ local_id: "id-2", product_id: "prod-2" }),
    ];
    const result = removeCartItem(cart, "id-1");
    expect(result).toHaveLength(1);
    expect(result[0].local_id).toBe("id-2");
  });

  it("returns unchanged cart if ID not found", () => {
    const cart: CartItem[] = [makeItem({ local_id: "id-1" })];
    const result = removeCartItem(cart, "nonexistent");
    expect(result).toHaveLength(1);
  });
});

describe("getCartTotals", () => {
  it("returns zeroes for empty cart", () => {
    const totals = getCartTotals([]);
    expect(totals.itemCount).toBe(0);
    expect(totals.totalWeightGrams).toBe(0);
    expect(totals.grandTotalPaise).toBe(0);
    expect(totals.subtotalPaise).toBe(0);
    expect(totals.totalRoundingAdjPaise).toBe(0);
  });

  it("sums multiple items correctly", () => {
    // Almonds 150g = ₹170 (raw ₹165, adj ₹5)
    // Cashews 100g = ₹100 (raw ₹98, adj ₹2) — but 100g × ₹980/kg = ₹98 → ₹100
    const item1 = makeItem({
      local_id: "id-1",
      quantity_grams: 150,
      raw_amount_paise: 16_500,
      rounding_adj_paise: 500,
      final_amount_paise: 17_000,
    });
    const item2: CartItem = {
      local_id: "id-2",
      product_id: "prod-cashews",
      product_name: "Cashews",
      category_id: "cat-1",
      category_name: "Dryfruits",
      price_per_kg_paise: 98_000,
      price_version: 1,
      quantity_grams: 100,
      raw_amount_paise: 9_800,
      rounding_adj_paise: 200,
      final_amount_paise: 10_000,
      keep_separate: false,
    };
    const totals = getCartTotals([item1, item2]);
    expect(totals.itemCount).toBe(2);
    expect(totals.totalWeightGrams).toBe(250);
    expect(totals.subtotalPaise).toBe(26_300); // ₹165 + ₹98 = ₹263
    expect(totals.totalRoundingAdjPaise).toBe(700); // ₹5 + ₹2 = ₹7
    expect(totals.grandTotalPaise).toBe(27_000); // ₹170 + ₹100 = ₹270
  });

  it("grand total equals subtotal + total rounding adjustment", () => {
    const cart: CartItem[] = [
      makeItem({ raw_amount_paise: 16_500, rounding_adj_paise: 500, final_amount_paise: 17_000, quantity_grams: 150 }),
    ];
    const totals = getCartTotals(cart);
    expect(totals.grandTotalPaise).toBe(totals.subtotalPaise + totals.totalRoundingAdjPaise);
  });
});

describe("merge-then-price correctness (master prompt cases)", () => {
  it("Almonds: 100g + 50g merged = 150g = ₹170", () => {
    // Add 100g first
    let cart = addItemToCart(
      [],
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: 110_000, price_version: 1 },
      100
    );
    // Add 50g — should merge
    cart = addItemToCart(
      cart,
      { id: "prod-almonds", name: "Almonds", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: 110_000, price_version: 1 },
      50
    );
    expect(cart).toHaveLength(1);
    expect(cart[0].quantity_grams).toBe(150);
    expect(cart[0].final_amount_paise).toBe(17_000); // ₹170
  });

  it("Cashews 450g @ ₹980/kg = ₹450 (₹441 raw, rounds to ₹450)", () => {
    const cart = addItemToCart(
      [],
      { id: "prod-cashews", name: "Cashews", category_id: "cat-1", category_name: "Dryfruits", selling_price_per_kg_paise: 98_000, price_version: 1 },
      450
    );
    // 450g × ₹980/kg = ₹441 → rounds up to ₹450
    expect(cart[0].final_amount_paise).toBe(45_000);
    expect(cart[0].raw_amount_paise).toBe(44_100);
  });
});
