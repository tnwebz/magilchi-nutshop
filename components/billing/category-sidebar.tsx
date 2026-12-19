"use client";

import React from "react";
import { cn } from "@/lib/utils";
import type { CachedCategory } from "@/lib/offline/db";

interface CategorySidebarProps {
  categories: CachedCategory[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export function CategorySidebar({ categories, selectedId, onSelect }: CategorySidebarProps) {
  return (
    <aside className="w-40 shrink-0 flex flex-col h-full bg-bg-secondary border-r border-border overflow-y-auto">
      <div className="p-2 pb-1">
        <p className="text-2xs font-semibold text-text-muted uppercase tracking-wider px-2 mb-1">
          Categories
        </p>
      </div>

      <nav className="flex-1 px-2 pb-2 space-y-0.5">
        {/* All products */}
        <button
          onClick={() => onSelect(null)}
          className={cn(
            "w-full text-left px-3 py-2.5 rounded text-sm font-medium transition-colors",
            selectedId === null
              ? "bg-brand-brown text-bg-main"
              : "text-text-primary hover:bg-border"
          )}
        >
          All Products
        </button>

        {categories.map((cat) => (
          <button
            key={cat.id}
            onClick={() => onSelect(cat.id)}
            className={cn(
              "w-full text-left px-3 py-2.5 rounded text-sm font-medium transition-colors leading-tight",
              selectedId === cat.id
                ? "bg-brand-brown text-bg-main"
                : "text-text-primary hover:bg-border"
            )}
          >
            {cat.name}
          </button>
        ))}
      </nav>
    </aside>
  );
}
