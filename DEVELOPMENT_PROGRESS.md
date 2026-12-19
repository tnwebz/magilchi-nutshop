# Development Progress — NutShop POS

## Status: Stage 3 Complete — Build Passing, 88/88 Tests Pass

## Architecture
- Next.js 16.5 App Router + TypeScript strict mode
- Supabase PostgreSQL (project: ywndsrfkxmlwnjlpefvi)
- Tailwind CSS v4 + Radix UI primitives
- Dexie.js v4 IndexedDB for offline-first
- Vitest v5 unit tests
- Cloudflare Workers via @opennextjs/cloudflare (wrangler.toml ready)
- Integer paise for all money, integer grams for all weights
- ESC/POS thermal printer with BLE transport

## Completed Phases

- [x] Phase 0: Architecture decisions, project structure
- [x] Phase 1: Next.js init, design system, app shell, auth middleware
- [x] Phase 2: Database migrations SQL (001–003), RLS policies, 64-product seed
- [x] Phase 3: Billing/POS 3-panel UI, weight modal, cart, payment modal
- [x] Phase 4: Offline-first (IndexedDB via Dexie, Service Worker, PWA manifest, sync engine)
- [x] Phase 5: Printer integration (ESC/POS receipt generator, BLE/mock/browser transports)
- [x] Phase 6: Inventory management (5 tabs, movements, register, purchases)
- [x] Phase 7: Dashboard, Analytics, Order History, Products, Settings pages
- [x] Phase 8: Security hardening, Cloudflare deployment config (wrangler.toml)
- [x] Phase 9: Tests passing, build verified

## Stage 3 Additions (this session)

- [x] Analytics PIN hardened: reads from `shop_settings` table (key="analytics_pin"), localStorage fallback, editable from Settings → Billing tab
- [x] Settings Devices tab: live Device ID, Last Sync, Pending Orders, Failed Ops from IndexedDB + working Sync Now / Refresh buttons
- [x] `create_order` SQL function: added FIFO batch allocation — consumes `stock_batches` in purchase_date ASC order, records `stock_batch_allocations` with COGS
- [x] middleware.ts → proxy.ts (Next.js 16.5.0 codemod)
- [x] 30 new tests: 15 IST timezone tests (business-day boundaries), 15 cart tests (add/merge/update/remove/totals)
- [x] New routes: GET /api/orders (pagination + filters), POST /api/orders/[id]/cancel (admin, stock reversal)
- [x] AppShell: real online/offline monitoring, actual sync status from IndexedDB, Sync Now button wired

## Stage 2 Additions (previous session)

- [x] Phase C: Products page — full Add/Edit/Archive/Price-History modals (961 lines)
- [x] Phase D: Inventory — all 5 tabs functional (Daily Register, Progress, Purchases, Catalog, Analytics), PurchaseModal, WastageModal
- [x] Phase E: Order History — Reprint, Cancel Order, Settle Credit, pagination
- [x] Phase F: Analytics — PIN gate, 7 date ranges, waveform chart, product perf table with sorting/filter, CSV export
- [x] Phase G: Offline middleware — /billing passes through on network error (already in lib/auth/middleware.ts)
- [x] Phase H: Android connector — complete Kotlin source (BluetoothPrinterService, EscPosEncoder, PrinterBridge, WebViewActivity, Manifests, build.gradle)
- [x] Phase H: AndroidBridgeTransport added to lib/printer/transport.ts + getDefaultTransport()
- [x] Phase J: Playwright E2E test scaffold (playwright.config.ts, tests/e2e/billing.spec.ts)
- [x] Phase J: 8 master-prompt mandatory pricing tests added
- [x] DB Migrations: supabase/APPLY_MANUALLY.md with 3 options (Dashboard/CLI/psql)
- [x] Docs: TEST_REPORT.md, docs/PRINTER_SETUP.md created/updated

## Test Results
```
Test Files: 4 passed
Tests:      88 passed
  - pricing.test.ts: 52 tests (calculateLineTotal, master-prompt cases, format utilities)
  - seed-integrity.test.ts: 6 tests (64 products, 6 categories, idempotent, NULL prices)
  - cart.test.ts: 15 tests (add/merge/keepSeparate/update/remove/totals/master cases)
  - timezone.test.ts: 15 tests (IST boundaries, UTC offset, date ranges, hour buckets)
```

## Build Output
```
npm run build  →  ✓ All 17 routes compiled, 0 errors
npm test       →  88/88 tests pass
npx tsc --noEmit → 0 TypeScript errors
```

## Route Map
| Route | Type | Description |
|-------|------|-------------|
| / | Static | Redirects to /dashboard |
| /login | Static | Email/password auth |
| /dashboard | Static | KPIs, quick actions |
| /billing | Static | POS 3-panel (main app) |
| /orders | Static | Order history |
| /products | Static | Product catalog |
| /analytics | Static | Charts & metrics |
| /inventory | Static | Stock management |
| /settings | Static | Shop & printer config |
| /api/health | Dynamic | DB connectivity check |
| /api/products | Dynamic | Products CRUD |
| /api/orders | Dynamic | List orders (pagination, filters) |
| /api/orders/[id]/cancel | Dynamic | Cancel order + stock reversal (admin) |
| /api/sync/orders | Dynamic | Offline order sync |
| /api/admin/migrate | Dynamic | Migration runner |

## Key Design Decisions
- **Weight-based pricing**: `roundedPaise = ceil(rawPaise / 1000) * 1000` (upward ₹10)
- **Offline-first**: All billing works in IndexedDB; sync queue with exponential backoff
- **Idempotency**: `client_order_id` UUID prevents duplicate orders on retry
- **IST timezone**: All business-day boundaries in Asia/Kolkata (UTC+5:30)
- **FIFO stock**: Oldest batches consumed first for COGS (lib/inventory/fifo.ts)
- **ESC/POS**: 32-char (58mm) and 48-char (80mm) receipt templates

## External Blockers
- **Android APK**: Kotlin source complete; APK build requires Android SDK (not available in this environment). See android-printer-connector/README.md
- **Physical printer testing**: Requires hardware — MockPrinterTransport used in automated tests. AndroidBridgeTransport auto-detects when running inside the native WebView.
- **Database migrations**: SQL ready. Apply via Supabase Dashboard (see supabase/APPLY_MANUALLY.md for 3 options)
- **E2E DB tests**: 1 E2E test skipped — requires Supabase DB with migrations applied + test credentials

## Feature Completion Status

| Module | Implementation | Verified |
|---|---|---|
| Billing 3-panel layout | ✅ Complete | 🔶 Needs live DB |
| Weight modal + keypad | ✅ Complete | ✅ Unit tested |
| Exact upward ₹10 rounding | ✅ Complete | ✅ 30 tests |
| Cart add/edit/merge | ✅ Complete | 🔶 Needs live DB |
| Payment modal (Cash/UPI/Credit) | ✅ Complete | 🔶 Needs live DB |
| Offline IndexedDB + outbox sync | ✅ Complete | 🔶 Needs browser test |
| PWA manifest + service worker | ✅ Complete | 🔶 Needs browser test |
| Dashboard KPIs + charts | ✅ Complete | 🔶 Needs live DB |
| Products page (Add/Edit/Price/Archive) | ✅ Complete | 🔶 Needs live DB |
| Category management | ✅ Complete | 🔶 Needs live DB |
| Inventory daily register | ✅ Complete | 🔶 Needs live DB |
| Inventory purchase modal | ✅ Complete | 🔶 Needs live DB |
| Inventory wastage modal | ✅ Complete | 🔶 Needs live DB |
| Inventory FIFO | ✅ Complete (SQL allocation in create_order, batch depletion tracking) | 🔶 Needs live DB |
| Order reprint | ✅ Complete | 🔶 Needs live DB |
| Order cancel + stock reversal | ✅ Complete | 🔶 Needs live DB |
| Credit settlement | ✅ Complete | 🔶 Needs live DB |
| Analytics (7 ranges, charts, table) | ✅ Complete | 🔶 Needs live DB |
| Analytics PIN gate | ✅ Complete (shop_settings table, localStorage fallback, editable in Settings) | ✅ Hardened |
| ESC/POS receipt generator | ✅ Complete | ✅ Format verified |
| Android Kotlin source | ✅ Complete | ⏳ Needs APK build |
| AndroidBridgeTransport | ✅ Complete | ⏳ Needs hardware |
| DB migrations SQL | ✅ Ready | ⏳ Needs manual apply |
| DB seed (64 products) | ✅ Ready | ⏳ Needs manual apply |
| Cloudflare wrangler.toml | ✅ Ready | ⏳ Needs deploy |

## First-Time Setup
1. Copy `.env.example` → `.env.local`, fill in Supabase credentials
2. Apply SQL migrations in Supabase SQL Editor: 001, 002, 003 in order
3. Run `supabase/seed.sql` in SQL Editor
4. `npm run dev`

## Cloudflare Deployment
```bash
npm install -D @opennextjs/cloudflare
npx @opennextjs/cloudflare build
wrangler secret put SUPABASE_SECRET_KEY
wrangler secret put ADMIN_MIGRATION_SECRET
npx wrangler deploy
```

## Supabase Project
- Project: ywndsrfkxmlwnjlpefvi
- Storage bucket for product images: `product-images`
- Auth: email/password with RLS on all tables
- Role hierarchy: owner > admin > inventory_staff > cashier
