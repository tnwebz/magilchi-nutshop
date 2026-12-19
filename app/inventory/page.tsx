"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Plus, RefreshCw, Download, X, Package, AlertTriangle, CheckCircle2,
  TrendingDown, TrendingUp, BarChart2, Truck, Search, Save, Lock,
  FileSpreadsheet, Layers, Trash2, Filter,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatPaise, formatWeight } from "@/lib/pricing/calculations";
import { getTodayIST } from "@/lib/timezone/ist";
import { useToast } from "@/components/ui/toast-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";

type TabKey = "register" | "progress" | "movements" | "master" | "analytics";
type PurchaseModalState = { open: true; product: any } | { open: false };
type WastageModalState = { open: true; product: any } | { open: false };

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  );
}

function ModalOverlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      {children}
    </div>
  );
}

function categoryCode(index: number) {
  return String.fromCharCode(65 + (index % 26));
}

export default function InventoryPage() {
  const { success, error: showError } = useToast();
  const [activeTab, setActiveTab] = useState<TabKey>("register");
  const [selectedDate, setSelectedDate] = useState("");
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [registerEntries, setRegisterEntries] = useState<Record<string, number>>({});
  const [draftEntries, setDraftEntries] = useState<Record<string, string>>({});
  const [draftOpenings, setDraftOpenings] = useState<Record<string, string>>({});
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [batchesProduct, setBatchesProduct] = useState<any | null>(null);
  const [priceHistoryProduct, setPriceHistoryProduct] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [catFilter, setCatFilter] = useState<string>("ALL");
  const [masterCatFilter, setMasterCatFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [finalizingDay, setFinalizingDay] = useState(false);
  const [purchaseModal, setPurchaseModal] = useState<PurchaseModalState>({ open: false });
  const [wastageModal, setWastageModal] = useState<WastageModalState>({ open: false });
  const [analyticsData, setAnalyticsData] = useState<any>(null);

  async function loadData(targetDate?: string) {
    setLoading(true);
    try {
      const supabase = createClient();
      const dateStr = targetDate || selectedDate || getTodayIST();
      const [catRes, prodRes, movRes] = await Promise.all([
        supabase.from("categories").select("*").eq("is_archived", false).order("display_order"),
        supabase.from("products").select("*, categories(name)").eq("is_archived", false).order("name"),
        supabase.from("inventory_movements").select("*, products(name)").order("created_at", { ascending: false }).limit(250),
      ]);
      const prods = (prodRes.data ?? []).map((p: any) => ({ ...p, category_name: p.categories?.name ?? "Uncategorized" }));
      setCategories(catRes.data ?? []);
      setProducts(prods);
      setMovements(movRes.data ?? []);

      // Load register entries for date
      const { data: regData } = await (supabase.from("inventory_register_entries") as any)
        .select("*")
        .eq("register_date", dateStr);
      const entries: Record<string, number> = {};
      for (const row of regData ?? []) {
        entries[row.product_id] = row.actual_closing_grams;
      }
      setRegisterEntries(entries);
      setDraftEntries(
        Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, String(v / 1000)]))
      );

      // Analytics from movements
      const { data: purchaseMovs } = await (supabase.from("inventory_movements") as any)
        .select("product_id, quantity_grams, total_cost_paise, movement_type")
        .in("movement_type", ["purchase", "sale", "wastage"]);
      computeAnalytics(purchaseMovs ?? [], prods);
    } catch (e: any) {
      showError("Failed to load inventory: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  function computeAnalytics(movs: any[], prods: any[]) {
    let purchaseCost = 0, cogs = 0, wastageCost = 0;
    const purchaseByProduct: Record<string, { name: string; cost: number; qty: number }> = {};
    const avgCostMap: Record<string, number> = {};

    for (const m of movs) {
      const cost = m.total_cost_paise ?? 0;
      if (m.movement_type === "purchase") {
        purchaseCost += cost;
        if (!purchaseByProduct[m.product_id]) {
          const prod = prods.find((p: any) => p.id === m.product_id);
          purchaseByProduct[m.product_id] = { name: prod?.name ?? "Unknown", cost: 0, qty: 0 };
        }
        purchaseByProduct[m.product_id].cost += cost;
        purchaseByProduct[m.product_id].qty += m.quantity_grams;
      } else if (m.movement_type === "sale") {
        cogs += cost;
      } else if (m.movement_type === "wastage") {
        wastageCost += cost;
      }
    }

    let stockValue = 0;
    const catValue: Record<string, { name: string; value: number }> = {};
    for (const p of prods) {
      let unitPerGram = 0;
      if (purchaseByProduct[p.id] && purchaseByProduct[p.id].qty > 0) {
        unitPerGram = purchaseByProduct[p.id].cost / purchaseByProduct[p.id].qty;
      } else if (p.selling_price_per_kg_paise) {
        unitPerGram = p.selling_price_per_kg_paise / 1000;
      }
      avgCostMap[p.id] = unitPerGram;
      const val = unitPerGram * (p.current_stock_grams ?? 0);
      stockValue += val;
      const catName = p.category_name ?? "Uncategorized";
      if (!catValue[p.category_id]) catValue[p.category_id] = { name: catName, value: 0 };
      catValue[p.category_id].value += val;
    }

    setAnalyticsData({
      purchaseCost,
      cogs,
      wastageCost,
      stockValue,
      avgCostMap,
      topPurchases: Object.values(purchaseByProduct).sort((a, b) => b.cost - a.cost).slice(0, 12),
      categoryValue: Object.values(catValue).filter(c => c.value > 0).map(c => ({ ...c, valueInr: Math.round(c.value / 100) })),
    });
  }

  useEffect(() => {
    const today = getTodayIST();
    setSelectedDate(today);
    loadData(today);
  }, []);

  function handleDateChange(nextDate: string) {
    setSelectedDate(nextDate);
    loadData(nextDate);
  }

  function getRegisterRow(p: any) {
    const openingDraft = draftOpenings[p.id];
    const opening =
      openingDraft !== undefined && openingDraft !== "" && !isNaN(parseFloat(openingDraft))
        ? Math.round(parseFloat(openingDraft) * 1000)
        : (p.current_stock_grams ?? 0);
    const purchased = movements
      .filter(m => m.product_id === p.id && m.movement_type === "purchase")
      .reduce((s: number, m: any) => s + (m.quantity_grams ?? 0), 0);
    const wastage = movements
      .filter(m => m.product_id === p.id && m.movement_type === "wastage")
      .reduce((s: number, m: any) => s + (m.quantity_grams ?? 0), 0);
    const draftKg = draftEntries[p.id] ?? "";
    const actualGrams = draftKg !== "" && !isNaN(parseFloat(draftKg)) ? Math.round(parseFloat(draftKg) * 1000) : null;
    const usedGrams = actualGrams !== null ? Math.max(0, opening + purchased - wastage - actualGrams) : null;
    const costPerGram = analyticsData?.avgCostMap?.[p.id] ?? (p.selling_price_per_kg_paise ? p.selling_price_per_kg_paise / 1000 : 0);
    const stockValuePaise = actualGrams !== null ? Math.round(actualGrams * costPerGram) : Math.round(opening * costPerGram);
    const isCounted = actualGrams !== null;
    return { opening, purchased, wastage, actualGrams, usedGrams, stockValuePaise, isCounted };
  }

  async function saveDraft() {
    setSavingDraft(true);
    try {
      const supabase = createClient();
      const dateStr = selectedDate || getTodayIST();
      const now = new Date().toISOString();

      // 1. Save any edited Opening stock values directly to products
      const openingIds = Object.keys(draftOpenings).filter(id => draftOpenings[id] !== "" && !isNaN(parseFloat(draftOpenings[id])));
      for (const pid of openingIds) {
        const openingGrams = Math.round(parseFloat(draftOpenings[pid]) * 1000);
        await (supabase.from("products") as any)
          .update({ current_stock_grams: openingGrams, updated_at: now })
          .eq("id", pid);
      }

      // 2. Save closing counts to inventory_register_entries
      const rows = products
        .filter(p => draftEntries[p.id] !== undefined && draftEntries[p.id] !== "")
        .map(p => ({
          product_id: p.id,
          shop_id: null,
          register_date: dateStr,
          actual_closing_grams: Math.round(parseFloat(draftEntries[p.id]) * 1000),
          status: "counted",
          updated_at: now,
        }));

      if (rows.length === 0 && openingIds.length === 0) {
        showError("Enter at least one Opening or Closing count before saving.");
        return;
      }
      if (rows.length > 0) {
        const { error: err } = await (supabase.from("inventory_register_entries") as any)
          .upsert(rows, { onConflict: "product_id,register_date" });
        if (err) throw err;
      }

      setDraftOpenings({});
      success(`Saved ${openingIds.length} opening & ${rows.length} closing counts`);
      await loadData(dateStr);
    } catch (e: any) {
      showError("Save failed: " + e.message);
    } finally {
      setSavingDraft(false);
    }
  }

  async function finalizeDay() {
    if (!confirm("Finalize this day's register? Closing actuals will become tomorrow's opening stock.")) return;
    setFinalizingDay(true);
    try {
      const supabase = createClient();
      const dateStr = selectedDate || getTodayIST();
      const toUpdate = products.filter(p => draftEntries[p.id] !== undefined && draftEntries[p.id] !== "");
      for (const p of toUpdate) {
        const grams = Math.round(parseFloat(draftEntries[p.id]) * 1000);
        await (supabase.from("products") as any)
          .update({ current_stock_grams: grams, updated_at: new Date().toISOString() })
          .eq("id", p.id);
      }
      await (supabase.from("inventory_register_entries") as any)
        .update({ status: "finalized" })
        .eq("register_date", dateStr);
      success("Day register finalized! Opening stock updated.");
      await loadData(dateStr);
    } catch (e: any) {
      showError("Finalize failed: " + e.message);
    } finally {
      setFinalizingDay(false);
    }
  }

  function exportRegisterCSV() {
    const header = "#,Category,Product,Opening (kg),Purchased (kg),Wastage (kg),Closing Actual (kg),Used (kg),Stock Value (INR),Status\n";
    const rows = products.map((p, idx) => {
      const r = getRegisterRow(p);
      return [
        idx + 1,
        `"${p.category_name}"`,
        `"${p.name}"`,
        (r.opening / 1000).toFixed(3),
        (r.purchased / 1000).toFixed(3),
        (r.wastage / 1000).toFixed(3),
        r.actualGrams !== null ? (r.actualGrams / 1000).toFixed(3) : "",
        r.usedGrams !== null ? (r.usedGrams / 1000).toFixed(3) : "",
        (r.stockValuePaise / 100).toFixed(2),
        r.isCounted ? "DONE" : "PENDING",
      ].join(",");
    }).join("\n");
    const blob = new Blob([header + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `inventory_register_${selectedDate || getTodayIST()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const countedToday = useMemo(
    () => products.filter(p => draftEntries[p.id] !== undefined && draftEntries[p.id] !== "").length,
    [products, draftEntries]
  );

  const visibleRegisterCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return categories
      .filter(c => catFilter === "ALL" || c.id === catFilter)
      .map((cat, idx) => {
        const catItems = products
          .filter(p => p.category_id === cat.id)
          .filter(p => !q || p.name.toLowerCase().includes(q));
        const catValuePaise = catItems.reduce((sum, p) => sum + getRegisterRow(p).stockValuePaise, 0);
        return { ...cat, code: categoryCode(idx), items: catItems, catValuePaise };
      })
      .filter(c => c.items.length > 0);
  }, [categories, products, catFilter, searchQuery, draftEntries, analyticsData, movements]);

  const masterProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products
      .filter(p => !masterCatFilter || p.category_id === masterCatFilter)
      .filter(p => !q || p.name.toLowerCase().includes(q));
  }, [products, masterCatFilter, searchQuery]);

  const hasUnsaved = Object.keys(draftEntries).some(k => {
    const orig = registerEntries[k] !== undefined ? String(registerEntries[k] / 1000) : "";
    return draftEntries[k] !== orig;
  });

  const TABS: { key: TabKey; label: string; icon: React.ElementType }[] = [
    { key: "register", label: "Daily Register", icon: FileSpreadsheet },
    { key: "progress", label: "Category Progress", icon: Layers },
    { key: "movements", label: "Purchases & Wastage", icon: Truck },
    { key: "master", label: "Master Catalog", icon: Package },
    { key: "analytics", label: "Analytics & Trends", icon: BarChart2 },
  ];

  return (
    <div className="p-4 lg:p-6 space-y-5 max-w-[1480px] mx-auto pb-28">
      {/* ── Hero Banner ── */}
      <div className="rounded-3xl bg-[#0F172A] text-white p-5 sm:p-6 shadow-md border border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-medium text-emerald-300 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              FIFO Inventory &amp; Daily Register
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Inventory Management</h1>
            <p className="text-xs text-slate-300 mt-1">
              Manual Daily Register, Physical Stock Counting &amp; Purchase Valuations • {selectedDate}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={exportRegisterCSV}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              onClick={() => setPurchaseModal({ open: true, product: null })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              Record Purchase
            </button>
          </div>
        </div>

        {/* 4 Bento KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
          {[
            { label: "Products", value: products.length, sub: "Active items" },
            { label: "Categories", value: categories.length, sub: "Inventory groups" },
            { label: "Counted Today", value: `${countedToday}/${products.length}`, sub: "Register progress" },
            { label: "Est. Stock Value", value: formatPaise(analyticsData?.stockValue ?? 0), sub: "Current valuation" },
          ].map(kpi => (
            <div key={kpi.label} className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5">
              <div className="text-[11px] text-slate-300">{kpi.label}</div>
              <div className="text-xl sm:text-2xl font-bold tabular-nums mt-1">{kpi.value}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{kpi.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Navigation Bar ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-border rounded-2xl p-2 shadow-card">
        <div className="flex flex-wrap items-center gap-1">
          {TABS.map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                  active
                    ? "bg-[#0F172A] text-white shadow-sm"
                    : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={e => handleDateChange(e.target.value)}
            className="h-9 px-3 rounded-xl border border-border bg-bg-secondary text-xs font-medium text-text-primary focus:outline-none focus:ring-2 focus:ring-olive"
          />
          <button
            onClick={() => loadData(selectedDate)}
            className="h-9 w-9 rounded-xl border border-border bg-white hover:bg-bg-secondary flex items-center justify-center text-text-secondary transition-colors"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-sm text-text-muted">Loading inventory…</div>
      ) : (
        <>
          {/* ── TAB 1: DAILY REGISTER ── */}
          {activeTab === "register" && (
            <div className="space-y-4">
              {/* Filter Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setCatFilter("ALL")}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                      catFilter === "ALL"
                        ? "bg-emerald-600 text-white"
                        : "bg-white border border-border text-text-secondary hover:bg-bg-secondary"
                    }`}
                  >
                    All Categories
                  </button>
                  {categories.map((cat, idx) => (
                    <button
                      key={cat.id}
                      onClick={() => setCatFilter(cat.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        catFilter === cat.id
                          ? "bg-emerald-600 text-white"
                          : "bg-white border border-border text-text-secondary hover:bg-bg-secondary"
                      }`}
                    >
                      {categoryCode(idx)}. {cat.name}
                    </button>
                  ))}
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
                  <Input
                    placeholder="Search ingredient..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="pl-8 h-9 rounded-full text-xs bg-white"
                  />
                </div>
              </div>

              {/* Formula Banner */}
              <div className="rounded-xl bg-white border border-border px-4 py-2.5 flex flex-wrap items-center gap-2 text-xs text-text-secondary shadow-card">
                <span className="font-semibold text-text-primary">Manual Register:</span>
                <span>Enter physical closing counts into rows.</span>
                <code className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                  Used = Opening + Purchased - Wastage - Closing Actual
                </code>
              </div>

              {/* Per-Category Table Cards */}
              {visibleRegisterCategories.map(cat => (
                <div key={cat.id} className="bg-white rounded-2xl border border-border shadow-card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-border bg-bg-secondary/40">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-[#0F172A] text-white text-xs font-bold flex items-center justify-center shrink-0">
                        {cat.code}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-text-primary">{cat.name}</h3>
                        <p className="text-[11px] text-text-muted">Enter physical counts in kg</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="px-3 py-1 rounded-full bg-white border border-border text-xs font-semibold text-text-primary tabular-nums">
                        Cat Value: {formatPaise(cat.catValuePaise)}
                      </span>
                      <span className="text-xs text-text-muted">{cat.items.length} items</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                          <th className="py-2.5 px-4 text-left w-10">#</th>
                          <th className="py-2.5 px-3 text-left">Product</th>
                          <th className="py-2.5 px-3 text-center">Opening</th>
                          <th className="py-2.5 px-3 text-center">Purchased</th>
                          <th className="py-2.5 px-3 text-center">Wastage</th>
                          <th className="py-2.5 px-3 text-center">Closing Actual</th>
                          <th className="py-2.5 px-3 text-right">Stock Value (₹)</th>
                          <th className="py-2.5 px-3 text-center">Used</th>
                          <th className="py-2.5 px-4 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {cat.items.map((p: any, idx: number) => {
                          const r = getRegisterRow(p);
                          return (
                            <tr key={p.id} className="hover:bg-bg-secondary/30 transition-colors">
                              <td className="py-3 px-4 text-xs text-text-muted tabular-nums">{idx + 1}</td>
                              <td className="py-3 px-3">
                                <div className="font-semibold text-text-primary text-sm">{p.name}</div>
                                <span className="inline-block px-1.5 py-0.5 text-[10px] rounded bg-bg-secondary text-text-secondary">
                                  kg
                                </span>
                              </td>
                              <td className="py-3 px-3 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  step={0.01}
                                  placeholder="0.00"
                                  value={draftOpenings[p.id] ?? ((p.current_stock_grams ?? 0) / 1000).toFixed(2)}
                                  onChange={e => setDraftOpenings(prev => ({ ...prev, [p.id]: e.target.value }))}
                                  className="w-24 h-8 px-2.5 rounded-lg border border-border bg-white text-center text-xs font-medium tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </td>
                              <td className="py-3 px-3 text-center">
                                <div className="inline-flex items-center gap-1.5">
                                  <span className="text-xs font-semibold tabular-nums">{(r.purchased / 1000).toFixed(2)}</span>
                                  <button
                                    onClick={() => setPurchaseModal({ open: true, product: p })}
                                    className="w-6 h-6 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 hover:bg-emerald-600 hover:text-white flex items-center justify-center transition-colors"
                                    title="Record Stock Purchase"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-center">
                                <button
                                  onClick={() => setWastageModal({ open: true, product: p })}
                                  className="inline-flex items-center justify-center min-w-[58px] h-8 px-2.5 rounded-lg border border-border bg-white hover:border-red-300 text-xs tabular-nums transition-colors"
                                  title="Record Wastage"
                                >
                                  {(r.wastage / 1000).toFixed(2)}
                                </button>
                              </td>
                              <td className="py-3 px-3 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  step={0.01}
                                  placeholder="Count"
                                  value={draftEntries[p.id] ?? ""}
                                  onChange={e => setDraftEntries(prev => ({ ...prev, [p.id]: e.target.value }))}
                                  className="w-24 h-8 px-2.5 rounded-lg border border-border bg-white text-center text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </td>
                              <td className="py-3 px-3 text-right text-xs font-semibold text-text-primary tabular-nums">
                                {formatPaise(r.stockValuePaise)}
                              </td>
                              <td className="py-3 px-3 text-center text-xs font-medium text-text-secondary tabular-nums">
                                {r.usedGrams !== null ? `${(r.usedGrams / 1000).toFixed(2)} kg` : "—"}
                              </td>
                              <td className="py-3 px-4 text-center">
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                    r.isCounted
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-amber-50 text-amber-700"
                                  }`}
                                >
                                  {r.isCounted ? "Done" : "Pending"}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}

              {/* Sticky Bottom Action Bar */}
              <div className="fixed bottom-4 left-4 right-4 z-30 max-w-[1440px] mx-auto">
                <div className="rounded-2xl bg-[#0F172A] text-white px-5 py-3 shadow-xl border border-slate-700 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-semibold">{countedToday} of {products.length} items counted</span>
                    {hasUnsaved && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-medium">
                        Unsaved changes
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={saveDraft}
                      disabled={savingDraft}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white"
                    >
                      {savingDraft ? <Spinner /> : <Save className="h-3.5 w-3.5" />}
                      Save Register Changes
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={finalizeDay}
                      disabled={finalizingDay}
                      className="bg-white/10 hover:bg-white/20 text-white border-white/20"
                    >
                      {finalizingDay ? <Spinner /> : <Lock className="h-3.5 w-3.5" />}
                      Finalize Day Register
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── TAB 2: CATEGORY PROGRESS ── */}
          {activeTab === "progress" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {categories.map((cat, idx) => {
                const catProds = products.filter(p => p.category_id === cat.id);
                const done = catProds.filter(p => draftEntries[p.id] !== undefined && draftEntries[p.id] !== "").length;
                const pct = catProds.length > 0 ? Math.round((done / catProds.length) * 100) : 0;
                return (
                  <div key={cat.id} className="bg-white rounded-2xl border border-border p-5 shadow-card space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-bg-secondary text-text-primary text-xs font-bold flex items-center justify-center">
                          {categoryCode(idx)}
                        </div>
                        <div>
                          <h3 className="text-sm font-bold text-text-primary">{cat.name}</h3>
                          <p className="text-[11px] text-text-muted">{catProds.length} products</p>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          pct === 100 ? "bg-emerald-50 text-emerald-700" : pct > 0 ? "bg-amber-50 text-amber-700" : "bg-bg-secondary text-text-muted"
                        }`}
                      >
                        {pct === 100 ? "Complete" : pct > 0 ? "Counting" : "Pending"}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-bg-secondary overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex items-center justify-between text-xs text-text-secondary">
                      <span>{done} / {catProds.length} counted</span>
                      <span className="font-bold tabular-nums">{pct}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── TAB 3: PURCHASES & WASTAGE LEDGER ── */}
          {activeTab === "movements" && (
            <div className="bg-white rounded-2xl border border-border shadow-card overflow-hidden">
              <div className="px-5 py-4 border-b border-border flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-text-primary">Purchases &amp; Wastage Ledger</h3>
                  <p className="text-xs text-text-muted">Recent chronological inventory movements</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => setPurchaseModal({ open: true, product: null })}>
                    <Plus className="h-3.5 w-3.5" /> Purchase
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setWastageModal({ open: true, product: null })}>
                    <Trash2 className="h-3.5 w-3.5" /> Wastage
                  </Button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                      <th className="py-2.5 px-4 text-left">Date</th>
                      <th className="py-2.5 px-3 text-left">Product</th>
                      <th className="py-2.5 px-3 text-center">Type</th>
                      <th className="py-2.5 px-3 text-right">Quantity</th>
                      <th className="py-2.5 px-3 text-right">Cost</th>
                      <th className="py-2.5 px-4 text-left">Notes / Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {movements.length === 0 ? (
                      <tr><td colSpan={6} className="text-center py-10 text-sm text-text-muted">No movements recorded yet</td></tr>
                    ) : (
                      movements.map((m: any) => (
                        <tr key={m.id} className="hover:bg-bg-secondary/30">
                          <td className="py-3 px-4 text-xs text-text-secondary tabular-nums">
                            {new Date(m.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                          </td>
                          <td className="py-3 px-3 font-medium text-text-primary">{m.products?.name ?? "—"}</td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                                m.movement_type === "purchase"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : m.movement_type === "wastage"
                                    ? "bg-red-50 text-red-700"
                                    : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              {m.movement_type}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-semibold tabular-nums">{formatWeight(m.quantity_grams)}</td>
                          <td className="py-3 px-3 text-right tabular-nums text-text-primary">
                            {m.total_cost_paise ? formatPaise(m.total_cost_paise) : "—"}
                          </td>
                          <td className="py-3 px-4 text-xs text-text-muted">{m.notes ?? "—"}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── TAB 4: MASTER CATALOG (Clickable Category Cards) ── */}
          {activeTab === "master" && (
            <div className="space-y-5">
              <div>
                <h3 className="text-sm font-bold text-text-primary mb-3">Category Management</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {categories.map((cat, idx) => {
                    const count = products.filter(p => p.category_id === cat.id).length;
                    const selected = masterCatFilter === cat.id;
                    return (
                      <button
                        key={cat.id}
                        onClick={() => setMasterCatFilter(selected ? "" : cat.id)}
                        className={`text-left bg-white rounded-2xl p-4 border transition-all shadow-card hover:-translate-y-0.5 ${
                          selected ? "border-emerald-600 ring-2 ring-emerald-600/20" : "border-border hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="w-7 h-7 rounded-full bg-bg-secondary text-text-primary text-xs font-bold flex items-center justify-center">
                            {categoryCode(idx)}
                          </span>
                          {selected && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-semibold">
                              Selected
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-text-primary truncate">{cat.name}</div>
                        <div className="text-xs text-text-muted mt-0.5">{count} active product(s)</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-border shadow-card overflow-hidden">
                <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-text-primary">Products Catalog</h3>
                    {masterCatFilter && (
                      <button
                        onClick={() => setMasterCatFilter("")}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-semibold"
                      >
                        Filtered: {categories.find(c => c.id === masterCatFilter)?.name} ×
                      </button>
                    )}
                  </div>
                  <Button size="sm" variant="primary" onClick={() => setPurchaseModal({ open: true, product: null })}>
                    <Plus className="h-3.5 w-3.5" /> Record Purchase
                  </Button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-[10px] font-semibold uppercase tracking-wider text-text-muted">
                        <th className="py-2.5 px-4 text-left">#</th>
                        <th className="py-2.5 px-3 text-left">Product Name</th>
                        <th className="py-2.5 px-3 text-left">Category</th>
                        <th className="py-2.5 px-3 text-center">Unit</th>
                        <th className="py-2.5 px-3 text-right">Base Price / Unit</th>
                        <th className="py-2.5 px-3 text-right">Current Stock</th>
                        <th className="py-2.5 px-3 text-right">FIFO Stock Value</th>
                        <th className="py-2.5 px-3 text-center">Min Alert</th>
                        <th className="py-2.5 px-4 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {masterProducts.map((p: any, idx: number) => {
                        const batchCount = movements.filter(m => m.product_id === p.id && m.movement_type === "purchase").length;
                        const costPerGram = analyticsData?.avgCostMap?.[p.id] ?? (p.selling_price_per_kg_paise ? p.selling_price_per_kg_paise / 1000 : 0);
                        const fifoValue = Math.round((p.current_stock_grams ?? 0) * costPerGram);
                        return (
                          <tr key={p.id} className="hover:bg-bg-secondary/30">
                            <td className="py-3 px-4 text-xs text-text-muted tabular-nums">{idx + 1}</td>
                            <td className="py-3 px-3 font-semibold text-text-primary">{p.name}</td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 rounded-md bg-bg-secondary text-xs text-text-secondary">
                                {p.category_name}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-center text-xs text-text-secondary">kg</td>
                            <td className="py-3 px-3 text-right tabular-nums text-xs">
                              {p.selling_price_per_kg_paise ? `${formatPaise(p.selling_price_per_kg_paise)}` : "—"}
                            </td>
                            <td className="py-3 px-3 text-right font-semibold tabular-nums text-xs">
                              {formatWeight(p.current_stock_grams ?? 0)}
                            </td>
                            <td className="py-3 px-3 text-right font-semibold tabular-nums text-xs">
                              {formatPaise(fifoValue)}
                            </td>
                            <td className="py-3 px-3 text-center text-xs text-text-muted tabular-nums">
                              {formatWeight(p.min_stock_alert_grams ?? 0)}
                            </td>
                            <td className="py-3 px-4 text-center">
                              <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                                <button
                                  onClick={() => setEditingProduct(p)}
                                  className="px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200 text-[11px] font-semibold transition-colors"
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => setBatchesProduct(p)}
                                  className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold transition-colors"
                                >
                                  Batches ({batchCount})
                                </button>
                                <button
                                  onClick={() => setPriceHistoryProduct(p)}
                                  className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 text-[11px] font-semibold transition-colors"
                                >
                                  Price History
                                </button>
                                <button
                                  onClick={async () => {
                                    if (!confirm(`Delete "${p.name}" from inventory?`)) return;
                                    const supabase = createClient();
                                    const { error: err } = await (supabase.from("products") as any)
                                      .update({ is_archived: true, updated_at: new Date().toISOString() })
                                      .eq("id", p.id);
                                    if (err) { showError(err.message); return; }
                                    success(`"${p.name}" archived`);
                                    loadData(selectedDate);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 text-[11px] font-semibold transition-colors"
                                >
                                  <Trash2 className="h-3 w-3" /> Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ── TAB 5: ANALYTICS & TRENDS ── */}
          {activeTab === "analytics" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { label: "Total Consumption / COGS", value: formatPaise(analyticsData?.cogs ?? 0), icon: TrendingUp, color: "text-amber-600" },
                  { label: "Purchases Recorded", value: formatPaise(analyticsData?.purchaseCost ?? 0), icon: Truck, color: "text-emerald-600" },
                  { label: "Wastage / Scrap Loss", value: formatPaise(analyticsData?.wastageCost ?? 0), icon: TrendingDown, color: "text-red-600" },
                  { label: "Closing Stock Value", value: formatPaise(analyticsData?.stockValue ?? 0), icon: Package, color: "text-slate-900" },
                ].map(kpi => (
                  <div key={kpi.label} className="bg-white rounded-2xl border border-border p-4 shadow-card">
                    <div className="flex items-center justify-between text-xs text-text-secondary">
                      <span>{kpi.label}</span>
                      <kpi.icon className={`h-4 w-4 ${kpi.color}`} />
                    </div>
                    <div className={`text-2xl font-bold tabular-nums mt-2 ${kpi.color}`}>{kpi.value}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white rounded-2xl border border-border p-5 shadow-card">
                  <h3 className="text-sm font-bold text-text-primary mb-3">Stock Value by Category</h3>
                  {analyticsData?.categoryValue?.length ? (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={analyticsData.categoryValue}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `₹${v}`} />
                          <Tooltip formatter={(v: any) => `₹${Number(v).toLocaleString("en-IN")}`} />
                          <Bar dataKey="valueInr" name="Stock Value" fill="#059669" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-64 flex items-center justify-center text-sm text-text-muted">No stock value data yet</div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-border p-5 shadow-card overflow-hidden">
                  <h3 className="text-sm font-bold text-text-primary mb-3">Top Purchased Products (₹)</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-[11px] font-semibold uppercase text-text-muted">
                          <th className="py-2 text-left">Product</th>
                          <th className="py-2 text-right">Qty</th>
                          <th className="py-2 text-right">Total Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {(analyticsData?.topPurchases ?? []).length === 0 ? (
                          <tr><td colSpan={3} className="py-8 text-center text-xs text-text-muted">No purchases recorded yet</td></tr>
                        ) : (
                          analyticsData.topPurchases.map((p: any, i: number) => (
                            <tr key={i}>
                              <td className="py-2.5 font-medium text-text-primary">{p.name}</td>
                              <td className="py-2.5 text-right text-text-secondary tabular-nums">{formatWeight(p.qty)}</td>
                              <td className="py-2.5 text-right font-bold text-emerald-700 tabular-nums">{formatPaise(p.cost)}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ── Modals ── */}
      {purchaseModal.open && (
        <PurchaseModal
          products={products}
          preselectedProduct={purchaseModal.product}
          onClose={() => setPurchaseModal({ open: false })}
          onSaved={() => {
            setPurchaseModal({ open: false });
            success("Purchase recorded successfully!");
            loadData(selectedDate);
          }}
        />
      )}

      {wastageModal.open && (
        <WastageModal
          products={products}
          preselectedProduct={wastageModal.product}
          onClose={() => setWastageModal({ open: false })}
          onSaved={() => {
            setWastageModal({ open: false });
            success("Wastage recorded successfully!");
            loadData(selectedDate);
          }}
        />
      )}

      {editingProduct && (
        <ModalOverlay onClose={() => setEditingProduct(null)}>
          <EditProductModal
            product={editingProduct}
            categories={categories}
            onClose={() => setEditingProduct(null)}
            onSaved={() => {
              setEditingProduct(null);
              success("Product updated!");
              loadData(selectedDate);
            }}
          />
        </ModalOverlay>
      )}

      {batchesProduct && (
        <ModalOverlay onClose={() => setBatchesProduct(null)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-border">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-text-primary">FIFO Stock Batches</h2>
                <p className="text-xs text-text-muted">{batchesProduct.name}</p>
              </div>
              <button onClick={() => setBatchesProduct(null)} className="text-text-muted hover:text-text-primary"><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-border/70">
              {movements.filter(m => m.product_id === batchesProduct.id && m.movement_type === "purchase").length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">No purchase batches recorded yet.</p>
              ) : (
                movements
                  .filter(m => m.product_id === batchesProduct.id && m.movement_type === "purchase")
                  .map((b: any) => (
                    <div key={b.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-text-primary">
                          {new Date(b.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </div>
                        <div className="text-text-muted">{formatWeight(b.quantity_grams)} @ {b.unit_cost_paise ? formatPaise(b.unit_cost_paise) : "—"}/kg</div>
                      </div>
                      <div className="font-bold text-emerald-700 tabular-nums">
                        {b.total_cost_paise ? formatPaise(b.total_cost_paise) : "—"}
                      </div>
                    </div>
                  ))
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="primary" onClick={() => { const p = batchesProduct; setBatchesProduct(null); setPurchaseModal({ open: true, product: p }); }}>
                + Record Purchase
              </Button>
              <Button size="sm" variant="outline" onClick={() => setBatchesProduct(null)}>Close</Button>
            </div>
          </div>
        </ModalOverlay>
      )}

      {priceHistoryProduct && (
        <ModalOverlay onClose={() => setPriceHistoryProduct(null)}>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-border">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-text-primary">Purchase Price History</h2>
                <p className="text-xs text-text-muted">{priceHistoryProduct.name}</p>
              </div>
              <button onClick={() => setPriceHistoryProduct(null)} className="text-text-muted hover:text-text-primary"><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-border/70">
              {movements.filter(m => m.product_id === priceHistoryProduct.id && m.movement_type === "purchase").length === 0 ? (
                <p className="py-6 text-center text-xs text-text-muted">No purchase price history recorded yet.</p>
              ) : (
                movements
                  .filter(m => m.product_id === priceHistoryProduct.id && m.movement_type === "purchase")
                  .map((b: any) => (
                    <div key={b.id} className="py-3 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-semibold text-text-primary">{formatPaise(b.unit_cost_paise ?? 0)} / kg</div>
                        <div className="text-text-muted">
                          {new Date(b.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })} • {formatWeight(b.quantity_grams)}
                        </div>
                      </div>
                      <div className="text-text-secondary tabular-nums">{b.notes ?? "—"}</div>
                    </div>
                  ))
              )}
            </div>
            <div className="flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setPriceHistoryProduct(null)}>Close</Button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
}

function EditProductModal({
  product,
  categories,
  onClose,
  onSaved,
}: {
  product: any;
  categories: any[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { error: showError } = useToast();
  const [name, setName] = useState(product.name ?? "");
  const [categoryId, setCategoryId] = useState(product.category_id ?? "");
  const [price, setPrice] = useState(product.selling_price_per_kg_paise ? String(product.selling_price_per_kg_paise / 100) : "");
  const [minStockKg, setMinStockKg] = useState(String((product.min_stock_alert_grams ?? 0) / 1000));
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!name.trim()) { showError("Name is required"); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const { error: err } = await (supabase.from("products") as any)
        .update({
          name: name.trim(),
          category_id: categoryId,
          selling_price_per_kg_paise: price ? Math.round(parseFloat(price) * 100) : null,
          min_stock_alert_grams: Math.round((parseFloat(minStockKg) || 0) * 1000),
          updated_at: new Date().toISOString(),
        })
        .eq("id", product.id);
      if (err) throw err;
      onSaved();
    } catch (e: any) {
      showError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-border">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-text-primary">Edit Product</h2>
        <button onClick={onClose} className="text-text-muted hover:text-text-primary"><X className="h-4 w-4" /></button>
      </div>
      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-text-secondary mb-1 block">Product Name</label>
          <Input value={name} onChange={e => setName(e.target.value)} />
        </div>
        <div>
          <label className="text-xs font-medium text-text-secondary mb-1 block">Category</label>
          <select
            value={categoryId}
            onChange={e => setCategoryId(e.target.value)}
            className="w-full h-10 px-3 text-sm border border-border rounded-xl bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-emerald-500"
          >
            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Base Price / kg (₹)</label>
            <Input type="number" min={0} value={price} onChange={e => setPrice(e.target.value)} placeholder="e.g. 980" />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Min Stock Alert (kg)</label>
            <Input type="number" min={0} step={0.1} value={minStockKg} onChange={e => setMinStockKg(e.target.value)} />
          </div>
        </div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button size="sm" variant="outline" onClick={onClose}>Cancel</Button>
        <Button size="sm" variant="primary" onClick={handleSave} disabled={saving}>
          {saving ? <Spinner /> : "Save Changes"}
        </Button>
      </div>
    </div>
  );
}

// ─── Purchase Modal ─────────────────────────────────────────────────────────

function PurchaseModal({
  products,
  preselectedProduct,
  onClose,
  onSaved,
}: {
  products: any[];
  preselectedProduct: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { error: showError } = useToast();
  const [productId, setProductId] = useState(preselectedProduct?.id ?? "");
  const [purchaseDate, setPurchaseDate] = useState(getTodayIST());
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<"kg" | "g">("kg");
  const [pricePerKg, setPricePerKg] = useState("");
  const [supplier, setSupplier] = useState("");
  const [invoice, setInvoice] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const quantityGrams = quantity ? (unit === "kg" ? Math.round(parseFloat(quantity) * 1000) : Math.round(parseFloat(quantity))) : 0;
  const pricePerKgPaise = pricePerKg ? Math.round(parseFloat(pricePerKg) * 100) : 0;
  const totalCostPaise = quantityGrams > 0 && pricePerKgPaise > 0
    ? Math.round((quantityGrams / 1000) * pricePerKgPaise)
    : 0;

  async function handleSave() {
    if (!productId) { showError("Select a product"); return; }
    if (!quantityGrams || quantityGrams <= 0) { showError("Enter a valid quantity"); return; }
    if (!pricePerKgPaise || pricePerKgPaise <= 0) { showError("Enter purchase price"); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const now = new Date().toISOString();

      await (supabase.from("stock_purchases") as any).insert({
        shop_id: null,
        product_id: productId,
        supplier_name_snapshot: supplier || null,
        invoice_number: invoice || null,
        quantity_grams: quantityGrams,
        purchase_cost_per_kg_paise: pricePerKgPaise,
        total_purchase_cost_paise: totalCostPaise,
        purchase_date: purchaseDate,
        notes: notes || null,
        created_at: now,
        updated_at: now,
      });

      await (supabase.from("inventory_movements") as any).insert({
        shop_id: null,
        product_id: productId,
        movement_type: "purchase",
        quantity_grams: quantityGrams,
        direction: 1,
        unit_cost_paise: pricePerKgPaise,
        total_cost_paise: totalCostPaise,
        notes: notes || null,
        created_at: now,
      });

      const product = products.find(p => p.id === productId);
      if (product) {
        await (supabase.from("products") as any)
          .update({ current_stock_grams: (product.current_stock_grams ?? 0) + quantityGrams, updated_at: now })
          .eq("id", productId);
      }
      onSaved();
    } catch (e: any) {
      showError("Save failed: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-border">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-text-primary">Record Stock Purchase</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary"><X className="h-4 w-4" /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="text-xs font-medium text-text-secondary mb-1 block">Product *</label>
            <select
              value={productId}
              onChange={e => setProductId(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-border rounded-xl bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Select product...</option>
              {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Purchase Date</label>
            <Input type="date" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Price / kg (₹) *</label>
            <Input type="number" min={0} value={pricePerKg} onChange={e => setPricePerKg(e.target.value)} placeholder="e.g. 850" />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Quantity *</label>
            <Input type="number" min={0} step={unit === "kg" ? 0.001 : 1} value={quantity} onChange={e => setQuantity(e.target.value)} placeholder={`in ${unit}`} />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Unit</label>
            <div className="flex gap-1">
              {(["kg", "g"] as const).map(u => (
                <button
                  key={u}
                  onClick={() => setUnit(u)}
                  className={`flex-1 h-10 text-sm rounded-xl border transition-colors ${unit === u ? "bg-emerald-600 text-white border-emerald-600" : "border-border text-text-secondary hover:border-emerald-500"}`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          {totalCostPaise > 0 && (
            <div className="col-span-2 p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
              <div className="text-xs text-emerald-800">{(quantityGrams / 1000).toFixed(2)} kg @ {formatPaise(pricePerKgPaise)}/kg</div>
              <p className="text-base font-bold text-emerald-700 tabular-nums">{formatPaise(totalCostPaise)}</p>
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Supplier</label>
            <Input value={supplier} onChange={e => setSupplier(e.target.value)} placeholder="Optional" />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Invoice No.</label>
            <Input value={invoice} onChange={e => setInvoice(e.target.value)} placeholder="Optional" />
          </div>
          <div className="col-span-2">
            <label className="text-xs font-medium text-text-secondary mb-1 block">Notes</label>
            <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional" />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <><Spinner /> Recording...</> : "Record Purchase"}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}

// ─── Wastage Modal ─────────────────────────────────────────────────────────

function WastageModal({
  products,
  preselectedProduct,
  onClose,
  onSaved,
}: {
  products: any[];
  preselectedProduct: any;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { error: showError } = useToast();
  const [productId, setProductId] = useState(preselectedProduct?.id ?? "");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<"kg" | "g">("kg");
  const [reason, setReason] = useState("damaged");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const quantityGrams = quantity ? (unit === "kg" ? Math.round(parseFloat(quantity) * 1000) : Math.round(parseFloat(quantity))) : 0;

  async function handleSave() {
    if (!productId) { showError("Select a product"); return; }
    if (!quantityGrams || quantityGrams <= 0) { showError("Enter a valid quantity"); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const now = new Date().toISOString();
      const product = products.find(p => p.id === productId);
      await (supabase.from("inventory_movements") as any).insert({
        shop_id: null,
        product_id: productId,
        movement_type: "wastage",
        quantity_grams: quantityGrams,
        direction: -1,
        notes: `${reason}${notes ? ": " + notes : ""}`,
        created_at: now,
      });

      if (product) {
        await (supabase.from("products") as any)
          .update({ current_stock_grams: Math.max(0, (product.current_stock_grams ?? 0) - quantityGrams), updated_at: now })
          .eq("id", productId);
      }
      onSaved();
    } catch (e: any) {
      showError("Save failed: " + e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-border">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-text-primary">Record Wastage</h2>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Product *</label>
            <select
              value={productId}
              onChange={e => setProductId(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-border rounded-xl bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Select product...</option>
              {products.map(p => <option key={p.id} value={p.id}>{p.name} ({formatWeight(p.current_stock_grams ?? 0)})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Quantity</label>
              <Input type="number" min={0} step={unit === "kg" ? 0.001 : 1} value={quantity} onChange={e => setQuantity(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-text-secondary mb-1 block">Unit</label>
              <div className="flex gap-1">
                {(["kg", "g"] as const).map(u => (
                  <button
                    key={u}
                    onClick={() => setUnit(u)}
                    className={`flex-1 h-10 text-sm rounded-xl border transition-colors ${unit === u ? "bg-emerald-600 text-white border-emerald-600" : "border-border text-text-secondary"}`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Reason</label>
            <select
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-border rounded-xl bg-white text-text-primary focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {["damaged", "expired", "spillage", "quality_issue", "pest_damage", "other"].map(r => (
                <option key={r} value={r}>{r.replace("_", " ").replace(/\b\w/g, c => c.toUpperCase())}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Notes</label>
            <Input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional details" />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <><Spinner /> Recording...</> : "Record Wastage"}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}
