/**
 * Core pricing calculations for weight-based retail.
 * All monetary values in integer paise (1 INR = 100 paise).
 * All weights in integer grams.
 *
 * Rounding rule: upward to next multiple of ₹10 (1000 paise).
 *
 * Exact formula (BigInt — no intermediate floating-point rounding):
 *   n = pricePerKgPaise * grams
 *   rawPaise     = floor(n / 1000)          [exact floor division]
 *   roundedPaise = ceil(n / 1_000_000) * 1000
 *
 * This differs from Math.round(n/1000) when n is fractionally above a
 * 1_000_000 boundary: e.g. n=1_000_006 → rawPaise=1000 but rounds to ₹20,
 * whereas Math.round(1000.006)=1000 and ceil(1000/1000)*1000=1000 (wrong).
 */

export interface LineTotalResult {
  rawPaise: number;
  roundedPaise: number;
  roundingAdjPaise: number;
}

/**
 * Calculate line total with upward ₹10 rounding.
 * Uses BigInt for exact integer arithmetic — no premature intermediate rounding.
 * @param pricePerKgPaise - selling price per kilogram in integer paise
 * @param quantityGrams - quantity in integer grams (must be > 0)
 */
export function calculateLineTotal(
  pricePerKgPaise: number,
  quantityGrams: number
): LineTotalResult {
  if (quantityGrams <= 0) throw new Error("Quantity must be positive");
  if (pricePerKgPaise <= 0) throw new Error("Price must be positive");

  // Exact integer multiply — no float loss for practical price/weight ranges
  const n = BigInt(pricePerKgPaise) * BigInt(quantityGrams);

  // rawPaise = floor(n / 1000) — truncating BigInt division is floor for positive values
  const rawPaise = Number(n / 1000n);

  // roundedPaise = ceil(n / 1_000_000) * 1000
  // Ceiling division for positive BigInt: ceil(a/b) = (a + b - 1) / b
  const ceilTens = (n + 999_999n) / 1_000_000n;
  const roundedPaise = Number(ceilTens * 1000n);

  return {
    rawPaise,
    roundedPaise,
    roundingAdjPaise: roundedPaise - rawPaise,
  };
}

/**
 * Convert INR to paise
 */
export function inrToPaise(inr: number): number {
  return Math.round(inr * 100);
}

/**
 * Convert paise to INR
 */
export function paiseToInr(paise: number): number {
  return paise / 100;
}

/**
 * Format paise as INR display string
 */
export function formatPaise(paise: number): string {
  const inr = paise / 100;
  return `₹${inr.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Format grams as human-readable weight
 */
export function formatWeight(grams: number): string {
  if (grams >= 1000) {
    const kg = grams / 1000;
    return `${kg % 1 === 0 ? kg : kg.toFixed(3).replace(/\.?0+$/, "")}kg`;
  }
  return `${grams}g`;
}

/**
 * Parse weight string to grams
 * Accepts: "150g", "1.5kg", "1500", "1.5" (assumed kg if has decimal), etc.
 */
export function parseWeightToGrams(input: string): number | null {
  const str = input.trim().toLowerCase();

  // "500g" or "500 g"
  const gramsMatch = str.match(/^(\d+(?:\.\d+)?)\s*g$/);
  if (gramsMatch) {
    const val = parseFloat(gramsMatch[1]);
    return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }

  // "1.5kg" or "1.5 kg"
  const kgMatch = str.match(/^(\d+(?:\.\d+)?)\s*kg$/);
  if (kgMatch) {
    const val = parseFloat(kgMatch[1]);
    return Number.isFinite(val) && val > 0 ? Math.round(val * 1000) : null;
  }

  // Plain number — treat as grams
  const plainMatch = str.match(/^(\d+(?:\.\d+)?)$/);
  if (plainMatch) {
    const val = parseFloat(plainMatch[1]);
    return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }

  return null;
}

/**
 * Merge two line items of the same product at the same price version.
 * Returns merged quantity and recalculated totals.
 */
export function mergeLineItems(
  pricePerKgPaise: number,
  grams1: number,
  grams2: number
): { mergedGrams: number } & LineTotalResult {
  const mergedGrams = grams1 + grams2;
  const totals = calculateLineTotal(pricePerKgPaise, mergedGrams);
  return { mergedGrams, ...totals };
}

// Quick weight presets in grams
export const QUICK_WEIGHTS_GRAMS = [50, 100, 150, 200, 250, 300, 400, 500, 600, 750, 1000, 1500, 2000, 5000];
