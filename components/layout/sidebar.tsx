"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, ShoppingCart, ClipboardList, Package,
  BarChart2, Warehouse, Settings, X, ShieldCheck, Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isAdminUnlocked, lockAdminSession } from "@/lib/auth/admin-gate";

const POS_ITEMS = [
  { href: "/billing", label: "Billing", icon: ShoppingCart },
  { href: "/orders", label: "Order History", icon: ClipboardList },
] as const;

const ADMIN_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/analytics", label: "Analytics", icon: BarChart2 },
  { href: "/products", label: "Products", icon: Package },
  { href: "/inventory", label: "Inventory", icon: Warehouse },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

interface SidebarProps {
  open?: boolean;
  onClose?: () => void;
  collapsed?: boolean;
  onToggle?: (collapsed: boolean) => void;
}

export function Sidebar({ open = false, onClose }: SidebarProps) {
  const pathname = usePathname();
  const [adminUnlocked, setAdminUnlocked] = useState(false);

  useEffect(() => {
    const sync = () => setAdminUnlocked(isAdminUnlocked());
    sync();
    window.addEventListener("admin-auth-change", sync);
    return () => window.removeEventListener("admin-auth-change", sync);
  }, []);

  return (
    <>
      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px] transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      {/* Slide-in Drawer */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col w-64 clay-sidebar text-white transition-transform duration-250 ease-out",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Logo + Close button */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icons/logo.png"
              alt="MAGILCHI STORES"
              className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[13px] font-bold text-[#F2E47F] leading-tight whitespace-nowrap tracking-wide">
                MAGILCHI STORES
              </div>
              <div className="text-2xs text-white/75 truncate">Point of Sale</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex items-center justify-center w-8 h-8 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 py-3 px-2.5 space-y-1 overflow-y-auto">
          {POS_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive = pathname === href || pathname.startsWith(href + "/");
            return (
              <Link
                key={href}
                href={href}
                onClick={onClose}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "bg-[#F2E47F] text-[#172D27] font-semibold"
                    : "text-white/85 hover:bg-white/10 hover:text-white"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}

          <div className="pt-3 mt-3 border-t border-white/10">
            <Link
              href="/admin"
              onClick={onClose}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
                pathname === "/admin"
                  ? "bg-[#F2E47F] text-[#172D27] font-semibold"
                  : "text-[#F2E47F] hover:bg-white/10"
              )}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span className="truncate">Admin Access</span>
            </Link>
          </div>

          {adminUnlocked && (
            <div className="pt-1 space-y-1">
              {ADMIN_ITEMS.map(({ href, label, icon: Icon }) => {
                const isActive = pathname === href || pathname.startsWith(href + "/");
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={onClose}
                    className={cn(
                      "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                      isActive
                        ? "bg-[#F2E47F] text-[#172D27] font-semibold"
                        : "text-white/80 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </nav>

        {adminUnlocked && (
          <div className="border-t border-white/10 p-2.5">
            <button
              type="button"
              onClick={() => {
                lockAdminSession();
                onClose?.();
              }}
              className="flex items-center gap-2 w-full rounded-lg px-3 py-2 text-xs font-medium text-[#F2E47F] hover:bg-white/10 transition-colors"
            >
              <Lock className="h-3.5 w-3.5" />
              Lock Admin Access
            </button>
          </div>
        )}
      </aside>
    </>
  );
}
