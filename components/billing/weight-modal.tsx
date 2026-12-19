"use client";

import React, { useState, useEffect, useCallback } from "react";
import { X, Delete } from "lucide-react";
import { calculateLineTotal, QUICK_WEIGHTS_GRAMS, formatPaise, formatWeight, parseWeightToGrams } from "@/lib/pricing/calculations";
import type { CachedProduct } from "@/lib/offline/db";
import type { CartItem } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface WeightModalProps {
  product: CachedProduct;
  editItem?: CartItem;
  onConfirm: (grams: number, keepSeparate: boolean) => void;
  onClose: () => void;
}

export function WeightModal({ product, editItem, onConfirm, onClose }: WeightModalProps) {
  const [inputGrams, setInputGrams] = useState<string>(
    editItem ? String(editItem.quantity_grams) : ""
  );
  const [keepSeparate, setKeepSeparate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pricePerKgPaise = product.selling_price_per_kg_paise!;

  const parsedGrams = parseWeightToGrams(inputGrams || "0");
  const totals = parsedGrams && parsedGrams > 0
    ? calculateLineTotal(pricePerKgPaise, parsedGrams)
    : null;

  function handleQuickWeight(grams: number) {
    setInputGrams(String(grams));
    setError(null);
  }

  function handleKeypad(key: string) {
    if (key === "⌫") {
      setInputGrams((prev) => prev.slice(0, -1));
    } else {
      setInputGrams((prev) => prev + key);
    }
    setError(null);
  }

  function handleConfirm() {
    const grams = parseWeightToGrams(inputGrams);
    if (!grams || grams <= 0) {
      setError("Please enter a valid weight");
      return;
    }
    if (grams > 50000) {
      setError("Maximum 50kg per line");
      return;
    }
    onConfirm(grams, keepSeparate);
  }

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Enter") handleConfirm();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [inputGrams]);

  const weightDisplay = inputGrams ? (parseWeightToGrams(inputGrams) ? formatWeight(parseWeightToGrams(inputGrams)!) : inputGrams + "g") : "—";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="absolute inset-0 bg-brand-brown/60 backdrop-blur-sm" />

      <div className="relative bg-bg-card border border-border rounded-lg shadow-modal w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h2 className="text-base font-semibold text-text-primary">{product.name}</h2>
            <p className="text-sm text-text-secondary">{formatPaise(pricePerKgPaise)}/kg</p>
          </div>
          <button onClick={onClose} className="text-text-muted hover:text-text-primary p-1">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Quick weight buttons */}
          <div>
            <p className="text-xs font-medium text-text-secondary mb-2">Quick weights</p>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_WEIGHTS_GRAMS.map((g) => (
                <button
                  key={g}
                  onClick={() => handleQuickWeight(g)}
                  className={cn(
                    "px-2.5 py-1 text-xs font-medium rounded border transition-colors",
                    parsedGrams === g
                      ? "bg-olive text-white border-olive"
                      : "bg-bg-secondary text-text-primary border-border hover:border-olive hover:bg-bg-main"
                  )}
                >
                  {formatWeight(g)}
                </button>
              ))}
            </div>
          </div>

          {/* Custom input with numpad */}
          <div>
            <p className="text-xs font-medium text-text-secondary mb-2">Custom weight (grams)</p>

            {/* Display */}
            <div className="bg-bg-secondary rounded-md px-4 py-3 mb-3 text-center">
              <p className="text-2xl font-bold text-text-primary tabular-nums">
                {weightDisplay}
              </p>
            </div>

            {/* Numpad */}
            <div className="grid grid-cols-3 gap-1.5">
              {["1","2","3","4","5","6","7","8","9","0","00","⌫"].map((key) => (
                <button
                  key={key}
                  onClick={() => handleKeypad(key)}
                  className={cn(
                    "py-3 rounded-md text-sm font-semibold transition-colors",
                    key === "⌫"
                      ? "bg-status-error-bg text-status-error hover:bg-red-100"
                      : "bg-bg-secondary text-text-primary hover:bg-border active:bg-border"
                  )}
                >
                  {key === "⌫" ? <Delete className="h-4 w-4 mx-auto" /> : key}
                </button>
              ))}
            </div>
          </div>

          {/* Live calculation */}
          {totals && (
            <div className="bg-bg-secondary rounded-md p-3 space-y-1.5">
              <div className="flex justify-between text-sm">
                <span className="text-text-secondary">
                  {formatWeight(parsedGrams!)} × {formatPaise(pricePerKgPaise)}/kg
                </span>
                <span className="text-text-primary tabular-nums">
                  {formatPaise(totals.rawPaise)}
                </span>
              </div>
              {totals.roundingAdjPaise > 0 && (
                <div className="flex justify-between text-xs text-text-muted">
                  <span>Rounding adjustment</span>
                  <span className="tabular-nums">+{formatPaise(totals.roundingAdjPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold border-t border-border pt-1.5 mt-1.5">
                <span className="text-text-primary">Final price</span>
                <span className="text-olive tabular-nums">{formatPaise(totals.roundedPaise)}</span>
              </div>
            </div>
          )}

          {error && (
            <p className="text-xs text-status-error">{error}</p>
          )}

          {/* Keep separate toggle */}
          {!editItem && (
            <label className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={keepSeparate}
                onChange={(e) => setKeepSeparate(e.target.checked)}
                className="rounded border-border"
              />
              Keep as separate line (don't merge with existing)
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-2 px-5 py-4 border-t border-border">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-md border border-border text-sm font-medium text-text-secondary hover:bg-bg-secondary transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={!parsedGrams || parsedGrams <= 0}
            className="flex-1 py-2.5 rounded-md bg-olive text-white text-sm font-semibold hover:bg-olive-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {editItem ? "Update" : "Add to Bill"}
          </button>
        </div>
      </div>
    </div>
  );
}
