"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  ComposedChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, ResponsiveContainer, Tooltip as RechartsTooltip,
} from "recharts";
import { ChartConfig, ChartContainer, ChartTooltip } from "@/components/ui/line-charts-9";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { formatPaise, formatWeight } from "@/lib/pricing/calculations";
import { getDateRangeBoundaries, getTodayIST } from "@/lib/timezone/ist";
import {
  Lock, Download, TrendingUp, ShoppingBag, Banknote,
  Smartphone, Activity, BarChart3, Search, Filter,
} from "lucide-react";
import { useToast } from "@/components/ui/toast-provider";

type Period = "today" | "yesterday" | "week" | "30days" | "month" | "year" | "custom";
type SortKey = "revenue" | "count" | "weight";
type ChartMode = "waveform" | "bars";

const waveformChartConfig = {
  value: {
    label: "Sales",
    color: "#A855F7",
  },
} satisfies ChartConfig;

async function verifyPinRequest(pin: string): Promise<{ ok: boolean; error?: string; locked?: boolean; attemptsRemaining?: number }> {
  try {
    const res = await fetch("/api/analytics/verify-pin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin }),
    });
    const data = await res.json();
    if (res.ok) return { ok: true };
    return { ok: false, error: data.error, locked: data.locked, attemptsRemaining: data.attemptsRemaining };
  } catch {
    const hash = typeof window !== "undefined" ? localStorage.getItem("analytics_pin_hash") : null;
    const salt = typeof window !== "undefined" ? localStorage.getItem("analytics_pin_salt") : null;
    if (!hash || !salt) {
      return { ok: pin === "1234", error: pin === "1234" ? undefined : "Incorrect PIN (offline)" };
    }
    try {
      const enc = new TextEncoder();
      const saltBytes = new Uint8Array(salt.match(/.{2}/g)!.map((b) => parseInt(b, 16)));
      const keyMaterial = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
      const bits = await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt: saltBytes, iterations: 100_000, hash: "SHA-256" },
        keyMaterial,
        256
      );
      const derived = Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
      return { ok: derived === hash, error: derived === hash ? undefined : "Incorrect PIN (offline)" };
    } catch {
      return { ok: false, error: "PIN verification failed" };
    }
  }
}

function PINGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [locked, setLocked] = useState(false);
  const [verifying, setVerifying] = useState(false);

  async function handleDigit(d: string) {
    if (locked || verifying) return;
    const next = pin + d;
    if (next.length <= 4) {
      setPin(next);
      setErrorMsg("");
      if (next.length === 4) {
        setVerifying(true);
        const result = await verifyPinRequest(next);
        setVerifying(false);
        if (result.ok) {
          onUnlock();
        } else {
          setErrorMsg(result.error ?? "Incorrect PIN");
          if (result.locked) setLocked(true);
          setTimeout(() => { setPin(""); setErrorMsg(""); setLocked(false); }, 1500);
        }
      }
    }
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] p-8">
      <div className="w-full max-w-xs space-y-6 bg-white border border-border rounded-2xl p-6 shadow-card">
        <div className="text-center">
          <Lock className="h-10 w-10 text-olive mx-auto mb-3" />
          <h2 className="text-lg font-bold text-text-primary">Analytics PIN</h2>
          <p className="text-xs text-text-secondary mt-1">Enter your 4-digit analytics PIN</p>
        </div>
        <div className="flex justify-center gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`w-10 h-10 rounded-full border-2 flex items-center justify-center text-xl transition-all ${
                pin.length > i
                  ? errorMsg
                    ? "border-status-error bg-status-error/20"
                    : "border-olive bg-olive/20"
                  : "border-border"
              }`}
            >
              {pin.length > i ? "●" : ""}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((d, i) => (
            <button
              key={i}
              onClick={() => {
                if (d === "⌫") { setPin((p) => p.slice(0, -1)); setErrorMsg(""); }
                else if (d) handleDigit(d);
              }}
              disabled={!d || locked || verifying}
              className={`h-14 rounded-xl text-lg font-semibold transition-colors ${
                d === "⌫"
                  ? "bg-bg-secondary text-text-secondary hover:bg-border"
                  : d
                    ? "bg-bg-card border border-border hover:bg-bg-secondary active:scale-95 text-text-primary disabled:opacity-50"
                    : "invisible"
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        {verifying && <p className="text-center text-xs text-text-secondary">Verifying…</p>}
        {errorMsg && <p className="text-center text-xs text-status-error">{errorMsg}</p>}
      </div>
    </div>
  );
}

interface WaveformTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: { date: string; value: number; cash: number; upi: number } }>;
}

const DarkWaveformTooltip = ({ active, payload }: WaveformTooltipProps) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-[#151822] border border-purple-500/40 rounded-lg px-3 py-2 shadow-xl text-white">
      <div className="text-[11px] text-zinc-400 mb-0.5">{d.date}</div>
      <div className="flex items-center gap-2">
        <span className="text-sm font-bold tabular-nums">{formatPaise(d.value)}</span>
      </div>
    </div>
  );
};

const PaymentBarsTooltip = ({ active, payload }: WaveformTooltipProps) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-[#111318] border border-zinc-800 rounded-xl px-3.5 py-2.5 shadow-xl text-white min-w-[165px]">
      <div className="text-xs font-semibold text-zinc-200 mb-2">{d.date}</div>
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Cash:
          </span>
          <span className="font-bold tabular-nums text-white">{formatPaise(d.cash)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-blue-400">
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            Online/UPI:
          </span>
          <span className="font-bold tabular-nums text-white">{formatPaise(d.upi)}</span>
        </div>
      </div>
    </div>
  );
};

export default function AnalyticsPage() {
  const { error: showError } = useToast();
  const [unlocked, setUnlocked] = useState(false);
  const [period, setPeriod] = useState<Period>("30days");
  const [activeTab, setActiveTab] = useState<"sales" | "payments">("sales");
  const [chartMode, setChartMode] = useState<ChartMode>("waveform");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("revenue");
  const [catFilter, setCatFilter] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState("");

  async function loadAnalytics() {
    setLoading(true);
    try {
      const supabase = createClient();
      let start: Date, end: Date;

      if (period === "custom") {
        if (!customStart || !customEnd) return;
        start = new Date(customStart + "T00:00:00+05:30");
        end = new Date(customEnd + "T23:59:59+05:30");
      } else {
        const bounds = getDateRangeBoundaries(period as Exclude<Period, "custom">);
        start = bounds.start;
        end = bounds.end;
      }

      const [{ data: rawOrders }, { data: prodCatalog }] = await Promise.all([
        supabase
          .from("orders")
          .select(
            "grand_total_paise, amount_outstanding_paise, created_at, order_items(product_name_snapshot, category_name_snapshot, quantity_grams, final_amount_paise), payments(method, amount_paise)"
          )
          .eq("status", "completed")
          .gte("created_at", start.toISOString())
          .lt("created_at", end.toISOString())
          .order("created_at"),
        supabase
          .from("products")
          .select("name, categories(name)"),
      ]);

      const productCategoryMap: Record<string, string> = {};
      for (const prod of (prodCatalog ?? []) as any[]) {
        if (prod.name && prod.categories?.name) {
          productCategoryMap[prod.name] = prod.categories.name;
        }
      }

      // Fetch previous period total for real Change %
      const spanMs = end.getTime() - start.getTime();
      const prevStart = new Date(start.getTime() - spanMs);
      const { data: prevOrders } = await supabase
        .from("orders")
        .select("grand_total_paise")
        .eq("status", "completed")
        .gte("created_at", prevStart.toISOString())
        .lt("created_at", start.toISOString());
      const prevGross = (prevOrders ?? []).reduce((sum: number, o: any) => sum + (o.grand_total_paise ?? 0), 0);

      const orders = (rawOrders ?? []) as any[];
      let grossSales = 0, cashTotal = 0, upiTotal = 0, creditTotal = 0, totalWeight = 0, totalUnits = 0;
      const productMap: Record<string, any> = {};
      const catStatsMap: Record<string, { name: string; revenue: number; count: number }> = {};

      // Build zero-filled buckets so the graph ALWAYS spans the entire time axis
      const HOUR_LABELS = ["12am", "2am", "4am", "6am", "8am", "10am", "12pm", "2pm", "4pm", "6pm", "8pm", "10pm"];
      const diffDays = spanMs / (1000 * 60 * 60 * 24);
      const waveformBuckets: Array<{ date: string; value: number; cash: number; upi: number }> = [];
      let bucketIndexFn: (d: Date) => number;

      if (period === "today" || period === "yesterday" || diffDays <= 1.1) {
        HOUR_LABELS.forEach((lbl) => waveformBuckets.push({ date: lbl, value: 0, cash: 0, upi: 0 }));
        bucketIndexFn = (d: Date) => {
          const istHour = Number(
            new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(d)
          ) % 24;
          return Math.min(11, Math.floor(istHour / 2));
        };
      } else if (period === "week") {
        for (let i = 0; i < 7; i++) {
          const dt = new Date(start.getTime() + i * 86400_000);
          waveformBuckets.push({
            date: dt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", month: "short", day: "2-digit" }),
            value: 0, cash: 0, upi: 0,
          });
        }
        bucketIndexFn = (d: Date) => Math.max(0, Math.min(6, Math.floor((d.getTime() - start.getTime()) / 86400_000)));
      } else if (period === "year") {
        for (let i = 0; i < 12; i++) {
          const dt = new Date(start.getFullYear(), start.getMonth() + i, 1);
          waveformBuckets.push({
            date: dt.toLocaleDateString("en-IN", { month: "short" }),
            value: 0, cash: 0, upi: 0,
          });
        }
        bucketIndexFn = (d: Date) => Math.max(0, Math.min(11, (d.getFullYear() - start.getFullYear()) * 12 + (d.getMonth() - start.getMonth())));
      } else {
        // 30days / month / custom: 10 evenly spaced buckets (clean axis like reference)
        const numBuckets = Math.min(10, Math.max(2, Math.ceil(diffDays)));
        const bucketMs = spanMs / numBuckets;
        for (let i = 0; i < numBuckets; i++) {
          const dt = new Date(start.getTime() + i * bucketMs);
          waveformBuckets.push({
            date: dt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", month: "short", day: "2-digit" }),
            value: 0, cash: 0, upi: 0,
          });
        }
        bucketIndexFn = (d: Date) => Math.max(0, Math.min(numBuckets - 1, Math.floor((d.getTime() - start.getTime()) / bucketMs)));
      }

      for (const order of orders) {
        grossSales += order.grand_total_paise;
        const ot = new Date(order.created_at);
        const idx = bucketIndexFn(ot);
        waveformBuckets[idx].value += order.grand_total_paise;

        for (const p of order.payments ?? []) {
          if (p.method === "cash") {
            cashTotal += p.amount_paise;
            waveformBuckets[idx].cash += p.amount_paise;
          } else if (p.method === "upi") {
            upiTotal += p.amount_paise;
            waveformBuckets[idx].upi += p.amount_paise;
          }
        }
        creditTotal += order.amount_outstanding_paise ?? 0;

        for (const item of order.order_items ?? []) {
          totalWeight += item.quantity_grams;
          totalUnits += 1;
          const key = item.product_name_snapshot;
          const rawCat = typeof item.category_name_snapshot === "string" ? item.category_name_snapshot.trim() : "";
          const catName = rawCat || productCategoryMap[key] || "Uncategorized";
          if (!productMap[key]) {
            productMap[key] = {
              name: key,
              category: catName,
              revenue: 0,
              weight: 0,
              count: 0,
            };
          }
          productMap[key].revenue += item.final_amount_paise;
          productMap[key].weight += item.quantity_grams;
          productMap[key].count += 1;

          if (!catStatsMap[catName]) catStatsMap[catName] = { name: catName, revenue: 0, count: 0 };
          catStatsMap[catName].revenue += item.final_amount_paise;
          catStatsMap[catName].count += 1;
        }
      }

      const allProducts = Object.values(productMap);
      const catStats = Object.values(catStatsMap).sort((a, b) => b.revenue - a.revenue);
      const paymentData = [
        { name: "Online / UPI", value: upiTotal, color: "#2563EB" },
        { name: "Cash in Drawer", value: cashTotal, color: "#059669" },
        ...(creditTotal > 0 ? [{ name: "Credit", value: creditTotal, color: "#D97706" }] : []),
      ];
      const waveform = waveformBuckets;
      const peakVal = waveform.length ? Math.max(...waveform.map((w) => w.value)) : 0;
      const lowVal = waveform.length ? Math.min(...waveform.map((w) => w.value)) : 0;
      const peakDate = waveform.find((w) => w.value === peakVal)?.date ?? "";
      const changePct = prevGross > 0
        ? Math.round(((grossSales - prevGross) / prevGross) * 100)
        : grossSales > 0
          ? 100
          : 0;

      setData({
        grossSales,
        cashTotal,
        upiTotal,
        creditTotal,
        totalWeight,
        totalUnits,
        allProducts,
        catStats,
        paymentData,
        waveform,
        peakVal,
        lowVal,
        peakDate,
        changePct,
        totalBills: orders.length,
        avgOrder: orders.length > 0 ? Math.round(grossSales / orders.length) : 0,
      });
    } catch (e: any) {
      showError("Load failed: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setCustomEnd(getTodayIST());
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    if (period === "custom" && (!customStart || !customEnd)) return;
    loadAnalytics();
  }, [period, customStart, customEnd, unlocked]);

  const filteredProducts = useMemo(() => {
    if (!data) return [];
    return [...data.allProducts]
      .filter((p: any) => (!catFilter || p.category === catFilter))
      .filter((p: any) => !productSearch || p.name.toLowerCase().includes(productSearch.toLowerCase()))
      .sort((a: any, b: any) => b[sortKey] - a[sortKey]);
  }, [data, catFilter, productSearch, sortKey]);

  if (!unlocked) return <PINGate onUnlock={() => setUnlocked(true)} />;

  const PERIODS: { key: Period; label: string; short: string }[] = [
    { key: "today", label: "Today (1D)", short: "Today" },
    { key: "yesterday", label: "Yesterday", short: "Yesterday" },
    { key: "week", label: "Week (7D)", short: "7 Days" },
    { key: "30days", label: "30 Days (1M)", short: "30 Days" },
    { key: "year", label: "Year (1Y)", short: "1 Year" },
    { key: "custom", label: "Custom", short: "Custom" },
  ];

  const activePeriodLabel = PERIODS.find((p) => p.key === period)?.short ?? "30 Days";
  const topCategory = data?.catStats?.[0] ?? null;
  const totalPayValue = (data?.upiTotal ?? 0) + (data?.cashTotal ?? 0) + (data?.creditTotal ?? 0);
  const upiPct = totalPayValue > 0 ? Math.round(((data?.upiTotal ?? 0) / totalPayValue) * 100) : 0;
  const cashPct = totalPayValue > 0 ? Math.round(((data?.cashTotal ?? 0) / totalPayValue) * 100) : 0;

  function exportCSV() {
    if (!filteredProducts.length) return;
    const header = "Product,Category,Revenue (INR),Weight (kg),Units\n";
    const rows = filteredProducts
      .map((p: any) => `"${p.name}","${p.category}",${(p.revenue / 100).toFixed(2)},${(p.weight / 1000).toFixed(3)},${p.count}`)
      .join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `analytics_${period}_${getTodayIST()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="p-4 lg:p-6 space-y-5 max-w-[1480px] mx-auto">
      {/* Greeting & Tabs + Date Range */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-text-primary tracking-tight">
            Good morning, Magilchi Nut
          </h2>
          <Button size="sm" variant="outline" onClick={exportCSV} disabled={!filteredProducts.length}>
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-0">
          {/* Left mode tabs */}
          <div className="flex items-center gap-5">
            {(["sales", "payments"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-2.5 text-sm font-medium capitalize border-b-2 transition-colors ${
                  activeTab === tab
                    ? "border-brand-brown text-text-primary"
                    : "border-transparent text-text-muted hover:text-text-primary"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* Right date range underline tabs */}
          <div className="flex flex-wrap items-center gap-4">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                onClick={() => setPeriod(p.key)}
                className={`pb-2.5 text-xs font-medium border-b-2 transition-colors ${
                  period === p.key
                    ? "border-brand-brown text-text-primary font-semibold"
                    : "border-transparent text-text-muted hover:text-text-primary"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {period === "custom" && (
          <div className="flex items-center gap-2 pt-1">
            <Input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="w-40 h-9 text-xs" />
            <span className="text-text-muted text-xs">to</span>
            <Input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="w-40 h-9 text-xs" />
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-sm text-text-muted">Loading analytics…</div>
      ) : data && (
        <>
          {/* Hero 2-Column Row: Dark Waveform + Earnings Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left: Dark Sales Activity Waveform */}
            <div className="lg:col-span-8 flex flex-col gap-2">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                    {chartMode === "waveform" ? "Sales Activity Waveform" : "Payment Comparison"}
                  </span>
                  <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-bg-secondary text-text-secondary">
                    {activePeriodLabel}
                  </span>
                </div>
                <div className="inline-flex items-center rounded-full border border-border bg-white p-0.5">
                  <button
                    onClick={() => setChartMode("waveform")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                      chartMode === "waveform" ? "bg-brand-brown text-white" : "text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <Activity className="h-3 w-3" />
                    Sales Waveform
                  </button>
                  <button
                    onClick={() => setChartMode("bars")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                      chartMode === "bars" ? "bg-brand-brown text-white" : "text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <BarChart3 className="h-3 w-3" />
                    Payment Bars
                  </button>
                </div>
              </div>

              {chartMode === "waveform" ? (
                /* Dark Sales Activity Waveform Card — exact match to reference image */
                <div className="rounded-2xl bg-[#0D0F14] text-white p-5 sm:p-6 flex-1 flex flex-col justify-between shadow-md border border-zinc-800/80 min-h-[380px]">
                  {/* Header with divider */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-3 border-b border-white/[0.06]">
                    <div className="flex items-center gap-3">
                      <div className="flex items-baseline gap-2.5">
                        <span className="text-sm text-zinc-400">
                          {period === "yesterday" ? "Yesterday's Sales:" : period === "today" ? "Today's Sales:" : `${activePeriodLabel} Sales:`}
                        </span>
                        <span className="text-3xl font-bold tracking-tight tabular-nums text-white">
                          {formatPaise(data.grossSales)}
                        </span>
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          data.changePct >= 0
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                            : "bg-red-500/15 border-red-500/40 text-red-400"
                        }`}
                      >
                        {data.changePct >= 0 ? `+${data.changePct}%` : `${data.changePct}%`}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-zinc-400">
                        High:{" "}
                        <span className="text-sky-400 font-semibold tabular-nums">
                          {(data.peakVal / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </span>
                      <span className="text-zinc-700">|</span>
                      <span className="text-zinc-400">
                        Low:{" "}
                        <span className="text-amber-400 font-semibold tabular-nums">
                          {(data.lowVal / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </span>
                      <span className="text-zinc-700">|</span>
                      <span className="text-zinc-400">
                        Change:{" "}
                        <span className={`font-semibold tabular-nums ${data.changePct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                          {data.changePct >= 0 ? `+${data.changePct}%` : `${data.changePct}%`}
                        </span>
                      </span>
                    </div>
                  </div>

                  <ChartContainer
                    config={waveformChartConfig}
                    className="h-[290px] w-full aspect-auto"
                  >
                    <ComposedChart data={data.waveform} margin={{ top: 18, right: 16, left: 0, bottom: 10 }}>
                      <defs>
                        <linearGradient id="purpleAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#C084FC" stopOpacity={0.32} />
                          <stop offset="65%" stopColor="#9333EA" stopOpacity={0.08} />
                          <stop offset="100%" stopColor="#0D0F14" stopOpacity={0} />
                        </linearGradient>
                        <filter id="purpleGlow" x="-20%" y="-20%" width="140%" height="140%">
                          <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="rgba(192,132,252,0.65)" />
                        </filter>
                      </defs>

                      <CartesianGrid
                        strokeDasharray="3 6"
                        stroke="rgba(255,255,255,0.06)"
                        horizontal={true}
                        vertical={false}
                      />

                      <XAxis
                        dataKey="date"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: "#94A3B8" }}
                        tickMargin={14}
                      />

                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fontSize: 11, fill: "#71717A" }}
                        tickFormatter={(v) => {
                          if (v === 0) return "₹0";
                          if (v >= 100000) return `₹${(v / 100000).toFixed(1)}k`;
                          return `₹${Math.round(v / 100)}`;
                        }}
                        tickMargin={10}
                        width={56}
                      />

                      <ChartTooltip
                        content={<DarkWaveformTooltip />}
                        cursor={{ strokeDasharray: "3 3", stroke: "rgba(192,132,252,0.45)", strokeWidth: 1 }}
                      />

                      <Area
                        type="linear"
                        dataKey="value"
                        stroke="#C084FC"
                        strokeWidth={2.2}
                        fill="url(#purpleAreaGrad)"
                        filter="url(#purpleGlow)"
                        isAnimationActive={true}
                        dot={(props: any) => {
                          const { cx, cy, payload, index } = props;
                          if (payload.value > 0) {
                            return (
                              <circle
                                key={`dot-${index}`}
                                cx={cx}
                                cy={cy}
                                r={3.5}
                                fill="#E9D5FF"
                                stroke="#C084FC"
                                strokeWidth={1.5}
                              />
                            );
                          }
                          return (
                            <circle
                              key={`dot-${index}`}
                              cx={cx}
                              cy={cy}
                              r={2.5}
                              fill="#0D0F14"
                              stroke="#52525B"
                              strokeWidth={1.5}
                            />
                          );
                        }}
                        activeDot={{
                          r: 5.5,
                          fill: "#C084FC",
                          stroke: "#FFFFFF",
                          strokeWidth: 2,
                        }}
                      />
                    </ComposedChart>
                  </ChartContainer>
                </div>
              ) : (
                /* White Payment Method Comparison Card (grouped side-by-side bars) */
                <div className="rounded-2xl bg-white border border-border p-5 flex-1 flex flex-col justify-between shadow-card min-h-[380px]">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/70">
                    <div>
                      <h3 className="text-sm font-bold text-text-primary">Payment Method Comparison</h3>
                      <p className="text-[11px] text-text-muted mt-0.5">Cash in drawer vs Online / UPI</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-medium text-text-secondary">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                        Cash
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                        Online / UPI
                      </span>
                    </div>
                  </div>

                  {data.waveform.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-sm text-text-muted">
                      No payment data recorded for this period
                    </div>
                  ) : (
                    <div className="h-[290px] w-full mt-4">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.waveform} margin={{ top: 12, right: 12, left: 4, bottom: 8 }} barGap={6}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                          <XAxis
                            dataKey="date"
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: "#756E65" }}
                            tickMargin={10}
                          />
                          <YAxis
                            axisLine={false}
                            tickLine={false}
                            tick={{ fontSize: 11, fill: "#9E9790" }}
                            tickFormatter={(v) => v === 0 ? "₹0" : `₹${(v / 100000).toFixed(1)}k`}
                            width={58}
                          />
                          <RechartsTooltip
                            content={<PaymentBarsTooltip />}
                            cursor={{ fill: "rgba(0, 0, 0, 0.08)" }}
                          />
                          <Bar dataKey="cash" name="Cash" fill="#059669" radius={[5, 5, 0, 0]} maxBarSize={24} />
                          <Bar dataKey="upi" name="Online / UPI" fill="#2563EB" radius={[5, 5, 0, 0]} maxBarSize={24} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Earnings & Payment Breakdown Donut */}
            <Card className="lg:col-span-4 flex flex-col justify-between bg-white border border-border rounded-2xl p-5 shadow-card">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-text-primary">Earnings &amp; Payment Breakdown</h3>
                    <p className="text-[11px] text-text-muted mt-0.5">Collections grouped by channel &amp; settlement</p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-bg-secondary text-text-secondary text-[11px] font-medium shrink-0">
                    {data.totalBills} Orders
                  </span>
                </div>

                {/* Centered Donut Chart */}
                <div className="relative h-56 mt-4">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={totalPayValue > 0 ? data.paymentData : [{ name: "No Data", value: 1, color: "#E5E7EB" }]}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={62}
                        outerRadius={84}
                        paddingAngle={totalPayValue > 0 ? 3 : 0}
                        stroke="none"
                      >
                        {(totalPayValue > 0 ? data.paymentData : [{ color: "#E5E7EB" }]).map((entry: any, i: number) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Pie>
                      {totalPayValue > 0 && (
                        <RechartsTooltip formatter={(v: any) => formatPaise(Number(v))} />
                      )}
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Total Revenue</span>
                    <span className="text-xl font-bold text-text-primary tabular-nums mt-0.5">
                      {formatPaise(data.grossSales)}
                    </span>
                    <span className="text-[10px] text-emerald-600 font-medium">100% Realtime</span>
                  </div>
                </div>
              </div>

              {/* Channel Sub-cards */}
              <div className="grid grid-cols-2 gap-2.5 mt-2">
                <div className="rounded-xl bg-[#F8FAFC] border border-border p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                    <span className="w-2 h-2 rounded-full bg-blue-600" />
                    Online / UPI
                  </div>
                  <div className="text-base font-bold text-text-primary tabular-nums mt-1">
                    {formatPaise(data.upiTotal)}
                  </div>
                  <div className="text-[10px] text-text-muted">{upiPct}% of total</div>
                </div>

                <div className="rounded-xl bg-[#F8FAFC] border border-border p-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-text-secondary">
                    <span className="w-2 h-2 rounded-full bg-emerald-600" />
                    Cash in Drawer
                  </div>
                  <div className="text-base font-bold text-text-primary tabular-nums mt-1">
                    {formatPaise(data.cashTotal)}
                  </div>
                  <div className="text-[10px] text-text-muted">{cashPct}% of total</div>
                </div>
              </div>
            </Card>
          </div>

          {/* 4-Column KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Card className="bg-white border border-border rounded-2xl p-4 shadow-card">
              <div className="flex items-center gap-2 text-xs text-text-secondary">
                <ShoppingBag className="h-3.5 w-3.5 text-amber-600" />
                Total Orders
              </div>
              <div className="text-2xl font-bold text-text-primary tabular-nums mt-2">{data.totalBills}</div>
              <div className="text-[11px] text-text-muted mt-0.5">{data.totalBills} settled</div>
            </Card>

            <Card className="bg-white border border-border rounded-2xl p-4 shadow-card">
              <div className="flex items-center gap-2 text-xs text-text-secondary">
                <TrendingUp className="h-3.5 w-3.5 text-purple-600" />
                Average Order Value
              </div>
              <div className="text-2xl font-bold text-text-primary tabular-nums mt-2">{formatPaise(data.avgOrder)}</div>
              <div className="text-[11px] text-emerald-600 font-medium mt-0.5">Per billed order</div>
            </Card>

            <Card className="bg-white border border-border rounded-2xl p-4 shadow-card">
              <div className="flex items-center gap-2 text-xs text-text-secondary">
                <Banknote className="h-3.5 w-3.5 text-emerald-600" />
                Physical Cash
              </div>
              <div className="text-2xl font-bold text-emerald-700 tabular-nums mt-2">{formatPaise(data.cashTotal)}</div>
              <div className="text-[11px] text-text-muted mt-0.5">Drawer collection</div>
            </Card>

            <Card className="bg-white border border-border rounded-2xl p-4 shadow-card">
              <div className="flex items-center gap-2 text-xs text-text-secondary">
                <Smartphone className="h-3.5 w-3.5 text-blue-600" />
                Online / UPI
              </div>
              <div className="text-2xl font-bold text-blue-700 tabular-nums mt-2">{formatPaise(data.upiTotal)}</div>
              <div className="text-[11px] text-text-muted mt-0.5">Instant UPI &amp; Cards</div>
            </Card>
          </div>

          {/* Product Sold Analytics */}
          <Card className="bg-white border border-border rounded-2xl shadow-card overflow-hidden">
            <CardContent className="p-5 space-y-4">
              {/* Header + Search + Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center">
                    <ShoppingBag className="h-4 w-4 text-amber-600" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-text-primary">Product Sold Analytics</h3>
                      <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-bg-secondary text-text-secondary">
                        Past {activePeriodLabel}
                      </span>
                    </div>
                    <p className="text-xs text-text-muted">Complete breakdown of items sold, total weight, and sales revenue grouped by category</p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
                    <Input
                      placeholder="Search sold products..."
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="pl-8 h-8 w-48 text-xs rounded-full"
                    />
                  </div>
                  <div className="inline-flex rounded-full border border-border bg-bg-secondary p-0.5">
                    <button
                      onClick={() => setSortKey("revenue")}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                        sortKey === "revenue" ? "bg-amber-600 text-white" : "text-text-secondary"
                      }`}
                    >
                      ₹ Revenue
                    </button>
                    <button
                      onClick={() => setSortKey("count")}
                      className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                        sortKey === "count" ? "bg-amber-600 text-white" : "text-text-secondary"
                      }`}
                    >
                      Units
                    </button>
                  </div>
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-text-muted">
                  <span className="flex items-center gap-1"><Filter className="h-3 w-3" /> Filter by Category:</span>
                  <span>{filteredProducts.length} items shown</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setCatFilter(null)}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-colors border ${
                      catFilter === null
                        ? "bg-brand-brown text-white border-brand-brown"
                        : "bg-white text-text-secondary border-border hover:bg-bg-secondary"
                    }`}
                  >
                    ALL CATEGORIES {formatPaise(data.grossSales)} ({data.totalUnits})
                  </button>
                  {data.catStats.map((cat: any) => (
                    <button
                      key={cat.name}
                      onClick={() => setCatFilter(cat.name)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-medium transition-colors border ${
                        catFilter === cat.name
                          ? "bg-brand-brown text-white border-brand-brown"
                          : "bg-white text-text-secondary border-border hover:bg-bg-secondary"
                      }`}
                    >
                      {cat.name.toUpperCase()} {formatPaise(cat.revenue)} ({cat.count})
                    </button>
                  ))}
                </div>
              </div>

              {/* Sales by Category Breakdown */}
              {data.catStats.length > 0 && (
                <div className="rounded-xl border border-border bg-[#FAF8F4] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-text-primary uppercase tracking-wider">Sales by Category</span>
                    <span className="text-[11px] text-text-muted">Click a category to filter</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {data.catStats.map((cat: any) => {
                      const pct = data.grossSales > 0 ? Math.round((cat.revenue / data.grossSales) * 100) : 0;
                      const isActive = catFilter === cat.name;
                      return (
                        <button
                          key={cat.name}
                          onClick={() => setCatFilter(isActive ? null : cat.name)}
                          className={`text-left rounded-lg border p-2.5 transition-all ${
                            isActive
                              ? "border-brand-brown bg-white shadow-sm ring-1 ring-brand-brown"
                              : "border-border bg-white hover:border-olive"
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-semibold text-text-primary truncate">{cat.name}</span>
                            <span className="font-bold tabular-nums text-text-primary">{formatPaise(cat.revenue)}</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-bg-secondary overflow-hidden mb-1">
                            <div className="h-full rounded-full bg-emerald-600" style={{ width: `${Math.max(3, pct)}%` }} />
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-text-muted">
                            <span>{cat.count} items sold</span>
                            <span>{pct}% share</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 4-Column Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3 px-4 rounded-xl bg-[#FAF8F4] border border-border">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    {catFilter ? `${catFilter} Units` : "Total Units Sold"}
                  </div>
                  <div className="text-lg font-bold text-text-primary tabular-nums mt-0.5">
                    {filteredProducts.reduce((s: number, p: any) => s + p.count, 0)}{" "}
                    <span className="text-xs font-normal text-text-muted">items</span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                    {catFilter ? `${catFilter} Sales` : "Total Product Sales"}
                  </div>
                  <div className="text-lg font-bold text-amber-700 tabular-nums mt-0.5">
                    {formatPaise(filteredProducts.reduce((s: number, p: any) => s + p.revenue, 0))}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Top Category</div>
                  <div className="text-sm font-bold text-text-primary mt-1 truncate">
                    {topCategory ? (
                      <>
                        {topCategory.name.toUpperCase()}{" "}
                        <span className="text-emerald-600 font-semibold">({formatPaise(topCategory.revenue)})</span>
                      </>
                    ) : "—"}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">Active Categories</div>
                  <div className="text-lg font-bold text-text-primary tabular-nums mt-0.5">
                    {data.catStats.length} <span className="text-xs font-normal text-text-muted">active</span>
                  </div>
                </div>
              </div>

              {/* Product Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      <th className="text-left py-2.5 px-3">Item &amp; Category</th>
                      <th className="text-right py-2.5 px-3">Unit Price</th>
                      <th className="text-center py-2.5 px-3">Units / Weight</th>
                      <th className="text-right py-2.5 px-3">Total Revenue</th>
                      <th className="text-right py-2.5 px-3 w-40">Sales Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="text-center py-10 text-sm text-text-muted">
                          No sales data for this selection
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((p: any) => {
                        const share = data.grossSales > 0 ? Math.round((p.revenue / data.grossSales) * 100) : 0;
                        const avgUnitPrice = p.weight > 0 ? Math.round((p.revenue * 1000) / p.weight) : p.revenue;
                        const initials = p.name.slice(0, 2).toUpperCase();
                        return (
                          <tr key={p.name} className="hover:bg-[#FAF8F4] transition-colors">
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-3">
                                <div className="w-8 h-8 rounded-full bg-bg-secondary border border-border flex items-center justify-center text-[11px] font-bold text-text-primary shrink-0">
                                  {initials}
                                </div>
                                <div>
                                  <div className="font-semibold text-text-primary">{p.name}</div>
                                  <span className="inline-block px-1.5 py-0.5 text-[9px] font-semibold uppercase rounded bg-bg-secondary text-text-secondary">
                                    {p.category}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3 text-right text-text-secondary tabular-nums">
                              {formatPaise(avgUnitPrice)}/kg
                            </td>
                            <td className="py-3 px-3 text-center">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-bg-secondary text-xs font-semibold text-text-primary tabular-nums">
                                {p.count} · {formatWeight(p.weight)}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right font-bold text-text-primary tabular-nums">
                              {formatPaise(p.revenue)}
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center justify-end gap-2">
                                <div className="w-20 h-1.5 rounded-full bg-bg-secondary overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-amber-600 transition-all"
                                    style={{ width: `${Math.min(100, Math.max(2, share))}%` }}
                                  />
                                </div>
                                <span className="text-xs text-text-secondary tabular-nums w-8 text-right">{share}%</span>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
