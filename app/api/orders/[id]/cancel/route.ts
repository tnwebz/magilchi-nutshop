/**
 * POST /api/orders/[id]/cancel
 * Authorized order cancellation with stock reversal.
 * Requires owner or admin role.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const CancelSchema = z.object({
  reason: z.string().min(1).max(500),
  reverse_stock: z.boolean().optional().default(true),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: orderId } = await params;
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Verify role
    const { data: rawProfile } = await (supabase as any)
      .from("profiles")
      .select("shop_id, role")
      .eq("id", user.id)
      .single();
    const profile = rawProfile as { shop_id: string | null; role: string } | null;

    if (!profile?.shop_id) {
      return NextResponse.json({ error: "No shop configured" }, { status: 400 });
    }
    if (!["owner", "admin"].includes(profile.role)) {
      return NextResponse.json({ error: "Forbidden — requires admin role" }, { status: 403 });
    }

    const body = await request.json();
    const parsed = CancelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    // Fetch the order to verify it belongs to this shop and can be cancelled
    const { data: rawOrder, error: orderError } = await (supabase as any)
      .from("orders")
      .select("id, status, shop_id, bill_number, grand_total_paise, order_items(product_id, quantity_grams)")
      .eq("id", orderId)
      .eq("shop_id", profile.shop_id)
      .single();

    const order = rawOrder as {
      id: string;
      status: string;
      shop_id: string;
      bill_number: string;
      grand_total_paise: number;
      order_items: Array<{ product_id: string; quantity_grams: number }>;
    } | null;

    if (orderError || !order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }
    if (order.status === "cancelled") {
      return NextResponse.json({ error: "Order already cancelled" }, { status: 409 });
    }
    if (order.status === "refunded") {
      return NextResponse.json({ error: "Order already refunded" }, { status: 409 });
    }

    // Cancel the order
    const { error: updateError } = await (supabase as any)
      .from("orders")
      .update({
        status: "cancelled",
        notes: `Cancelled: ${parsed.data.reason}`,
        updated_at: new Date().toISOString(),
      })
      .eq("id", orderId);

    if (updateError) {
      return NextResponse.json({ error: (updateError as any).message }, { status: 500 });
    }

    // Reverse stock if requested
    if (parsed.data.reverse_stock && order.order_items?.length) {
      for (const item of order.order_items) {
        // Restore stock via direct update (fetch current, then increment)
        const { data: prodData } = await (supabase as any)
          .from("products")
          .select("current_stock_grams")
          .eq("id", item.product_id)
          .single();

        if (prodData) {
          await (supabase as any)
            .from("products")
            .update({ current_stock_grams: prodData.current_stock_grams + item.quantity_grams })
            .eq("id", item.product_id);
        }

        // Record reversal movement
        await (supabase as any)
          .from("inventory_movements")
          .insert({
            shop_id: profile.shop_id,
            product_id: item.product_id,
            movement_type: "sale_reversal",
            quantity_grams: item.quantity_grams,
            direction: 1,
            reference_id: orderId,
            reference_type: "order_cancellation",
            notes: `Order ${order.bill_number} cancelled: ${parsed.data.reason}`,
            created_by: user.id,
          });
      }
    }

    return NextResponse.json({
      success: true,
      order_id: orderId,
      bill_number: order.bill_number,
      status: "cancelled",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
