"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import {
  ArrowLeft, Database, RefreshCw, HardDrive, ShoppingBag, ShieldCheck,
  Sparkles, Cpu, Download, FolderOpen, Archive, CheckCircle2, AlertTriangle,
  Zap, Upload, Lock, Eye, EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { formatPaise } from "@/lib/pricing/calculations";
import { getTodayIST } from "@/lib/timezone/ist";
import { useToast } from "@/components/ui/toast-provider";

type TabKey = "overview" | "worker" | "export" | "open_archive" | "backups";

interface DbStatsResponse {
  ok: boolean;
  storage: {
    usedMb: number;
    quotaMb: number;
    remainingMb: number;
    usedPercent: number;
    measuredBy: "pg_size" | "row_estimate";
    health: "HEALTHY" | "WARNING" | "CRITICAL";
  };
  orders: {
    total: number;
    active: number;
    completed: number;
    cancelled: number;
  };
  tables: Array<{
    name: string;
    category: string;
    retention: string;
    rows: number;
    estBytes: number;
  }>;
}

interface ArchiveEntry {
  id: string;
  createdAt: string;
  ordersCount: number;
  sizeKb: number;
}

const ARCHIVE_LOG_KEY = "magilchi_archive_history";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// AES-GCM-256 encryption / decryption helpers for .scarchive files
async function deriveAesKey(passphrase: string, salt: Uint8Array, usage: KeyUsage[]) {
  const keyMat = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 100_000, hash: "SHA-256" },
    keyMat,
    { name: "AES-GCM", length: 256 },
    false,
    usage
  );
}

async function encryptScarchive(payload: object, passphrase: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, ["encrypt"]);
  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const toB64 = (u8: Uint8Array) => btoa(String.fromCharCode(...u8));
  return JSON.stringify({
    format: "MAGILCHI_SCARCHIVE_V1",
    alg: "AES-256-GCM",
    kdf: "PBKDF2-SHA256-100000",
    salt: toB64(salt),
    iv: toB64(iv),
    ciphertext: toB64(new Uint8Array(cipherBuf)),
  });
}

async function decryptScarchive(fileText: string, passphrase: string): Promise<any> {
  const parsed = JSON.parse(fileText);
  if (parsed.format !== "MAGILCHI_SCARCHIVE_V1") {
    // Support plain JSON fallback if opened
    if (parsed.data || parsed.orders) return parsed;
    throw new Error("Unsupported archive format");
  }
  const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const salt = fromB64(parsed.salt);
  const iv = fromB64(parsed.iv);
  const cipher = fromB64(parsed.ciphertext);
  const key = await deriveAesKey(passphrase, salt, ["decrypt"]);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, cipher);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

export default function DataManagementPage() {
  const { success, error: showError } = useToast();
  const [tab, setTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DbStatsResponse | null>(null);
  const [archiveHistory, setArchiveHistory] = useState<ArchiveEntry[]>([]);

  // Worker telemetry state
  const [telemetry, setTelemetry] = useState<any>(null);
  const [checkingTelemetry, setCheckingTelemetry] = useState(false);

  // Export & Archive state
  const today = getTodayIST();
  const threeMonthsAgo = new Date(Date.now() - 90 * 86400_000).toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(threeMonthsAgo);
  const [endDate, setEndDate] = useState(today);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<{
    eligibleOrders: any[];
    lineItemsCount: number;
    invoicesCount: number;
    totalPaise: number;
    estBytes: number;
    excludedActive: number;
    excludedUnpaid: number;
  }>({
    eligibleOrders: [],
    lineItemsCount: 0,
    invoicesCount: 0,
    totalPaise: 0,
    estBytes: 0,
    excludedActive: 0,
    excludedUnpaid: 0,
  });
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [exporting, setExporting] = useState(false);

  // Open Previous Archive state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [pendingArchiveText, setPendingArchiveText] = useState<string | null>(null);
  const [pendingFileName, setPendingFileName] = useState<string>("");
  const [decryptPassphrase, setDecryptPassphrase] = useState("");
  const [showDecryptPw, setShowDecryptPw] = useState(false);
  const [decrypting, setDecrypting] = useState(false);
  const [openedArchive, setOpenedArchive] = useState<any | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/db-stats", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load DB stats");
      setStats(data);
    } catch (e: any) {
      showError(e?.message ?? "Failed to fetch storage stats");
    } finally {
      setLoading(false);
    }
  }, [showError]);

  const checkWorkerTelemetry = useCallback(async () => {
    setCheckingTelemetry(true);
    try {
      const res = await fetch("/api/admin/worker-telemetry", { cache: "no-store" });
      const data = await res.json();
      setTelemetry(data);
    } catch {
      setTelemetry({ configured: false, accountId: "490f0cc59c5f78a44dbde088878e20c2" });
    } finally {
      setCheckingTelemetry(false);
    }
  }, []);

  const loadArchivePreview = useCallback(async () => {
    if (!startDate || !endDate) return;
    setPreviewLoading(true);
    try {
      const supabase = createClient();
      const startIso = new Date(startDate + "T00:00:00+05:30").toISOString();
      const endIso = new Date(endDate + "T23:59:59+05:30").toISOString();

      const { data: rawOrders } = await supabase
        .from("orders")
        .select("*, order_items(*), payments(*)")
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false });

      const all = (rawOrders ?? []) as any[];
      const eligible = all.filter((o) => o.status === "completed" && o.payment_status === "paid");
      const excludedActive = all.filter((o) => o.status !== "completed" && o.status !== "cancelled").length;
      const excludedUnpaid = all.filter((o) => o.status === "completed" && o.payment_status !== "paid").length;

      let lineItemsCount = 0;
      let invoicesCount = 0;
      let totalPaise = 0;
      for (const o of eligible) {
        lineItemsCount += o.order_items?.length ?? 0;
        invoicesCount += o.payments?.length ?? 0;
        totalPaise += o.grand_total_paise ?? 0;
      }
      const estBytes = new Blob([JSON.stringify(eligible)]).size;

      setPreviewData({
        eligibleOrders: eligible,
        lineItemsCount,
        invoicesCount,
        totalPaise,
        estBytes,
        excludedActive,
        excludedUnpaid,
      });
    } catch (e: any) {
      showError("Preview failed: " + (e?.message ?? "Unknown error"));
    } finally {
      setPreviewLoading(false);
    }
  }, [startDate, endDate, showError]);

  useEffect(() => {
    loadStats();
    checkWorkerTelemetry();
    try {
      const raw = localStorage.getItem(ARCHIVE_LOG_KEY);
      if (raw) setArchiveHistory(JSON.parse(raw));
    } catch {}
  }, [loadStats, checkWorkerTelemetry]);

  useEffect(() => {
    if (tab === "export") {
      loadArchivePreview();
    }
  }, [tab, loadArchivePreview]);

  async function handleDownloadScarchive() {
    if (passphrase.length < 6) {
      showError("Passphrase must be at least 6 characters");
      return;
    }
    if (passphrase !== confirmPassphrase) {
      showError("Passphrases do not match");
      return;
    }
    if (previewData.eligibleOrders.length === 0) {
      showError("No eligible completed & paid orders in selected range");
      return;
    }

    setExporting(true);
    try {
      const payload = {
        exported_at: new Date().toISOString(),
        store: "MAGILCHI STORES",
        range: { startDate, endDate },
        summary: {
          ordersCount: previewData.eligibleOrders.length,
          lineItemsCount: previewData.lineItemsCount,
          invoicesCount: previewData.invoicesCount,
          totalPaise: previewData.totalPaise,
        },
        orders: previewData.eligibleOrders,
      };

      const encrypted = await encryptScarchive(payload, passphrase);
      const blob = new Blob([encrypted], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `magilchi-archive-${startDate}-to-${endDate}.scarchive`;
      a.click();
      URL.revokeObjectURL(url);

      const entry: ArchiveEntry = {
        id: `arc_${Date.now()}`,
        createdAt: new Date().toISOString(),
        ordersCount: previewData.eligibleOrders.length,
        sizeKb: Math.max(1, Math.round(blob.size / 1024)),
      };
      const next = [entry, ...archiveHistory].slice(0, 20);
      setArchiveHistory(next);
      localStorage.setItem(ARCHIVE_LOG_KEY, JSON.stringify(next));
      setPassphrase("");
      setConfirmPassphrase("");
      success("Encrypted .scarchive file downloaded!");
    } catch (e: any) {
      showError("Encryption failed: " + (e?.message ?? "Unknown error"));
    } finally {
      setExporting(false);
    }
  }

  function handleSelectArchiveFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      setPendingArchiveText(String(reader.result));
      setPendingFileName(file.name);
      setOpenedArchive(null);
      setDecryptPassphrase("");
    };
    reader.readAsText(file);
  }

  async function handleUnlockArchive(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingArchiveText) return;
    setDecrypting(true);
    try {
      const decrypted = await decryptScarchive(pendingArchiveText, decryptPassphrase);
      setOpenedArchive(decrypted);
      success("Archive unlocked locally!");
    } catch {
      showError("Wrong passphrase or corrupted .scarchive file");
    } finally {
      setDecrypting(false);
    }
  }

  const TABS: Array<{ key: TabKey; label: string; icon: React.ElementType }> = [
    { key: "overview", label: "Storage Overview", icon: Database },
    { key: "worker", label: "Worker Monitoring", icon: Cpu },
    { key: "export", label: "Export & Archive", icon: Download },
    { key: "open_archive", label: "Open Previous Archive", icon: FolderOpen },
    { key: "backups", label: "Backups & Recovery", icon: Archive },
  ];

  return (
    <div className="p-4 lg:p-6 max-w-[1380px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border">
        <div className="flex items-center gap-3">
          <Link
            href="/settings"
            className="w-9 h-9 rounded-full border border-border bg-white flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-bg-secondary transition-colors"
            title="Back to Settings"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-text-primary uppercase">
                Data Management
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[11px] font-semibold">
                Manual Archiving
              </span>
            </div>
            <p className="text-xs text-text-muted">
              Monitor database storage, export encrypted business archives, and safely preserve lifetime analytics
            </p>
          </div>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            loadStats();
            checkWorkerTelemetry();
            if (tab === "export") loadArchivePreview();
          }}
          disabled={loading}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Storage Data
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-colors ${
                active
                  ? "bg-[#06483D] text-[#F2E47F]"
                  : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Storage Overview */}
      {tab === "overview" && (
        <div className="space-y-5">
          {loading && !stats ? (
            <div className="py-16 text-center text-sm text-text-muted">Auditing database storage…</div>
          ) : stats && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-text-secondary">
                    <span>Database Storage</span>
                    <span className="w-7 h-7 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
                      <HardDrive className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="text-2xl font-bold text-text-primary tabular-nums">
                    {stats.storage.usedMb} MB
                  </div>
                  <p className="text-[11px] text-text-muted">
                    of {stats.storage.quotaMb.toFixed(1)} MB Free Quota ({stats.storage.usedPercent}% used)
                  </p>
                  <div className="w-full h-1.5 rounded-full bg-bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#00866B]"
                      style={{ width: `${Math.max(2, stats.storage.usedPercent)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-text-muted pt-1">
                    <span>Remaining: {stats.storage.remainingMb} MB</span>
                    <span>{stats.storage.measuredBy === "pg_size" ? "Measured via pg_size" : "Live table audit"}</span>
                  </div>
                </div>

                <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-text-secondary">
                    <span>Orders Stored</span>
                    <span className="w-7 h-7 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
                      <ShoppingBag className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="text-2xl font-bold text-text-primary tabular-nums">
                    {stats.orders.total}
                  </div>
                  <p className="text-[11px] text-text-muted">
                    {stats.orders.active} active • {stats.orders.completed} completed
                  </p>
                  <div className="pt-2 border-t border-border/60 text-[11px] text-text-secondary">
                    {stats.orders.completed} completed orders eligible for archive
                  </div>
                </div>

                <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-text-secondary">
                    <span>Archive History</span>
                    <span className="w-7 h-7 rounded-full bg-bg-secondary text-olive flex items-center justify-center">
                      <ShieldCheck className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="text-2xl font-bold text-text-primary tabular-nums">
                    {archiveHistory.length}
                  </div>
                  <p className="text-[11px] text-text-muted">
                    {archiveHistory.length} exported • 0 purged
                  </p>
                  <div className="pt-2 border-t border-border/60 text-[11px] text-text-secondary">
                    {archiveHistory.length === 0
                      ? "No archives generated yet"
                      : `Latest: ${new Date(archiveHistory[0].createdAt).toLocaleDateString("en-IN")}`}
                  </div>
                </div>

                <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-text-secondary">
                    <span>Database Health</span>
                    <span className="w-7 h-7 rounded-full bg-purple-50 text-purple-600 flex items-center justify-center">
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  <div className="pt-1">
                    <span
                      className={`inline-flex px-3 py-1 rounded-full text-xs font-bold ${
                        stats.storage.health === "HEALTHY"
                          ? "bg-bg-secondary text-olive"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {stats.storage.health}
                    </span>
                  </div>
                  <p className="text-xs text-text-secondary pt-1">
                    Database storage is well within safe operational limits.
                  </p>
                </div>
              </div>

              <div className="bg-white border border-border rounded-2xl shadow-card overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-text-primary">Public Database Tables Breakdown</h2>
                    <p className="text-xs text-text-muted">
                      Detailed record counts, storage consumption, and retention classification
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-text-secondary">
                    {stats.tables.length} tables audited
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                        <th className="py-2.5 px-5 text-left">Table Name</th>
                        <th className="py-2.5 px-4 text-left">Domain</th>
                        <th className="py-2.5 px-4 text-right">Records</th>
                        <th className="py-2.5 px-4 text-right">Est. Size</th>
                        <th className="py-2.5 px-5 text-center">Retention</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {stats.tables.map((t) => (
                        <tr key={t.name} className="hover:bg-bg-secondary/30">
                          <td className="py-3 px-5 font-mono text-xs font-semibold text-text-primary">{t.name}</td>
                          <td className="py-3 px-4 text-xs text-text-secondary">{t.category}</td>
                          <td className="py-3 px-4 text-right font-semibold tabular-nums">{t.rows.toLocaleString("en-IN")}</td>
                          <td className="py-3 px-4 text-right text-xs text-text-secondary tabular-nums">{formatBytes(t.estBytes)}</td>
                          <td className="py-3 px-5 text-center">
                            <span className="px-2.5 py-0.5 rounded-full bg-bg-secondary text-[11px] font-medium text-text-secondary">
                              {t.retention}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Worker Monitoring (Screenshot 3) */}
      {tab === "worker" && (
        <div className="bg-white border border-border rounded-2xl p-6 shadow-card space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                <Zap className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-text-primary">Cloudflare Workers Telemetry</h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      telemetry?.connected
                        ? "bg-bg-secondary text-olive"
                        : "bg-amber-50 border border-amber-200 text-amber-700"
                    }`}
                  >
                    {telemetry?.connected ? "CONNECTED" : "SETUP REQUIRED"}
                  </span>
                </div>
                <p className="text-xs text-text-muted mt-0.5">
                  Connect your official read-only Cloudflare API token to stream edge invocations, CPU times, and subrequests.
                </p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={checkWorkerTelemetry} disabled={checkingTelemetry}>
              <RefreshCw className={`h-3.5 w-3.5 ${checkingTelemetry ? "animate-spin" : ""}`} />
              Check Status
            </Button>
          </div>

          {telemetry?.connected ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-bg-secondary border border-border">
                <p className="text-xs text-text-secondary">Active Worker</p>
                <p className="text-base font-bold text-text-primary mt-1">{telemetry.activeWorker?.id ?? "magilchi-nutshop"}</p>
              </div>
              <div className="p-4 rounded-xl bg-bg-secondary border border-border">
                <p className="text-xs text-text-secondary">Account Workers</p>
                <p className="text-base font-bold text-text-primary mt-1">{telemetry.workerCount}</p>
              </div>
              <div className="p-4 rounded-xl bg-bg-secondary border border-border">
                <p className="text-xs text-text-secondary">Last Deployed</p>
                <p className="text-sm font-semibold text-text-primary mt-1">
                  {telemetry.activeWorker?.modifiedOn
                    ? new Date(telemetry.activeWorker.modifiedOn).toLocaleString("en-IN")
                    : "Active"}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#06483D] text-[#F2E47F] text-xs font-bold flex items-center justify-center">
                      1
                    </span>
                    <h3 className="text-sm font-bold text-text-primary">Create Cloudflare Read-Only API Token</h3>
                  </div>
                  <p className="text-xs text-text-secondary">
                    Navigate to your Cloudflare Dashboard → <strong>My Profile → API Tokens → Create Token</strong>.
                  </p>
                  <div className="rounded-xl bg-[#F6F8F5] border border-border p-4 space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                      REQUIRED TOKEN PERMISSIONS:
                    </p>
                    <div className="flex items-center gap-2 text-xs text-text-primary">
                      <CheckCircle2 className="h-3.5 w-3.5 text-olive" />
                      <span>Account &gt; Account Analytics &gt; Read</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-text-primary">
                      <CheckCircle2 className="h-3.5 w-3.5 text-olive" />
                      <span>Account &gt; Workers Scripts &gt; Read</span>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#06483D] text-[#F2E47F] text-xs font-bold flex items-center justify-center">
                      2
                    </span>
                    <h3 className="text-sm font-bold text-text-primary">Add Environment Secret</h3>
                  </div>
                  <p className="text-xs text-text-secondary">
                    Add the token into your server environment variables or Cloudflare Worker secrets. The dashboard will automatically read it.
                  </p>
                  <div className="rounded-xl bg-[#0B0D12] text-xs font-mono p-4 space-y-1.5 text-zinc-400 overflow-x-auto">
                    <div># Cloudflare Account ID:</div>
                    <div className="text-emerald-400">{telemetry?.accountId || "490f0cc59c5f78a44dbde088878e20c2"}</div>
                    <div className="pt-1"># In .env.local or Cloudflare Worker Secrets:</div>
                    <div className="text-sky-400">CLOUDFLARE_API_TOKEN=your_token_here</div>
                  </div>
                </div>
              </div>

              {telemetry?.error && (
                <p className="text-xs text-status-error bg-status-error-bg border border-status-error/20 rounded-xl px-4 py-2.5">
                  {telemetry.error}
                </p>
              )}

              <div className="rounded-xl bg-bg-secondary border border-[#00866B]/25 p-4 flex items-start gap-3">
                <ShieldCheck className="h-4 w-4 text-olive shrink-0 mt-0.5" />
                <div className="text-xs text-text-primary space-y-0.5">
                  <p className="font-bold">Enterprise Security Compliant</p>
                  <p className="text-text-secondary">
                    Cloudflare API tokens are securely read on the server only and are never transmitted to browser clients or stored in frontend memory. Direct printer connector traffic (127.0.0.1) and internal Supabase transactions are isolated.
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 3: Export & Archive (Screenshot 1) */}
      {tab === "export" && (
        <div className="space-y-4">
          {/* Step 1: Select Archival Date Range */}
          <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded-full bg-bg-secondary text-olive text-xs font-bold flex items-center justify-center">
                1
              </span>
              <h2 className="text-sm font-bold text-text-primary">Select Archival Date Range</h2>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">
                  START DATE (IST)
                </label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-48 rounded-full"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">
                  END DATE (IST)
                </label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-48 rounded-full"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                  const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
                  setStartDate(firstPrev.toISOString().slice(0, 10));
                  setEndDate(lastPrev.toISOString().slice(0, 10));
                }}
                className="px-3.5 py-2 rounded-full bg-bg-secondary hover:bg-border text-xs font-semibold text-text-primary transition-colors"
              >
                Last Month
              </button>
              <button
                type="button"
                onClick={() => {
                  setStartDate(`${new Date().getFullYear()}-01-01`);
                  setEndDate(getTodayIST());
                }}
                className="px-3.5 py-2 rounded-full bg-bg-secondary hover:bg-border text-xs font-semibold text-text-primary transition-colors"
              >
                Year to Date
              </button>
            </div>
          </div>

          {/* Step 2: Verified Archival Eligibility Preview */}
          <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-6 h-6 rounded-full bg-bg-secondary text-olive text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <h2 className="text-sm font-bold text-text-primary">Verified Archival Eligibility Preview</h2>
              </div>
              {previewLoading && <span className="text-xs text-text-muted">Checking Supabase…</span>}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl bg-[#F6F8F5] border border-border">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">ELIGIBLE ORDERS</div>
                <div className="text-2xl font-bold text-text-primary tabular-nums mt-1">
                  {previewData.eligibleOrders.length}
                </div>
                <div className="text-[11px] text-olive font-semibold">Completed &amp; Paid</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">RELATED LINE ITEMS</div>
                <div className="text-2xl font-bold text-text-primary tabular-nums mt-1">
                  {previewData.lineItemsCount}
                </div>
                <div className="text-[11px] text-text-muted">Item Details</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">RELATED PAYMENTS</div>
                <div className="text-2xl font-bold text-text-primary tabular-nums mt-1">
                  {previewData.invoicesCount}
                </div>
                <div className="text-[11px] text-text-muted">Settled Bills</div>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-text-muted">TOTAL VALUE (₹)</div>
                <div className="text-2xl font-bold text-[#00866B] tabular-nums mt-1">
                  {formatPaise(previewData.totalPaise)}
                </div>
                <div className="text-[11px] text-text-muted">Est. Size: {formatBytes(previewData.estBytes)}</div>
              </div>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <strong>Safety Guardrail Active:</strong> {previewData.excludedActive} active orders and {previewData.excludedUnpaid} unpaid orders in this date range are strictly excluded from archival to protect live operations.
              </span>
            </div>
          </div>

          {/* Step 3: Archive Encryption & Download */}
          <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-4">
            <div className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-bg-secondary text-olive text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <div>
                <h2 className="text-sm font-bold text-text-primary">Archive Encryption &amp; Download</h2>
                <p className="text-xs text-text-muted">
                  Protected with AES-GCM-256 authenticated encryption. Choose a passphrase to unlock this file in the future.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">
                  ARCHIVE PASSPHRASE (MIN 6 CHARACTERS)
                </label>
                <Input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Enter strong passphrase..."
                  className="rounded-full"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-text-muted mb-1">
                  CONFIRM ARCHIVE PASSPHRASE
                </label>
                <Input
                  type="password"
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  placeholder="Re-enter passphrase..."
                  className="rounded-full"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                variant="primary"
                onClick={handleDownloadScarchive}
                loading={exporting}
                disabled={passphrase.length < 6 || passphrase !== confirmPassphrase || previewData.eligibleOrders.length === 0}
                className="rounded-full px-6"
              >
                <Download className="h-4 w-4" />
                Download Secure .scarchive File
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Open Previous Archive (Screenshot 2) */}
      {tab === "open_archive" && (
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const file = e.dataTransfer.files?.[0];
              if (file) handleSelectArchiveFile(file);
            }}
            className={`bg-white rounded-2xl border-2 border-dashed p-12 text-center transition-colors ${
              dragOver ? "border-olive bg-bg-secondary/50" : "border-border"
            }`}
          >
            <div className="w-12 h-12 rounded-full bg-bg-secondary text-olive flex items-center justify-center mx-auto mb-3">
              <Upload className="h-5 w-5" />
            </div>
            <h3 className="text-base font-bold text-text-primary">
              Drag and drop your .scarchive file here
            </h3>
            <p className="text-xs text-text-muted max-w-md mx-auto mt-1 mb-4">
              Open historical archives directly in your browser. Records are viewed locally and are NOT uploaded or imported to Supabase.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".scarchive,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleSelectArchiveFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-5 py-2.5 rounded-full bg-[#06483D] hover:bg-[#095c4e] text-[#F2E47F] text-xs font-semibold transition-colors"
            >
              Choose File
            </button>
          </div>

          {pendingArchiveText && !openedArchive && (
            <form
              onSubmit={handleUnlockArchive}
              className="bg-white border border-border rounded-2xl p-5 shadow-card max-w-md mx-auto space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-text-primary">
                <Lock className="h-4 w-4 text-olive" />
                Unlock {pendingFileName}
              </div>
              <div className="relative">
                <Input
                  type={showDecryptPw ? "text" : "password"}
                  value={decryptPassphrase}
                  onChange={(e) => setDecryptPassphrase(e.target.value)}
                  placeholder="Enter archive passphrase..."
                  required
                  autoFocus
                  className="pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowDecryptPw(!showDecryptPw)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted"
                >
                  {showDecryptPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              <Button type="submit" variant="primary" className="w-full" loading={decrypting}>
                Decrypt &amp; View Locally
              </Button>
            </form>
          )}

          {openedArchive && (
            <div className="bg-white border border-border rounded-2xl p-5 shadow-card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <h3 className="text-sm font-bold text-text-primary">
                    {pendingFileName} — {openedArchive.store ?? "MAGILCHI STORES"}
                  </h3>
                  <p className="text-xs text-text-muted">
                    Exported: {new Date(openedArchive.exported_at).toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="text-sm font-bold text-olive tabular-nums">
                  {openedArchive.orders?.length ?? 0} Orders • {formatPaise(openedArchive.summary?.totalPaise ?? 0)}
                </div>
              </div>
              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-text-muted uppercase">
                      <th className="py-2 px-3 text-left">Bill No</th>
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 px-3 text-left">Method</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {(openedArchive.orders ?? []).map((o: any) => (
                      <tr key={o.id ?? o.bill_number}>
                        <td className="py-2 px-3 font-mono font-semibold">{o.bill_number}</td>
                        <td className="py-2 px-3 text-text-secondary">
                          {new Date(o.created_at).toLocaleString("en-IN")}
                        </td>
                        <td className="py-2 px-3 uppercase">{o.payment_method ?? "—"}</td>
                        <td className="py-2 px-3 text-right font-bold tabular-nums">
                          {formatPaise(o.grand_total_paise ?? 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: Backups & Recovery */}
      {tab === "backups" && (
        <div className="bg-white border border-border rounded-2xl p-6 shadow-card flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-text-primary">Encrypted Backups &amp; Recovery</h2>
            <p className="text-xs text-text-secondary mt-1">
              Create AES-256 encrypted backups or restore data in Settings → Backup.
            </p>
          </div>
          <Link href="/settings">
            <Button variant="primary">Open Encrypted Backup</Button>
          </Link>
        </div>
      )}
    </div>
  );
}
