/**
 * Admin migration endpoint — applies SQL migrations to the database.
 * Protected by ADMIN_MIGRATION_SECRET env var.
 * Only available when SUPABASE_DB_URL is set.
 *
 * Usage: POST /api/admin/migrate
 * Header: Authorization: Bearer <ADMIN_MIGRATION_SECRET>
 */

import { NextRequest, NextResponse } from "next/server";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Migration endpoint disabled in production. Use supabase db push or the Supabase Dashboard SQL Editor." },
      { status: 403 }
    );
  }

  const secret = process.env.ADMIN_MIGRATION_SECRET;
  const dbUrl = process.env.SUPABASE_DB_URL;

  if (!secret) {
    return NextResponse.json({ error: "ADMIN_MIGRATION_SECRET not configured" }, { status: 503 });
  }

  if (!dbUrl) {
    return NextResponse.json({ error: "SUPABASE_DB_URL not configured" }, { status: 503 });
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { default: postgres } = await import("postgres");
    const sql = postgres(dbUrl, { max: 1, ssl: "require" });

    const migrationsDir = join(process.cwd(), "supabase", "migrations");
    const seedFile = join(process.cwd(), "supabase", "seed.sql");

    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    const results: string[] = [];

    for (const file of files) {
      const content = readFileSync(join(migrationsDir, file), "utf8");
      await sql.unsafe(content);
      results.push(`✅ ${file}`);
    }

    const seedContent = readFileSync(seedFile, "utf8");
    await sql.unsafe(seedContent);
    results.push("✅ seed.sql");

    await sql.end();

    return NextResponse.json({ success: true, applied: results });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
