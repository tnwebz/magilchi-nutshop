/**
 * Pricing calculation tests.
 * All monetary values in paise (1 INR = 100 paise).
 * Rounding rule: upward ₹10 (1000 paise).
 * Formula: rawPaise = floor(pricePerKgPaise * grams / 1000)  [BigInt, exact]
 *          roundedPaise = ceil(pricePerKgPaise * grams / 1_000_000) * 1000
 */

import { describe, it, expect } from "vitest";
import {
  calculateLineTotal,
  inrToPaise,
  paiseToInr,
  formatPaise,
  formatWeight,
  parseWeightToGrams,
  mergeLineItems,
  QUICK_WEIGHTS_GRAMS,
} from "@/lib/pricing/calculations";

describe("calculateLineTotal", () => {
  // Basic round numbers
  it("500g @ ₹1000/kg = ₹500 (exact, no rounding)", () => {
    // rawPaise = 100000 * 500 / 1000 = 50000 (₹500), already on ₹10 boundary
    const r = calculateLineTotal(100_000, 500);
    expect(r.rawPaise).toBe(50_000);
    expect(r.roundedPaise).toBe(50_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("100g @ ₹1000/kg = ₹100 (exact)", () => {
    const r = calculateLineTotal(100_000, 100);
    expect(r.rawPaise).toBe(10_000);
    expect(r.roundedPaise).toBe(10_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("250g @ ₹400/kg = ₹100 (exact)", () => {
    // rawPaise = 40000 * 250 / 1000 = 10000
    const r = calculateLineTotal(40_000, 250);
    expect(r.rawPaise).toBe(10_000);
    expect(r.roundedPaise).toBe(10_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  // Cases requiring upward rounding
  it("150g @ ₹1000/kg = ₹150 → rounds up to ₹160", () => {
    // rawPaise = 100000 * 150 / 1000 = 15000 (₹150), on boundary — no rounding needed
    const r = calculateLineTotal(100_000, 150);
    expect(r.rawPaise).toBe(15_000);
    expect(r.roundedPaise).toBe(15_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("150g @ ₹1300/kg = ₹195 → rounds up to ₹200", () => {
    // rawPaise = 130000 * 150 / 1000 = 19500 (₹195), next ₹10 = ₹200
    const r = calculateLineTotal(130_000, 150);
    expect(r.rawPaise).toBe(19_500);
    expect(r.roundedPaise).toBe(20_000);
    expect(r.roundingAdjPaise).toBe(500);
  });

  it("100g @ ₹850/kg = ₹85 → rounds up to ₹90", () => {
    // rawPaise = 85000 * 100 / 1000 = 8500 (₹85), next ₹10 = ₹90
    const r = calculateLineTotal(85_000, 100);
    expect(r.rawPaise).toBe(8_500);
    expect(r.roundedPaise).toBe(9_000);
    expect(r.roundingAdjPaise).toBe(500);
  });

  it("250g @ ₹1250/kg = ₹312.50 → rounds up to ₹320", () => {
    // rawPaise = 125000 * 250 / 1000 = 31250 (₹312.50), next ₹10 = ₹320
    const r = calculateLineTotal(125_000, 250);
    expect(r.rawPaise).toBe(31_250);
    expect(r.roundedPaise).toBe(32_000);
    expect(r.roundingAdjPaise).toBe(750);
  });

  it("50g @ ₹600/kg = ₹30 (exact)", () => {
    // rawPaise = 60000 * 50 / 1000 = 3000 (₹30)
    const r = calculateLineTotal(60_000, 50);
    expect(r.rawPaise).toBe(3_000);
    expect(r.roundedPaise).toBe(3_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("50g @ ₹650/kg = ₹32.50 → rounds up to ₹40", () => {
    // rawPaise = 65000 * 50 / 1000 = 3250 (₹32.50), next ₹10 = ₹40
    const r = calculateLineTotal(65_000, 50);
    expect(r.rawPaise).toBe(3_250);
    expect(r.roundedPaise).toBe(4_000);
    expect(r.roundingAdjPaise).toBe(750);
  });

  it("1000g @ ₹1200/kg = ₹1200 (exact)", () => {
    const r = calculateLineTotal(120_000, 1000);
    expect(r.rawPaise).toBe(120_000);
    expect(r.roundedPaise).toBe(120_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("333g @ ₹900/kg = ₹299.70 → rounds up to ₹300", () => {
    // rawPaise = round(90000 * 333 / 1000) = round(29970) = 29970 (₹299.70), next ₹10 = ₹300
    const r = calculateLineTotal(90_000, 333);
    expect(r.rawPaise).toBe(29_970);
    expect(r.roundedPaise).toBe(30_000);
    expect(r.roundingAdjPaise).toBe(30);
  });

  it("333g @ ₹1000/kg = ₹333 → rounds up to ₹340", () => {
    // rawPaise = round(100000 * 333 / 1000) = 33300 (₹333), next ₹10 = ₹340
    const r = calculateLineTotal(100_000, 333);
    expect(r.rawPaise).toBe(33_300);
    expect(r.roundedPaise).toBe(34_000);
    expect(r.roundingAdjPaise).toBe(700);
  });

  it("5000g @ ₹800/kg = ₹4000 (large quantity, exact)", () => {
    const r = calculateLineTotal(80_000, 5000);
    expect(r.rawPaise).toBe(400_000);
    expect(r.roundedPaise).toBe(400_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("100g @ ₹1595/kg = ₹159.50 → rounds up to ₹160", () => {
    // rawPaise = round(159500 * 100 / 1000) = 15950 (₹159.50), next ₹10 = ₹160
    const r = calculateLineTotal(159_500, 100);
    expect(r.rawPaise).toBe(15_950);
    expect(r.roundedPaise).toBe(16_000);
    expect(r.roundingAdjPaise).toBe(50);
  });

  it("200g @ ₹1850/kg = ₹370 (exact)", () => {
    const r = calculateLineTotal(185_000, 200);
    expect(r.rawPaise).toBe(37_000);
    expect(r.roundedPaise).toBe(37_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("roundedPaise is always a multiple of 1000", () => {
    const cases = [
      [70_000, 100],
      [80_000, 150],
      [90_000, 333],
      [120_000, 1000],
      [65_000, 50],
    ] as [number, number][];

    for (const [price, qty] of cases) {
      const r = calculateLineTotal(price, qty);
      expect(r.roundedPaise % 1000).toBe(0);
    }
  });

  it("roundedPaise is always >= rawPaise (no downward rounding)", () => {
    const cases = [
      [70_000, 100],
      [80_000, 150],
      [90_000, 333],
      [65_000, 50],
      [100_000, 500],
    ] as [number, number][];

    for (const [price, qty] of cases) {
      const r = calculateLineTotal(price, qty);
      expect(r.roundedPaise).toBeGreaterThanOrEqual(r.rawPaise);
    }
  });

  // Error cases
  it("throws for zero quantity", () => {
    expect(() => calculateLineTotal(100_000, 0)).toThrow("Quantity must be positive");
  });

  it("throws for negative quantity", () => {
    expect(() => calculateLineTotal(100_000, -100)).toThrow("Quantity must be positive");
  });

  it("throws for zero price", () => {
    expect(() => calculateLineTotal(0, 500)).toThrow("Price must be positive");
  });

  it("throws for negative price", () => {
    expect(() => calculateLineTotal(-1000, 500)).toThrow("Price must be positive");
  });
});

describe("inrToPaise / paiseToInr", () => {
  it("1 INR = 100 paise", () => {
    expect(inrToPaise(1)).toBe(100);
  });

  it("₹1200 = 120000 paise", () => {
    expect(inrToPaise(1200)).toBe(120_000);
  });

  it("100 paise = ₹1", () => {
    expect(paiseToInr(100)).toBe(1);
  });

  it("round-trips", () => {
    expect(paiseToInr(inrToPaise(850))).toBe(850);
  });
});

describe("formatPaise", () => {
  it("formats whole rupees without decimals", () => {
    expect(formatPaise(50_000)).toBe("₹500");
  });

  it("formats small amounts", () => {
    expect(formatPaise(1_000)).toBe("₹10");
  });

  it("formats large amounts", () => {
    expect(formatPaise(1_000_000)).toBe("₹10,000");
  });
});

describe("formatWeight", () => {
  it("shows grams for < 1000g", () => {
    expect(formatWeight(500)).toBe("500g");
  });

  it("shows whole kg", () => {
    expect(formatWeight(1000)).toBe("1kg");
  });

  it("shows fractional kg", () => {
    expect(formatWeight(1500)).toBe("1.5kg");
  });

  it("shows 250g correctly", () => {
    expect(formatWeight(250)).toBe("250g");
  });
});

describe("parseWeightToGrams", () => {
  it("parses grams suffix", () => {
    expect(parseWeightToGrams("500g")).toBe(500);
  });

  it("parses kg suffix", () => {
    expect(parseWeightToGrams("1.5kg")).toBe(1500);
  });

  it("parses plain integer as grams", () => {
    expect(parseWeightToGrams("250")).toBe(250);
  });

  it("returns null for invalid", () => {
    expect(parseWeightToGrams("abc")).toBeNull();
    expect(parseWeightToGrams("")).toBeNull();
    expect(parseWeightToGrams("-100")).toBeNull();
  });

  it("handles spaces around suffix", () => {
    expect(parseWeightToGrams("100 g")).toBe(100);
  });
});

describe("mergeLineItems", () => {
  it("merges quantities and recalculates totals", () => {
    const r = mergeLineItems(100_000, 100, 200);
    expect(r.mergedGrams).toBe(300);
    expect(r.roundedPaise).toBe(30_000); // 300g @ ₹1000/kg = ₹300 exact
  });

  it("merged total may differ from sum of individual totals (rounding)", () => {
    // 100g @ ₹1300/kg raw=13000 →₹130 exact
    // 150g @ ₹1300/kg raw=19500 →₹200 (rounded up)
    // merged 250g @ ₹1300/kg raw=32500 →₹330 (rounded up)
    const a = calculateLineTotal(130_000, 100); // 13000 raw, 13000 rounded (exact)
    const b = calculateLineTotal(130_000, 150); // 19500 raw, 20000 rounded
    const merged = mergeLineItems(130_000, 100, 150);

    // Sum of individual rounded: 13000 + 20000 = 33000
    // Merged rounded: ceil(32500/1000)*1000 = 33000
    expect(merged.mergedGrams).toBe(250);
    expect(merged.roundedPaise).toBe(33_000);
    expect(a.roundedPaise + b.roundedPaise).toBe(33_000); // happen to be equal here
  });
});

// ============================================================
// Master prompt mandatory pricing test cases
// ============================================================
describe("Master prompt pricing requirements", () => {
  it("Almonds 150g @ ₹1100/kg = ₹170", () => {
    // rawPaise = round(110000 * 150 / 1000) = 16500; ceil(16500/1000)*1000 = 17000
    const r = calculateLineTotal(110_000, 150);
    expect(r.roundedPaise).toBe(17_000);
    expect(r.roundingAdjPaise).toBe(500);
  });

  it("Cashews 100g @ ₹980/kg = ₹100", () => {
    // rawPaise = round(98000 * 100 / 1000) = 9800; ceil(9800/1000)*1000 = 10000
    const r = calculateLineTotal(98_000, 100);
    expect(r.roundedPaise).toBe(10_000);
    expect(r.roundingAdjPaise).toBe(200);
  });

  it("Cashews 450g @ ₹980/kg = ₹450 (rounds up from ₹441)", () => {
    // rawPaise = round(98000 * 450 / 1000) = 44100; ceil(44100/1000)*1000 = 45000
    const r = calculateLineTotal(98_000, 450);
    expect(r.rawPaise).toBe(44_100);
    expect(r.roundedPaise).toBe(45_000);
  });

  it("Walnuts 250g @ ₹1400/kg = ₹350 (exact)", () => {
    // rawPaise = round(140000 * 250 / 1000) = 35000; already on boundary
    const r = calculateLineTotal(140_000, 250);
    expect(r.rawPaise).toBe(35_000);
    expect(r.roundedPaise).toBe(35_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("Raisins 150g @ ₹550/kg = ₹90 (rounds up from ₹82.50)", () => {
    // rawPaise = round(55000 * 150 / 1000) = 8250; ceil(8250/1000)*1000 = 9000
    const r = calculateLineTotal(55_000, 150);
    expect(r.rawPaise).toBe(8_250);
    expect(r.roundedPaise).toBe(9_000);
  });

  it("Chia Seeds 600g @ ₹400/kg = ₹240 (exact)", () => {
    // rawPaise = round(40000 * 600 / 1000) = 24000; already on boundary
    const r = calculateLineTotal(40_000, 600);
    expect(r.rawPaise).toBe(24_000);
    expect(r.roundedPaise).toBe(24_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("₹343 rounds up to ₹350", () => {
    // Simulate: rawPaise = 34300; ceil(34300/1000)*1000 = 35000
    // Use price/qty that yields 34300 raw: e.g. 343g @ ₹1000/kg
    const r = calculateLineTotal(100_000, 343);
    expect(r.rawPaise).toBe(34_300);
    expect(r.roundedPaise).toBe(35_000);
  });

  it("₹340 stays ₹340 (already on ₹10 boundary)", () => {
    // 340g @ ₹1000/kg = rawPaise 34000; already multiple of 1000
    const r = calculateLineTotal(100_000, 340);
    expect(r.rawPaise).toBe(34_000);
    expect(r.roundedPaise).toBe(34_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("₹82.50 rounds up to ₹90", () => {
    // rawPaise = 8250; ceil(8250/1000)*1000 = 9000
    const r = calculateLineTotal(55_000, 150); // same as Raisins case
    expect(r.rawPaise).toBe(8_250);
    expect(r.roundedPaise).toBe(9_000);
  });
});

describe("QUICK_WEIGHTS_GRAMS", () => {
  it("contains exactly 14 preset weights", () => {
    expect(QUICK_WEIGHTS_GRAMS).toHaveLength(14);
  });

  it("starts at 50g and ends at 5000g", () => {
    expect(QUICK_WEIGHTS_GRAMS[0]).toBe(50);
    expect(QUICK_WEIGHTS_GRAMS[QUICK_WEIGHTS_GRAMS.length - 1]).toBe(5000);
  });

  it("is sorted ascending", () => {
    for (let i = 1; i < QUICK_WEIGHTS_GRAMS.length; i++) {
      expect(QUICK_WEIGHTS_GRAMS[i]).toBeGreaterThan(QUICK_WEIGHTS_GRAMS[i - 1]);
    }
  });

  it("includes common retail weights: 100, 250, 500, 1000", () => {
    expect(QUICK_WEIGHTS_GRAMS).toContain(100);
    expect(QUICK_WEIGHTS_GRAMS).toContain(250);
    expect(QUICK_WEIGHTS_GRAMS).toContain(500);
    expect(QUICK_WEIGHTS_GRAMS).toContain(1000);
  });
});

describe("BigInt boundary cases — exact arithmetic correctness", () => {
  it("fractionally above ₹10 boundary: 7g × 142858 paise/kg (old code returned ₹10, correct is ₹20)", () => {
    // numerator = 7 * 142858 = 1,000,006
    // floor(1000006/1000) = 1000; ceil(1000006/1000000) = 2 → 2000
    const r = calculateLineTotal(142_858, 7);
    expect(r.rawPaise).toBe(1000);
    expect(r.roundedPaise).toBe(2000); // ₹20 — was incorrectly ₹10 with old code
    expect(r.roundingAdjPaise).toBe(1000);
  });

  it("exactly on ₹10 boundary: 10g × 100000 paise/kg = ₹10 exactly, no upward rounding", () => {
    // numerator = 1,000,000 exactly → ceil(1,000,000/1,000,000) = 1 → 1000
    const r = calculateLineTotal(100_000, 10);
    expect(r.rawPaise).toBe(1000);
    expect(r.roundedPaise).toBe(1000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("minimum charge: 1g × 1 paise/kg → rounds to ₹10", () => {
    // numerator = 1; floor(1/1000) = 0; ceil(1/1_000_000) = 1 → 1000
    const r = calculateLineTotal(1, 1);
    expect(r.rawPaise).toBe(0);
    expect(r.roundedPaise).toBe(1000); // ₹10 minimum
    expect(r.roundingAdjPaise).toBe(1000);
  });

  it("large exact boundary: 1000g × 100000 paise/kg = ₹1000 exactly", () => {
    // numerator = 100,000,000; floor/1000 = 100000; ceil/1,000,000 = 100 → 100000
    const r = calculateLineTotal(100_000, 1000);
    expect(r.rawPaise).toBe(100_000);
    expect(r.roundedPaise).toBe(100_000);
    expect(r.roundingAdjPaise).toBe(0);
  });

  it("just below ₹10 boundary: 999g × 1001 paise/kg", () => {
    // numerator = 999 * 1001 = 999,999
    // floor(999999/1000) = 999; ceil(999999/1000000) = 1 → 1000
    const r = calculateLineTotal(1_001, 999);
    expect(r.rawPaise).toBe(999);
    expect(r.roundedPaise).toBe(1000);
    expect(r.roundingAdjPaise).toBe(1);
  });

  it("rawPaise is floor not round: 1g × 1500 paise/kg", () => {
    // numerator = 1500; floor(1500/1000) = 1 (not round(1.5)=2)
    // ceil(1500/1,000,000) = 1 → 1000
    const r = calculateLineTotal(1_500, 1);
    expect(r.rawPaise).toBe(1); // floor(1.5) = 1, NOT Math.round(1.5) = 2
    expect(r.roundedPaise).toBe(1000);
    expect(r.roundingAdjPaise).toBe(999);
  });
});
