"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Search, Printer, X, ChevronDown, Ban, CreditCard, RefreshCw, AlertCircle, ArrowLeft } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/client";
import { formatPaise, formatWeight } from "@/lib/pricing/calculations";
import { formatISTDateTime, getDateRangeBoundaries, getISTDateFromUTC } from "@/lib/timezone/ist";
import { useToast } from "@/components/ui/toast-provider";
import { generateReceipt } from "@/lib/printer/receipt";
import { getPrinterTransport } from "@/lib/printer/transport";
import type { LocalOrderRecord } from "@/lib/offline/db";

const PAGE_SIZE = 30;

interface ServerOrderItem {
  id?: string;
  product_id?: string;
  product_name_snapshot: string;
  category_id_snapshot?: string;
  category_name_snapshot?: string;
  quantity_grams: number;
  price_per_kg_paise_snapshot: number;
  price_version_snapshot?: number;
  raw_amount_paise?: number;
  rounding_adj_paise: number;
  final_amount_paise: number;
}

interface ServerPayment {
  id: string;
  method: string;
  amount_paise: number;
  reference: string | null;
}

interface ServerOrderRow extends OrderSummary {
  client_order_id?: string;
  shop_id?: string;
  device_id?: string | null;
  cashier_id?: string | null;
  customer_phone_snapshot?: string | null;
  subtotal_paise?: number;
  total_rounding_adj_paise?: number;
  amount_paid_paise?: number;
  sale_date_ist?: string;
  order_items?: ServerOrderItem[];
  payments?: ServerPayment[];
}

function localToOrderDetail(local: LocalOrderRecord): OrderDetail {
  return {
    id: local.server_id ?? local.local_id,
    bill_number: local.bill_number,
    grand_total_paise: local.grand_total_paise,
    payment_method: local.payment_method,
    payment_status: local.payment_status,
    status: "completed",
    created_at: local.created_at,
    sync_status: local.sync_status,
    customer_name_snapshot: local.customer_name,
    amount_outstanding_paise: local.amount_outstanding_paise,
    subtotal_paise: local.subtotal_paise,
    total_rounding_adj_paise: local.total_rounding_adj_paise,
    print_count: 0,
    cashier: { full_name: "Cashier" },
    shop: { name: "MAGILCHI STORES", address_line1: null, phone: null },
    order_items: (local.items ?? []).map((it) => ({
      product_name_snapshot: it.product_name,
      quantity_grams: it.quantity_grams,
      price_per_kg_paise_snapshot: it.price_per_kg_paise,
      final_amount_paise: it.final_amount_paise,
      rounding_adj_paise: it.rounding_adj_paise,
    })),
    payments: (local.payments ?? []).map((p) => ({
      id: p.local_id,
      method: p.method,
      amount_paise: p.amount_paise,
      reference: p.reference,
    })),
  };
}

interface OrderSummary {
  id: string;
  bill_number: string;
  grand_total_paise: number;
  payment_method: string | null;
  payment_status: string;
  status: string;
  created_at: string;
  sync_status: string;
  customer_name_snapshot: string | null;
  amount_outstanding_paise: number;
}

interface OrderDetail extends OrderSummary {
  order_items: Array<{
    product_name_snapshot: string;
    quantity_grams: number;
    price_per_kg_paise_snapshot: number;
    final_amount_paise: number;
    rounding_adj_paise: number;
  }>;
  payments: Array<{ id: string; method: string; amount_paise: number; reference: string | null }>;
  cashier: { full_name: string | null } | null;
  subtotal_paise: number;
  total_rounding_adj_paise: number;
  print_count: number;
  shop: { name: string; address_line1: string | null; phone: string | null } | null;
}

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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      {children}
    </div>
  );
}

export default function OrdersPage() {
  const { success, error: showError } = useToast();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState<"today" | "yesterday" | "week" | "month" | "all">("today");
  const [page, setPage] = useState(0);
  const [reprinting, setReprinting] = useState(false);
  const [settleModal, setSettleModal] = useState(false);
  const [cancelModal, setCancelModal] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didMountSearchRef = useRef(false);

  const loadOrders = useCallback(async (reset = true, searchOverride?: string) => {
    const activeSearch = (searchOverride !== undefined ? searchOverride : search).trim();
    if (reset) {
      setLoading(true);
      setPage(0);
      setFetchError(null);
    } else {
      setLoadingMore(true);
    }

    try {
      const pg = reset ? 0 : page + 1;
      let startDate: Date | null = null;
      let endDate: Date | null = null;

      if (dateFilter !== "all") {
        const period = dateFilter === "month" ? "30days" : dateFilter;
        const bounds = getDateRangeBoundaries(period);
        startDate = bounds.start;
        endDate = bounds.end;
      }

      // 1. Always load local IndexedDB orders first (works 100% offline)
      let localRows: OrderSummary[] = [];
      let allLocal: LocalOrderRecord[] = [];
      try {
        const { getDB } = await import("@/lib/offline/db");
        const db = getDB();
        allLocal = await db.orders.toArray();
        localRows = allLocal
          .filter((o) => {
            if (!startDate || !endDate) return true;
            const created = new Date(o.created_at);
            if (isNaN(created.getTime())) return false;
            return created >= startDate && created < endDate;
          })
          .filter((o) => {
            if (!activeSearch) return true;
            const q = activeSearch.toLowerCase();
            return (
              (o.bill_number ?? "").toLowerCase().includes(q) ||
              (o.customer_name ?? "").toLowerCase().includes(q)
            );
          })
          .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
          .map((o) => ({
            id: o.server_id ?? o.local_id,
            bill_number: o.bill_number,
            grand_total_paise: o.grand_total_paise,
            payment_method: o.payment_method,
            payment_status: o.payment_status,
            status: "completed",
            created_at: o.created_at,
            sync_status: o.sync_status,
            customer_name_snapshot: o.customer_name,
            amount_outstanding_paise: o.amount_outstanding_paise,
          }));
      } catch (dbErr) {
        console.warn("IndexedDB orders read failed:", dbErr);
      }

      if (reset) {
        setOrders(localRows);
      }

      // 2. If online, fetch server orders, cache them locally, and merge
      if (typeof navigator !== "undefined" && navigator.onLine) {
        const supabase = createClient();
        let query = supabase
          .from("orders")
          .select(
            "id, client_order_id, bill_number, shop_id, device_id, cashier_id, grand_total_paise, subtotal_paise, total_rounding_adj_paise, payment_method, payment_status, status, created_at, sync_status, sale_date_ist, customer_name_snapshot, customer_phone_snapshot, amount_paid_paise, amount_outstanding_paise, order_items(id, product_id, product_name_snapshot, category_id_snapshot, category_name_snapshot, quantity_grams, price_per_kg_paise_snapshot, price_version_snapshot, raw_amount_paise, rounding_adj_paise, final_amount_paise), payments(id, method, amount_paise, reference)"
          )
          .order("created_at", { ascending: false })
          .range(pg * PAGE_SIZE, pg * PAGE_SIZE + PAGE_SIZE - 1);

        if (startDate && endDate) {
          query = query
            .gte("created_at", startDate.toISOString())
            .lt("created_at", endDate.toISOString());
        }

        if (activeSearch) {
          query = query.or(`bill_number.ilike.%${activeSearch}%,customer_name_snapshot.ilike.%${activeSearch}%`);
        }

        const { data, error: supaError } = await query;

        if (supaError) {
          console.error("Orders fetch error:", supaError);
          setFetchError(`Server error: ${supaError.message}. Showing local orders.`);
          setHasMore(false);
          return;
        }

        const serverRows = (data ?? []) as unknown as ServerOrderRow[];
        setHasMore(serverRows.length === PAGE_SIZE);

        // Cache fetched server orders into IndexedDB so they remain available offline
        if (serverRows.length > 0) {
          try {
            const { getDB } = await import("@/lib/offline/db");
            const db = getDB();
            const existingByBill = new Map(allLocal.map((l) => [l.bill_number, l]));
            const toCache: LocalOrderRecord[] = [];

            for (const row of serverRows) {
              const existing = existingByBill.get(row.bill_number);
              // Never overwrite an unsynced local order
              if (existing && existing.sync_status !== "synced") continue;

              const createdIso = row.created_at || new Date().toISOString();
              const paymentMethod =
                row.payment_method === "cash" || row.payment_method === "upi" || row.payment_method === "credit"
                  ? row.payment_method
                  : null;
              const paymentStatus =
                row.payment_status === "partial" || row.payment_status === "pending"
                  ? row.payment_status
                  : "paid";

              toCache.push({
                local_id: existing?.local_id ?? row.client_order_id ?? row.id,
                server_id: row.id,
                client_order_id: row.client_order_id ?? existing?.client_order_id ?? row.id,
                bill_number: row.bill_number,
                shop_id: row.shop_id ?? existing?.shop_id ?? "",
                device_id: row.device_id ?? existing?.device_id ?? null,
                cashier_id: row.cashier_id ?? existing?.cashier_id ?? null,
                customer_name: row.customer_name_snapshot ?? null,
                customer_phone: row.customer_phone_snapshot ?? existing?.customer_phone ?? null,
                payment_method: paymentMethod,
                payment_status: paymentStatus,
                subtotal_paise: row.subtotal_paise ?? row.grand_total_paise,
                total_rounding_adj_paise: row.total_rounding_adj_paise ?? 0,
                grand_total_paise: row.grand_total_paise,
                amount_paid_paise: row.amount_paid_paise ?? (row.grand_total_paise - (row.amount_outstanding_paise ?? 0)),
                amount_outstanding_paise: row.amount_outstanding_paise ?? 0,
                sync_status: "synced",
                sale_date_ist: row.sale_date_ist ?? getISTDateFromUTC(new Date(createdIso)),
                created_at: createdIso,
                items: (row.order_items ?? []).map((it, idx) => ({
                  local_id: it.id ?? `${row.id}-item-${idx}`,
                  product_id: it.product_id ?? "",
                  product_name: it.product_name_snapshot,
                  category_id: it.category_id_snapshot ?? "",
                  category_name: it.category_name_snapshot ?? "",
                  quantity_grams: it.quantity_grams,
                  price_per_kg_paise: it.price_per_kg_paise_snapshot,
                  price_version: it.price_version_snapshot ?? 1,
                  raw_amount_paise: it.raw_amount_paise ?? it.final_amount_paise,
                  rounding_adj_paise: it.rounding_adj_paise ?? 0,
                  final_amount_paise: it.final_amount_paise,
                })),
                payments: (row.payments ?? []).map((p) => ({
                  local_id: p.id,
                  method: p.method === "upi" || p.method === "credit" ? p.method : "cash",
                  amount_paise: p.amount_paise,
                  reference: p.reference,
                })),
              });
            }

            if (toCache.length > 0) {
              await db.orders.bulkPut(toCache);
            }
          } catch (cacheErr) {
            console.warn("Failed to cache server orders locally:", cacheErr);
          }
        }

        if (reset) {
          const serverBills = new Set(serverRows.map((r) => r.bill_number));
          const unsyncedLocal = localRows.filter((l) => !serverBills.has(l.bill_number));
          const merged = [...unsyncedLocal, ...serverRows].sort((a, b) =>
            (b.created_at ?? "").localeCompare(a.created_at ?? "")
          );
          setOrders(merged);
        } else {
          setOrders((prev) => {
            const seen = new Set(prev.map((o) => o.bill_number));
            const next = serverRows.filter((r) => !seen.has(r.bill_number));
            return [...prev, ...next];
          });
          setPage(pg);
        }
      } else {
        setHasMore(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load orders";
      console.error("Orders load error:", err);
      setFetchError(`${msg}. Showing any locally saved orders.`);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [dateFilter, page, search]);

  async function loadOrderDetail(orderId: string) {
    let localMatch: LocalOrderRecord | null = null;
    try {
      const { getDB } = await import("@/lib/offline/db");
      const db = getDB();
      localMatch = (await db.orders.get(orderId)) ?? null;
      if (!localMatch) {
        // server_id is not an indexed Dexie field — scan in memory safely
        const all = await db.orders.toArray();
        localMatch =
          all.find((o) => o.local_id === orderId || o.server_id === orderId || o.client_order_id === orderId) ?? null;
      }

      if (localMatch && (typeof navigator === "undefined" || !navigator.onLine || !localMatch.server_id)) {
        setSelectedOrder(localToOrderDetail(localMatch));
        return;
      }
    } catch (dbErr) {
      console.warn("IndexedDB order detail read failed:", dbErr);
    }

    try {
      const supabase = createClient();
      const targetId = localMatch?.server_id ?? orderId;
      const { data, error: supaError } = await supabase
        .from("orders")
        .select(`
          *,
          order_items(product_name_snapshot, quantity_grams, price_per_kg_paise_snapshot, final_amount_paise, rounding_adj_paise),
          payments(id, method, amount_paise, reference)
        `)
        .eq("id", targetId)
        .single();

      if (supaError || !data) {
        if (localMatch) {
          setSelectedOrder(localToOrderDetail(localMatch));
          return;
        }
        if (supaError) {
          showError("Could not load order details: " + supaError.message);
        }
        setSelectedOrder(null);
        return;
      }

      setSelectedOrder(data as unknown as OrderDetail);
    } catch {
      if (localMatch) {
        setSelectedOrder(localToOrderDetail(localMatch));
      } else {
        setSelectedOrder(null);
      }
    }
  }

  useEffect(() => {
    loadOrders(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilter]);

  // Debounced search refresh (skip initial mount)
  useEffect(() => {
    if (!didMountSearchRef.current) {
      didMountSearchRef.current = true;
      return;
    }
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      loadOrders(true, search);
    }, 300);
    return () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  async function handleReprint() {
    if (!selectedOrder) return;
    setReprinting(true);
    try {
      const primaryPayment = selectedOrder.payments?.[0];
      const shopName =
        (typeof localStorage !== "undefined" && localStorage.getItem("shop_name")) || "MAGILCHI STORES";
      const footer =
        (typeof localStorage !== "undefined" && localStorage.getItem("receipt_footer")) || "Thank You! Visit Again";
      const receiptData = generateReceipt({
        shopName,
        shopAddress: "",
        shopPhone: "",
        billNumber: selectedOrder.bill_number,
        createdAt: new Date(selectedOrder.created_at),
        cashierName: "",
        items: selectedOrder.order_items.map(i => ({
          productName: i.product_name_snapshot,
          quantityGrams: i.quantity_grams,
          pricePerKgPaise: i.price_per_kg_paise_snapshot,
          finalAmountPaise: i.final_amount_paise,
        })),
        totalWeightGrams: selectedOrder.order_items.reduce((s, i) => s + i.quantity_grams, 0),
        subtotalPaise: selectedOrder.subtotal_paise ?? 0,
        roundingAdjPaise: selectedOrder.total_rounding_adj_paise ?? 0,
        grandTotalPaise: selectedOrder.grand_total_paise,
        paymentMethod: (primaryPayment?.method ?? "cash") as "cash" | "upi" | "credit",
        amountReceivedPaise: primaryPayment?.amount_paise,
        footer,
        isDuplicate: true,
        paperWidth: "58mm",
      });
      const transport = getPrinterTransport();
      await transport.print(receiptData);

      // Increment print_count when online & synced
      if (typeof navigator !== "undefined" && navigator.onLine && selectedOrder.sync_status === "synced") {
        try {
          const supabase = createClient();
          await (supabase.from("orders") as any).update({ print_count: (selectedOrder.print_count ?? 0) + 1 }).eq("id", selectedOrder.id);
          await loadOrderDetail(selectedOrder.id);
        } catch {}
      }
      success("Receipt reprinted");
    } catch (e: any) {
      showError("Reprint failed: " + e.message);
    } finally {
      setReprinting(false);
    }
  }

  async function handleCancelOrder(reason: string) {
    if (!selectedOrder) return;
    try {
      const supabase = createClient();
      const now = new Date().toISOString();
      await (supabase.from("orders") as any).update({
        status: "cancelled",
        notes: `Cancelled: ${reason}`,
        updated_at: now,
      }).eq("id", selectedOrder.id);

      // Reverse stock for each item
      for (const item of selectedOrder.order_items) {
        await (supabase.from("inventory_movements") as any).insert({
          product_id: null,
          movement_type: "return",
          quantity_grams: item.quantity_grams,
          direction: 1,
          notes: `Order cancelled: ${selectedOrder.bill_number}`,
          created_at: now,
        });
      }

      await loadOrders(true);
      setSelectedOrder(null);
      setCancelModal(false);
      success("Order cancelled and stock reversed");
    } catch (e: any) {
      showError("Cancel failed: " + e.message);
    }
  }

  async function handleSettleCredit(amount: number, method: string) {
    if (!selectedOrder) return;
    try {
      const supabase = createClient();
      const now = new Date().toISOString();

      await (supabase.from("payments") as any).insert({
        order_id: selectedOrder.id,
        method,
        amount_paise: amount,
        created_at: now,
      });

      const newOutstanding = Math.max(0, selectedOrder.amount_outstanding_paise - amount);
      await (supabase.from("orders") as any).update({
        amount_outstanding_paise: newOutstanding,
        payment_status: newOutstanding === 0 ? "paid" : "partial",
        updated_at: now,
      }).eq("id", selectedOrder.id);

      await loadOrderDetail(selectedOrder.id);
      await loadOrders(true);
      setSettleModal(false);
      success(`Settled ${formatPaise(amount)} via ${method}`);
    } catch (e: any) {
      showError("Settle failed: " + e.message);
    }
  }

  return (
    <div className="flex flex-col md:flex-row h-full overflow-hidden">
      {/* Left: Order list */}
      <div
        className={`${
          selectedOrder ? "hidden md:flex" : "flex"
        } w-full md:w-80 xl:w-96 shrink-0 flex-col h-full border-r border-border`}
      >
        <div className="p-3 border-b border-border space-y-2">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
              <Input
                placeholder="Search bills..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") loadOrders(true); }}
                className="pl-8 h-8 text-sm"
              />
            </div>
            <button
              onClick={() => loadOrders(true)}
              disabled={loading}
              title="Refresh orders"
              className="h-8 w-8 shrink-0 flex items-center justify-center rounded border border-border bg-bg-secondary text-text-secondary hover:border-olive hover:text-olive transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
          <div className="flex gap-1 flex-wrap">
            {(["today", "yesterday", "week", "month", "all"] as const).map(f => (
              <button
                key={f}
                onClick={() => setDateFilter(f)}
                className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                  dateFilter === f ? "bg-olive text-white border-olive" : "bg-bg-secondary text-text-secondary border-border hover:border-olive"
                }`}
              >
                {f === "today" ? "Today" : f === "yesterday" ? "Yesterday" : f === "week" ? "7 Days" : f === "month" ? "30 Days" : "All"}
              </button>
            ))}
          </div>
          {fetchError && (
            <div className="flex items-start gap-1.5 p-2 rounded border border-status-warning/40 bg-status-warning/10 text-xs text-status-warning">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{fetchError}</span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {loading ? (
            <div className="p-4 text-sm text-text-muted text-center flex items-center justify-center gap-2"><Spinner /> Loading...</div>
          ) : orders.length === 0 ? (
            <div className="p-4 text-sm text-text-muted text-center space-y-2">
              <p>No orders found</p>
              {dateFilter !== "all" && (
                <button
                  onClick={() => setDateFilter("all")}
                  className="text-xs text-olive underline hover:text-brand"
                >
                  Show all orders
                </button>
              )}
            </div>
          ) : (
            <>
              {orders.map(order => (
                <button
                  key={order.id}
                  onClick={() => loadOrderDetail(order.id)}
                  className={`w-full text-left px-4 py-3 hover:bg-bg-secondary transition-colors ${
                    selectedOrder?.id === order.id ? "bg-bg-secondary border-l-2 border-olive" : ""
                  }`}
                >
                  <div className="flex justify-between items-start mb-1">
                    <span className="text-xs font-mono font-medium text-text-primary">{order.bill_number}</span>
                    <span className="text-sm font-bold tabular-nums text-text-primary">{formatPaise(order.grand_total_paise)}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs text-text-secondary">
                      {formatISTDateTime(new Date(order.created_at)).split(",")[1]?.trim()}
                    </span>
                    <Badge
                      variant={order.payment_method === "cash" ? "success" : order.payment_method === "upi" ? "olive" : "error"}
                      className="text-2xs"
                    >
                      {order.payment_method ?? "—"}
                    </Badge>
                    {order.status === "cancelled" && <Badge variant="error" className="text-2xs">cancelled</Badge>}
                    {order.amount_outstanding_paise > 0 && <Badge variant="warning" className="text-2xs">credit</Badge>}
                    {order.sync_status !== "synced" && <Badge variant="warning" className="text-2xs">offline</Badge>}
                  </div>
                  {order.customer_name_snapshot && (
                    <p className="text-xs text-text-muted mt-0.5">{order.customer_name_snapshot}</p>
                  )}
                </button>
              ))}
              {hasMore && (
                <button
                  onClick={() => loadOrders(false)}
                  disabled={loadingMore}
                  className="w-full py-3 text-xs text-olive hover:text-brand flex items-center justify-center gap-1.5 hover:bg-bg-secondary transition-colors"
                >
                  {loadingMore ? <><Spinner /> Loading more...</> : <><ChevronDown className="h-3.5 w-3.5" /> Load more</>}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right: Order detail */}
      <div className={`${selectedOrder ? "flex-1" : "hidden md:block md:flex-1"} overflow-y-auto`}>
        {selectedOrder ? (
          <div className="p-4 max-w-2xl">
            <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setSelectedOrder(null)}
                  className="md:hidden p-1.5 -ml-1.5 hover:bg-bg-secondary rounded text-text-secondary"
                  aria-label="Back to orders"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div>
                  <h2 className="text-base font-bold text-text-primary">Bill #{selectedOrder.bill_number}</h2>
                  <p className="text-xs text-text-secondary">{formatISTDateTime(new Date(selectedOrder.created_at))}</p>
                  {selectedOrder.print_count > 0 && (
                    <p className="text-xs text-text-muted">Printed {selectedOrder.print_count}× previously</p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                {selectedOrder.status !== "cancelled" && selectedOrder.amount_outstanding_paise > 0 && (
                  <Button size="sm" variant="outline" onClick={() => setSettleModal(true)}>
                    <CreditCard className="h-3.5 w-3.5 mr-1" /> Settle Credit
                  </Button>
                )}
                {selectedOrder.status !== "cancelled" && (
                  <Button size="sm" variant="outline" className="text-status-error border-status-error/40 hover:bg-status-error/10" onClick={() => setCancelModal(true)}>
                    <Ban className="h-3.5 w-3.5 mr-1" /> Cancel
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={handleReprint} disabled={reprinting}>
                  {reprinting ? <Spinner /> : <Printer className="h-3.5 w-3.5" />}
                  <span className="ml-1">Reprint</span>
                </Button>
                <button onClick={() => setSelectedOrder(null)} className="p-1.5 hover:bg-bg-secondary rounded">
                  <X className="h-4 w-4 text-text-muted" />
                </button>
              </div>
            </div>

            {selectedOrder.status === "cancelled" && (
              <div className="mb-3 p-3 bg-status-error/10 border border-status-error/30 rounded-lg">
                <p className="text-sm text-status-error font-medium">This order has been cancelled</p>
              </div>
            )}

            <div className="space-y-3">
              {selectedOrder.customer_name_snapshot && (
                <Card>
                  <CardContent className="p-3">
                    <p className="text-xs text-text-secondary">Customer</p>
                    <p className="text-sm font-medium">{selectedOrder.customer_name_snapshot}</p>
                  </CardContent>
                </Card>
              )}

              <Card>
                <CardHeader><CardTitle>Items</CardTitle></CardHeader>
                <CardContent>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs text-text-secondary border-b border-border">
                        <th className="text-left pb-2">Product</th>
                        <th className="text-right pb-2">Weight</th>
                        <th className="text-right pb-2">Rate/kg</th>
                        <th className="text-right pb-2">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {selectedOrder.order_items?.map((item, i) => (
                        <tr key={i}>
                          <td className="py-2 font-medium text-sm">{item.product_name_snapshot}</td>
                          <td className="py-2 text-right text-text-secondary text-xs">{formatWeight(item.quantity_grams)}</td>
                          <td className="py-2 text-right text-text-secondary text-xs">{formatPaise(item.price_per_kg_paise_snapshot)}/kg</td>
                          <td className="py-2 text-right font-bold tabular-nums">{formatPaise(item.final_amount_paise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-3 space-y-1.5">
                  <div className="flex justify-between text-xs text-text-secondary">
                    <span>Subtotal</span>
                    <span className="tabular-nums">{formatPaise(selectedOrder.subtotal_paise)}</span>
                  </div>
                  {selectedOrder.total_rounding_adj_paise > 0 && (
                    <div className="flex justify-between text-xs text-text-muted">
                      <span>Rounding</span>
                      <span className="tabular-nums">+{formatPaise(selectedOrder.total_rounding_adj_paise)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-base font-bold border-t border-border pt-1.5">
                    <span>Grand Total</span>
                    <span className="tabular-nums">{formatPaise(selectedOrder.grand_total_paise)}</span>
                  </div>
                  {selectedOrder.amount_outstanding_paise > 0 && (
                    <div className="flex justify-between text-sm text-status-error font-medium">
                      <span>Outstanding (Credit)</span>
                      <span className="tabular-nums">{formatPaise(selectedOrder.amount_outstanding_paise)}</span>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle>Payment History</CardTitle></CardHeader>
                <CardContent className="space-y-1">
                  {selectedOrder.payments?.map((p, i) => (
                    <div key={i} className="flex justify-between text-sm">
                      <span className="text-text-secondary capitalize">{p.method}</span>
                      <span className="font-bold tabular-nums">{formatPaise(p.amount_paise)}</span>
                    </div>
                  ))}
                  {(!selectedOrder.payments || selectedOrder.payments.length === 0) && (
                    <p className="text-xs text-text-muted">No payment records</p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full text-center p-8">
            <Printer className="h-10 w-10 text-text-muted mb-3" />
            <p className="text-text-muted text-sm">Select an order to view details</p>
          </div>
        )}
      </div>

      {/* Settle Credit Modal */}
      {settleModal && selectedOrder && (
        <SettleCreditModal
          order={selectedOrder}
          onClose={() => setSettleModal(false)}
          onSettle={handleSettleCredit}
        />
      )}

      {/* Cancel Order Modal */}
      {cancelModal && selectedOrder && (
        <CancelOrderModal
          order={selectedOrder}
          onClose={() => setCancelModal(false)}
          onCancel={handleCancelOrder}
        />
      )}
    </div>
  );
}

function SettleCreditModal({
  order,
  onClose,
  onSettle,
}: {
  order: OrderDetail;
  onClose: () => void;
  onSettle: (amount: number, method: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState(String(order.amount_outstanding_paise / 100));
  const [method, setMethod] = useState("cash");
  const [saving, setSaving] = useState(false);
  const { error: showError } = useToast();

  async function handleSubmit() {
    const paise = Math.round(parseFloat(amount) * 100);
    if (!paise || paise <= 0) { showError("Enter a valid amount"); return; }
    if (paise > order.amount_outstanding_paise) { showError("Cannot settle more than outstanding amount"); return; }
    setSaving(true);
    try {
      await onSettle(paise, method);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-bg-card rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-text-primary">Settle Credit</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="p-3 bg-bg-secondary rounded-lg">
          <p className="text-xs text-text-secondary">Outstanding for {order.bill_number}</p>
          <p className="text-xl font-bold text-status-error">{formatPaise(order.amount_outstanding_paise)}</p>
        </div>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Amount (₹)</label>
            <Input type="number" min={0} step={0.01} value={amount} onChange={e => setAmount(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Payment Method</label>
            <div className="flex gap-1.5">
              {["cash", "upi"].map(m => (
                <button
                  key={m}
                  onClick={() => setMethod(m)}
                  className={`flex-1 h-9 text-sm rounded border transition-colors capitalize ${method === m ? "bg-olive text-white border-olive" : "border-border text-text-secondary hover:border-olive"}`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSubmit} disabled={saving}>
            {saving ? <><svg className="animate-spin h-4 w-4 mr-1" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" /></svg> Settling...</> : "Settle Payment"}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}

function CancelOrderModal({
  order,
  onClose,
  onCancel,
}: {
  order: OrderDetail;
  onClose: () => void;
  onCancel: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const { error: showError } = useToast();

  async function handleSubmit() {
    if (!reason.trim()) { showError("Enter a reason for cancellation"); return; }
    setSaving(true);
    try {
      await onCancel(reason.trim());
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-bg-card rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-status-error">Cancel Order</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="p-3 bg-status-error/10 border border-status-error/30 rounded-lg">
          <p className="text-xs text-text-secondary">Cancelling {order.bill_number}</p>
          <p className="text-sm font-bold">{formatPaise(order.grand_total_paise)}</p>
          <p className="text-xs text-text-muted mt-1">Stock will be reversed for all items</p>
        </div>
        <div>
          <label className="text-xs font-medium text-text-secondary mb-1 block">Reason for cancellation *</label>
          <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Customer returned, billing error..." />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>Keep Order</Button>
          <Button size="sm" disabled={saving} onClick={handleSubmit} className="bg-status-error text-white hover:bg-status-error/90 border-status-error">
            {saving ? "Cancelling..." : "Cancel Order"}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}
