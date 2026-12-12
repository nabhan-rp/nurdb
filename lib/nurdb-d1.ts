/**
 * Cloudflare D1 (`NURDB_META_DB`), KV (`NURDB_TOKEN_KV`), R2 (`NURDB_SNAPSHOTS_R2`),
 * and Durable Object (`NUR_VAULT`) runtime binding resolvers and Zero-CLI Auto-DDL
 * schema bootstrap for NurDB Control Plane.
 *
 * Security & Reliability:
 * - All SQL statements use strict parameterized bindings (`?`).
 * - Idempotent single-statement `CREATE TABLE IF NOT EXISTS` Auto-DDL runs once per D1 binding
 *   instance so fresh D1 databases work immediately without manual CLI migrations.
 * - Synchronizes `hold:<uuid>`, `tombstone:<uuid>`, and `revoked:<jti>` to `NURDB_TOKEN_KV`,
 *   reconciles live mutations bidirectionally with `NurVaultDO` (`NUR_VAULT`), and archives
 *   & cleans `.nur` snapshots in `NURDB_SNAPSHOTS_R2`.
 */

import { resolveCloudflareEnv } from '@/lib/vz-accounts';
import type { VaultRecord } from '@/shared/nurdb-core';

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ success?: boolean; meta?: Record<string, unknown> }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch?<T = unknown>(statements: D1PreparedStatementLike[]): Promise<T[]>;
}

export interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface R2BucketLike {
  put(
    key: string,
    value: string | ArrayBuffer | Uint8Array,
    options?: Record<string, unknown>
  ): Promise<unknown>;
  delete(key: string): Promise<void>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
}

export interface NurdbCloudflareBindings {
  db: D1DatabaseLike | null;
  kv: KVNamespaceLike | null;
  r2: R2BucketLike | null;
  vaultDo: DurableObjectNamespaceLike | null;
  cfEnv?: Record<string, unknown>;
}

let testBindingsOverride: NurdbCloudflareBindings | null = null;
let warnedMissingProdD1 = false;

/**
 * Allows unit tests to inject mock D1/KV/R2/DO bindings cleanly to verify real SQL
 * persistence and cross-isolate durability without touching production resources.
 */
export function setTestCloudflareBindings(bindings: NurdbCloudflareBindings | null): void {
  testBindingsOverride = bindings;
}

export async function resolveNurdbCloudflareBindings(): Promise<NurdbCloudflareBindings> {
  if (testBindingsOverride) {
    return testBindingsOverride;
  }
  const cfEnv = await resolveCloudflareEnv();
  const dbCandidate = cfEnv?.NURDB_META_DB as D1DatabaseLike | undefined;
  const kvCandidate = cfEnv?.NURDB_TOKEN_KV as KVNamespaceLike | undefined;
  const r2Candidate = cfEnv?.NURDB_SNAPSHOTS_R2 as R2BucketLike | undefined;
  const doCandidate = cfEnv?.NUR_VAULT as DurableObjectNamespaceLike | undefined;

  const db = dbCandidate && typeof dbCandidate.prepare === 'function' ? dbCandidate : null;
  if (!db && process.env.NODE_ENV === 'production' && !warnedMissingProdD1) {
    warnedMissingProdD1 = true;
    console.error(
      '[vznurdb-d1] WARNING: NURDB_META_DB binding is unavailable in production runtime; falling back to volatile memory.'
    );
  }

  return {
    db,
    kv: kvCandidate && typeof kvCandidate.put === 'function' ? kvCandidate : null,
    r2: r2Candidate && typeof r2Candidate.put === 'function' ? r2Candidate : null,
    vaultDo:
      doCandidate &&
      typeof doCandidate.idFromName === 'function' &&
      typeof doCandidate.get === 'function'
        ? doCandidate
        : null,
    cfEnv,
  };
}

const AUTO_DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS nurdb_accounts (
    owner_sub TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'not_activated',
    nurdb_uuid TEXT UNIQUE,
    activated_at TEXT,
    suspended_at TEXT,
    deleted_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS nurdb_uuid_tombstones (
    nurdb_uuid TEXT PRIMARY KEY,
    former_owner_sub TEXT NOT NULL,
    deleted_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS nurdb_projects (
    owner_sub TEXT NOT NULL,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    nurdb_uuid TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (owner_sub, project_id)
  )`,
  `CREATE TABLE IF NOT EXISTS nurdb_vaults (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    project_id TEXT NOT NULL,
    apps_id TEXT NOT NULL,
    nurdb_uuid TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    expires_at TEXT,
    updated_at TEXT NOT NULL,
    payload_json TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS nurdb_revoked_tokens (
    token_id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL,
    revoked_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_nurdb_projects_owner ON nurdb_projects(owner_sub)`,
  `CREATE INDEX IF NOT EXISTS idx_nurdb_vaults_owner_proj ON nurdb_vaults(owner_sub, project_id)`,
];

const initializedDbs = new WeakMap<object, Promise<void>>();

/**
 * Ensures all NurDB Control Plane metadata tables exist in D1 `NURDB_META_DB`.
 * Executes single-statement DDL once per D1 binding instance (Zero-CLI Auto-DDL).
 */
export async function ensureNurdbD1Schema(db: D1DatabaseLike): Promise<void> {
  const key = db as unknown as object;
  let pending = initializedDbs.get(key);
  if (!pending) {
    pending = (async () => {
      for (const sql of AUTO_DDL_STATEMENTS) {
        await db.prepare(sql).run();
      }
    })().catch((err) => {
      initializedDbs.delete(key);
      throw err;
    });
    initializedDbs.set(key, pending);
  }
  await pending;
}

/**
 * Reads live state from `NurVaultDO` so external mutations executed on `*.nurdb.tech`
 * are reconciled into Control Plane Studio instead of being overwritten by stale D1 state.
 */
export async function readVaultFromDurableObject(
  vaultDo: DurableObjectNamespaceLike | null,
  vaultId: string
): Promise<{ status: 'ok'; vault: VaultRecord } | { status: 'not_found' } | { status: 'unavailable' }> {
  if (!vaultDo) return { status: 'unavailable' };
  try {
    const id = vaultDo.idFromName(vaultId);
    const stub = vaultDo.get(id);
    const res = await stub.fetch('https://nurdb-do.internal/internal/state', {
      method: 'GET',
      headers: {
        'X-NurDB-Vault-Id': vaultId,
        'X-NurDB-Token-Role': 'secret',
        'X-NurDB-Internal': '1',
      },
    });
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'unavailable' };
    const data = (await res.json()) as { ok?: boolean; vault?: VaultRecord };
    if (data?.ok && data.vault && data.vault.id === vaultId) {
      return { status: 'ok', vault: data.vault };
    }
    return { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * Best-effort sync of a vault's authoritative state to its isolated `NurVaultDO`
 * Durable Object in `vznurdb-engine` so `*.nurdb.tech` responds immediately.
 */
export async function syncVaultToDurableObject(
  vaultDo: DurableObjectNamespaceLike | null,
  vault: VaultRecord
): Promise<void> {
  if (!vaultDo) return;
  try {
    const id = vaultDo.idFromName(vault.id);
    const stub = vaultDo.get(id);
    await stub.fetch('https://nurdb-do.internal/internal/init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NurDB-Vault-Id': vault.id,
        'X-NurDB-Token-Role': 'secret',
        'X-NurDB-Internal': '1',
      },
      body: JSON.stringify(vault),
    });
  } catch (err) {
    console.error(`[vznurdb-do] sync failed for ${vault.id}:`, String(err));
  }
}

/**
 * Best-effort purge of a deleted vault's isolated `NurVaultDO` Durable Object storage.
 */
export async function purgeVaultFromDurableObject(
  vaultDo: DurableObjectNamespaceLike | null,
  vaultId: string
): Promise<void> {
  if (!vaultDo) return;
  try {
    const id = vaultDo.idFromName(vaultId);
    const stub = vaultDo.get(id);
    await stub.fetch('https://nurdb-do.internal/internal/purge', {
      method: 'DELETE',
      headers: {
        'X-NurDB-Vault-Id': vaultId,
        'X-NurDB-Token-Role': 'secret',
        'X-NurDB-Internal': '1',
      },
    });
  } catch (err) {
    console.error(`[vznurdb-do] purge failed for ${vaultId}:`, String(err));
  }
}

function buildSafeR2KeySegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128);
}

export async function saveVaultSnapshotToR2(
  r2: R2BucketLike | null,
  ownerSub: string,
  vaultId: string,
  serializedBundle: string
): Promise<void> {
  if (!r2) return;
  try {
    const key = `snapshots/${buildSafeR2KeySegment(ownerSub)}/${buildSafeR2KeySegment(vaultId)}.nur`;
    await r2.put(key, serializedBundle, {
      httpMetadata: { contentType: 'application/vnd.nurdb.container+json; charset=utf-8' },
    });
  } catch (err) {
    console.error(`[vznurdb-r2] snapshot save failed for ${vaultId}:`, String(err));
  }
}

export async function deleteVaultSnapshotsFromR2(
  r2: R2BucketLike | null,
  ownerSub: string,
  vaultId: string
): Promise<void> {
  if (!r2) return;
  try {
    const ownerKey = `snapshots/${buildSafeR2KeySegment(ownerSub)}/${buildSafeR2KeySegment(vaultId)}.nur`;
    const ephemeralKey = `ephemeral/${buildSafeR2KeySegment(vaultId)}.nur`;
    await Promise.allSettled([r2.delete(ownerKey), r2.delete(ephemeralKey)]);
  } catch {
    // Non-fatal cleanup
  }
}
