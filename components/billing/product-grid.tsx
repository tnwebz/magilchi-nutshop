"use client";

import React from "react";
import { Search } from "lucide-react";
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

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden">
      {/* Search bar */}
      <div className="p-3 border-b border-border bg-bg-card">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
          <Input
            placeholder="Search products..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-8"
          />
        </div>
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
  const isLowStock = product.current_stock_grams > 0 && product.current_stock_grams < product.min_stock_alert_grams;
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

      <div className="flex-1 min-h-0">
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
            <span className="text-2xs text-status-warning font-medium">Low Stock</span>
          ) : (
            <span className="text-2xs text-status-success font-medium">Available</span>
          )}
        </div>
      </div>
    </button>
  );
}
