import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  try {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.from("shops").select("id").limit(1);
    return NextResponse.json({
      status: "ok",
      database: error ? "unreachable" : "connected",
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ status: "ok", database: "unreachable" }, { status: 200 });
  }
}
