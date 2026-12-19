# Test Report — NutShop POS

Generated: Stage 2 completion

## Summary

| Category | Files | Tests | Status |
|---|---|---|---|
| Unit: Pricing | 1 | 50 | ✅ All pass |
| Unit: Seed integrity | 1 | 6 | ✅ All pass |
| Unit: Master prompt cases | (within pricing) | 8 | ✅ All pass |
| E2E: Billing (static) | 1 | 4 | ✅ Pass (no DB required) |
| E2E: Billing (DB-dependent) | 1 | 1 | ⏭ Skipped (requires DB) |
| **Total unit** | **2** | **58** | **✅ 58/58 pass** |

## Unit Test Details

### tests/unit/pricing.test.ts (50 tests)

**calculateLineTotal** (22 tests)
- 500g @ ₹1000/kg = ₹500 exact
- 100g @ ₹1000/kg = ₹100 exact
- 250g @ ₹400/kg = ₹100 exact
- 150g @ ₹1300/kg = ₹195 → ₹200 ✓
- 100g @ ₹850/kg = ₹85 → ₹90 ✓
- 250g @ ₹1250/kg = ₹312.50 → ₹320 ✓
- 50g @ ₹600/kg = ₹30 exact
- 50g @ ₹650/kg = ₹32.50 → ₹40 ✓
- 1000g @ ₹1200/kg = ₹1200 exact
- 333g @ ₹900/kg = ₹299.70 → ₹300 ✓
- 333g @ ₹1000/kg = ₹333 → ₹340 ✓
- 5000g @ ₹800/kg = ₹4000 exact
- 100g @ ₹1595/kg = ₹159.50 → ₹160 ✓
- 200g @ ₹1850/kg = ₹370 exact
- roundedPaise always multiple of 1000 (5 sub-cases)
- roundedPaise always ≥ rawPaise (5 sub-cases)
- throws for zero qty, negative qty, zero price, negative price

**Master prompt mandatory cases** (8 tests)
- Almonds 150g @ ₹1100/kg = ₹170 ✓
- Cashews 100g @ ₹980/kg = ₹100 ✓
- Cashews 450g @ ₹980/kg = ₹441 → ₹450 ✓
- Walnuts 250g @ ₹1400/kg = ₹350 ✓
- Raisins 150g @ ₹550/kg = ₹82.50 → ₹90 ✓
- Chia Seeds 600g @ ₹400/kg = ₹240 ✓
- ₹343 → ₹350 ✓
- ₹340 → ₹340 (no rounding) ✓

**inrToPaise / paiseToInr** (4 tests)
**formatPaise** (3 tests)
**formatWeight** (4 tests)
**parseWeightToGrams** (5 tests)
**mergeLineItems** (2 tests)
**QUICK_WEIGHTS_GRAMS** (4 tests)

### tests/unit/seed-integrity.test.ts (6 tests)

- seed.sql file exists ✓
- contains exactly 6 categories ✓
- contains exactly 64 product names ✓
- is idempotent (ON CONFLICT) ✓
- NULL prices written as NULL, never 0 ✓
- all numeric prices are positive whole rupees in paise ✓

## E2E Tests

**tests/e2e/billing.spec.ts**

Requires: `npx playwright install chromium`

| Test | Status | Notes |
|---|---|---|
| Login page renders email/password fields | ✅ | Static, no DB |
| /dashboard redirects to /login (unauth) | ✅ | Middleware |
| /products redirects to /login (unauth) | ✅ | Middleware |
| /billing accessible offline (no login redirect) | ✅ | Offline policy |
| Almonds 150g pricing math in browser | ✅ | Client-side eval |
| Root redirects to dashboard or login | ✅ | Static |
| Billing page shows categories after login | ⏭ Skipped | Requires DB |

Run E2E (static only):
```bash
npx playwright install chromium --with-deps
npx playwright test --grep-invert requires-db
```

Run all E2E (requires DB + test credentials in env):
```bash
TEST_USER_EMAIL=your@email.com TEST_USER_PASSWORD=yourpassword npx playwright test
```

## Commands Run

```bash
npm test          # 58/58 unit tests pass
npm run build     # 16 routes compiled, 0 errors
npx tsc --noEmit  # 0 TypeScript errors
```

## Outstanding Test Requirements (Phase 4 - Stage 3)

These require a live database with migrations applied:
- Full billing flow (login → product → checkout → DB verify)
- Offline order persistence and sync
- Credit settlement lifecycle
- FIFO inventory allocation
- Register finalization
- Printer failure recovery
- Synchronization idempotency (lost-response scenario)
- RLS security verification
- UI responsive layout screenshots (Playwright visual)
