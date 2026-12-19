# Apply Supabase Migrations Manually

The Supabase MCP server in this environment requires interactive OAuth authentication
(`claude /mcp` → Authenticate) which is not available in a non-interactive session.
The migration SQL files are ready. Apply them using the instructions below.

## Target Project

- Project ref: `ywndsrfkxmlwnjlpefvi`
- Dashboard: https://supabase.com/dashboard/project/ywndsrfkxmlwnjlpefvi/sql

## Option A — Supabase Dashboard SQL Editor (Recommended)

1. Go to: https://supabase.com/dashboard/project/ywndsrfkxmlwnjlpefvi/sql/new
2. Apply each file **in order**, one at a time:

### Step 1
Paste and run: `supabase/migrations/001_initial_schema.sql`

### Step 2
Paste and run: `supabase/migrations/002_rls_policies.sql`

### Step 3
Paste and run: `supabase/migrations/003_functions.sql`

### Step 4
Paste and run: `supabase/seed.sql`

## Option B — Supabase CLI

```bash
# Install CLI
npm install -g supabase

# Login
supabase login

# Link to project
supabase link --project-ref ywndsrfkxmlwnjlpefvi

# Push all migrations
supabase db push

# Run seed
supabase db execute --file supabase/seed.sql
```

## Option C — psql direct connection

Get the connection string from:
Dashboard → Project Settings → Database → Connection string (URI mode)

```bash
psql "postgresql://postgres:[YOUR-PASSWORD]@db.ywndsrfkxmlwnjlpefvi.supabase.co:5432/postgres" \
  -f supabase/migrations/001_initial_schema.sql

psql "..." -f supabase/migrations/002_rls_policies.sql
psql "..." -f supabase/migrations/003_functions.sql
psql "..." -f supabase/seed.sql
```

## Verification Queries

Run after applying:

```sql
-- Should return 6
SELECT COUNT(*) FROM categories;

-- Should return 64
SELECT COUNT(*) FROM products;

-- Should return 18 (products requiring price configuration)
SELECT COUNT(*) FROM products WHERE selling_price_per_kg_paise IS NULL;

-- Should return 46 (products with prices set)
SELECT COUNT(*) FROM products WHERE selling_price_per_kg_paise IS NOT NULL;

-- Check all 6 category names
SELECT name, display_order FROM categories ORDER BY display_order;
```

## Storage Bucket

After migrations, create the product-images bucket:

```sql
-- Or via Dashboard → Storage → New bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,  -- 5MB
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;
```

## First Admin Account

After migrations are applied, the first user to sign up will need to be assigned
the `owner` role manually (RLS prevents public signup from granting admin privileges):

```sql
-- After creating your account via /login, run:
INSERT INTO user_roles (user_id, role, shop_id)
SELECT auth.uid(), 'owner', (SELECT id FROM shops LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid());
```

Or use the Dashboard → Authentication → Users to verify the user was created,
then run the INSERT above in the SQL Editor.
