/**
 * GET /api/orders - List orders with pagination and filters.
 * Server-side route with RLS enforced.
 */

import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const page = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
    const pageSize = Math.min(100, parseInt(searchParams.get("page_size") ?? "30"));
    const offset = (page - 1) * pageSize;
    const status = searchParams.get("status");
    const paymentStatus = searchParams.get("payment_status");
    const startDate = searchParams.get("start_date");
    const endDate = searchParams.get("end_date");
    const search = searchParams.get("search");

    let query = supabase
      .from("orders")
      .select("id, bill_number, grand_total_paise, payment_method, payment_status, status, created_at, sync_status, customer_name_snapshot, amount_outstanding_paise", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (status) query = query.eq("status", status);
    if (paymentStatus) query = query.eq("payment_status", paymentStatus);
    if (startDate) query = query.gte("created_at", startDate);
    if (endDate) query = query.lt("created_at", endDate);
    if (search) {
      query = query.or(`bill_number.ilike.%${search}%,customer_name_snapshot.ilike.%${search}%`);
    }

    const { data, error, count } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({
      data,
      total: count ?? 0,
      page,
      page_size: pageSize,
      has_more: (count ?? 0) > offset + pageSize,
    });
  } catch {
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
