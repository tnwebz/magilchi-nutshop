"use client";

import React, { useState } from "react";
import { X, Banknote, Smartphone, CreditCard } from "lucide-react";
import { getCartTotals } from "@/lib/offline/cart";
import { formatPaise } from "@/lib/pricing/calculations";
import { createClient } from "@/lib/supabase/client";
import { getDB, generateUUID, generateBillNumber } from "@/lib/offline/db";
import { enqueueSync, runSync } from "@/lib/sync/engine";
import { getTodayIST } from "@/lib/timezone/ist";
import { generateReceipt } from "@/lib/printer/receipt";
import { getPrinterTransport, isHardwarePrinterConnected } from "@/lib/printer/transport";
import type { CartItem } from "@/lib/supabase/types";

type PaymentMethod = "cash" | "upi" | "credit";

interface PaymentModalProps {
  cartItems: CartItem[];
  onComplete: (billNumber: string, total: number) => void;
  onClose: () => void;
}

const QUICK_AMOUNTS = [100, 200, 500, 1000, 2000]; // INR

export function PaymentModal({ cartItems, onComplete, onClose }: PaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [cashReceived, setCashReceived] = useState("");
  const [upiRef, setUpiRef] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitLock, setSubmitLock] = useState(false);
  const printerConnected = isHardwarePrinterConnected();

  const totals = getCartTotals(cartItems);
  const grandTotalPaise = totals.grandTotalPaise;
  const grandTotalInr = grandTotalPaise / 100;

  const cashReceivedInr = parseFloat(cashReceived) || 0;
  const cashReceivedPaise = Math.round(cashReceivedInr * 100);
  const changePaise = cashReceivedPaise - grandTotalPaise;

  const canSubmit = !submitLock && cartItems.length > 0;

  async function handleSubmit() {
    if (!canSubmit || loading) return;
    setSubmitLock(true);
    setLoading(true);
    setError(null);

    try {
      const db = getDB();
      const today = getTodayIST();
      const billNumber = await generateBillNumber("M", today);
      const clientOrderId = generateUUID();
      const now = new Date().toISOString();

      const amountPaidPaise = method === "credit" ? 0 : grandTotalPaise;

      const orderRecord = {
        local_id: clientOrderId,
        server_id: null,
        client_order_id: clientOrderId,
        bill_number: billNumber,
        shop_id: "",
        device_id: null,
        cashier_id: null,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
        payment_method: method,
        payment_status: method === "credit" ? "pending" as const : "paid" as const,
        subtotal_paise: totals.subtotalPaise,
        total_rounding_adj_paise: totals.totalRoundingAdjPaise,
        grand_total_paise: grandTotalPaise,
        amount_paid_paise: amountPaidPaise,
        amount_outstanding_paise: method === "credit" ? grandTotalPaise : 0,
        sync_status: "pending" as const,
        sale_date_ist: today,
        created_at: now,
        items: cartItems.map((item) => ({
          local_id: item.local_id,
          product_id: item.product_id,
          product_name: item.product_name,
          category_id: item.category_id,
          category_name: item.category_name,
          quantity_grams: item.quantity_grams,
          price_per_kg_paise: item.price_per_kg_paise,
          price_version: item.price_version,
          raw_amount_paise: item.raw_amount_paise,
          rounding_adj_paise: item.rounding_adj_paise,
          final_amount_paise: item.final_amount_paise,
        })),
        payments: amountPaidPaise > 0
          ? [{
              local_id: generateUUID(),
              method,
              amount_paise: amountPaidPaise,
              reference: upiRef || null,
            }]
          : [],
      };

      // Save to IndexedDB first
      await db.orders.put(orderRecord);

      // Update local cached stock levels for low-stock alerts
      try {
        for (const item of cartItems) {
          const cachedProd = await db.products.get(item.product_id);
          if (cachedProd && cachedProd.current_stock_grams > 0) {
            const nextStock = Math.max(0, cachedProd.current_stock_grams - item.quantity_grams);
            await db.products.update(item.product_id, { current_stock_grams: nextStock });
          }
        }
      } catch {}

      // Queue sync and immediately push to server if online
      await enqueueSync(clientOrderId, "create_order", {
        client_order_id: clientOrderId,
        bill_number: billNumber,
        payment_method: method,
        payment_status: orderRecord.payment_status,
        subtotal_paise: totals.subtotalPaise,
        total_rounding_adj_paise: totals.totalRoundingAdjPaise,
        grand_total_paise: grandTotalPaise,
        amount_paid_paise: amountPaidPaise,
        customer_name: customerName || null,
        customer_phone: customerPhone || null,
        sale_date_ist: today,
        items: cartItems.map((item) => ({
          product_id: item.product_id,
          product_name: item.product_name,
          category_id: item.category_id,
          category_name: item.category_name,
          quantity_grams: item.quantity_grams,
          price_per_kg_paise: item.price_per_kg_paise,
          price_version: item.price_version,
          raw_amount_paise: item.raw_amount_paise,
          rounding_adj_paise: item.rounding_adj_paise,
          final_amount_paise: item.final_amount_paise,
        })),
        payments: amountPaidPaise > 0
          ? [{ method, amount_paise: amountPaidPaise, reference: upiRef || null }]
          : [],
      });

      if (typeof navigator !== "undefined" && navigator.onLine) {
        runSync().catch(() => {});
      }

      // Print ONLY if a hardware Bluetooth / Android bridge printer is connected
      if (isHardwarePrinterConnected()) {
        try {
          const paperWidth =
            (typeof localStorage !== "undefined" &&
              (localStorage.getItem("printer_paper_width") as "58mm" | "80mm")) ||
            "58mm";
          const shopName =
            (typeof localStorage !== "undefined" && localStorage.getItem("shop_name")) ||
            "MAGILCHI STORES";
          const footer =
            (typeof localStorage !== "undefined" && localStorage.getItem("receipt_footer")) ||
            "Thank You! Visit Again";

          const receiptBytes = generateReceipt({
            shopName,
            shopAddress: "",
            shopPhone: "",
            billNumber,
            createdAt: new Date(now),
            cashierName: "Cashier",
            items: cartItems.map((i) => ({
              productName: i.product_name,
              quantityGrams: i.quantity_grams,
              pricePerKgPaise: i.price_per_kg_paise,
              finalAmountPaise: i.final_amount_paise,
            })),
            totalWeightGrams: totals.totalWeightGrams,
            subtotalPaise: totals.subtotalPaise,
            roundingAdjPaise: totals.totalRoundingAdjPaise,
            grandTotalPaise,
            paymentMethod: method,
            upiRef: upiRef || undefined,
            footer,
            paperWidth,
          });
          await getPrinterTransport().print(receiptBytes);
        } catch (printErr) {
          console.warn("Print failed (order still saved):", printErr);
        }
      }

      onComplete(billNumber, grandTotalPaise);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save order";
      setError(message);
      setSubmitLock(false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="absolute inset-0 bg-brand-brown/60 backdrop-blur-sm" />

      <div className="relative bg-bg-card border border-border rounded-lg shadow-modal w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-text-primary">Payment</h2>
            <p className="text-xl font-bold text-olive tabular-nums">
              {formatPaise(grandTotalPaise)}
            </p>
          </div>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Customer info */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-text-secondary block mb-1">Customer name (optional)</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer name"
                className="w-full h-8 px-2 text-sm border border-border rounded bg-bg-card focus:outline-none focus:ring-1 focus:ring-olive"
              />
            </div>
            <div>
              <label className="text-xs text-text-secondary block mb-1">Mobile (optional)</label>
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+91 ..."
                className="w-full h-8 px-2 text-sm border border-border rounded bg-bg-card focus:outline-none focus:ring-1 focus:ring-olive"
              />
            </div>
          </div>

          {/* Payment method tabs */}
          <div>
            <p className="text-xs font-medium text-text-secondary mb-2">Payment method</p>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                { key: "cash" as const, label: "Cash", icon: Banknote },
                { key: "upi" as const, label: "UPI / Online", icon: Smartphone },
                { key: "credit" as const, label: "Credit", icon: CreditCard },
              ] as const).map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setMethod(key)}
                  className={`flex flex-col items-center gap-1 py-2.5 rounded-md border text-xs font-medium transition-colors ${
                    method === key
                      ? "bg-olive text-white border-olive"
                      : "bg-bg-secondary text-text-secondary border-border hover:border-olive"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Cash payment — uses calculated grand total directly */}

          {/* UPI payment */}
          {method === "upi" && (
            <div className="space-y-3">
              <div className="bg-status-warning-bg rounded-md p-3 text-xs text-status-warning">
                Confirm payment received on your UPI app before proceeding.
                This system does not automatically verify UPI transactions.
              </div>
              <div>
                <label className="text-xs text-text-secondary block mb-1">Transaction reference (optional)</label>
                <input
                  type="text"
                  value={upiRef}
                  onChange={(e) => setUpiRef(e.target.value)}
                  placeholder="UPI transaction ID"
                  className="w-full h-9 px-3 text-sm border border-border rounded bg-bg-card focus:outline-none focus:ring-2 focus:ring-olive"
                />
              </div>
            </div>
          )}

          {/* Credit */}
          {method === "credit" && (
            <div className="bg-status-error-bg rounded-md p-3 space-y-1">
              <p className="text-sm font-medium text-status-error">Credit sale</p>
              <p className="text-xs text-status-error/80">
                Full amount of {formatPaise(grandTotalPaise)} will be recorded as outstanding.
                Customer details above help track this.
              </p>
            </div>
          )}

          {error && (
            <div className="text-xs text-status-error bg-status-error-bg rounded p-2">{error}</div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-2 px-5 py-4 border-t border-border">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-md border border-border text-sm font-medium text-text-secondary hover:bg-bg-secondary"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit || loading}
            className="flex-1 py-2.5 rounded-md bg-olive text-white text-sm font-bold hover:bg-olive-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading
              ? "Saving..."
              : method === "credit"
                ? printerConnected ? "Save & Print Credit" : "Save Credit Bill"
                : printerConnected
                  ? "Receive & Print Bill"
                  : "Receive Payment"}
          </button>
        </div>
      </div>
    </div>
  );
}
