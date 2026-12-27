"use client";

import React, { useState, useEffect } from "react";
import { Trash2, Pencil, Plus, Minus, Printer } from "lucide-react";
import { getCartTotals } from "@/lib/offline/cart";
import { formatPaise, formatWeight } from "@/lib/pricing/calculations";
import { isHardwarePrinterConnected } from "@/lib/printer/transport";
import type { CartItem } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface BillPanelProps {
  items: CartItem[];
  onEditItem: (item: CartItem) => void;
  onRemoveItem: (localId: string) => void;
  onUpdateGrams: (localId: string, grams: number) => void;
  onClearCart: () => void;
  onCheckout: () => void;
}

const WEIGHT_STEP_GRAMS = 50;

export function BillPanel({
  items,
  onEditItem,
  onRemoveItem,
  onUpdateGrams,
  onClearCart,
  onCheckout,
}: BillPanelProps) {
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [printerConnected, setPrinterConnected] = useState(false);
  const totals = getCartTotals(items);

  useEffect(() => {
    const check = () => setPrinterConnected(isHardwarePrinterConnected());
    check();
    const id = setInterval(check, 2000);
    return () => clearInterval(id);
  }, []);

  return (
    <aside className="w-full lg:w-80 xl:w-96 flex-1 min-h-0 flex flex-col bg-bg-card lg:border-l border-border overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div>
          <p className="text-sm font-semibold text-text-primary">Current Bill</p>
          <p className="text-xs text-text-secondary">
            {items.length} {items.length === 1 ? "item" : "items"} · {formatWeight(totals.totalWeightGrams)}
          </p>
        </div>
        {items.length > 0 && (
          <button
            onClick={() => setShowClearConfirm(true)}
            className="text-xs text-status-error hover:underline px-2 py-1"
          >
            Clear
          </button>
        )}
      </div>

      {/* Items list */}
      <div className="flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-6">
            <div className="w-12 h-12 rounded-full bg-bg-secondary flex items-center justify-center mb-3">
              <svg className="w-6 h-6 text-text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <p className="text-sm text-text-muted">No items in bill</p>
            <p className="text-xs text-text-muted mt-1">Select products from the center panel</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {items.map((item) => (
              <BillItem
                key={item.local_id}
                item={item}
                onEdit={() => onEditItem(item)}
                onRemove={() => onRemoveItem(item.local_id)}
                onIncrease={() => onUpdateGrams(item.local_id, item.quantity_grams + WEIGHT_STEP_GRAMS)}
                onDecrease={() => {
                  const newGrams = item.quantity_grams - WEIGHT_STEP_GRAMS;
                  if (newGrams > 0) onUpdateGrams(item.local_id, newGrams);
                  else onRemoveItem(item.local_id);
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Totals and checkout */}
      <div className="border-t border-border">
        {items.length > 0 && (
          <div className="px-4 py-3 space-y-1.5 border-b border-border">
            <div className="flex justify-between text-xs text-text-secondary">
              <span>Subtotal ({items.length} items)</span>
              <span className="tabular-nums">{formatPaise(totals.subtotalPaise)}</span>
            </div>
            <div className="flex justify-between text-xs text-text-secondary">
              <span>Total weight</span>
              <span>{formatWeight(totals.totalWeightGrams)}</span>
            </div>
            {totals.totalRoundingAdjPaise > 0 && (
              <div className="flex justify-between text-xs text-text-muted">
                <span>Rounding</span>
                <span className="tabular-nums">+{formatPaise(totals.totalRoundingAdjPaise)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-bold pt-1 border-t border-border">
              <span className="text-text-primary">Total</span>
              <span className="text-text-primary tabular-nums">{formatPaise(totals.grandTotalPaise)}</span>
            </div>
          </div>
        )}

        <div className="p-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2 shrink-0">
          <button
            onClick={onCheckout}
            disabled={items.length === 0}
            className={cn(
              "w-full py-3.5 rounded-md font-bold text-sm transition-colors flex items-center justify-center gap-2",
              items.length > 0
                ? "bg-olive text-white hover:bg-olive-dark"
                : "bg-bg-secondary text-text-muted cursor-not-allowed"
            )}
          >
            {printerConnected && <Printer className="h-4 w-4" />}
            {printerConnected ? "PAY & PRINT BILL" : "RECEIVE PAYMENT"}
          </button>
        </div>
      </div>

      {/* Clear confirmation */}
      {showClearConfirm && (
        <div className="absolute inset-0 bg-bg-card/95 flex items-center justify-center rounded-r-lg z-10">
          <div className="bg-bg-card border border-border rounded-lg p-5 m-4 shadow-modal">
            <h3 className="text-sm font-semibold text-text-primary mb-2">Clear bill?</h3>
            <p className="text-xs text-text-secondary mb-4">
              This will remove all {items.length} items from the current bill.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="flex-1 py-2 rounded border border-border text-xs font-medium text-text-secondary hover:bg-bg-secondary"
              >
                Cancel
              </button>
              <button
                onClick={() => { onClearCart(); setShowClearConfirm(false); }}
                className="flex-1 py-2 rounded bg-status-error text-white text-xs font-medium hover:bg-red-700"
              >
                Clear Bill
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

interface BillItemProps {
  item: CartItem;
  onEdit: () => void;
  onRemove: () => void;
  onIncrease: () => void;
  onDecrease: () => void;
}

function BillItem({ item, onEdit, onRemove, onIncrease, onDecrease }: BillItemProps) {
  return (
    <div className="px-4 py-3 group">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-text-primary truncate">{item.product_name}</p>
          <p className="text-xs text-text-secondary">
            {formatWeight(item.quantity_grams)} × {formatPaise(item.price_per_kg_paise)}/kg
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-sm font-bold text-text-primary tabular-nums">
            {formatPaise(item.final_amount_paise)}
          </p>
          {item.rounding_adj_paise > 0 && (
            <p className="text-2xs text-text-muted">+{formatPaise(item.rounding_adj_paise)} rounding</p>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-1 mt-2">
        <button
          onClick={onDecrease}
          className="p-1 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary transition-colors"
          title="Decrease weight"
        >
          <Minus className="h-3 w-3" />
        </button>
        <button
          onClick={onIncrease}
          className="p-1 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary transition-colors"
          title="Increase weight"
        >
          <Plus className="h-3 w-3" />
        </button>
        <button
          onClick={onEdit}
          className="p-1 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary transition-colors"
          title="Edit weight"
        >
          <Pencil className="h-3 w-3" />
        </button>
        <button
          onClick={onRemove}
          className="p-1 rounded hover:bg-status-error-bg text-text-muted hover:text-status-error transition-colors ml-auto"
          title="Remove item"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
