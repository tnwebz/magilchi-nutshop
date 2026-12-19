/**
 * Encrypted backup/recovery using Web Crypto API.
 * AES-256-GCM encryption with PBKDF2 key derivation.
 * No Supabase credentials are ever included in backup data.
 *
 * File format: magic(4) + version(1) + salt(16) + iv(12) + ciphertext
 */

export interface BackupManifest {
  version: 2;
  created_at: string;
  shop_id: string;
  shop_name: string;
  record_counts: {
    orders: number;
    syncQueue: number;
    products: number;
    categories: number;
  };
  app_version: string;
}

export interface BackupData {
  manifest: BackupManifest;
  orders: unknown[];
  syncQueue: unknown[];
  products: unknown[];
  categories: unknown[];
  deviceConfig: unknown;
  printQueue: unknown[];
}

const MAGIC = new Uint8Array([0x4e, 0x53, 0x42, 0x4b]); // "NSBK"
const FORMAT_VERSION = 2;
const PBKDF2_ITERATIONS = 100_000;

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptBackup(data: BackupData, password: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);

  const result = new Uint8Array(4 + 1 + 16 + 12 + ciphertext.byteLength);
  let offset = 0;
  result.set(MAGIC, offset); offset += 4;
  result.set(new Uint8Array([FORMAT_VERSION]), offset); offset += 1;
  result.set(salt, offset); offset += 16;
  result.set(iv, offset); offset += 12;
  result.set(new Uint8Array(ciphertext), offset);
  return result;
}

export async function decryptBackup(data: Uint8Array, password: string): Promise<BackupData> {
  const magic = data.slice(0, 4);
  if (!magic.every((b, i) => b === MAGIC[i])) {
    throw new Error("Not a valid NutShop backup file (invalid magic bytes)");
  }
  const version = data[4];
  if (version !== FORMAT_VERSION) {
    throw new Error(`Unsupported backup version: ${version}. This app supports version ${FORMAT_VERSION}.`);
  }
  const salt = data.slice(5, 21);
  const iv = data.slice(21, 33);
  const ciphertext = data.slice(33);
  const key = await deriveKey(password, salt);

  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  } catch {
    throw new Error("Decryption failed — wrong password or corrupted backup");
  }

  const parsed = JSON.parse(new TextDecoder().decode(plaintext)) as BackupData;

  // Integrity check: verify record counts match
  const { record_counts } = parsed.manifest;
  if (
    parsed.orders.length !== record_counts.orders ||
    parsed.syncQueue.length !== record_counts.syncQueue ||
    parsed.products.length !== record_counts.products ||
    parsed.categories.length !== record_counts.categories
  ) {
    throw new Error("Backup integrity check failed: record counts do not match manifest");
  }

  return parsed;
}

export async function createBackup(
  password: string
): Promise<{ blob: Blob; manifest: BackupManifest }> {
  if (typeof window === "undefined") throw new Error("createBackup requires a browser environment");
  const { getDB } = await import("@/lib/offline/db");
  const db = getDB();

  const [orders, syncQueue, products, categories, deviceConfig, printQueue] = await Promise.all([
    db.orders.toArray(),
    db.syncQueue.toArray(),
    db.products.toArray(),
    db.categories.toArray(),
    db.deviceConfig.get("config"),
    db.printQueue.toArray(),
  ]);

  const manifest: BackupManifest = {
    version: 2,
    created_at: new Date().toISOString(),
    shop_id: deviceConfig?.shop_id ?? "unknown",
    shop_name: "NutShop",
    record_counts: {
      orders: orders.length,
      syncQueue: syncQueue.length,
      products: products.length,
      categories: categories.length,
    },
    app_version: "3.0.0",
  };

  const backupData: BackupData = {
    manifest,
    orders,
    syncQueue,
    products,
    categories,
    deviceConfig: deviceConfig ?? null,
    printQueue,
  };

  const encrypted = await encryptBackup(backupData, password);
  const blob = new Blob([encrypted.buffer.slice(encrypted.byteOffset, encrypted.byteOffset + encrypted.byteLength) as ArrayBuffer], { type: "application/octet-stream" });
  setLastBackupTime();
  return { blob, manifest };
}

export async function previewBackup(
  file: File,
  password: string
): Promise<{ manifest: BackupManifest; preview: string; data: BackupData }> {
  const buffer = await file.arrayBuffer();
  const data = await decryptBackup(new Uint8Array(buffer), password);

  const pendingSyncCount = (data.syncQueue as Array<{ status: string }>).filter(
    (i) => i.status !== "synced"
  ).length;

  const preview = [
    `Shop:         ${data.manifest.shop_name}`,
    `Created:      ${new Date(data.manifest.created_at).toLocaleString("en-IN")}`,
    `App version:  ${data.manifest.app_version}`,
    ``,
    `Orders:       ${data.manifest.record_counts.orders}`,
    `Pending sync: ${pendingSyncCount}`,
    `Products:     ${data.manifest.record_counts.products}`,
    `Categories:   ${data.manifest.record_counts.categories}`,
  ].join("\n");

  return { manifest: data.manifest, preview, data };
}

export async function importBackup(
  file: File,
  password: string,
  options: { mergeMode: "skip_existing" | "overwrite" } = { mergeMode: "skip_existing" }
): Promise<{ imported: number; skipped: number; errors: string[] }> {
  const buffer = await file.arrayBuffer();
  const data = await decryptBackup(new Uint8Array(buffer), password);
  const { getDB } = await import("@/lib/offline/db");
  const db = getDB();

  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];

  // Orders — idempotent by local_id; never overwrite a synced order
  for (const order of data.orders as Array<{ local_id: string; sync_status?: string }>) {
    try {
      const existing = await db.orders.get(order.local_id);
      if (!existing || (options.mergeMode === "overwrite" && existing.sync_status !== "synced")) {
        await db.orders.put(order as any);
        imported++;
      } else {
        skipped++;
      }
    } catch (e) {
      errors.push(`Order ${order.local_id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // Sync queue — preserve all non-synced financial operations (idempotent by idempotency_key)
  for (const item of data.syncQueue as Array<{ status: string; idempotency_key: string; id?: number }>) {
    if (item.status === "synced") continue; // Don't re-import already-synced ops
    try {
      const existing = await db.syncQueue
        .where("idempotency_key")
        .equals(item.idempotency_key)
        .first();
      if (!existing) {
        const { id: _id, ...rest } = item; // Drop auto-increment id
        await db.syncQueue.add(rest as any);
        imported++;
      } else {
        skipped++;
      }
    } catch (e) {
      errors.push(`SyncQueue ${item.idempotency_key}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // Products + categories — always upsert (catalog reference data)
  for (const product of data.products as any[]) {
    try { await db.products.put(product); imported++; } catch {}
  }
  for (const category of data.categories as any[]) {
    try { await db.categories.put(category); imported++; } catch {}
  }

  localStorage.setItem("last_backup_restore", new Date().toISOString());
  return { imported, skipped, errors };
}

export function getLastBackupTime(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("last_backup_at");
}

export function setLastBackupTime(): void {
  if (typeof window === "undefined") return;
  localStorage.setItem("last_backup_at", new Date().toISOString());
}

export function getLastRestoreTime(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("last_backup_restore");
}
