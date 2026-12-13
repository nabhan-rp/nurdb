/**
 * Cloudflare D1 (`NURDB_META_DB`), KV (`NURDB_TOKEN_KV`), R2 (`NURDB_SNAPSHOTS_R2`),
 * and Durable Object (`NUR_VAULT`) runtime binding resolvers and Zero-CLI Auto-DDL
 * schema bootstrap for NurDB Control Plane.
 *
 * Thin D1 Catalog + Isolated Per-Vault Native SQLite DO Architecture:
 * - D1 Master (`vznurdb-db`) stores ONLY auth/account lookup (`owner_sub`, `nurdb_uuid`,
 *   tombstones), Project IAM & RBAC memberships (`nurdb_project_members`), revoked tokens,
 *   and thin metadata catalog rows (`nurdb_projects`, `nurdb_vaults` with zero user row payloads).
 * - Each App/Vault's actual tables, rows, Synapse relations, and Flows live 100% isolated inside
 *   its own `NurVaultDO` instance backed by native DO SQLite (`ctx.storage.sql`, up to 10 GB/vault).
 * - Existing production D1 tables auto-migrate safely on first request via idempotent column checks.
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
 * persistence, native DO SQLite isolation, and RBAC without touching production resources.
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
  `CREATE TABLE IF NOT EXISTS nurdb_project_members (
    id TEXT PRIMARY KEY,
    project_owner_sub TEXT NOT NULL,
    project_id TEXT NOT NULL,
    member_email TEXT NOT NULL,
    member_sub TEXT,
    display_name TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'users',
    permissions_json TEXT NOT NULL DEFAULT '[]',
    invited_by_sub TEXT NOT NULL,
    invited_by_email TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (project_owner_sub, project_id, member_email)
  )`,
  `CREATE TABLE IF NOT EXISTS nurdb_vaults (
    id TEXT PRIMARY KEY,
    owner_sub TEXT NOT NULL,
    project_id TEXT NOT NULL,
    apps_id TEXT NOT NULL,
    nurdb_uuid TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL DEFAULT 'permanent',
    status TEXT NOT NULL DEFAULT 'active',
    region_label TEXT NOT NULL DEFAULT 'Asia Tenggara',
    parent_vault_id TEXT,
    branch_name TEXT NOT NULL DEFAULT 'main',
    cow_fork_ms REAL,
    expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL,
    table_count INTEGER NOT NULL DEFAULT 0,
    row_count INTEGER NOT NULL DEFAULT 0,
    storage_bytes INTEGER NOT NULL DEFAULT 0,
    queries_run INTEGER NOT NULL DEFAULT 0,
    rows_read INTEGER NOT NULL DEFAULT 0,
    rows_written INTEGER NOT NULL DEFAULT 0,
    tokens_json TEXT NOT NULL DEFAULT '[]',
    dialect_enabled INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE TABLE IF NOT EXISTS nurdb_revoked_tokens (
    token_id TEXT PRIMARY KEY,
    vault_id TEXT NOT NULL,
    revoked_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_nurdb_projects_owner ON nurdb_projects(owner_sub)`,
  `CREATE INDEX IF NOT EXISTS idx_nurdb_vaults_owner_proj ON nurdb_vaults(owner_sub, project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_nurdb_members_project ON nurdb_project_members(project_owner_sub, project_id)`,
  `CREATE INDEX IF NOT EXISTS idx_nurdb_members_email ON nurdb_project_members(member_email)`,
  `CREATE INDEX IF NOT EXISTS idx_nurdb_members_sub ON nurdb_project_members(member_sub)`,
];

const VAULT_THIN_COLUMN_MIGRATIONS: ReadonlyArray<{ name: string; alterSql: string }> = [
  { name: 'name', alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN name TEXT NOT NULL DEFAULT ''` },
  {
    name: 'description',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN description TEXT NOT NULL DEFAULT ''`,
  },
  {
    name: 'mode',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN mode TEXT NOT NULL DEFAULT 'permanent'`,
  },
  {
    name: 'region_label',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN region_label TEXT NOT NULL DEFAULT 'Asia Tenggara'`,
  },
  { name: 'parent_vault_id', alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN parent_vault_id TEXT` },
  {
    name: 'branch_name',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN branch_name TEXT NOT NULL DEFAULT 'main'`,
  },
  { name: 'cow_fork_ms', alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN cow_fork_ms REAL` },
  {
    name: 'created_at',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN created_at TEXT NOT NULL DEFAULT ''`,
  },
  {
    name: 'table_count',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN table_count INTEGER NOT NULL DEFAULT 0`,
  },
  {
    name: 'row_count',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN row_count INTEGER NOT NULL DEFAULT 0`,
  },
  {
    name: 'storage_bytes',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN storage_bytes INTEGER NOT NULL DEFAULT 0`,
  },
  {
    name: 'queries_run',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN queries_run INTEGER NOT NULL DEFAULT 0`,
  },
  {
    name: 'rows_read',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN rows_read INTEGER NOT NULL DEFAULT 0`,
  },
  {
    name: 'rows_written',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN rows_written INTEGER NOT NULL DEFAULT 0`,
  },
  {
    name: 'tokens_json',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN tokens_json TEXT NOT NULL DEFAULT '[]'`,
  },
  {
    name: 'dialect_enabled',
    alterSql: `ALTER TABLE nurdb_vaults ADD COLUMN dialect_enabled INTEGER NOT NULL DEFAULT 0`,
  },
];

const initializedDbs = new WeakMap<object, Promise<void>>();

/**
 * Ensures all NurDB Control Plane metadata tables & thin catalog columns exist in D1 `NURDB_META_DB`.
 * Executes single-statement DDL and idempotent column upgrades once per D1 binding instance (Zero-CLI).
 */
export async function ensureNurdbD1Schema(db: D1DatabaseLike): Promise<void> {
  const key = db as unknown as object;
  let pending = initializedDbs.get(key);
  if (!pending) {
    pending = (async () => {
      for (const sql of AUTO_DDL_STATEMENTS) {
        await db.prepare(sql).run();
      }
      // Safely add thin catalog columns to pre-existing production D1 `nurdb_vaults` tables
      const pragma = await db
        .prepare(`PRAGMA table_info(nurdb_vaults)`)
        .all<{ name: string }>();
      const existingCols = new Set((pragma.results ?? []).map((r) => String(r.name)));
      for (const col of VAULT_THIN_COLUMN_MIGRATIONS) {
        if (!existingCols.has(col.name)) {
          await db.prepare(col.alterSql).run();
        }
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
 * Reads live state directly from an isolated `NurVaultDO` instance (`ctx.storage.sql`).
 */
export async function readVaultFromDurableObject(
  vaultDo: DurableObjectNamespaceLike | null,
  vaultId: string
): Promise<
  | { status: 'ok'; vault: VaultRecord; databaseSize?: number; storageEngine?: string }
  | { status: 'not_found' }
  | { status: 'unavailable' }
> {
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
    const data = (await res.json()) as {
      ok?: boolean;
      vault?: VaultRecord;
      databaseSize?: number;
      storageEngine?: string;
    };
    if (data?.ok && data.vault && data.vault.id === vaultId) {
      return {
        status: 'ok',
        vault: data.vault,
        databaseSize: typeof data.databaseSize === 'number' ? data.databaseSize : undefined,
        storageEngine: data.storageEngine,
      };
    }
    return { status: 'unavailable' };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * Persists a vault's authoritative state to its isolated `NurVaultDO` Durable Object
 * backed by native SQLite (`ctx.storage.sql`).
 */
export async function syncVaultToDurableObject(
  vaultDo: DurableObjectNamespaceLike | null,
  vault: VaultRecord
): Promise<{ ok: boolean; storageBytes?: number; databaseSize?: number }> {
  if (!vaultDo) return { ok: false };
  try {
    const id = vaultDo.idFromName(vault.id);
    const stub = vaultDo.get(id);
    const res = await stub.fetch('https://nurdb-do.internal/internal/init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NurDB-Vault-Id': vault.id,
        'X-NurDB-Token-Role': 'secret',
        'X-NurDB-Internal': '1',
      },
      body: JSON.stringify(vault),
    });
    if (!res.ok) return { ok: false };
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      storageBytes?: number;
      databaseSize?: number;
    };
    return {
      ok: Boolean(data.ok),
      storageBytes: typeof data.storageBytes === 'number' ? data.storageBytes : undefined,
      databaseSize: typeof data.databaseSize === 'number' ? data.databaseSize : undefined,
    };
  } catch (err) {
    console.error(`[vznurdb-do] sync failed for ${vault.id}:`, String(err));
    return { ok: false };
  }
}

/**
 * Purges a deleted vault's isolated `NurVaultDO` native SQLite storage & Alarm.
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
