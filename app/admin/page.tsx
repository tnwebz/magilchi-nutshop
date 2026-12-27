"use client";

import React from "react";
import Link from "next/link";
import {
  LayoutDashboard, BarChart2, Package, Warehouse, Settings, Lock, ShieldCheck, ArrowRight,
} from "lucide-react";
import { AdminGuard } from "@/components/auth/admin-guard";
import { lockAdminSession } from "@/lib/auth/admin-gate";
import { Button } from "@/components/ui/button";

const ADMIN_MODULES = [
  {
    href: "/dashboard",
    title: "Dashboard",
    description: "Today's sales KPIs, revenue breakdown, alerts & recent orders",
    icon: LayoutDashboard,
  },
  {
    href: "/analytics",
    title: "Analytics",
    description: "Sales activity waveform, payment comparison & product performance",
    icon: BarChart2,
  },
  {
    href: "/products",
    title: "Product Management",
    description: "Add/edit products, categories, pricing, images & stock alerts",
    icon: Package,
  },
  {
    href: "/inventory",
    title: "Inventory",
    description: "Daily register, purchases, wastage, FIFO stock & master catalog",
    icon: Warehouse,
  },
  {
    href: "/settings",
    title: "Settings",
    description: "Shop profile, admin password, printer setup, offline app & backup",
    icon: Settings,
  },
];

export default function AdminPortalPage() {
  return (
    <AdminGuard>
      <div className="p-4 lg:p-6 max-w-5xl mx-auto space-y-5">
        <div className="rounded-2xl bg-[#06483D] text-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border border-[#095c4e]">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[#F2E47F] text-xs font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Access Unlocked
            </div>
            <h1 className="text-xl font-bold tracking-tight">Store Administration</h1>
            <p className="text-xs text-slate-300">
              Manage Dashboard, Analytics, Products, Inventory, and Settings.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => lockAdminSession()}
            className="bg-white/10 hover:bg-white/20 text-white border-white/20"
          >
            <Lock className="h-3.5 w-3.5" />
            Lock Admin
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {ADMIN_MODULES.map(({ href, title, description, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="group bg-white border border-border rounded-2xl p-5 shadow-card hover:border-emerald-600 hover:-translate-y-0.5 transition-all flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                  <Icon className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-text-primary">{title}</h2>
                  <p className="text-xs text-text-secondary mt-1">{description}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 text-xs font-semibold text-emerald-600">
                Open {title}
                <ArrowRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          ))}
        </div>
      </div>
    </AdminGuard>
  );
}
