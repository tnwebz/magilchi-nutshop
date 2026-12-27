"use client";

import React, { useEffect, useState } from "react";
import { Wifi, WifiOff, Database, Bluetooth, RefreshCw, AlertCircle, User, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatISTDateTime } from "@/lib/timezone/ist";
import { Button } from "@/components/ui/button";

interface StatusIndicator {
  online: boolean;
  dbReachable: boolean;
  pendingOrders: number;
  printerConnected: boolean;
  failedSync: number;
  lastSync: Date | null;
  cashierName: string | null;
}

interface HeaderProps {
  status?: Partial<StatusIndicator>;
  onSyncNow?: () => void;
  onMenuToggle?: () => void;
  title?: string;
  syncing?: boolean;
}

export function Header({ status = {}, onSyncNow, onMenuToggle, title, syncing = false }: HeaderProps) {
  const {
    online = true,
    dbReachable = false,
    pendingOrders = 0,
    printerConnected = false,
    failedSync = 0,
    lastSync = null,
    cashierName = null,
  } = status;

  const [istTime, setIstTime] = useState("");

  useEffect(() => {
    const update = () => setIstTime(formatISTDateTime(new Date()));
    update();
    const id = setInterval(update, 30000);
    return () => clearInterval(id);
  }, []);

  return (
    <header className="clay-card flex items-center justify-between h-12 sm:h-14 px-2.5 sm:px-4 rounded-none sm:rounded-xl shrink-0 border-x-0 sm:border-x overflow-hidden">
      {/* Hamburger menu toggle + Page title */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 mr-2">
        {onMenuToggle && (
          <button
            type="button"
            onClick={onMenuToggle}
            className="flex items-center justify-center w-9 h-9 rounded-lg border border-border bg-bg-card text-text-primary hover:bg-bg-secondary transition-colors shrink-0"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        {title && (
          <h1 className="text-sm sm:text-base font-semibold text-text-primary tracking-tight truncate">{title}</h1>
        )}
      </div>

      {/* Status indicators */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 ml-auto shrink-0">
        {/* Network status */}
        <div
          className={cn(
            "clay-surface flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium",
            online ? "text-status-success" : "text-status-error"
          )}
          title={online ? "Online" : "Offline"}
        >
          {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{online ? "Online" : "Offline"}</span>
        </div>

        {/* DB reachability */}
        <div
          className={cn(
            "clay-surface flex items-center justify-center w-7 h-7 rounded-full text-xs",
            dbReachable ? "text-status-success" : "text-text-muted"
          )}
          title={dbReachable ? "Database connected" : "Database unreachable"}
        >
          <Database className="h-3.5 w-3.5" />
        </div>

        {/* Printer */}
        <div
          className={cn(
            "clay-surface flex items-center justify-center w-7 h-7 rounded-full text-xs",
            printerConnected ? "text-status-success" : "text-text-muted"
          )}
          title={printerConnected ? "Printer connected" : "Printer not connected"}
        >
          <Bluetooth className="h-3.5 w-3.5" />
        </div>

        {/* Pending orders indicator */}
        {pendingOrders > 0 && (
          <div className="flex items-center gap-1 text-xs text-status-warning" title={`${pendingOrders} pending sync`}>
            <AlertCircle className="h-3.5 w-3.5" />
            <span>{pendingOrders}</span>
          </div>
        )}

        {/* Failed sync */}
        {failedSync > 0 && (
          <div className="flex items-center gap-1 text-xs text-status-error" title={`${failedSync} failed sync operations`}>
            <AlertCircle className="h-3.5 w-3.5" />
            <span>Sync errors: {failedSync}</span>
          </div>
        )}

        {/* Sync now button */}
        {onSyncNow && (
          <Button
            size="sm"
            variant="ghost"
            onClick={onSyncNow}
            disabled={syncing}
            className="h-7 px-2 text-xs"
            title="Sync Now"
          >
            <RefreshCw className={cn("h-3 w-3", syncing && "animate-spin")} />
            <span className="hidden sm:inline">{syncing ? "Syncing…" : "Sync"}</span>
          </Button>
        )}

        {/* IST time */}
        <div className="hidden md:block text-xs text-text-secondary tabular-nums">{istTime}</div>

        {/* Cashier */}
        {cashierName && (
          <div className="flex items-center gap-1 text-xs text-text-secondary">
            <User className="h-3.5 w-3.5" />
            <span className="hidden sm:inline truncate max-w-24">{cashierName}</span>
          </div>
        )}
      </div>
    </header>
  );
}
