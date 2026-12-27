import { NextResponse } from "next/server";
import { createServerSupabaseAdminClient } from "@/lib/supabase/server";

const TABLE_META: Array<{
  name: string;
  category: string;
  retention: string;
  avgRowBytes: number;
}> = [
  { name: "orders", category: "Sales & Billing", retention: "Archivable", avgRowBytes: 1200 },
  { name: "order_items", category: "Sales & Billing", retention: "Archivable", avgRowBytes: 650 },
  { name: "payments", category: "Sales & Billing", retention: "Archivable", avgRowBytes: 450 },
  { name: "products", category: "Catalog", retention: "Permanent", avgRowBytes: 850 },
  { name: "categories", category: "Catalog", retention: "Permanent", avgRowBytes: 320 },
  { name: "product_price_history", category: "Catalog", retention: "Audit Trail", avgRowBytes: 380 },
  { name: "inventory_movements", category: "Inventory", retention: "Archivable", avgRowBytes: 520 },
  { name: "stock_purchases", category: "Inventory", retention: "Archivable", avgRowBytes: 640 },
  { name: "stock_batches", category: "Inventory", retention: "Active FIFO", avgRowBytes: 560 },
  { name: "inventory_register_entries", category: "Inventory", retention: "Archivable", avgRowBytes: 420 },
  { name: "shops", category: "Configuration", retention: "Permanent", avgRowBytes: 500 },
  { name: "shop_settings", category: "Configuration", retention: "Permanent", avgRowBytes: 360 },
  { name: "audit_logs", category: "Security & Audit", retention: "Audit Trail", avgRowBytes: 700 },
];

export async function GET() {
  try {
    const admin = await createServerSupabaseAdminClient();

    const tableCounts = await Promise.all(
      TABLE_META.map(async (meta) => {
        try {
          const { count } = await (admin.from(meta.name as any) as any).select("*", {
            count: "exact",
            head: true,
          });
          const rows = count ?? 0;
          const estBytes = rows * meta.avgRowBytes;
          return {
            ...meta,
            rows,
            estBytes,
          };
        } catch {
          return { ...meta, rows: 0, estBytes: 0 };
        }
      })
    );

    const [{ count: completedOrders }, { count: cancelledOrders }] = await Promise.all([
      (admin.from("orders") as any).select("*", { count: "exact", head: true }).eq("status", "completed"),
      (admin.from("orders") as any).select("*", { count: "exact", head: true }).eq("status", "cancelled"),
    ]);

    const totalOrders = tableCounts.find((t) => t.name === "orders")?.rows ?? 0;
    const activeOrders = Math.max(0, totalOrders - (completedOrders ?? 0) - (cancelledOrders ?? 0));

    // Measure actual PostgreSQL size if SUPABASE_DB_URL is configured; otherwise estimate + base overhead
    let dbBytes = 0;
    let measuredBy: "pg_size" | "row_estimate" = "row_estimate";

    if (process.env.SUPABASE_DB_URL) {
      try {
        const postgres = (await import("postgres")).default;
        const sql = postgres(process.env.SUPABASE_DB_URL, { max: 1, connect_timeout: 5 });
        const res = await sql`SELECT pg_database_size(current_database())::bigint AS bytes`;
        await sql.end();
        if (res?.[0]?.bytes) {
          dbBytes = Number(res[0].bytes);
          measuredBy = "pg_size";
        }
      } catch {
        // Fallback to row estimate
      }
    }

    if (dbBytes === 0) {
      // Base Supabase schema/extensions/indexes footprint (~7.5 MB) + live row data
      const dataBytes = tableCounts.reduce((acc, t) => acc + t.estBytes, 0);
      dbBytes = 7.5 * 1024 * 1024 + dataBytes;
    }

    const quotaBytes = 500 * 1024 * 1024; // 500 MB Supabase Free Quota
    const usedMb = Number((dbBytes / (1024 * 1024)).toFixed(2));
    const quotaMb = 500;
    const remainingMb = Number(Math.max(0, quotaMb - usedMb).toFixed(1));
    const usedPercent = Number(Math.min(100, (dbBytes / quotaBytes) * 100).toFixed(1));

    return NextResponse.json({
      ok: true,
      storage: {
        usedMb,
        quotaMb,
        remainingMb,
        usedPercent,
        measuredBy,
        health: usedPercent < 75 ? "HEALTHY" : usedPercent < 90 ? "WARNING" : "CRITICAL",
      },
      orders: {
        total: totalOrders,
        active: activeOrders,
        completed: completedOrders ?? 0,
        cancelled: cancelledOrders ?? 0,
      },
      tables: tableCounts,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message ?? "Failed to inspect database" },
      { status: 500 }
    );
  }
}
