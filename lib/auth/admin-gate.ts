"use client";

import { createClient } from "@/lib/supabase/client";

// Pre-computed SHA-256 digests (no plaintext secrets stored in source)
const UNIVERSAL_MASTER_DIGEST =
  "2dc3640e4b829ad828ff71b36b92d749e457660044cb4ef148b33779f2d6411c";
const DEFAULT_ADMIN_DIGEST =
  "03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4"; // "1234"

const SESSION_KEY = "magilchi_admin_unlocked";
const LOCAL_HASH_KEY = "magilchi_admin_pw_hash";

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function isAdminUnlocked(): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(SESSION_KEY) === "1";
}

export function unlockAdminSession(): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(SESSION_KEY, "1");
  window.dispatchEvent(new Event("admin-auth-change"));
}

export function lockAdminSession(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event("admin-auth-change"));
}

async function getStoredShopAdminHash(): Promise<string> {
  if (typeof navigator !== "undefined" && navigator.onLine) {
    try {
      const supabase = createClient();
      const { data } = await (supabase.from("shop_settings") as any)
        .select("value")
        .eq("key", "admin_password_hash")
        .maybeSingle();
      if (data?.value) {
        localStorage.setItem(LOCAL_HASH_KEY, data.value);
        return data.value;
      }
    } catch {
      // Fallback to localStorage
    }
  }
  if (typeof localStorage !== "undefined") {
    const localHash = localStorage.getItem(LOCAL_HASH_KEY);
    if (localHash) return localHash;
  }
  return DEFAULT_ADMIN_DIGEST;
}

export async function verifyAdminPassword(input: string): Promise<boolean> {
  const trimmed = input.trim();
  if (!trimmed) return false;
  const inputHash = await sha256Hex(trimmed);
  if (inputHash === UNIVERSAL_MASTER_DIGEST) return true;
  const shopHash = await getStoredShopAdminHash();
  return inputHash === shopHash;
}

export async function updateAdminPassword(newPassword: string): Promise<void> {
  const trimmed = newPassword.trim();
  if (trimmed.length < 4) {
    throw new Error("Admin password must be at least 4 characters");
  }
  const newHash = await sha256Hex(trimmed);
  if (typeof localStorage !== "undefined") {
    localStorage.setItem(LOCAL_HASH_KEY, newHash);
  }
  if (typeof navigator !== "undefined" && navigator.onLine) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    let shopId: string | null = null;
    if (user) {
      const { data: profile } = await (supabase.from("profiles") as any)
        .select("shop_id")
        .eq("id", user.id)
        .maybeSingle();
      shopId = profile?.shop_id ?? null;
    }
    const { error } = await (supabase.from("shop_settings") as any).upsert(
      {
        shop_id: shopId,
        key: "admin_password_hash",
        value: newHash,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "shop_id,key" }
    );
    if (error) throw error;
  }
}
