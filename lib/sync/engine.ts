/**
 * Synchronization engine implementing the Outbox Pattern.
 * Financial operations are NEVER deleted or abandoned after retry exhaustion.
 * "exhausted" = retry limit reached but operation is recoverable via forceRetry().
 * "rejected" = server permanently refused (4xx) — still kept for audit.
 */

import { getDB, type SyncQueueItem } from "@/lib/offline/db";
import { generateUUID } from "@/lib/offline/db";

type SyncStatus = SyncQueueItem["status"];

const BASE_RETRY_DELAY_MS = 5_000;
const MAX_RETRY_COUNT = 10;
const MAX_BACKOFF_MS = 10 * 60 * 1000; // 10 minutes
const STUCK_SYNCING_MS = 5 * 60 * 1000; // 5 minutes — lost ack recovery

function getBackoffMs(retryCount: number): number {
  const ms = BASE_RETRY_DELAY_MS * Math.pow(2, retryCount);
  return Math.min(ms, MAX_BACKOFF_MS) + Math.random() * 1000;
}

// Concurrent sync protection (single-tab)
let isSyncing = false;
let syncAbortController: AbortController | null = null;

// Cross-tab sync coordination via BroadcastChannel + localStorage leader election.
// Server-side idempotency is enforced by client_order_id dedup in create_order().
const tabId =
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

let syncChannel: BroadcastChannel | null = null;

function getSyncChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!syncChannel) {
    syncChannel = new BroadcastChannel("nutshop-sync");
    syncChannel.onmessage = (e) => {
      if (e.data?.type === "sync-complete" && e.data.tabId !== tabId) {
        isSyncing = false; // Another tab finished — release our guard
      }
    };
  }
  return syncChannel;
}

function isSyncLeader(): boolean {
  if (typeof localStorage === "undefined") return true;
  const raw = localStorage.getItem("sync_leader");
  if (!raw) return true;
  try {
    const { id, ts } = JSON.parse(raw) as { id: string; ts: number };
    if (Date.now() - ts > 30_000) return true; // Stale leader — take over
    return id === tabId;
  } catch {
    return true;
  }
}

function claimSyncLeadership(): void {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem("sync_leader", JSON.stringify({ id: tabId, ts: Date.now() }));
  }
}

function releaseSyncLeadership(): void {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem("sync_leader");
    if (raw && JSON.parse(raw).id === tabId) localStorage.removeItem("sync_leader");
  } catch {}
}

export async function enqueueSync(
  localId: string,
  operationType: SyncQueueItem["operation_type"],
  payload: object
): Promise<void> {
  const db = getDB();
  const idempotencyKey = `${operationType}:${localId}`;

  const existing = await db.syncQueue.where("local_id").equals(localId).first();
  if (existing && existing.status === "synced") {
    return; // Already successfully synced
  }

  const now = Date.now();
  await db.syncQueue.put({
    local_id: localId,
    operation_type: operationType,
    idempotency_key: idempotencyKey,
    payload: JSON.stringify(payload),
    status: "pending",
    retry_count: 0,
    next_retry_at: now,
    error_message: null,
    created_at: now,
    updated_at: now,
  });
}

export async function runSync(force = false): Promise<{ synced: number; failed: number; skipped: number }> {
  if (typeof window === "undefined") return { synced: 0, failed: 0, skipped: 0 };
  if (isSyncing) return { synced: 0, failed: 0, skipped: -1 };

  // Cross-tab leader election: skip for background runs if another tab claimed leadership within 30s
  if (!force && !isSyncLeader()) return { synced: 0, failed: 0, skipped: -2 };
  claimSyncLeadership();

  isSyncing = true;
  syncAbortController = new AbortController();
  const signal = syncAbortController.signal;

  let synced = 0;
  let failed = 0;

  try {
    const db = getDB();
    const now = Date.now();

    // Lost-ack recovery: items stuck in "syncing" for > 5 minutes
    const stuckItems = await db.syncQueue.where("status").equals("syncing").toArray();
    for (const stuck of stuckItems) {
      if (now - stuck.updated_at > STUCK_SYNCING_MS) {
        await db.syncQueue.update(stuck.id!, {
          status: "retry_required",
          error_message: "Sync interrupted — lost acknowledgment, will retry",
          next_retry_at: now,
          updated_at: now,
        });
      }
    }

    // Get pending items — when user manually clicks Sync (force=true), ignore backoff timer
    const pending = await db.syncQueue
      .where("status")
      .anyOf(["pending", "retry_required"])
      .toArray();

    const ready = force ? pending : pending.filter((item) => item.next_retry_at <= now);

    for (const item of ready) {
      if (signal.aborted) break;

      // Mark as syncing
      await db.syncQueue.update(item.id!, {
        status: "syncing",
        updated_at: Date.now(),
      });

      const order = await db.orders.get(item.local_id);
      if (order) {
        await db.orders.update(item.local_id, { sync_status: "syncing" });
      }

      try {
        const response = await fetch("/api/sync/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Idempotency-Key": item.idempotency_key,
          },
          body: item.payload,
          signal,
        });

        if (response.ok) {
          const result = await response.json();
          // Only mark synced after confirmed server acknowledgment
          await db.syncQueue.update(item.id!, {
            status: "synced",
            updated_at: Date.now(),
          });
          if (order) {
            await db.orders.update(item.local_id, {
              sync_status: "synced",
              server_id: result.order_id ?? null,
            });
          }
          synced++;
        } else if (response.status === 409) {
          // Duplicate detected server-side — treat as synced (idempotent)
          const body = await response.text();
          await db.syncQueue.update(item.id!, {
            status: "conflict",
            error_message: body,
            updated_at: Date.now(),
          });
          if (order) {
            await db.orders.update(item.local_id, { sync_status: "conflict" });
          }
          failed++;
        } else if (response.status >= 400 && response.status < 500) {
          // Server permanently refused (validation error, auth, etc.)
          // Mark as "rejected" but NEVER delete — kept for audit
          const body = await response.text();
          await db.syncQueue.update(item.id!, {
            status: "rejected",
            error_message: `HTTP ${response.status}: ${body}`,
            updated_at: Date.now(),
          });
          if (order) {
            await db.orders.update(item.local_id, { sync_status: "rejected" });
          }
          failed++;
        } else {
          // 5xx or network — will retry
          throw new Error(`HTTP ${response.status}`);
        }
      } catch (err) {
        if (signal.aborted) break;

        const retryCount = (item.retry_count ?? 0) + 1;

        if (retryCount >= MAX_RETRY_COUNT) {
          // Retry limit reached — mark as "exhausted" (NOT deleted, recoverable via forceRetry)
          await db.syncQueue.update(item.id!, {
            status: "exhausted",
            retry_count: retryCount,
            error_message: `Retry limit (${MAX_RETRY_COUNT}) reached. Last error: ${err instanceof Error ? err.message : String(err)}. Use Sync → Force Retry to resume.`,
            updated_at: Date.now(),
          });
          if (order) {
            await db.orders.update(item.local_id, { sync_status: "retry_required" });
          }
        } else {
          await db.syncQueue.update(item.id!, {
            status: "retry_required",
            retry_count: retryCount,
            next_retry_at: Date.now() + getBackoffMs(retryCount),
            error_message: err instanceof Error ? err.message : String(err),
            updated_at: Date.now(),
          });
          if (order) {
            await db.orders.update(item.local_id, { sync_status: "retry_required" });
          }
        }
        failed++;
      }
    }

    // Update sync meta
    try {
      await db.syncMeta.put({
        id: "sync",
        last_catalog_sync: null,
        last_orders_sync: synced > 0 ? Date.now() : (await db.syncMeta.get("sync"))?.last_orders_sync ?? null,
        pending_orders_count: await db.syncQueue.where("status").anyOf(["pending", "retry_required"]).count(),
        failed_ops_count: await db.syncQueue.where("status").anyOf(["exhausted", "rejected"]).count(),
      });
    } catch {}
  } finally {
    getSyncChannel()?.postMessage({ type: "sync-complete", tabId, ts: Date.now() });
    releaseSyncLeadership();
    isSyncing = false;
    syncAbortController = null;
  }

  return { synced, failed, skipped: 0 };
}

/**
 * Force-retry exhausted or rejected items.
 * Resets them to "pending" so runSync() will pick them up again.
 * Pass localId to retry a specific operation, or omit to retry all exhausted.
 */
export async function forceRetry(localId?: string): Promise<number> {
  const db = getDB();
  const now = Date.now();

  let items: SyncQueueItem[];
  if (localId) {
    const item = await db.syncQueue.where("local_id").equals(localId).first();
    items = item ? [item] : [];
  } else {
    items = await db.syncQueue.where("status").anyOf(["exhausted", "rejected"]).toArray();
  }

  let count = 0;
  for (const item of items) {
    await db.syncQueue.update(item.id!, {
      status: "pending",
      retry_count: 0,
      next_retry_at: now,
      error_message: `Manually retried at ${new Date(now).toISOString()}`,
      updated_at: now,
    });
    count++;
  }
  return count;
}

export function stopSync() {
  syncAbortController?.abort();
}

export async function getSyncStats(): Promise<{
  pending: number;
  syncing: number;
  retry_required: number;
  exhausted: number;
  rejected: number;
  conflict: number;
  synced: number;
  total: number;
}> {
  if (typeof window === "undefined") {
    return { pending: 0, syncing: 0, retry_required: 0, exhausted: 0, rejected: 0, conflict: 0, synced: 0, total: 0 };
  }
  const db = getDB();
  const all = await db.syncQueue.toArray();
  return {
    pending: all.filter((i) => i.status === "pending").length,
    syncing: all.filter((i) => i.status === "syncing").length,
    retry_required: all.filter((i) => i.status === "retry_required").length,
    exhausted: all.filter((i) => i.status === "exhausted").length,
    rejected: all.filter((i) => i.status === "rejected").length,
    conflict: all.filter((i) => i.status === "conflict").length,
    synced: all.filter((i) => i.status === "synced").length,
    total: all.length,
  };
}

/** Legacy alias for backwards compat */
export async function getSyncStatus() {
  const stats = await getSyncStats();
  return {
    pending: stats.pending,
    syncing: stats.syncing,
    failed: stats.retry_required,
    rejected: stats.rejected + stats.exhausted,
    conflict: stats.conflict,
  };
}
