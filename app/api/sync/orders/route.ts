/**
 * Sync endpoint for offline orders.
 * Idempotent — repeated calls with same client_order_id return existing order.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { calculateLineTotal } from "@/lib/pricing/calculations";

const OrderItemSchema = z.object({
  product_id: z.string().uuid(),
  product_name: z.string().min(1),
  category_id: z.string().uuid(),
  category_name: z.string(),
  quantity_grams: z.number().int().positive(),
  price_per_kg_paise: z.number().int().positive(),
  price_version: z.number().int().positive(),
  raw_amount_paise: z.number().int().positive(),
  rounding_adj_paise: z.number().int().min(0),
  final_amount_paise: z.number().int().positive(),
});

const PaymentSchema = z.object({
  method: z.enum(["cash", "upi", "credit"]),
  amount_paise: z.number().int().positive(),
  reference: z.string().nullable().optional(),
});

const SyncOrderSchema = z.object({
  client_order_id: z.string().uuid(),
  bill_number: z.string().min(1),
  payment_method: z.enum(["cash", "upi", "credit"]),
  payment_status: z.enum(["pending", "partial", "paid"]),
  subtotal_paise: z.number().int().min(0),
  total_rounding_adj_paise: z.number().int(),
  grand_total_paise: z.number().int().positive(),
  amount_paid_paise: z.number().int().min(0),
  customer_name: z.string().nullable().optional(),
  customer_phone: z.string().nullable().optional(),
  sale_date_ist: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(OrderItemSchema).min(1),
  payments: z.array(PaymentSchema),
});

export async function POST(request: NextRequest) {
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const parsed = SyncOrderSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Validation failed", details: parsed.error.flatten() }, { status: 400 });
    }

    const data = parsed.data;

    // Get shop_id from profile
    const { data: rawProfile } = await supabase.from("profiles").select("shop_id").eq("id", user.id).single();
    const profile = rawProfile as { shop_id: string | null } | null;
    if (!profile?.shop_id) {
      return NextResponse.json({ error: "No shop configured" }, { status: 400 });
    }

    const shopId = profile.shop_id;

    // Check idempotency
    const { data: rawExisting } = await (supabase as any)
      .from("orders")
      .select("id, bill_number")
      .eq("shop_id", shopId)
      .eq("client_order_id", data.client_order_id)
      .single();
    const existing = rawExisting as { id: string; bill_number: string } | null;

    if (existing) {
      return NextResponse.json({
        order_id: existing.id,
        bill_number: existing.bill_number,
        status: "existing",
      });
    }

    // Validate line totals server-side
    for (const item of data.items) {
      const totals = calculateLineTotal(item.price_per_kg_paise, item.quantity_grams);
      if (totals.roundedPaise !== item.final_amount_paise) {
        return NextResponse.json({
          error: "Price calculation mismatch",
          product: item.product_name,
          expected: totals.roundedPaise,
          received: item.final_amount_paise,
        }, { status: 422 });
      }
    }

    // Create order using the database function (atomic)
    const { data: result, error } = await (supabase as any).rpc("create_order", {
      p_client_order_id: data.client_order_id,
      p_shop_id: shopId,
      p_bill_number: data.bill_number,
      p_device_id: null,
      p_cashier_id: user.id,
      p_customer_name: data.customer_name ?? null,
      p_customer_phone: data.customer_phone ?? null,
      p_payment_method: data.payment_method,
      p_subtotal_paise: data.subtotal_paise,
      p_total_rounding_adj_paise: data.total_rounding_adj_paise,
      p_grand_total_paise: data.grand_total_paise,
      p_amount_paid_paise: data.amount_paid_paise,
      p_sale_date_ist: data.sale_date_ist,
      p_items: data.items.map((item) => ({
        product_id: item.product_id,
        product_name: item.product_name,
        category_id: item.category_id,
        category_name: item.category_name,
        quantity_grams: item.quantity_grams,
        price_per_kg_paise: item.price_per_kg_paise,
        price_version: item.price_version,
        raw_amount_paise: item.raw_amount_paise,
        rounding_adj_paise: item.rounding_adj_paise,
        final_amount_paise: item.final_amount_paise,
      })),
      p_idempotency_key: `create_order:${data.client_order_id}`,
    });

    if (error) {
      console.error("Order sync error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
