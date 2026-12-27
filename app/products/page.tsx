"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Plus, Search, Edit2, Eye, EyeOff, Package, Archive, RotateCcw,
  TrendingUp, History, ChevronDown, ChevronUp, Download, Folder,
  FolderOpen, X, Check, AlertTriangle, Image as ImageIcon, Trash2, Bell
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { formatPaise } from "@/lib/pricing/calculations";
import { useToast } from "@/components/ui/toast-provider";
import { compressImageToTarget } from "@/lib/utils/compress-image";

interface ProductRow {
  id: string;
  name: string;
  category_id: string;
  category_name: string;
  selling_price_per_kg_paise: number | null;
  current_stock_grams: number;
  is_available: boolean;
  is_archived: boolean;
  updated_at: string;
  sku: string | null;
  description: string | null;
  min_stock_alert_grams: number;
  display_order: number;
  price_version: number;
  image_url: string | null;
}

interface CategoryRow {
  id: string;
  name: string;
  display_order: number;
  is_archived: boolean;
  product_count?: number;
}

interface PriceHistoryRow {
  id: string;
  old_price_paise: number | null;
  new_price_paise: number | null;
  price_version: number;
  changed_at: string;
  changed_by: string | null;
}

type ModalType =
  | { kind: "none" }
  | { kind: "add_product" }
  | { kind: "edit_product"; product: ProductRow }
  | { kind: "change_price"; product: ProductRow }
  | { kind: "price_history"; product: ProductRow }
  | { kind: "archive_product"; product: ProductRow }
  | { kind: "add_category" }
  | { kind: "edit_category"; category: CategoryRow }
  | { kind: "archive_category"; category: CategoryRow };

async function resolveShopId(supabase: ReturnType<typeof createClient>): Promise<string | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await (supabase.from("profiles") as any)
        .select("shop_id")
        .eq("id", user.id)
        .single();
      if (profile?.shop_id) return profile.shop_id;
    }
    const { data: shop } = await (supabase.from("shops") as any)
      .select("id")
      .limit(1)
      .single();
    return shop?.id ?? null;
  } catch {
    return null;
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Failed to read image"));
    reader.readAsDataURL(file);
  });
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
    </svg>
  );
}

export default function ProductsPage() {
  const { success, error: showError } = useToast();
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [modal, setModal] = useState<ModalType>({ kind: "none" });
  const [showCategories, setShowCategories] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const supabase = createClient();
      const [catRes, prodRes] = await Promise.all([
        supabase.from("categories").select("*").order("display_order"),
        supabase.from("products").select("*, categories!inner(id, name)").order("display_order"),
      ]);
      const cats: CategoryRow[] = (catRes.data ?? []).map((c: any) => ({
        ...c,
        product_count: 0,
      }));
      const prods: ProductRow[] = (prodRes.data ?? []).map((p: any) => ({
        ...p,
        category_name: p.categories?.name ?? "",
      }));
      // Count products per category
      for (const cat of cats) {
        cat.product_count = prods.filter(p => p.category_id === cat.id && !p.is_archived).length;
      }
      setCategories(cats);
      setProducts(prods);

      // Keep offline IndexedDB catalog in sync with any product/category edits
      try {
        const { updateCatalogCache } = await import("@/lib/offline/catalog");
        await updateCatalogCache((catRes.data ?? []) as any[], (prodRes.data ?? []) as any[]);
      } catch {}
    } catch (e: any) {
      showError("Failed to load products: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  async function toggleAvailability(product: ProductRow) {
    const supabase = createClient();
    const { error: err } = await (supabase.from("products") as any)
      .update({ is_available: !product.is_available, updated_at: new Date().toISOString() })
      .eq("id", product.id);
    if (err) { showError("Failed to update availability"); return; }
    setProducts(prev => prev.map(p => p.id === product.id ? { ...p, is_available: !p.is_available } : p));
    success(product.is_available ? "Marked as Sold Out" : "Marked as Available");
  }

  async function archiveProduct(product: ProductRow, restore = false) {
    const supabase = createClient();
    const { error: err } = await (supabase.from("products") as any)
      .update({ is_archived: !restore, updated_at: new Date().toISOString() })
      .eq("id", product.id);
    if (err) { showError("Failed to archive product: " + err.message); return; }
    setModal({ kind: "none" });
    success(restore ? "Product restored" : "Product archived");
    loadData();
  }

  async function deleteProduct(product: ProductRow) {
    if (!confirm(`Permanently delete "${product.name}"? This cannot be undone.`)) return;
    const supabase = createClient();
    const { error: err } = await (supabase.from("products") as any)
      .delete()
      .eq("id", product.id);
    if (err) {
      showError("Delete failed (try archiving if linked to past orders): " + err.message);
      return;
    }
    success(`"${product.name}" deleted`);
    loadData();
  }

  async function deleteCategory(cat: CategoryRow) {
    if ((cat.product_count ?? 0) > 0) {
      showError(`Cannot delete "${cat.name}" while it has ${cat.product_count} active products. Move or archive them first.`);
      return;
    }
    if (!confirm(`Permanently delete category "${cat.name}"? This cannot be undone.`)) return;
    const supabase = createClient();
    const { error: err } = await (supabase.from("categories") as any)
      .delete()
      .eq("id", cat.id);
    if (err) {
      showError("Delete category failed (try archiving if products reference it): " + err.message);
      return;
    }
    success(`Category "${cat.name}" deleted`);
    if (catFilter === cat.id) setCatFilter(null);
    loadData();
  }

  async function setMinStockAlert(product: ProductRow) {
    const currentKg = (product.min_stock_alert_grams / 1000).toString();
    const input = prompt(`Set minimum stock alert quantity (in kg) for "${product.name}":`, currentKg);
    if (input === null) return;
    const kg = parseFloat(input);
    if (isNaN(kg) || kg < 0) {
      showError("Enter a valid non-negative number in kg");
      return;
    }
    const grams = Math.round(kg * 1000);
    const supabase = createClient();
    const { error: err } = await (supabase.from("products") as any)
      .update({ min_stock_alert_grams: grams, updated_at: new Date().toISOString() })
      .eq("id", product.id);
    if (err) {
      showError("Failed to update alert: " + err.message);
      return;
    }
    success(`Min stock alert for "${product.name}" set to ${kg} kg`);
    loadData();
  }

  function exportCSV() {
    const rows = filtered.map(p => [
      p.name, p.category_name,
      p.selling_price_per_kg_paise ? p.selling_price_per_kg_paise / 100 : "",
      p.current_stock_grams, p.is_available ? "Yes" : "No",
      p.sku ?? "", p.description ?? ""
    ]);
    const csv = [
      ["Name", "Category", "Price/kg (₹)", "Stock (g)", "Available", "SKU", "Description"],
      ...rows,
    ].map(r => r.map(v => `"${v}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = "products.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  useEffect(() => { loadData(); }, []);

  const filtered = products.filter(p => {
    if (!showArchived && p.is_archived) return false;
    if (catFilter && p.category_id !== catFilter) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const stats = {
    total: products.filter(p => !p.is_archived).length,
    active: products.filter(p => !p.is_archived && p.is_available).length,
    unpriced: products.filter(p => !p.is_archived && !p.selling_price_per_kg_paise).length,
    soldOut: products.filter(p => !p.is_archived && !p.is_available).length,
  };

  const lowStockProducts = products.filter(
    p => !p.is_archived && p.min_stock_alert_grams > 0 && p.current_stock_grams > 0 && p.current_stock_grams <= p.min_stock_alert_grams
  );

  const activeCats = categories.filter(c => !c.is_archived);

  return (
    <div className="p-4 space-y-4">
      {/* Low Stock Alert Banner */}
      {lowStockProducts.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs text-amber-900">
            <span className="font-bold">
              Low Stock Alert ({lowStockProducts.length} {lowStockProducts.length === 1 ? "product" : "products"} reached minimum quantity):
            </span>{" "}
            {lowStockProducts.map((p, idx) => (
              <span key={p.id}>
                {idx > 0 && " • "}
                <span className="font-semibold">{p.name}</span>{" "}
                ({(p.current_stock_grams / 1000).toFixed(2)}kg / min {(p.min_stock_alert_grams / 1000).toFixed(1)}kg)
              </span>
            ))}
          </div>
        </div>
      )}
      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total Products", value: stats.total },
          { label: "Active", value: stats.active },
          { label: "Need Pricing", value: stats.unpriced, alert: stats.unpriced > 0 },
          { label: "Sold Out", value: stats.soldOut, alert: stats.soldOut > 0 },
        ].map(s => (
          <Card key={s.label}>
            <CardContent className="p-4">
              <p className="text-xs text-text-secondary mb-1">{s.label}</p>
              <p className={`text-2xl font-bold ${s.alert ? "text-status-warning" : "text-text-primary"}`}>{s.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Category Management Panel */}
      <Card>
        <div
          className="flex items-center justify-between px-4 py-2.5 cursor-pointer hover:bg-bg-secondary/50 transition-colors"
          onClick={() => setShowCategories(v => !v)}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Folder className="h-4 w-4 text-olive" />
            Categories ({activeCats.length})
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={e => { e.stopPropagation(); setModal({ kind: "add_category" }); }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> New Category
            </Button>
            {showCategories ? <ChevronUp className="h-4 w-4 text-text-muted" /> : <ChevronDown className="h-4 w-4 text-text-muted" />}
          </div>
        </div>
        {showCategories && (
          <div className="border-t border-border">
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 divide-x divide-border">
              {activeCats.map(cat => (
                <div key={cat.id} className="p-3 flex flex-col gap-1">
                  <p className="text-sm font-medium text-text-primary truncate">{cat.name}</p>
                  <p className="text-xs text-text-secondary">{cat.product_count} products</p>
                  <div className="flex gap-1.5 mt-1 items-center">
                    <button
                      type="button"
                      onClick={() => setModal({ kind: "edit_category", category: cat })}
                      className="text-xs text-olive hover:underline"
                    >Edit</button>
                    <span className="text-border">·</span>
                    <button
                      type="button"
                      onClick={() => setModal({ kind: "archive_category", category: cat })}
                      className="text-xs text-text-muted hover:text-amber-600 hover:underline"
                    >Archive</button>
                    <span className="text-border">·</span>
                    <button
                      type="button"
                      onClick={() => deleteCategory(cat)}
                      className="text-xs text-text-muted hover:text-status-error hover:underline"
                    >Delete</button>
                  </div>
                </div>
              ))}
              {categories.filter(c => c.is_archived).length > 0 && (
                <div className="p-3 col-span-full border-t border-border">
                  <p className="text-xs text-text-muted">
                    {categories.filter(c => c.is_archived).length} archived categories
                    {categories.filter(c => c.is_archived).map(c => (
                      <button
                        key={c.id}
                        onClick={() => setModal({ kind: "archive_category", category: c })}
                        className="ml-2 text-olive hover:underline"
                      >[restore {c.name}]</button>
                    ))}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Controls */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-48">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
          <Input
            placeholder="Search products..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer">
          <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} className="rounded" />
          Show archived
        </label>
        <Button variant="outline" size="sm" onClick={exportCSV}>
          <Download className="h-3.5 w-3.5 mr-1" /> Export CSV
        </Button>
        <Button variant="primary" size="sm" onClick={() => setModal({ kind: "add_product" })}>
          <Plus className="h-4 w-4 mr-1" /> Add Product
        </Button>
      </div>

      {/* Category filter */}
      <div className="flex gap-1.5 flex-wrap">
        <button
          onClick={() => setCatFilter(null)}
          className={`px-2.5 py-1 text-xs rounded border transition-colors ${!catFilter ? "bg-olive text-white border-olive" : "bg-bg-secondary text-text-secondary border-border hover:border-olive"}`}
        >All</button>
        {activeCats.map(cat => (
          <button
            key={cat.id}
            onClick={() => setCatFilter(cat.id)}
            className={`px-2.5 py-1 text-xs rounded border transition-colors ${catFilter === cat.id ? "bg-olive text-white border-olive" : "bg-bg-secondary text-text-secondary border-border hover:border-olive"}`}
          >
            {cat.name} <span className="opacity-60">({cat.product_count})</span>
          </button>
        ))}
      </div>

      {/* Products table */}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-bg-secondary border-b border-border">
              <tr className="text-xs text-text-secondary">
                <th className="text-left px-4 py-2.5 font-semibold">Product</th>
                <th className="text-left px-4 py-2.5 font-semibold hidden md:table-cell">Category</th>
                <th className="text-right px-4 py-2.5 font-semibold">Price/kg</th>
                <th className="text-right px-4 py-2.5 font-semibold hidden lg:table-cell">Stock</th>
                <th className="text-center px-4 py-2.5 font-semibold">Status</th>
                <th className="text-center px-4 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-text-muted"><Spinner /></td></tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <Package className="h-10 w-10 text-text-muted mx-auto mb-2" />
                    <p className="text-sm text-text-muted">No products found</p>
                    <Button size="sm" variant="primary" className="mt-3" onClick={() => setModal({ kind: "add_product" })}>
                      <Plus className="h-4 w-4 mr-1" /> Add First Product
                    </Button>
                  </td>
                </tr>
              ) : (
                filtered.map(product => (
                  <tr key={product.id} className={`hover:bg-bg-secondary/50 transition-colors ${product.is_archived ? "opacity-50" : ""}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {product.image_url ? (
                          <img src={product.image_url} alt="" className="w-7 h-7 rounded object-cover shrink-0" />
                        ) : (
                          <div className="w-7 h-7 rounded bg-bg-secondary flex items-center justify-center shrink-0">
                            <Package className="h-3.5 w-3.5 text-text-muted" />
                          </div>
                        )}
                        <div>
                          <span className="font-medium text-text-primary">{product.name}</span>
                          {product.is_archived && <span className="ml-1.5 text-xs text-text-muted">(archived)</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-text-secondary text-xs hidden md:table-cell">{product.category_name}</td>
                    <td className="px-4 py-3 text-right">
                      {product.selling_price_per_kg_paise ? (
                        <button
                          onClick={() => setModal({ kind: "change_price", product })}
                          className="font-bold tabular-nums hover:text-olive transition-colors"
                        >
                          {formatPaise(product.selling_price_per_kg_paise)}
                        </button>
                      ) : (
                        <button
                          onClick={() => setModal({ kind: "change_price", product })}
                          className="inline-flex items-center gap-1 text-xs text-status-warning hover:underline"
                        >
                          <AlertTriangle className="h-3 w-3" /> Set Price
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-text-secondary text-xs hidden lg:table-cell">
                      <div className="flex flex-col items-end">
                        <span className={product.min_stock_alert_grams > 0 && product.current_stock_grams > 0 && product.current_stock_grams <= product.min_stock_alert_grams ? "text-status-warning font-semibold" : ""}>
                          {product.current_stock_grams > 0 ? `${(product.current_stock_grams / 1000).toFixed(2)}kg` : "—"}
                        </span>
                        {product.min_stock_alert_grams > 0 && (
                          <span className="text-[10px] text-text-muted">
                            Alert: {(product.min_stock_alert_grams / 1000).toFixed(1)}kg
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant={product.is_available ? "success" : "error"} className="text-2xs">
                        {product.is_available ? "Available" : "Sold Out"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex items-center justify-center gap-0.5">
                        {!product.is_archived && (
                          <button type="button" onClick={() => toggleAvailability(product)} className="p-1.5 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary transition-colors cursor-pointer" title={product.is_available ? "Mark sold out" : "Mark available"}>
                            {product.is_available ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        )}
                        <button type="button" onClick={() => setModal({ kind: "edit_product", product })} className="p-1.5 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary transition-colors cursor-pointer" title="Edit product">
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => setMinStockAlert(product)} className="p-1.5 rounded hover:bg-amber-50 text-text-muted hover:text-amber-600 transition-colors cursor-pointer" title="Set minimum stock alert (kg)">
                          <Bell className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" onClick={() => setModal({ kind: "price_history", product })} className="p-1.5 rounded hover:bg-bg-secondary text-text-muted hover:text-text-primary transition-colors cursor-pointer" title="Price history">
                          <History className="h-3.5 w-3.5" />
                        </button>
                        {product.is_archived ? (
                          <button type="button" onClick={() => archiveProduct(product, true)} className="p-1.5 rounded hover:bg-bg-secondary text-text-muted hover:text-status-success transition-colors cursor-pointer" title="Restore">
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button type="button" onClick={() => setModal({ kind: "archive_product", product })} className="p-1.5 rounded hover:bg-bg-secondary text-text-muted hover:text-amber-600 transition-colors cursor-pointer" title="Archive">
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button type="button" onClick={() => deleteProduct(product)} className="p-1.5 rounded hover:bg-red-50 text-text-muted hover:text-red-600 transition-colors cursor-pointer" title="Delete permanently">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Modals */}
      {modal.kind === "add_product" && (
        <ProductFormModal
          categories={activeCats}
          onClose={() => setModal({ kind: "none" })}
          onSaved={() => { setModal({ kind: "none" }); loadData(); success("Product created"); }}
        />
      )}
      {modal.kind === "edit_product" && (
        <ProductFormModal
          product={modal.product}
          categories={activeCats}
          onClose={() => setModal({ kind: "none" })}
          onSaved={() => { setModal({ kind: "none" }); loadData(); success("Product updated"); }}
        />
      )}
      {modal.kind === "change_price" && (
        <ChangePriceModal
          product={modal.product}
          onClose={() => setModal({ kind: "none" })}
          onSaved={() => { setModal({ kind: "none" }); loadData(); success("Price updated"); }}
        />
      )}
      {modal.kind === "price_history" && (
        <PriceHistoryModal
          product={modal.product}
          onClose={() => setModal({ kind: "none" })}
        />
      )}
      {modal.kind === "archive_product" && (
        <ConfirmModal
          title="Archive Product"
          message={`Archive "${modal.product.name}"? It will be hidden from billing but historical data is preserved.`}
          confirmLabel="Archive"
          danger
          onConfirm={() => archiveProduct(modal.product)}
          onClose={() => setModal({ kind: "none" })}
        />
      )}
      {modal.kind === "add_category" && (
        <CategoryFormModal
          categories={categories}
          onClose={() => setModal({ kind: "none" })}
          onSaved={() => { setModal({ kind: "none" }); loadData(); success("Category created"); }}
        />
      )}
      {modal.kind === "edit_category" && (
        <CategoryFormModal
          category={modal.category}
          categories={categories}
          onClose={() => setModal({ kind: "none" })}
          onSaved={() => { setModal({ kind: "none" }); loadData(); success("Category updated"); }}
        />
      )}
      {modal.kind === "archive_category" && (
        <ConfirmModal
          title={modal.category.is_archived ? "Restore Category" : "Archive Category"}
          message={
            modal.category.is_archived
              ? `Restore category "${modal.category.name}"?`
              : `Archive "${modal.category.name}"? Products in this category will not be archived.`
          }
          confirmLabel={modal.category.is_archived ? "Restore" : "Archive"}
          danger={!modal.category.is_archived}
          onConfirm={async () => {
            const supabase = createClient();
            const { error: err } = await (supabase.from("categories") as any)
              .update({ is_archived: !modal.category.is_archived, updated_at: new Date().toISOString() })
              .eq("id", (modal as any).category.id);
            if (err) {
              showError("Failed to update category: " + err.message);
              return;
            }
            setModal({ kind: "none" });
            loadData();
            success(modal.category.is_archived ? "Category restored" : "Category archived");
          }}
          onClose={() => setModal({ kind: "none" })}
        />
      )}
    </div>
  );
}

// ─── Product Form Modal ────────────────────────────────────────────────────

function ProductFormModal({
  product,
  categories,
  onClose,
  onSaved,
}: {
  product?: ProductRow;
  categories: CategoryRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { error: showError } = useToast();
  const [name, setName] = useState(product?.name ?? "");
  const [categoryId, setCategoryId] = useState(product?.category_id ?? (categories[0]?.id ?? ""));
  const [priceRupees, setPriceRupees] = useState(
    product?.selling_price_per_kg_paise ? String(product.selling_price_per_kg_paise / 100) : ""
  );
  const [sku, setSku] = useState(product?.sku ?? "");
  const [description, setDescription] = useState(product?.description ?? "");
  const [minStockKg, setMinStockKg] = useState(
    product ? String(product.min_stock_alert_grams / 1000) : "0.5"
  );
  const [isAvailable, setIsAvailable] = useState(product?.is_available ?? true);
  const [displayOrder, setDisplayOrder] = useState(String(product?.display_order ?? 0));
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState(product?.image_url ?? "");
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { showError("File must be an image"); return; }
    try {
      const compressed = await compressImageToTarget(file);
      setImageFile(compressed);
      setImagePreview(URL.createObjectURL(compressed));
    } catch {
      showError("Could not process image");
    }
  }

  async function handleSave() {
    if (!name.trim()) { showError("Product name required"); return; }
    if (!categoryId) { showError("Category required"); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const shopId = await resolveShopId(supabase);
      let imageUrl: string | null = imagePreview ? (product?.image_url ?? null) : null;

      if (imageFile) {
        const ext = imageFile.name.split(".").pop() || "webp";
        const path = `products/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("product-images")
          .upload(path, imageFile, { upsert: true, contentType: imageFile.type });
        if (!upErr) {
          const { data: urlData } = supabase.storage.from("product-images").getPublicUrl(path);
          imageUrl = urlData.publicUrl;
        } else {
          // Fallback to compressed base64 Data URL (~200KB) if storage bucket is unavailable
          imageUrl = await fileToDataUrl(imageFile);
        }
      }

      const pricePaise = priceRupees ? Math.round(parseFloat(priceRupees) * 100) : null;
      const minGrams = Math.round(parseFloat(minStockKg || "0") * 1000);
      const now = new Date().toISOString();

      const payload: any = {
        name: name.trim(),
        category_id: categoryId,
        selling_price_per_kg_paise: pricePaise,
        sku: sku || null,
        description: description || null,
        min_stock_alert_grams: minGrams,
        is_available: isAvailable,
        display_order: parseInt(displayOrder || "0"),
        image_url: imageUrl,
        updated_at: now,
      };

      if (product) {
        const priceChanged = pricePaise !== product.selling_price_per_kg_paise;
        const nextVersion = priceChanged ? (product.price_version ?? 1) + 1 : (product.price_version ?? 1);
        const { error: upErr } = await (supabase.from("products") as any)
          .update({ ...payload, price_version: nextVersion })
          .eq("id", product.id);
        if (upErr) throw upErr;

        // Record price history if price changed (non-blocking if shopId missing)
        if (priceChanged && shopId) {
          await (supabase.from("product_price_history") as any).insert({
            product_id: product.id,
            shop_id: shopId,
            old_price_paise: product.selling_price_per_kg_paise,
            new_price_paise: pricePaise,
            price_version: nextVersion,
            changed_at: now,
          });
        }
      } else {
        if (!shopId) throw new Error("Shop profile not found. Please sign in or configure your shop.");
        const { error: insErr } = await (supabase.from("products") as any).insert({
          ...payload,
          shop_id: shopId,
          current_stock_grams: 0,
          price_version: 1,
          is_archived: false,
          created_at: now,
        });
        if (insErr) throw insErr;
      }
      onSaved();
    } catch (e: any) {
      showError(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-bg-card rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-text-primary">{product ? "Edit Product" : "Add Product"}</h2>
          <button onClick={onClose} className="p-1 hover:bg-bg-secondary rounded"><X className="h-4 w-4" /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <label className="text-xs font-medium text-text-secondary mb-1 block">Product Name *</label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Almonds" />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Category *</label>
            <select
              value={categoryId}
              onChange={e => setCategoryId(e.target.value)}
              className="w-full h-9 px-3 text-sm border border-border rounded bg-bg-card text-text-primary focus:outline-none focus:ring-1 focus:ring-olive"
            >
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Selling Price / kg (₹)</label>
            <Input
              type="number"
              min={0}
              value={priceRupees}
              onChange={e => setPriceRupees(e.target.value)}
              placeholder="e.g. 1100"
            />
            <p className="text-2xs text-text-muted mt-0.5">Leave blank if price not set</p>
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">SKU</label>
            <Input value={sku} onChange={e => setSku(e.target.value)} placeholder="Optional" />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Min Stock Alert (kg)</label>
            <Input type="number" min={0} step={0.1} value={minStockKg} onChange={e => setMinStockKg(e.target.value)} />
          </div>
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Display Order</label>
            <Input type="number" min={0} value={displayOrder} onChange={e => setDisplayOrder(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="text-xs font-medium text-text-secondary mb-1 block">Description</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={2}
              placeholder="Optional product description"
              className="w-full px-3 py-2 text-sm border border-border rounded bg-bg-card text-text-primary focus:outline-none focus:ring-1 focus:ring-olive resize-none"
            />
          </div>

          {/* Image upload */}
          <div className="col-span-2">
            <label className="text-xs font-medium text-text-secondary mb-1 block">Product Image</label>
            <div className="flex items-center gap-3">
              {imagePreview ? (
                <div className="relative w-16 h-16 rounded border border-border overflow-hidden shrink-0">
                  <img src={imagePreview} alt="" className="w-full h-full object-cover" />
                  <button
                    onClick={() => { setImagePreview(""); setImageFile(null); }}
                    className="absolute top-0.5 right-0.5 bg-bg-card rounded-full p-0.5 hover:bg-bg-secondary"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => fileRef.current?.click()}
                  className="w-16 h-16 rounded border-2 border-dashed border-border flex items-center justify-center cursor-pointer hover:border-olive transition-colors shrink-0"
                >
                  <ImageIcon className="h-5 w-5 text-text-muted" />
                </div>
              )}
              <div>
                <button onClick={() => fileRef.current?.click()} className="text-xs text-olive hover:underline">
                  {imagePreview ? "Change image" : "Upload image"}
                </button>
                <p className="text-2xs text-text-muted mt-0.5">
                  {imageFile
                    ? `Auto-resized to ${Math.round(imageFile.size / 1024)} KB`
                    : "Any image size • Auto-resized to 200–300 KB"}
                </p>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleImageChange} />
              </div>
            </div>
          </div>

          <div className="col-span-2">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={isAvailable} onChange={e => setIsAvailable(e.target.checked)} className="rounded" />
              <span className="text-text-primary">Available for sale</span>
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <><Spinner /> Saving...</> : (product ? "Save Changes" : "Create Product")}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}

// ─── Change Price Modal ────────────────────────────────────────────────────

function ChangePriceModal({
  product,
  onClose,
  onSaved,
}: { product: ProductRow; onClose: () => void; onSaved: () => void }) {
  const { error: showError } = useToast();
  const [priceRupees, setPriceRupees] = useState(
    product.selling_price_per_kg_paise ? String(product.selling_price_per_kg_paise / 100) : ""
  );
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    const pricePaise = priceRupees ? Math.round(parseFloat(priceRupees) * 100) : null;
    if (pricePaise !== null && pricePaise <= 0) { showError("Price must be positive"); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const shopId = await resolveShopId(supabase);
      const now = new Date().toISOString();
      const newVersion = (product.price_version ?? 1) + 1;

      const { error: upErr } = await (supabase.from("products") as any)
        .update({ selling_price_per_kg_paise: pricePaise, price_version: newVersion, updated_at: now })
        .eq("id", product.id);
      if (upErr) throw upErr;

      if (shopId) {
        await (supabase.from("product_price_history") as any).insert({
          product_id: product.id,
          shop_id: shopId,
          old_price_paise: product.selling_price_per_kg_paise,
          new_price_paise: pricePaise,
          price_version: newVersion,
          changed_at: now,
        });
      }
      onSaved();
    } catch (e: any) {
      showError(e.message || "Failed to update price");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-bg-card rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-text-primary">Change Price — {product.name}</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        {product.selling_price_per_kg_paise && (
          <p className="text-xs text-text-secondary">
            Current: <span className="font-bold text-text-primary">{formatPaise(product.selling_price_per_kg_paise)}/kg</span>
          </p>
        )}
        <div>
          <label className="text-xs font-medium text-text-secondary mb-1 block">New Price per kg (₹)</label>
          <Input
            type="number"
            min={0}
            value={priceRupees}
            onChange={e => setPriceRupees(e.target.value)}
            placeholder="e.g. 1200"
            autoFocus
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <><Spinner /> Saving...</> : "Update Price"}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}

// ─── Price History Modal ───────────────────────────────────────────────────

function PriceHistoryModal({ product, onClose }: { product: ProductRow; onClose: () => void }) {
  const [history, setHistory] = useState<PriceHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    (supabase.from("product_price_history") as any)
      .select("*")
      .eq("product_id", product.id)
      .order("changed_at", { ascending: false })
      .then(({ data }: any) => { setHistory(data ?? []); setLoading(false); });
  }, [product.id]);

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-bg-card rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-text-primary">Price History — {product.name}</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        {loading ? (
          <div className="text-center py-6"><Spinner /></div>
        ) : history.length === 0 ? (
          <p className="text-sm text-text-muted text-center py-6">No price changes recorded</p>
        ) : (
          <div className="space-y-2">
            {history.map(h => (
              <div key={h.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                <div>
                  <p className="text-xs text-text-secondary">
                    {new Date(h.changed_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}
                  </p>
                  <p className="text-xs text-text-muted">Version {h.price_version}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-text-muted line-through">
                    {h.old_price_paise ? formatPaise(h.old_price_paise) : "—"}
                  </p>
                  <p className="text-sm font-bold text-text-primary">
                    {h.new_price_paise ? formatPaise(h.new_price_paise) : "Removed"}/kg
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalOverlay>
  );
}

// ─── Category Form Modal ───────────────────────────────────────────────────

function CategoryFormModal({
  category,
  categories,
  onClose,
  onSaved,
}: {
  category?: CategoryRow;
  categories: CategoryRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { error: showError } = useToast();
  const [name, setName] = useState(category?.name ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    if (!name.trim()) { showError("Category name required"); return; }
    setSaving(true);
    try {
      const supabase = createClient();
      const now = new Date().toISOString();
      if (category) {
        const { error: err } = await (supabase.from("categories") as any)
          .update({ name: name.trim(), updated_at: now })
          .eq("id", category.id);
        if (err) throw err;
      } else {
        const maxOrder = categories.reduce((m, c) => Math.max(m, c.display_order ?? 0), 0);
        const shopId = await resolveShopId(supabase);
        if (!shopId) throw new Error("Shop profile not found. Please sign in.");
        const { error: err } = await (supabase.from("categories") as any).insert({
          shop_id: shopId,
          name: name.trim(),
          display_order: maxOrder + 1,
          is_archived: false,
          created_at: now,
          updated_at: now,
        });
        if (err) throw err;
      }
      onSaved();
    } catch (e: any) {
      showError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-bg-card rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-text-primary">{category ? "Edit Category" : "New Category"}</h2>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-text-secondary mb-1 block">Name *</label>
            <Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Dryfruits" autoFocus />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button variant="primary" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <><Spinner /> Saving...</> : (category ? "Save Changes" : "Create Category")}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}

// ─── Confirm Modal ─────────────────────────────────────────────────────────

function ConfirmModal({
  title,
  message,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}) {
  const [saving, setSaving] = useState(false);
  async function handle() {
    setSaving(true);
    try { await onConfirm(); } finally { setSaving(false); }
  }
  return (
    <ModalOverlay onClose={onClose}>
      <div className="bg-bg-card rounded-xl shadow-xl w-full max-w-sm p-6 space-y-4">
        <h2 className="text-base font-bold text-text-primary">{title}</h2>
        <p className="text-sm text-text-secondary">{message}</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button
            size="sm"
            variant={danger ? "destructive" : "primary"}
            onClick={handle}
            disabled={saving}
          >
            {saving ? <><Spinner /> ...</> : confirmLabel}
          </Button>
        </div>
      </div>
    </ModalOverlay>
  );
}

// ─── Modal Overlay ─────────────────────────────────────────────────────────

function ModalOverlay({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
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
