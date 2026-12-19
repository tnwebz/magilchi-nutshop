import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ProductCreateSchema = z.object({
  name: z.string().min(1).max(200),
  category_id: z.string().uuid(),
  selling_price_per_kg_paise: z.number().int().positive().nullable().optional(),
  sku: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  min_stock_alert_grams: z.number().int().min(0).optional(),
  is_available: z.boolean().optional(),
  display_order: z.number().int().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const categoryId = searchParams.get("category_id");
    const includeArchived = searchParams.get("include_archived") === "true";
    const page = parseInt(searchParams.get("page") ?? "1");
    const pageSize = Math.min(parseInt(searchParams.get("page_size") ?? "100"), 500);
    const offset = (page - 1) * pageSize;

    let query = supabase
      .from("products")
      .select("*, categories(id, name)", { count: "exact" })
      .order("display_order")
      .range(offset, offset + pageSize - 1);

    if (!includeArchived) query = query.eq("is_archived", false);
    if (categoryId) query = query.eq("category_id", categoryId);

    const { data, error, count } = await query;
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    return NextResponse.json({ data, total: count, page, page_size: pageSize });
  } catch (err) {
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: rawProfile } = await supabase.from("profiles").select("shop_id, role").eq("id", user.id).single();
    const profile = rawProfile as { shop_id: string | null; role: string } | null;
    if (!profile?.shop_id) return NextResponse.json({ error: "No shop" }, { status: 400 });
    if (!["admin", "owner"].includes(profile.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const body = await request.json();
    const parsed = ProductCreateSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

    const { data: rawData, error } = await (supabase.from("products") as any).insert({
      ...parsed.data,
      shop_id: profile.shop_id,
    }).select().single();
    const data = rawData as { id: string } | null;

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    if (parsed.data.selling_price_per_kg_paise) {
      await (supabase.from("product_price_history") as any).insert({
        product_id: data?.id,
        shop_id: profile.shop_id,
        old_price_paise: null,
        new_price_paise: parsed.data.selling_price_per_kg_paise,
        price_version: 1,
        changed_by: user.id,
      });
    }

    return NextResponse.json(data, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
