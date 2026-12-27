"use client";

import React, { useState, useEffect, useCallback } from "react";
import { CategorySidebar } from "@/components/billing/category-sidebar";
import { ProductGrid } from "@/components/billing/product-grid";
import { BillPanel } from "@/components/billing/bill-panel";
import { WeightModal } from "@/components/billing/weight-modal";
import { PaymentModal } from "@/components/billing/payment-modal";
import { createClient } from "@/lib/supabase/client";
import { getCachedCategories, getCachedProducts, updateCatalogCache } from "@/lib/offline/catalog";
import { getCart, saveCart, addItemToCart, updateCartItemGrams, removeCartItem, clearCart } from "@/lib/offline/cart";
import type { CartItem } from "@/lib/supabase/types";
import type { CachedCategory, CachedProduct } from "@/lib/offline/db";

export default function BillingPage() {
  const [categories, setCategories] = useState<CachedCategory[]>([]);
  const [products, setProducts] = useState<CachedProduct[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  // Mobile/tablet panel state
  const [mobilePanel, setMobilePanel] = useState<"products" | "bill">("products");
  const [showCategorySidebar, setShowCategorySidebar] = useState(false);

  // Modal state
  const [weightModal, setWeightModal] = useState<{
    product: CachedProduct | null;
    editItem: CartItem | null;
  }>({ product: null, editItem: null });
  const [paymentModal, setPaymentModal] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState<{ billNumber: string; total: number } | null>(null);

  // LOCAL-FIRST catalog loading:
  // 1. Instantly load from IndexedDB (<5ms) — works 100% offline with zero spinner.
  // 2. Silently refresh from Supabase in the background ONLY when online.
  const loadCatalog = useCallback(async () => {
    let hadLocalData = false;
    try {
      const [cachedCats, cachedProds] = await Promise.all([
        getCachedCategories(),
        getCachedProducts(),
      ]);
      if (cachedCats.length > 0 || cachedProds.length > 0) {
        setCategories(cachedCats);
        setProducts(cachedProds);
        hadLocalData = true;
        setLoading(false);
      }
    } catch {
      // IndexedDB unavailable — proceed to network
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setLoading(false);
      return;
    }

    try {
      const supabase = createClient();
      const [catRes, prodRes] = await Promise.all([
        supabase.from("categories").select("*").eq("is_archived", false).order("display_order"),
        supabase.from("products").select("*, categories(id, name)").eq("is_archived", false).order("display_order"),
      ]);

      if (!catRes.error && !prodRes.error && catRes.data && prodRes.data) {
        if (catRes.data.length > 0 || prodRes.data.length > 0) {
          await updateCatalogCache(catRes.data as any, prodRes.data as any);
          setCategories(catRes.data as unknown as CachedCategory[]);
          setProducts(prodRes.data as unknown as CachedProduct[]);
        }
      }
    } catch {
      // Offline or flaky connection — keep local IndexedDB data intact!
      if (!hadLocalData) {
        setLoading(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Load cart from IndexedDB
  const loadCart = useCallback(async () => {
    const items = await getCart();
    setCartItems(items);
  }, []);

  useEffect(() => {
    loadCatalog();
    loadCart();
  }, [loadCatalog, loadCart]);

  // Persist cart on change
  useEffect(() => {
    if (!loading) {
      saveCart(cartItems).catch(console.error);
    }
  }, [cartItems, loading]);

  // Filter products
  const filteredProducts = products.filter((p) => {
    if (p.is_archived) return false;
    const matchCategory = !selectedCategory || p.category_id === selectedCategory;
    const matchSearch = !searchQuery ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCategory && matchSearch;
  });

  function handleProductClick(product: CachedProduct) {
    if (!product.selling_price_per_kg_paise) return; // Can't add unpriced
    setWeightModal({ product, editItem: null });
  }

  function handleEditCartItem(item: CartItem) {
    const product = products.find((p) => p.id === item.product_id);
    if (product) {
      setWeightModal({ product, editItem: item });
    }
  }

  function handleWeightConfirm(grams: number, keepSeparate: boolean) {
    const { product, editItem } = weightModal;
    if (!product || !product.selling_price_per_kg_paise) return;

    const catName =
      categories.find((c) => c.id === product.category_id)?.name ?? "";

    if (editItem) {
      // Update existing item
      setCartItems((prev) => updateCartItemGrams(prev, editItem.local_id, grams));
    } else {
      // Add new item
      setCartItems((prev) =>
        addItemToCart(prev, {
          id: product.id,
          name: product.name,
          category_id: product.category_id,
          category_name: catName,
          selling_price_per_kg_paise: product.selling_price_per_kg_paise!,
          price_version: product.price_version,
        }, grams, keepSeparate)
      );
    }
    setWeightModal({ product: null, editItem: null });
  }

  async function handleClearCart() {
    setCartItems([]);
    await clearCart();
  }

  function handlePaymentComplete(billNumber: string, total: number) {
    setPaymentSuccess({ billNumber, total });
    setCartItems([]);
    clearCart().catch(console.error);
    setPaymentModal(false);
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="text-text-secondary text-sm">Loading catalog...</div>
      </div>
    );
  }

  const cartCount = cartItems.length;

  return (
    <div className="flex items-stretch lg:items-center justify-center h-full w-full p-0 sm:p-2 lg:p-4 overflow-hidden">
      <div className="flex w-full max-w-[1440px] h-full min-h-0 overflow-hidden relative sm:rounded-2xl sm:border sm:border-border bg-bg-card sm:shadow-[0_12px_36px_rgba(0,0,0,0.07)]">
      {/* ── Desktop layout (lg+): 3-panel side by side ── */}
      {/* Category sidebar — hidden on mobile, visible on lg+ */}
      <div className="hidden lg:flex">
        <CategorySidebar
          categories={categories}
          selectedId={selectedCategory}
          onSelect={setSelectedCategory}
        />
      </div>

      {/* Mobile category sidebar — overlay drawer */}
      {showCategorySidebar && (
        <div className="lg:hidden fixed inset-0 z-40 flex">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowCategorySidebar(false)} />
          <div className="relative z-10 w-48 h-full bg-bg-secondary shadow-lg flex flex-col">
            <div className="flex items-center justify-between p-3 border-b border-border">
              <span className="text-xs font-semibold text-text-muted uppercase tracking-wider">Categories</span>
              <button onClick={() => setShowCategorySidebar(false)} className="text-text-secondary p-1">✕</button>
            </div>
            <nav className="flex-1 px-2 py-2 space-y-0.5 overflow-y-auto">
              <button onClick={() => { setSelectedCategory(null); setShowCategorySidebar(false); }}
                className={`w-full text-left px-3 py-2.5 rounded text-sm font-medium transition-colors ${selectedCategory === null ? "bg-brand-brown text-bg-main" : "text-text-primary hover:bg-border"}`}>
                All Products
              </button>
              {categories.map((cat) => (
                <button key={cat.id} onClick={() => { setSelectedCategory(cat.id); setShowCategorySidebar(false); }}
                  className={`w-full text-left px-3 py-2.5 rounded text-sm font-medium leading-tight transition-colors ${selectedCategory === cat.id ? "bg-brand-brown text-bg-main" : "text-text-primary hover:bg-border"}`}>
                  {cat.name}
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Center: Product grid — full width on mobile when products tab active, flex-1 on desktop */}
      <div className={`flex-1 flex flex-col min-w-0 min-h-0 ${mobilePanel === "bill" ? "hidden lg:flex" : "flex"}`}>
        {/* Mobile toolbar above product grid */}
        <div className="lg:hidden flex items-center gap-2 px-3 py-2 border-b border-border bg-bg-secondary">
          <button onClick={() => setShowCategorySidebar(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-border rounded bg-bg-card text-text-primary">
            ☰ {selectedCategory ? (categories.find(c => c.id === selectedCategory)?.name ?? "Filter") : "All"}
          </button>
          <div className="flex-1" />
          <button onClick={() => setMobilePanel("bill")}
            className="relative flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-border rounded bg-bg-card text-text-primary">
            🛒 Bill
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-olive text-white rounded-full text-2xs flex items-center justify-center font-bold">{cartCount}</span>
            )}
          </button>
        </div>
        <div className="flex-1 overflow-hidden">
          <ProductGrid
            products={filteredProducts}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onProductClick={handleProductClick}
          />
        </div>
      </div>

      {/* Right: Bill panel — hidden on mobile when products tab active */}
      <div className={`${mobilePanel === "products" ? "hidden lg:flex" : "flex"} w-full lg:w-80 xl:w-96 shrink-0 flex-col min-h-0 h-full overflow-hidden`}>
        {/* Mobile back button */}
        <div className="lg:hidden flex items-center gap-2 px-3 py-2 border-b border-border bg-bg-secondary">
          <button onClick={() => setMobilePanel("products")}
            className="flex items-center gap-1.5 text-xs text-text-secondary">
            ← Products
          </button>
        </div>
        <BillPanel
          items={cartItems}
          onEditItem={handleEditCartItem}
          onRemoveItem={(localId) => setCartItems((prev) => removeCartItem(prev, localId))}
          onUpdateGrams={(localId, grams) => setCartItems((prev) => updateCartItemGrams(prev, localId, grams))}
          onClearCart={handleClearCart}
          onCheckout={() => setPaymentModal(true)}
        />
      </div>

      {/* Weight selection modal */}
      {weightModal.product && (
        <WeightModal
          product={weightModal.product}
          editItem={weightModal.editItem ?? undefined}
          onConfirm={handleWeightConfirm}
          onClose={() => setWeightModal({ product: null, editItem: null })}
        />
      )}

      {/* Payment modal */}
      {paymentModal && (
        <PaymentModal
          cartItems={cartItems}
          onComplete={handlePaymentComplete}
          onClose={() => setPaymentModal(false)}
        />
      )}

      {/* Payment success screen */}
      {paymentSuccess && (
        <div className="fixed inset-0 z-50 bg-brand-brown/60 flex items-center justify-center">
          <div className="bg-bg-card border border-border rounded-lg p-8 shadow-modal max-w-sm w-full text-center">
            <div className="w-16 h-16 rounded-full bg-status-success-bg flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-status-success" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-text-primary mb-1">Bill Saved!</h2>
            <p className="text-sm text-text-secondary mb-1">Bill #{paymentSuccess.billNumber}</p>
            <p className="text-2xl font-bold text-text-primary tabular-nums mb-6">
              ₹{(paymentSuccess.total / 100).toLocaleString("en-IN")}
            </p>
            <button
              className="w-full bg-olive text-white rounded-md py-3 font-semibold hover:bg-olive-dark transition-colors"
              onClick={() => setPaymentSuccess(null)}
            >
              New Bill
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
