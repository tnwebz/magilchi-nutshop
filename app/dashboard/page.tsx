"use client";

import React, { useState, useEffect } from "react";
import { ShoppingCart, Package, TrendingUp, AlertTriangle, RefreshCw, Plus, BarChart2, Warehouse } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { createClient } from "@/lib/supabase/client";
import { formatPaise, formatWeight } from "@/lib/pricing/calculations";
import { getDateRangeBoundaries, formatISTDateTime } from "@/lib/timezone/ist";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import Link from "next/link";

interface DashboardMetrics {
  grossSalesPaise: number;
  totalBills: number;
  avgBillPaise: number;
  cashPaise: number;
  upiPaise: number;
  creditPaise: number;
  totalWeightGrams: number;
  pendingCreditPaise: number;
  topProducts: { name: string; revenue_paise: number; weight_grams: number }[];
  hourlySales: { hour: string; amount_paise: number }[];
  lowStockProducts: { name: string; stock_grams: number; min_grams: number }[];
  unpricedProducts: number;
  recentOrders: { bill_number: string; grand_total_paise: number; payment_method: string; created_at: string }[];
}

const EMPTY_METRICS: DashboardMetrics = {
  grossSalesPaise: 0,
  totalBills: 0,
  avgBillPaise: 0,
  cashPaise: 0,
  upiPaise: 0,
  creditPaise: 0,
  totalWeightGrams: 0,
  pendingCreditPaise: 0,
  topProducts: [],
  hourlySales: Array.from({ length: 12 }, (_, i) => ({
    hour: i === 0 ? "12am" : i < 6 ? `${i * 2}am` : i === 6 ? "12pm" : `${(i - 6) * 2}pm`,
    amount_paise: 0,
  })),
  lowStockProducts: [],
  unpricedProducts: 0,
  recentOrders: [],
};

export default function DashboardPage() {
  const [metrics, setMetrics] = useState<DashboardMetrics>(EMPTY_METRICS);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  async function loadMetrics() {
    setLoading(true);
    try {
      const supabase = createClient();
      const { start, end } = getDateRangeBoundaries("today");

      const [ordersRes, productsRes] = await Promise.all([
        supabase
          .from("orders")
          .select("*, order_items(product_id, product_name_snapshot, quantity_grams, final_amount_paise), payments(method, amount_paise)")
          .eq("status", "completed")
          .gte("created_at", start.toISOString())
          .lt("created_at", end.toISOString())
          .order("created_at", { ascending: false }),
        supabase
          .from("products")
          .select("id, name, current_stock_grams, min_stock_alert_grams, selling_price_per_kg_paise")
          .eq("is_archived", false),
      ]);

      type OrderRow = { grand_total_paise: number; payment_status: string; amount_outstanding_paise: number; bill_number: string; payment_method: string | null; created_at: string; order_items: { product_id: string; product_name_snapshot: string; quantity_grams: number; final_amount_paise: number }[]; payments: { method: string; amount_paise: number }[] };
      type ProductRow = { id: string; name: string; current_stock_grams: number; min_stock_alert_grams: number; selling_price_per_kg_paise: number | null };
      const orders = (ordersRes.data ?? []) as unknown as OrderRow[];
      const products = (productsRes.data ?? []) as unknown as ProductRow[];

      let grossSalesPaise = 0;
      let cashPaise = 0;
      let upiPaise = 0;
      let creditPaise = 0;
      let totalWeightGrams = 0;
      let pendingCreditPaise = 0;

      const productRevMap: Record<string, { name: string; revenue_paise: number; weight_grams: number }> = {};

      for (const order of orders) {
        grossSalesPaise += order.grand_total_paise;
        if (order.payment_status === "pending" || order.payment_status === "partial") {
          pendingCreditPaise += order.amount_outstanding_paise;
        }
        for (const p of (order as any).payments ?? []) {
          if (p.method === "cash") cashPaise += p.amount_paise;
          else if (p.method === "upi") upiPaise += p.amount_paise;
          else if (p.method === "credit") creditPaise += p.amount_paise;
        }
        for (const item of (order as any).order_items ?? []) {
          totalWeightGrams += item.quantity_grams;
          if (!productRevMap[item.product_id]) {
            productRevMap[item.product_id] = { name: item.product_name_snapshot, revenue_paise: 0, weight_grams: 0 };
          }
          productRevMap[item.product_id].revenue_paise += item.final_amount_paise;
          productRevMap[item.product_id].weight_grams += item.quantity_grams;
        }
      }

      const topProducts = Object.values(productRevMap)
        .sort((a, b) => b.revenue_paise - a.revenue_paise)
        .slice(0, 5);

      const totalBills = orders.length;
      const avgBillPaise = totalBills > 0 ? Math.round(grossSalesPaise / totalBills) : 0;

      const lowStockProducts = products
        .filter((p) => p.min_stock_alert_grams > 0 && p.current_stock_grams > 0 && p.current_stock_grams <= p.min_stock_alert_grams)
        .map((p) => ({ name: p.name, stock_grams: p.current_stock_grams, min_grams: p.min_stock_alert_grams }))
        .slice(0, 10);

      const unpricedProducts = products.filter((p) => !p.selling_price_per_kg_paise).length;

      const recentOrders = orders.slice(0, 10).map((o) => ({
        bill_number: o.bill_number,
        grand_total_paise: o.grand_total_paise,
        payment_method: o.payment_method ?? "unknown",
        created_at: o.created_at,
      }));

      setMetrics({
        grossSalesPaise,
        totalBills,
        avgBillPaise,
        cashPaise,
        upiPaise,
        creditPaise,
        totalWeightGrams,
        pendingCreditPaise,
        topProducts,
        hourlySales: EMPTY_METRICS.hourlySales,
        lowStockProducts,
        unpricedProducts,
        recentOrders,
      });
      setLastUpdated(new Date());
    } catch {
      // Silently fail — show zeroes
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadMetrics(); }, []);

  const kpis = [
    { label: "Today's Sales", value: formatPaise(metrics.grossSalesPaise), icon: TrendingUp, color: "text-olive" },
    { label: "Total Bills", value: String(metrics.totalBills), icon: ShoppingCart, color: "text-brand-brown" },
    { label: "Avg Bill", value: formatPaise(metrics.avgBillPaise), icon: BarChart2, color: "text-accent" },
    { label: "Total Weight", value: formatWeight(metrics.totalWeightGrams), icon: Package, color: "text-brand-brown" },
  ];

  return (
    <div className="p-4 space-y-4 max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-text-primary">Dashboard</h1>
          {lastUpdated && (
            <p className="text-xs text-text-muted">Last updated: {formatISTDateTime(lastUpdated)}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={loadMetrics} disabled={loading} className="p-1.5 rounded hover:bg-bg-secondary text-text-secondary disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-text-secondary mb-1">{kpi.label}</p>
                  <p className={`text-xl font-bold tabular-nums ${kpi.color}`}>{kpi.value}</p>
                </div>
                <kpi.icon className={`h-5 w-5 ${kpi.color} opacity-60`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Revenue breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Today's Revenue Breakdown</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-3 mb-4">
              {[
                { label: "Cash", value: metrics.cashPaise, color: "text-status-success" },
                { label: "UPI / Online", value: metrics.upiPaise, color: "text-olive" },
                { label: "Credit", value: metrics.pendingCreditPaise, color: "text-status-error" },
              ].map((item) => (
                <div key={item.label} className="text-center p-3 bg-bg-secondary rounded-md">
                  <p className="text-xs text-text-secondary mb-1">{item.label}</p>
                  <p className={`text-base font-bold tabular-nums ${item.color}`}>{formatPaise(item.value)}</p>
                </div>
              ))}
            </div>

            {/* Segmented bar */}
            {metrics.grossSalesPaise > 0 && (
              <div className="h-3 rounded-full overflow-hidden flex gap-0.5">
                {metrics.cashPaise > 0 && (
                  <div
                    className="bg-status-success rounded-l-full"
                    style={{ width: `${(metrics.cashPaise / metrics.grossSalesPaise) * 100}%` }}
                    title={`Cash: ${formatPaise(metrics.cashPaise)}`}
                  />
                )}
                {metrics.upiPaise > 0 && (
                  <div
                    className="bg-olive"
                    style={{ width: `${(metrics.upiPaise / metrics.grossSalesPaise) * 100}%` }}
                    title={`UPI: ${formatPaise(metrics.upiPaise)}`}
                  />
                )}
                {metrics.pendingCreditPaise > 0 && (
                  <div
                    className="bg-status-error rounded-r-full"
                    style={{ width: `${(metrics.pendingCreditPaise / metrics.grossSalesPaise) * 100}%` }}
                    title={`Credit: ${formatPaise(metrics.pendingCreditPaise)}`}
                  />
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Quick Actions</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {[
              { href: "/billing", label: "New Bill", icon: ShoppingCart },
              { href: "/products?action=new", label: "Add Product", icon: Plus },
              { href: "/inventory?tab=purchases", label: "Record Purchase", icon: Package },
              { href: "/analytics", label: "View Analytics", icon: BarChart2 },
              { href: "/inventory", label: "Inventory Register", icon: Warehouse },
            ].map((action) => (
              <Link
                key={action.href}
                href={action.href}
                className="flex items-center gap-2 px-3 py-2 rounded hover:bg-bg-secondary text-sm text-text-primary transition-colors"
              >
                <action.icon className="h-4 w-4 text-olive" />
                {action.label}
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Top products + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card>
          <CardHeader><CardTitle>Top Products Today</CardTitle></CardHeader>
          <CardContent>
            {metrics.topProducts.length === 0 ? (
              <p className="text-sm text-text-muted text-center py-4">No sales today</p>
            ) : (
              <div className="space-y-2">
                {metrics.topProducts.map((p, i) => (
                  <div key={p.name} className="flex items-center gap-3">
                    <span className="text-xs font-bold text-text-muted w-5 text-right">{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-text-primary truncate">{p.name}</p>
                      <p className="text-xs text-text-secondary">{formatWeight(p.weight_grams)}</p>
                    </div>
                    <span className="text-sm font-bold text-text-primary tabular-nums">
                      {formatPaise(p.revenue_paise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              Alerts
              {(metrics.lowStockProducts.length > 0 || metrics.unpricedProducts > 0) && (
                <Badge variant="warning">{metrics.lowStockProducts.length + (metrics.unpricedProducts > 0 ? 1 : 0)}</Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {metrics.lowStockProducts.length === 0 && metrics.unpricedProducts === 0 ? (
              <p className="text-sm text-status-success text-center py-4">No alerts</p>
            ) : (
              <div className="space-y-2">
                {metrics.unpricedProducts > 0 && (
                  <div className="flex items-center gap-2 p-2 bg-status-warning-bg rounded-md">
                    <AlertTriangle className="h-4 w-4 text-status-warning shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-status-warning">{metrics.unpricedProducts} products need pricing</p>
                    </div>
                    <Link href="/products" className="text-xs text-status-warning underline">Fix</Link>
                  </div>
                )}
                {metrics.lowStockProducts.map((p) => (
                  <div key={p.name} className="flex items-center gap-2 p-2 bg-status-warning-bg rounded-md">
                    <AlertTriangle className="h-4 w-4 text-status-warning shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-status-warning truncate">{p.name}</p>
                      <p className="text-2xs text-status-warning/70">{formatWeight(p.stock_grams)} remaining</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent orders */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            Recent Orders
            <Link href="/orders" className="text-xs text-olive hover:underline">View all</Link>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {metrics.recentOrders.length === 0 ? (
            <p className="text-sm text-text-muted text-center py-4">No orders today</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-text-secondary border-b border-border">
                    <th className="text-left pb-2 font-medium">Bill #</th>
                    <th className="text-left pb-2 font-medium">Time</th>
                    <th className="text-left pb-2 font-medium">Method</th>
                    <th className="text-right pb-2 font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {metrics.recentOrders.map((order) => (
                    <tr key={order.bill_number} className="hover:bg-bg-secondary">
                      <td className="py-2 font-mono text-xs">{order.bill_number}</td>
                      <td className="py-2 text-xs text-text-secondary">
                        {formatISTDateTime(new Date(order.created_at)).split(",")[1]?.trim()}
                      </td>
                      <td className="py-2">
                        <Badge variant={order.payment_method === "cash" ? "success" : order.payment_method === "upi" ? "olive" : "error"} className="text-2xs">
                          {order.payment_method}
                        </Badge>
                      </td>
                      <td className="py-2 text-right font-bold tabular-nums">{formatPaise(order.grand_total_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
