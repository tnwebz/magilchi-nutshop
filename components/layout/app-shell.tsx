"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { createClient } from "@/lib/supabase/client";
import { runSync } from "@/lib/sync/engine";

// Only import getDB in browser context
function useSyncMeta() {
  const [pendingOrders, setPendingOrders] = useState(0);
  const [failedSync, setFailedSync] = useState(0);
  const [lastSync, setLastSync] = useState<Date | null>(null);

  const refresh = useCallback(async () => {
    if (typeof window === "undefined") return;
    try {
      const { getDB } = await import("@/lib/offline/db");
      const db = getDB();
      const [pendingCount, failedCount, meta] = await Promise.all([
        db.syncQueue.where("status").anyOf(["pending", "retry_required"]).count(),
        db.syncQueue.where("status").equals("rejected").count(),
        db.syncMeta.get("sync"),
      ]);
      setPendingOrders(pendingCount);
      setFailedSync(failedCount);
      if (meta?.last_orders_sync) {
        setLastSync(new Date(meta.last_orders_sync));
      }
    } catch {
      // IndexedDB not available or not initialized
    }
  }, []);

  return { pendingOrders, failedSync, lastSync, refresh };
}

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
}

export function AppShell({ children, title }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [online, setOnline] = useState(true);
  const [dbReachable, setDbReachable] = useState(false);
  const [cashierName, setCashierName] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const dbCheckRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { pendingOrders, failedSync, lastSync, refresh: refreshSyncMeta } = useSyncMeta();

  // Track online/offline
  useEffect(() => {
    setOnline(navigator.onLine);
    const handleOnline = () => {
      setOnline(true);
      checkDb();
      runSyncNow();
    };
    const handleOffline = () => {
      setOnline(false);
      setDbReachable(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Check DB reachability
  const checkDb = useCallback(async () => {
    try {
      const res = await fetch("/api/health", { method: "GET", cache: "no-store" });
      if (res.ok) {
        const json = await res.json() as { database?: string };
        setDbReachable(json.database === "connected");
      } else {
        setDbReachable(false);
      }
    } catch {
      setDbReachable(false);
    }
  }, []);

  // Periodic DB check every 30 seconds
  useEffect(() => {
    checkDb();
    const id = setInterval(() => {
      if (navigator.onLine) checkDb();
    }, 30_000);
    return () => clearInterval(id);
  }, [checkDb]);

  // Periodic sync meta refresh every 10 seconds
  useEffect(() => {
    refreshSyncMeta();
    const id = setInterval(refreshSyncMeta, 10_000);
    return () => clearInterval(id);
  }, [refreshSyncMeta]);

  // Get cashier name from auth
  useEffect(() => {
    async function loadCashier() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: rawProfile } = await supabase
            .from("profiles")
            .select("full_name")
            .eq("id", user.id)
            .single();
          const profile = rawProfile as { full_name: string | null } | null;
          setCashierName(profile?.full_name ?? user.email?.split("@")[0] ?? null);
        }
      } catch {
        // Not logged in or DB not available
      } finally {
        setAuthChecked(true);
      }
    }
    loadCashier();
  }, []);

  // Daily backup reminder
  const [showBackupReminder, setShowBackupReminder] = useState(false);
  useEffect(() => {
    if (!cashierName) return; // Only show after auth resolves
    const lastBackup = localStorage.getItem("last_backup_at");
    const dismissed = localStorage.getItem("backup_reminder_dismissed");
    const now = Date.now();
    const ONE_DAY = 24 * 60 * 60 * 1000;
    if (dismissed && now - parseInt(dismissed) < ONE_DAY) return;
    if (!lastBackup || now - new Date(lastBackup).getTime() > ONE_DAY) {
      setShowBackupReminder(true);
    }
  }, [cashierName]);

  const runSyncNow = useCallback(async (force = false) => {
    if (syncing || !navigator.onLine) return;
    setSyncing(true);
    try {
      await runSync(force);
      await refreshSyncMeta();
      // Update last sync time in meta
      if (typeof window !== "undefined") {
        try {
          const { getDB } = await import("@/lib/offline/db");
          const db = getDB();
          const existing = await db.syncMeta.get("sync");
          await db.syncMeta.put({
            id: "sync",
            last_catalog_sync: existing?.last_catalog_sync ?? null,
            last_orders_sync: Date.now(),
            pending_orders_count: 0,
            failed_ops_count: 0,
          });
        } catch {}
      }
    } catch {
      // Sync failed — no-op, error state shown via failedSync count
    } finally {
      setSyncing(false);
      await refreshSyncMeta();
    }
  }, [syncing, refreshSyncMeta]);

  // Auto-sync on mount (when online) and every 15s while online & orders are pending
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (navigator.onLine) {
      runSyncNow();
    }
    const id = setInterval(() => {
      if (navigator.onLine && pendingOrders > 0) {
        runSyncNow();
      }
    }, 15_000);
    return () => clearInterval(id);
  }, [pendingOrders]); // eslint-disable-line react-hooks/exhaustive-deps

  // Register Service Worker globally for offline app shell & background sync
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "SYNC_REQUESTED" && navigator.onLine) {
        runSyncNow(true);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-dvh overflow-hidden bg-bg-main">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <Header
          title={title}
          onMenuToggle={() => setMenuOpen((prev) => !prev)}
          status={{
            online,
            dbReachable,
            pendingOrders,
            printerConnected: false, // Printer status managed by billing page
            failedSync,
            lastSync,
            cashierName,
          }}
          onSyncNow={() => runSyncNow(true)}
          syncing={syncing}
        />
        {authChecked && online && !cashierName && title !== "Billing" && title !== "Orders" && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-sm">
            <span className="text-amber-900 font-medium">
              Sign in with your Supabase Admin account to sync or manage store data.
            </span>
            <a
              href="/login"
              className="ml-4 shrink-0 px-3 py-1 rounded-lg bg-[#00866B] text-white text-xs font-semibold hover:bg-[#006D57]"
            >
              Admin Sign In
            </a>
          </div>
        )}
        {showBackupReminder && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-between text-sm">
            <span className="text-amber-800">
              No backup in the last 24 hours. Export an encrypted backup to protect your data.
            </span>
            <div className="flex gap-2 ml-4 shrink-0">
              <a href="/settings?tab=backup" className="text-amber-700 underline font-medium">
                Back up now
              </a>
              <button
                onClick={() => {
                  localStorage.setItem("backup_reminder_dismissed", String(Date.now()));
                  setShowBackupReminder(false);
                }}
                className="text-amber-600 hover:text-amber-800"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        <main className="flex-1 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
