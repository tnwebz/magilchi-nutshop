"use client";

import React, { useState, useEffect, useRef } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { Save, Bluetooth, RefreshCw, Printer, Download, Upload, ShieldAlert, Database, ShieldCheck, ArrowRight } from "lucide-react";
import { InstallAppCard } from "@/components/settings/install-app-card";
import { updateAdminPassword } from "@/lib/auth/admin-gate";

function BackupTab() {
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restorePassword, setRestorePassword] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    import("@/lib/backup/crypto").then(({ getLastBackupTime }) => {
      setLastBackup(getLastBackupTime());
    });
  }, []);

  async function handleCreateBackup() {
    if (!password) return;
    setCreating(true);
    setError(null);
    try {
      const { createBackup } = await import("@/lib/backup/crypto");
      const { blob, manifest } = await createBackup(password);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const dateStr = manifest.created_at.slice(0, 10);
      a.href = url;
      a.download = `nutshop-backup-${dateStr}.nsbk`;
      a.click();
      URL.revokeObjectURL(url);
      setLastBackup(new Date().toISOString());
      setPassword("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Backup failed");
    } finally {
      setCreating(false);
    }
  }

  async function handlePreview() {
    if (!restoreFile || !restorePassword) return;
    setPreviewing(true);
    setError(null);
    setPreview(null);
    setImportResult(null);
    try {
      const { previewBackup } = await import("@/lib/backup/crypto");
      const { preview: p } = await previewBackup(restoreFile, restorePassword);
      setPreview(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setPreviewing(false);
    }
  }

  async function handleImport() {
    if (!restoreFile || !restorePassword) return;
    setImporting(true);
    setError(null);
    try {
      const { importBackup } = await import("@/lib/backup/crypto");
      const result = await importBackup(restoreFile, restorePassword);
      setImportResult(`Imported ${result.imported} records, skipped ${result.skipped} existing.${result.errors.length ? ` ${result.errors.length} errors.` : ""}`);
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Create backup */}
      <Card>
        <CardHeader><CardTitle>Create Encrypted Backup</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="p-3 bg-status-warning-bg rounded-md text-xs text-status-warning flex gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>Backup contains all offline financial records. Store the file and password securely.</span>
          </div>
          {lastBackup && (
            <p className="text-xs text-text-secondary">
              Last backup: {new Date(lastBackup).toLocaleString("en-IN")}
            </p>
          )}
          <div>
            <label className="text-xs font-medium text-text-secondary block mb-1.5">Backup Password</label>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Strong password to encrypt backup"
              autoComplete="new-password"
              className="max-w-sm"
            />
            <p className="text-xs text-text-muted mt-1">AES-256-GCM with PBKDF2 key derivation. Required for restore.</p>
          </div>
          <Button variant="primary" size="sm" onClick={handleCreateBackup} loading={creating} disabled={!password}>
            <Download className="h-4 w-4 mr-1" /> Create & Download Backup
          </Button>
        </CardContent>
      </Card>

      {/* Restore backup */}
      <Card>
        <CardHeader><CardTitle>Restore from Backup</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div>
            <label className="text-xs font-medium text-text-secondary block mb-1.5">Backup File (.nsbk)</label>
            <input
              ref={fileRef}
              type="file"
              accept=".nsbk"
              onChange={(e) => { setRestoreFile(e.target.files?.[0] ?? null); setPreview(null); setImportResult(null); setError(null); }}
              className="text-sm text-text-primary file:mr-3 file:py-1 file:px-3 file:border file:border-border file:rounded file:bg-bg-secondary file:text-xs file:cursor-pointer"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary block mb-1.5">Backup Password</label>
            <Input
              type="password"
              value={restorePassword}
              onChange={(e) => setRestorePassword(e.target.value)}
              placeholder="Password used when creating backup"
              className="max-w-sm"
            />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={handlePreview} loading={previewing} disabled={!restoreFile || !restorePassword}>
              Preview
            </Button>
            {preview && (
              <Button variant="primary" size="sm" onClick={handleImport} loading={importing}>
                <Upload className="h-4 w-4 mr-1" /> Import (Merge)
              </Button>
            )}
          </div>
          {preview && (
            <pre className="text-xs font-mono bg-bg-secondary p-3 rounded whitespace-pre text-text-primary">{preview}</pre>
          )}
          {importResult && (
            <p className="text-xs text-status-success font-medium">{importResult}</p>
          )}
          {error && (
            <p className="text-xs text-status-error">{error}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function SettingsPage() {
  const [shopName, setShopName] = useState("");
  const [shopAddress, setShopAddress] = useState("");
  const [shopPhone, setShopPhone] = useState("");
  const [receiptFooter, setReceiptFooter] = useState("Thank You! Visit Again");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [analyticsPin, setAnalyticsPin] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [pinSaved, setPinSaved] = useState(false);
  const [shopId, setShopId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState("—");
  const [lastSync, setLastSync] = useState("Never");
  const [pendingOrders, setPendingOrders] = useState("0");
  const [failedOps, setFailedOps] = useState("0");
  const [syncing, setSyncing] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [savingAdminPw, setSavingAdminPw] = useState(false);
  const [adminPwSaved, setAdminPwSaved] = useState(false);

  async function saveAdminPassword() {
    if (adminPassword.trim().length < 4) return;
    setSavingAdminPw(true);
    try {
      await updateAdminPassword(adminPassword);
      setAdminPassword("");
      setAdminPwSaved(true);
      setTimeout(() => setAdminPwSaved(false), 2500);
    } catch {
      // Handled silently or user retries
    } finally {
      setSavingAdminPw(false);
    }
  }

  async function loadSettings() {
    try {
      const supabase = createClient();
      const { data: rawData } = await supabase.from("shops").select("*").limit(1).single();
      const data = rawData as { id: string; name: string | null; address: string | null; phone: string | null; receipt_footer: string | null } | null;
      if (data) {
        setShopId(data.id);
        setShopName(data.name ?? "");
        setShopAddress(data.address ?? "");
        setShopPhone(data.phone ?? "");
        setReceiptFooter(data.receipt_footer ?? "Thank You! Visit Again");
      }
      // PIN is stored as PBKDF2 hash — never load plaintext; leave input blank for new entry
    } catch {}
  }

  async function saveSettings() {
    setSaving(true);
    try {
      const supabase = createClient();
      await (supabase.from("shops") as any).update({
        name: shopName,
        address: shopAddress,
        phone: shopPhone,
        receipt_footer: receiptFooter,
      }).not("id", "is", null);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } finally {
      setSaving(false);
    }
  }

  async function saveAnalyticsPin() {
    if (!/^\d{4}$/.test(analyticsPin)) return;
    setSavingPin(true);
    try {
      const enc = new TextEncoder();
      const saltBytes = crypto.getRandomValues(new Uint8Array(16));
      const saltHex = Array.from(saltBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
      const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(analyticsPin), "PBKDF2", false, ["deriveBits"]);
      const bits = await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt: saltBytes, iterations: 100_000, hash: "SHA-256" },
        keyMaterial,
        256
      );
      const hash = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");

      // Cache hash+salt locally — NEVER the plaintext PIN
      localStorage.setItem("analytics_pin_hash", hash);
      localStorage.setItem("analytics_pin_salt", saltHex);
      localStorage.removeItem("analytics_pin");

      if (shopId) {
        const supabase = createClient();
        await (supabase as any)
          .from("shop_settings")
          .upsert(
            { shop_id: shopId, key: "analytics_pin", value: { hash, salt: saltHex } },
            { onConflict: "shop_id,key" }
          );
      }
      setAnalyticsPin("");
      setPinSaved(true);
      setTimeout(() => setPinSaved(false), 3000);
    } finally {
      setSavingPin(false);
    }
  }

  const [stuckItems, setStuckItems] = useState<any[]>([]);

  async function loadDeviceInfo() {
    if (typeof window === "undefined") return;
    try {
      const { getDB } = await import("@/lib/offline/db");
      const db = getDB();
      const [config, meta, pendingCount, failedCount, items] = await Promise.all([
        db.deviceConfig.get("config"),
        db.syncMeta.get("sync"),
        db.syncQueue.where("status").anyOf(["pending", "retry_required"]).count(),
        db.syncQueue.where("status").equals("rejected").count(),
        db.syncQueue.where("status").anyOf(["pending", "retry_required", "rejected", "exhausted"]).toArray(),
      ]);
      setDeviceId(config?.device_id?.slice(0, 8).toUpperCase() ?? "—");
      setLastSync(meta?.last_orders_sync ? new Date(meta.last_orders_sync).toLocaleString("en-IN") : "Never");
      setPendingOrders(String(pendingCount));
      setFailedOps(String(failedCount));
      setStuckItems(items);
    } catch {}
  }

  async function triggerSync() {
    setSyncing(true);
    try {
      const { runSync } = await import("@/lib/sync/engine");
      await runSync(true);
      await loadDeviceInfo();
    } finally {
      setSyncing(false);
    }
  }

  async function clearStuckQueue() {
    if (!confirm("Clear all stuck pending/failed sync items from this device?")) return;
    try {
      const { getDB } = await import("@/lib/offline/db");
      const db = getDB();
      await db.syncQueue.where("status").anyOf(["pending", "retry_required", "rejected", "exhausted"]).delete();
      await loadDeviceInfo();
    } catch {}
  }

  useEffect(() => { loadSettings(); loadDeviceInfo(); }, []);

  return (
    <div className="p-4 max-w-4xl space-y-4">
      <h1 className="text-lg font-bold text-text-primary">Settings</h1>

      {/* Data Management Banner */}
      <div className="bg-white border border-border rounded-2xl p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-text-primary">Data Management</h2>
            <p className="text-xs text-text-secondary mt-0.5">
              Monitor database storage, preserve business records, export historical data and access previous archives.
            </p>
          </div>
        </div>
        <Link
          href="/settings/data-management"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#06483D] hover:bg-[#095c4e] text-white text-xs font-semibold transition-colors shrink-0"
        >
          <ShieldCheck className="h-4 w-4 text-[#F2E47F]" />
          Open Data Management
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <Tabs defaultValue="shop">
        <TabsList className="flex flex-wrap h-auto gap-1 w-full">
          <TabsTrigger value="shop">Shop Profile</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
          <TabsTrigger value="printer">Printer</TabsTrigger>
          <TabsTrigger value="devices">Devices & Sync</TabsTrigger>
          <TabsTrigger value="app">Download App</TabsTrigger>
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="backup">Backup</TabsTrigger>
        </TabsList>

        {/* Shop Profile */}
        <TabsContent value="shop">
          <Card>
            <CardHeader><CardTitle>Shop Profile</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-medium text-text-secondary block mb-1.5">Shop Name</label>
                  <Input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="My Nuts Shop" />
                </div>
                <div>
                  <label className="text-xs font-medium text-text-secondary block mb-1.5">Phone</label>
                  <Input value={shopPhone} onChange={(e) => setShopPhone(e.target.value)} placeholder="+91 ..." />
                </div>
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Address</label>
                <Input value={shopAddress} onChange={(e) => setShopAddress(e.target.value)} placeholder="123 Main Street, City" />
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Receipt Footer</label>
                <Input value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} placeholder="Thank You! Visit Again" />
              </div>
              <Button onClick={saveSettings} loading={saving} variant="primary">
                <Save className="h-4 w-4 mr-1" />
                {saved ? "Saved!" : "Save Changes"}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Billing Settings */}
        <TabsContent value="billing">
          <Card>
            <CardHeader><CardTitle>Billing Settings</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="p-3 bg-status-warning-bg rounded-md text-xs text-status-warning">
                <strong>Rounding rule:</strong> All prices are rounded up to the nearest ₹10. This cannot be disabled.
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Bill Number Prefix</label>
                <Input defaultValue="POS01" className="max-w-32" />
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Default Payment Method</label>
                <select className="h-9 w-full max-w-48 px-3 text-sm border border-border rounded bg-bg-card focus:outline-none focus:ring-2 focus:ring-olive">
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Change Analytics PIN</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={analyticsPin}
                    onChange={(e) => setAnalyticsPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    className="max-w-32 tracking-widest text-center text-lg"
                    placeholder="New PIN"
                    autoComplete="new-password"
                  />
                  <Button size="sm" variant="primary" onClick={saveAnalyticsPin} loading={savingPin} disabled={!/^\d{4}$/.test(analyticsPin)}>
                    <Save className="h-4 w-4 mr-1" />
                    {pinSaved ? "Saved!" : "Save PIN"}
                  </Button>
                </div>
                <p className="text-xs text-text-muted mt-1">Required to access the analytics dashboard.</p>
              </div>
              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Change Admin Access Password</label>
                <div className="flex items-center gap-2">
                  <Input
                    type="password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="max-w-44"
                    placeholder="New password (min 4)"
                    autoComplete="new-password"
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={saveAdminPassword}
                    loading={savingAdminPw}
                    disabled={adminPassword.trim().length < 4}
                  >
                    <Save className="h-4 w-4 mr-1" />
                    {adminPwSaved ? "Saved!" : "Save Password"}
                  </Button>
                </div>
                <p className="text-xs text-text-muted mt-1">
                  Protects Admin Access (Dashboard, Analytics, Products, Inventory &amp; Settings). Default: 1234.
                </p>
              </div>
              <div className="p-3 bg-bg-secondary rounded-md text-xs text-text-secondary">
                <p className="font-medium text-text-primary mb-1">Tax Configuration</p>
                <p>No tax rate is configured. Taxes are not applied by default. Contact your accountant before enabling tax on retail transactions.</p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Printer Settings */}
        <TabsContent value="printer">
          <Card>
            <CardHeader><CardTitle>Printer Settings</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-status-error-bg rounded-md">
                <Bluetooth className="h-5 w-5 text-status-error" />
                <div>
                  <p className="text-sm font-medium text-status-error">No printer connected</p>
                  <p className="text-xs text-status-error/80">Connect a Bluetooth thermal printer via the Android connector app</p>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Paper Width</label>
                <div className="flex gap-2">
                  {["58mm", "80mm"].map((w) => (
                    <button key={w} className="px-3 py-1.5 text-xs border border-border rounded hover:border-olive transition-colors">
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-text-secondary block mb-1.5">Printer Transport</label>
                <select className="h-9 w-full max-w-64 px-3 text-sm border border-border rounded bg-bg-card focus:outline-none focus:ring-2 focus:ring-olive">
                  <option value="android">Android Native Bluetooth</option>
                  <option value="web_bluetooth">Web Bluetooth (BLE)</option>
                  <option value="browser">Browser Print (PDF)</option>
                  <option value="mock">Mock (Testing)</option>
                </select>
              </div>

              <div className="flex gap-2">
                <Button size="sm" variant="outline">
                  <Printer className="h-4 w-4 mr-1" /> Test Print
                </Button>
                <Button size="sm" variant="outline">
                  <RefreshCw className="h-4 w-4 mr-1" /> Reconnect
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Devices */}
        <TabsContent value="devices">
          <Card>
            <CardHeader><CardTitle>Device & Synchronization</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: "Device ID", value: deviceId },
                  { label: "Last Sync", value: lastSync },
                  { label: "Pending Orders", value: pendingOrders },
                  { label: "Failed Operations", value: failedOps },
                ].map((item) => (
                  <div key={item.label} className="p-3 bg-bg-secondary rounded-md">
                    <p className="text-xs text-text-secondary">{item.label}</p>
                    <p className="text-sm font-medium text-text-primary">{item.value}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="primary" onClick={triggerSync} loading={syncing}>
                  <RefreshCw className={`h-4 w-4 mr-1 ${syncing ? "animate-spin" : ""}`} />
                  {syncing ? "Syncing…" : "Sync Now"}
                </Button>
                <Button size="sm" variant="outline" onClick={loadDeviceInfo}>
                  Refresh
                </Button>
                {stuckItems.length > 0 && (
                  <Button size="sm" variant="destructive" onClick={clearStuckQueue}>
                    Clear Stuck ({stuckItems.length})
                  </Button>
                )}
              </div>

              {stuckItems.length > 0 && (
                <div className="border border-border rounded-lg divide-y divide-border overflow-hidden">
                  {stuckItems.map((item) => {
                    let billNum = item.local_id?.slice(0, 8);
                    try {
                      billNum = JSON.parse(item.payload)?.bill_number ?? billNum;
                    } catch {}
                    return (
                      <div key={item.id ?? item.local_id} className="p-3 bg-bg-secondary/40 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-text-primary">{billNum}</span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                            {item.status} · retry {item.retry_count ?? 0}
                          </span>
                        </div>
                        {item.error_message && (
                          <p className="text-red-600 break-words">{item.error_message}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Download App (Offline Android & Desktop) */}
        <TabsContent value="app">
          <InstallAppCard />
        </TabsContent>

        {/* Staff */}
        <TabsContent value="staff">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                Staff Accounts
                <Button size="sm" variant="primary"><span>+ Add Staff</span></Button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-text-muted text-center py-4">No staff accounts configured. Add staff via Supabase Auth.</p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Backup */}
        <TabsContent value="backup">
          <BackupTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
