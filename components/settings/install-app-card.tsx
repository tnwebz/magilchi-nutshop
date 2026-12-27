"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Download, Smartphone, Monitor, CheckCircle2, WifiOff,
  RefreshCw, Database, HardDrive, Share, ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { updateCatalogCache, getCachedCategories, getCachedProducts } from "@/lib/offline/catalog";
import { useToast } from "@/components/ui/toast-provider";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppCard() {
  const { success, error: showError } = useToast();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [cachedProducts, setCachedProducts] = useState(0);
  const [cachedCategories, setCachedCategories] = useState(0);
  const [pendingSync, setPendingSync] = useState(0);
  const [preparing, setPreparing] = useState(false);
  const [offlineStatusMsg, setOfflineStatusMsg] = useState<string | null>(null);

  const loadLocalStats = useCallback(async () => {
    try {
      const { getDB } = await import("@/lib/offline/db");
      const db = getDB();
      const [prods, cats, pending] = await Promise.all([
        getCachedProducts(),
        getCachedCategories(),
        db.syncQueue.where("status").anyOf(["pending", "retry_required"]).count(),
      ]);
      setCachedProducts(prods.length);
      setCachedCategories(cats.length);
      setPendingSync(pending);
    } catch {
      // IndexedDB unavailable
    }
  }, []);

  useEffect(() => {
    // Detect if already running as installed standalone app
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true;
    setIsInstalled(standalone);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      success("Magilchi Nut POS installed on your device!");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => setSwReady(false));

      const onSwMessage = (event: MessageEvent) => {
        if (event.data?.type === "PRECACHE_COMPLETE") {
          setOfflineStatusMsg(
            `Cached ${event.data.cached}/${event.data.total} app pages for offline use.`
          );
        }
      };
      navigator.serviceWorker.addEventListener("message", onSwMessage);
      return () => {
        window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
        window.removeEventListener("appinstalled", handleAppInstalled);
        navigator.serviceWorker.removeEventListener("message", onSwMessage);
      };
    }

    loadLocalStats();
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [loadLocalStats, success]);

  useEffect(() => {
    loadLocalStats();
  }, [loadLocalStats]);

  async function handleInstallClick() {
    if (!deferredPrompt) {
      showError("Use your browser menu → Install App (or Add to Home Screen on mobile).");
      return;
    }
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  }

  async function handlePrepareOffline() {
    if (!navigator.onLine) {
      showError("Connect to internet once to download all pages & products for offline use.");
      return;
    }
    setPreparing(true);
    setOfflineStatusMsg("Syncing categories & products into local storage...");
    try {
      const supabase = createClient();
      const [catRes, prodRes] = await Promise.all([
        supabase.from("categories").select("*").eq("is_archived", false).order("display_order"),
        supabase.from("products").select("*, categories(id, name)").eq("is_archived", false).order("display_order"),
      ]);
      if (catRes.error) throw catRes.error;
      if (prodRes.error) throw prodRes.error;

      await updateCatalogCache((catRes.data ?? []) as any, (prodRes.data ?? []) as any);

      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        reg.active?.postMessage({ type: "PRECACHE_ROUTES" });
      }

      await loadLocalStats();
      success(
        `Offline data ready: ${(catRes.data ?? []).length} categories & ${(prodRes.data ?? []).length} products saved locally.`
      );
      setOfflineStatusMsg("All products & pages cached locally. You can now use the app offline!");
    } catch (e: any) {
      showError("Offline download failed: " + (e?.message ?? "Unknown error"));
      setOfflineStatusMsg(null);
    } finally {
      setPreparing(false);
    }
  }

  function handleDownloadDesktopLauncher() {
    const appUrl = `${window.location.origin}/billing`;
    const content = `[InternetShortcut]\r\nURL=${appUrl}\r\nIconIndex=0\r\n`;
    const blob = new Blob([content], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "MAGILCHI-STORES-POS.url";
    a.click();
    URL.revokeObjectURL(url);
    success("Downloaded MAGILCHI-STORES-POS.url desktop launcher!");
  }

  function handleDownloadAdminLauncher() {
    const adminUrl = `${window.location.origin}/admin`;
    const content = `[InternetShortcut]\r\nURL=${adminUrl}\r\nIconIndex=0\r\n`;
    const blob = new Blob([content], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "MAGILCHI-STORES-Admin.url";
    a.click();
    URL.revokeObjectURL(url);
    success("Downloaded MAGILCHI-STORES-Admin.url separate Admin app shortcut!");
  }

  return (
    <div className="space-y-4">
      {/* Hero Card */}
      <div className="rounded-2xl bg-[#06483D] text-white p-5 sm:p-6 border border-[#095c4e] shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-[#F2E47F] text-[11px] font-semibold">
              <WifiOff className="h-3 w-3" />
              Offline-First • Android &amp; Desktop
            </div>
            <h2 className="text-lg font-bold tracking-tight">Download MAGILCHI STORES Apps</h2>
            <p className="text-xs text-white/80 max-w-lg">
              Install the lightweight standalone POS app (Billing &amp; Order History — no login needed) or download the separate Admin Access shortcut for Dashboard, Analytics, Products, Inventory &amp; Settings.
            </p>
          </div>
          {isInstalled && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-[#F2E47F]/40 text-[#F2E47F] text-xs font-semibold">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Installed
            </span>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-2.5 pt-1">
          <Button
            size="default"
            variant="primary"
            onClick={handleInstallClick}
            className="bg-[#00866B] hover:bg-[#006D57] text-white"
          >
            <Download className="h-4 w-4" />
            {isInstalled ? "POS App Installed" : deferredPrompt ? "Install POS App" : "Install POS App (Guide)"}
          </Button>
          <Button
            size="default"
            variant="outline"
            onClick={handlePrepareOffline}
            loading={preparing}
            className="bg-white/10 hover:bg-white/20 text-white border-white/20"
          >
            <RefreshCw className={`h-4 w-4 ${preparing ? "animate-spin" : ""}`} />
            {preparing ? "Downloading Offline Data..." : "Download for Offline Use"}
          </Button>
          <Button
            size="default"
            variant="outline"
            onClick={handleDownloadDesktopLauncher}
            className="bg-white/5 hover:bg-white/15 text-white border-white/15"
          >
            <ExternalLink className="h-4 w-4" />
            POS Shortcut
          </Button>
          <Button
            size="default"
            variant="outline"
            onClick={handleDownloadAdminLauncher}
            className="bg-[#F2E47F] hover:bg-[#e6d668] text-[#172D27] border-transparent font-semibold"
          >
            <ExternalLink className="h-4 w-4" />
            Download Admin App Shortcut
          </Button>
        </div>

        {offlineStatusMsg && (
          <p className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3 py-2">
            {offlineStatusMsg}
          </p>
        )}
      </div>

      {/* Live Local DB & Offline Status */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Offline Engine", value: swReady ? "Ready" : "Loading...", icon: HardDrive, ok: swReady },
          { label: "Cached Categories", value: String(cachedCategories), icon: Database, ok: cachedCategories > 0 },
          { label: "Cached Products", value: String(cachedProducts), icon: Database, ok: cachedProducts > 0 },
          { label: "Pending Auto-Sync", value: String(pendingSync), icon: RefreshCw, ok: pendingSync === 0 },
        ].map((stat) => (
          <div key={stat.label} className="bg-white border border-border rounded-xl p-3.5 shadow-card">
            <div className="flex items-center justify-between text-text-muted">
              <span className="text-[11px]">{stat.label}</span>
              <stat.icon className={`h-3.5 w-3.5 ${stat.ok ? "text-emerald-600" : "text-amber-600"}`} />
            </div>
            <div className="text-lg font-bold text-text-primary tabular-nums mt-1">{stat.value}</div>
          </div>
        ))}
      </div>

      {/* Platform Guides */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-white border border-border rounded-xl p-4 space-y-2 shadow-card">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Smartphone className="h-4 w-4 text-emerald-600" />
            Android Phone / Tablet
          </div>
          <ol className="text-xs text-text-secondary space-y-1 list-decimal list-inside">
            <li>Open this site in <strong>Chrome</strong>.</li>
            <li>Tap <strong>Install App Now</strong> above (or <strong>⋮ → Install app</strong>).</li>
            <li>Tap <strong>Download for Offline Use</strong> once.</li>
            <li>Open from your Home Screen — works 100% offline!</li>
          </ol>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 space-y-2 shadow-card">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Monitor className="h-4 w-4 text-emerald-600" />
            Windows / Mac / Linux
          </div>
          <ol className="text-xs text-text-secondary space-y-1 list-decimal list-inside">
            <li>Open in <strong>Chrome</strong> or <strong>Edge</strong>.</li>
            <li>Click <strong>Install App Now</strong> (or the <strong>⊕</strong> icon in the address bar).</li>
            <li>Click <strong>Download for Offline Use</strong> once.</li>
            <li>Launch from Desktop / Start Menu without internet!</li>
          </ol>
        </div>

        <div className="bg-white border border-border rounded-xl p-4 space-y-2 shadow-card">
          <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Share className="h-4 w-4 text-emerald-600" />
            iPhone / iPad (Safari)
          </div>
          <ol className="text-xs text-text-secondary space-y-1 list-decimal list-inside">
            <li>Open this site in <strong>Safari</strong>.</li>
            <li>Tap the <strong>Share</strong> icon (square with arrow).</li>
            <li>Tap <strong>Add to Home Screen</strong>.</li>
            <li>Open the app icon &amp; tap <strong>Download for Offline Use</strong>.</li>
          </ol>
        </div>
      </div>
    </div>
  );
}
