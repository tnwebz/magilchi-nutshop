import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// In-memory rate limit: ip -> {attempts, lockUntil}
const rateLimitMap = new Map<string, { attempts: number; lockUntil: number }>();
const MAX_ATTEMPTS = 3;
const LOCKOUT_MS = 5 * 60 * 1000;

async function deriveKey(pin: string, saltHex: string): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map((b) => parseInt(b, 16)));
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    keyMaterial,
    256
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const now = Date.now();

  const rl = rateLimitMap.get(ip) ?? { attempts: 0, lockUntil: 0 };
  if (now < rl.lockUntil) {
    const remaining = Math.ceil((rl.lockUntil - now) / 1000);
    return NextResponse.json(
      { error: `Too many attempts. Try again in ${remaining}s.`, locked: true },
      { status: 429 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const { pin } = body as { pin?: string };
  if (!pin || typeof pin !== "string" || !/^\d{4}$/.test(pin)) {
    return NextResponse.json({ error: "PIN must be 4 digits" }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: setting } = await (supabase as any)
    .from("shop_settings")
    .select("value")
    .eq("key", "analytics_pin")
    .maybeSingle();

  let verified = false;

  if (setting?.value?.hash && setting?.value?.salt) {
    const derived = await deriveKey(pin, setting.value.salt);
    verified = derived === setting.value.hash;
  } else {
    // No PIN configured — accept default "1234" only
    verified = pin === "1234";
  }

  if (!verified) {
    rl.attempts += 1;
    if (rl.attempts >= MAX_ATTEMPTS) {
      rl.lockUntil = now + LOCKOUT_MS;
      rl.attempts = 0;
    }
    rateLimitMap.set(ip, rl);
    const attemptsRemaining = Math.max(0, MAX_ATTEMPTS - rl.attempts);
    return NextResponse.json({ error: "Incorrect PIN", attemptsRemaining }, { status: 401 });
  }

  rateLimitMap.delete(ip);

  const { data: profile } = await (supabase as any)
    .from("profiles")
    .select("shop_id")
    .eq("id", user.id)
    .single();

  const token = Buffer.from(
    JSON.stringify({
      shop_id: (profile as { shop_id?: string } | null)?.shop_id ?? "unknown",
      user_id: user.id,
      exp: now + 4 * 60 * 60 * 1000,
    })
  ).toString("base64");

  return NextResponse.json({ success: true, token });
}
