"use client";

import React, { useState, useEffect } from "react";
import { Lock, Eye, EyeOff, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isAdminUnlocked, unlockAdminSession, verifyAdminPassword } from "@/lib/auth/admin-gate";

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const [unlocked, setUnlocked] = useState(false);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setUnlocked(isAdminUnlocked());
      setChecked(true);
    };
    sync();
    window.addEventListener("admin-auth-change", sync);
    return () => window.removeEventListener("admin-auth-change", sync);
  }, []);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    setError(null);
    try {
      const ok = await verifyAdminPassword(password);
      if (ok) {
        unlockAdminSession();
        setUnlocked(true);
        setPassword("");
      } else {
        setError("Incorrect admin password");
      }
    } catch {
      setError("Verification failed");
    } finally {
      setChecking(false);
    }
  }

  if (!checked) return null;

  if (!unlocked) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white border border-border rounded-2xl p-6 shadow-card space-y-5">
          <div className="flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#06483D] text-[#F2E47F] flex items-center justify-center mb-3">
              <Lock className="h-5 w-5" />
            </div>
            <h2 className="text-lg font-bold text-text-primary">Admin Access</h2>
            <p className="text-xs text-text-secondary mt-1">
              Enter admin password to access Dashboard, Analytics, Products, Inventory &amp; Settings
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-3">
            <div className="relative">
              <Input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                required
                autoFocus
                className="pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-secondary"
                tabIndex={-1}
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {error && (
              <p className="text-xs text-status-error bg-status-error-bg border border-status-error/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <Button type="submit" variant="primary" className="w-full" loading={checking}>
              Unlock Admin Access
            </Button>
          </form>

          <div className="pt-2 border-t border-border text-center">
            <Link
              href="/billing"
              className="inline-flex items-center gap-1.5 text-xs text-text-secondary hover:text-text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Billing
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
