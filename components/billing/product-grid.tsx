"use client";

import React from "react";
import { Search, AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatPaise } from "@/lib/pricing/calculations";
import type { CachedProduct } from "@/lib/offline/db";

interface ProductGridProps {
  products: CachedProduct[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onProductClick: (product: CachedProduct) => void;
}

export function ProductGrid({
  products,
  searchQuery,
  onSearchChange,
  onProductClick,
}: ProductGridProps) {
  const available = products.filter((p) => p.is_available && p.selling_price_per_kg_paise);
  const unavailable = products.filter((p) => !p.is_available || !p.selling_price_per_kg_paise);
  const lowStockProducts = products.filter(
    (p) => p.min_stock_alert_grams > 0 && p.current_stock_grams > 0 && p.current_stock_grams <= p.min_stock_alert_grams
  );

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      {/* Search bar */}
      <div className="p-3 border-b border-border bg-bg-card space-y-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
          <Input
            placeholder="Search products..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-8"
          />
        </div>
        {lowStockProducts.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
            <div className="leading-snug">
              <span className="font-semibold">Low Stock ({lowStockProducts.length}): </span>
              {lowStockProducts.slice(0, 5).map((p, i) => (
                <span key={p.id}>
                  {i > 0 && ", "}
                  <span className="font-medium">{p.name}</span> ({(p.current_stock_grams / 1000).toFixed(2)}kg)
                </span>
              ))}
              {lowStockProducts.length > 5 && ` +${lowStockProducts.length - 5} more`}
            </div>
          </div>
        )}
      </div>

      {/* Product grid */}
      <div className="flex-1 overflow-y-auto p-3">
        {products.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 text-text-muted text-sm">
            <p>No products found</p>
          </div>
        ) : (
          <>
            {/* Available products */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 mb-4">
              {available.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onClick={() => onProductClick(product)}
                />
              ))}
            </div>

            {/* Unavailable / unpriced */}
            {unavailable.length > 0 && (
              <>
                <p className="text-xs font-medium text-text-muted mb-2 mt-2">
                  Unavailable / Price Required
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
                  {unavailable.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      onClick={() => {}} // Not clickable
                      disabled
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

interface ProductCardProps {
  product: CachedProduct;
  onClick: () => void;
  disabled?: boolean;
}

function ProductCard({ product, onClick, disabled }: ProductCardProps) {
  const hasPrice = product.selling_price_per_kg_paise != null;
  const isLowStock =
    product.min_stock_alert_grams > 0 &&
    product.current_stock_grams > 0 &&
    product.current_stock_grams <= product.min_stock_alert_grams;
  const isOutOfStock = !product.is_available;

  return (
    <button
      onClick={onClick}
      disabled={disabled || !hasPrice || !product.is_available}
      className={cn(
        "relative flex flex-col text-left p-3 rounded-md border transition-all",
        "focus:outline-none focus:ring-2 focus:ring-olive focus:ring-offset-1",
        disabled || !hasPrice || !product.is_available
          ? "bg-bg-secondary border-border opacity-60 cursor-not-allowed"
          : isLowStock
            ? "bg-bg-card border-amber-300 hover:border-amber-500 hover:shadow-card-hover hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] cursor-pointer"
            : "bg-bg-card border-border hover:border-olive hover:shadow-card-hover hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] cursor-pointer"
      )}
    >
      {/* Low stock indicator */}
      {isLowStock && !isOutOfStock && (
        <div className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-status-warning" title="Low stock" />
      )}
      {isOutOfStock && (
        <div className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-status-error" title="Out of stock" />
      )}

      <div className="flex items-start gap-2.5 flex-1 min-h-0">
        {product.image_url && (
          <img
            src={product.image_url}
            alt={product.name}
            className="w-10 h-10 rounded-md object-cover border border-border shrink-0"
          />
        )}
        <p className="text-sm font-medium text-text-primary leading-tight line-clamp-2">
          {product.name}
        </p>
      </div>

      <div className="mt-2">
        {hasPrice ? (
          <p className="text-sm font-bold text-text-primary tabular-nums">
            {formatPaise(product.selling_price_per_kg_paise!)}/kg
          </p>
        ) : (
          <Badge variant="warning" className="text-2xs">Price Required</Badge>
        )}

        <div className="mt-1">
          {!product.is_available ? (
            <span className="text-2xs text-status-error font-medium">Sold Out</span>
          ) : isOutOfStock ? (
            <span className="text-2xs text-status-error font-medium">Out of Stock</span>
          ) : isLowStock ? (
            <span className="text-2xs text-status-warning font-semibold">
              Low Stock ({(product.current_stock_grams / 1000).toFixed(2)}kg)
            </span>
          ) : (
            <span className="text-2xs text-status-success font-medium">Available</span>
          )}
        </div>
      </div>
    </button>
  );
}
