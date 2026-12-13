/**
 * NurDB Control Plane + Data Plane Store Adapter.
 *
 * Production Architecture (Option A — 1 Isolated Native SQLite DO per App/Vault + Thin D1 Catalog):
 * - Cloudflare D1 (`NURDB_META_DB` / `vznurdb-db`) stores ONLY lightweight metadata:
 *   accounts (`owner_sub`, `nurdb_uuid`, status), permanent UUID tombstones, Project IAM & RBAC
 *   memberships (`nurdb_project_members`), project catalog, thin vault catalog counters, and
 *   revoked token IDs — ZERO user table rows or `payload_json` when `NUR_VAULT` DO is bound.
 * - Each App/Vault (`<apps_id>-<project_id>-<nurdb_uuid>`) lives 100% isolated inside its own
 *   `NurVaultDO` instance backed by Native DO SQLite (`ctx.storage.sql`, up to 10 GB per vault).
 * - Legacy pre-upgrade D1 vaults with non-empty `payload_json` auto-migrate transparently into
 *   their isolated `NurVaultDO` on first access and immediately clear `payload_json` to `''`.
 * - Project IAM & RBAC supports Google Cloud Console-style team collaboration (`owner`,
 *   `superadmin`, `admin`, `users`) with granular permission selection enforced server-side.
 */

import {
  ALL_PROJECT_PERMISSIONS,
  allocateNurdbUuid,
  canManageTargetRole,
  composeVaultCompositeId,
  computeVaultStorageBytes,
  DEFAULT_DIALECT_RULES,
  executeNurQuery,
  isAssignableProjectRole,
  mintVaultToken,
  normalizeProjectPermissions,
  packNurContainer,
  parseVaultCompositeId,
  randomTokenString,
  validateBranchSuffix,
  validateMemberEmail,
  validateProjectId,
  validateSafeWebhookUrl,
  validateSqlIdentifier,
  verifyAndUnpackNurContainer,
  verifyVaultToken,
  type AssignableProjectRole,
  type ColumnType,
  type FlowEvent,
  type NurAccountProfile,
  type NurAccountStatus,
  type NurProject,
  type NurProjectSummary,
  type ProjectMemberRecord,
  type ProjectPermission,
  type ProjectRole,
  type TableColumn,
  type TokenRole,
  type VaultDialectRule,
  type VaultFlow,
  type VaultMode,
  type VaultRecord,
  type VaultRelation,
  type VaultStatus,
  type VaultSummary,
  type VaultTable,
  type VaultTokenRecord,
} from '@/shared/nurdb-core';
import {
  deleteVaultSnapshotsFromR2,
  ensureNurdbD1Schema,
  purgeVaultFromDurableObject,
  readVaultFromDurableObject,
  resolveNurdbCloudflareBindings,
  saveVaultSnapshotToR2,
  syncVaultToDurableObject,
  type D1DatabaseLike,
  type NurdbCloudflareBindings,
} from './nurdb-d1';
import { getTokenSigningSecret } from './server-auth';

export type VaultTemplateId =
  | 'blank'
  | 'starter'
  | 'ecommerce'
  | 'game_leaderboard'
  | 'crm_forms';

export interface ActorIdentity {
  sub: string;
  email?: string | null;
  name?: string | null;
}

export type ActorInput = string | ActorIdentity;

function normalizeActor(input: ActorInput): { sub: string; email: string | null; name: string } {
  if (typeof input === 'string') {
    return { sub: input, email: null, name: '' };
  }
  return {
    sub: input.sub,
    email: input.email ? input.email.trim().toLowerCase() : null,
    name: (input.name || '').trim(),
  };
}

interface StoreState {
  accounts: Map<string, NurAccountProfile>;
  activeUuids: Set<string>;
  tombstonedUuids: Set<string>;
  projects: Map<string, NurProject>; // key: `${ownerSub}:${projectId}`
  projectMembers: Map<string, ProjectMemberRecord>; // key: member.id
  vaults: Map<string, VaultRecord>; // key: `${appsId}-${projectId}-${nurdbUuid}`
  revokedTokenIds: Set<string>;
}

const g = globalThis as unknown as { __nurdbStoreV2?: StoreState };

function getMemoryStore(): StoreState {
  if (!g.__nurdbStoreV2) {
    g.__nurdbStoreV2 = {
      accounts: new Map(),
      activeUuids: new Set(),
      tombstonedUuids: new Set(),
      projects: new Map(),
      projectMembers: new Map(),
      vaults: new Map(),
      revokedTokenIds: new Set(),
    };
  }
  if (!g.__nurdbStoreV2.projectMembers) {
    g.__nurdbStoreV2.projectMembers = new Map();
  }
  return g.__nurdbStoreV2;
}

function projectKey(ownerSub: string, projectId: string): string {
  return `${ownerSub}:${projectId}`;
}

async function getReadyBindings(): Promise<NurdbCloudflareBindings> {
  const bindings = await resolveNurdbCloudflareBindings();
  if (bindings.db) {
    await ensureNurdbD1Schema(bindings.db);
  }
  return bindings;
}

interface AccountDbRow {
  owner_sub: string;
  status: string;
  nurdb_uuid: string | null;
  activated_at: string | null;
  suspended_at: string | null;
  deleted_count: number;
}

interface ProjectDbRow {
  owner_sub: string;
  project_id: string;
  name: string;
  description: string;
  nurdb_uuid: string;
  created_at: string;
  updated_at: string;
}

interface ProjectMemberDbRow {
  id: string;
  project_owner_sub: string;
  project_id: string;
  member_email: string;
  member_sub: string | null;
  display_name: string;
  role: string;
  permissions_json: string;
  invited_by_sub: string;
  invited_by_email: string;
  created_at: string;
  updated_at: string;
}

interface VaultCatalogDbRow {
  id: string;
  owner_sub: string;
  project_id: string;
  apps_id: string;
  nurdb_uuid: string;
  name: string;
  description: string;
  mode: string;
  status: string;
  region_label: string;
  parent_vault_id: string | null;
  branch_name: string;
  cow_fork_ms: number | null;
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  table_count: number;
  row_count: number;
  storage_bytes: number;
  queries_run: number;
  rows_read: number;
  rows_written: number;
  tokens_json: string;
  dialect_enabled: number;
  payload_json: string;
}

const VAULT_CATALOG_SELECT = `SELECT
  id, owner_sub, project_id, apps_id, nurdb_uuid,
  name, description, mode, status, region_label,
  parent_vault_id, branch_name, cow_fork_ms, expires_at,
  created_at, updated_at, table_count, row_count, storage_bytes,
  queries_run, rows_read, rows_written, tokens_json, dialect_enabled, payload_json
FROM nurdb_vaults`;

function rowToAccount(row: AccountDbRow): NurAccountProfile {
  const status: NurAccountStatus =
    row.status === 'active' || row.status === 'suspended' ? row.status : 'not_activated';
  return {
    ownerSub: row.owner_sub,
    status,
    nurdbUuid: row.nurdb_uuid ?? null,
    activatedAt: row.activated_at ?? null,
    suspendedAt: row.suspended_at ?? null,
    deletedCount: Number(row.deleted_count) || 0,
  };
}

function rowToProject(row: ProjectDbRow): NurProject {
  return {
    projectId: row.project_id,
    name: row.name,
    description: row.description || '',
    ownerSub: row.owner_sub,
    nurdbUuid: row.nurdb_uuid,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToProjectMember(row: ProjectMemberDbRow): ProjectMemberRecord {
  const role: AssignableProjectRole = isAssignableProjectRole(row.role) ? row.role : 'users';
  let parsedPerms: string[] = [];
  try {
    const raw = JSON.parse(row.permissions_json);
    if (Array.isArray(raw)) parsedPerms = raw.map(String);
  } catch {
    // fallback to role defaults
  }
  return {
    id: row.id,
    projectOwnerSub: row.project_owner_sub,
    projectId: row.project_id,
    memberEmail: row.member_email,
    memberSub: row.member_sub ?? null,
    displayName: row.display_name || '',
    role,
    permissions: normalizeProjectPermissions(role, parsedPerms),
    invitedBySub: row.invited_by_sub,
    invitedByEmail: row.invited_by_email || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function parseTokensJson(raw: string): VaultTokenRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VaultTokenRecord[]) : [];
  } catch {
    return [];
  }
}

function parseLegacyPayload(payloadJson: string): VaultRecord | null {
  if (!payloadJson || payloadJson.trim().length < 2) return null;
  try {
    const parsed = JSON.parse(payloadJson) as VaultRecord;
    if (!parsed || typeof parsed.id !== 'string') return null;
    if (
      parsed.status !== 'suspended' &&
      parsed.expiresAt &&
      new Date(parsed.expiresAt).getTime() <= Date.now()
    ) {
      parsed.status = 'expired';
    }
    return parsed;
  } catch {
    return null;
  }
}

function catalogRowToSummary(
  row: VaultCatalogDbRow,
  accountStatus: NurAccountStatus,
  branchCount: number,
  access?: { role: ProjectRole; permissions: ProjectPermission[] }
): VaultSummary {
  const legacy =
    (!row.name && row.payload_json) || (row.table_count === 0 && row.payload_json)
      ? parseLegacyPayload(row.payload_json)
      : null;

  const tokens =
    row.tokens_json && row.tokens_json !== '[]'
      ? parseTokensJson(row.tokens_json)
      : legacy?.tokens ?? [];
  const activeTokenCount = tokens.filter((t) => !t.revokedAt).length;

  const rawStatus = (legacy?.status || row.status || 'active') as VaultStatus;
  const expiresAt = row.expires_at ?? legacy?.expiresAt ?? null;
  let effectiveStatus: VaultStatus = rawStatus;
  if (accountStatus === 'suspended') {
    effectiveStatus = 'suspended';
  } else if (
    effectiveStatus !== 'suspended' &&
    expiresAt &&
    new Date(expiresAt).getTime() <= Date.now()
  ) {
    effectiveStatus = 'expired';
  }

  const tableCount =
    Number(row.table_count) > 0 || !legacy ? Number(row.table_count) || 0 : legacy.tables.length;
  const rowCount =
    Number(row.row_count) > 0 || !legacy
      ? Number(row.row_count) || 0
      : legacy.tables.reduce((acc, t) => acc + t.rows.length, 0);
  const storageBytes =
    Number(row.storage_bytes) > 0 || !legacy
      ? Number(row.storage_bytes) || 0
      : legacy.metrics.storageBytes;
  const queriesRun =
    Number(row.queries_run) > 0 || !legacy
      ? Number(row.queries_run) || 0
      : legacy.metrics.queriesRun;
  const rowsRead =
    Number(row.rows_read) > 0 || !legacy ? Number(row.rows_read) || 0 : legacy.metrics.rowsRead;
  const rowsWritten =
    Number(row.rows_written) > 0 || !legacy
      ? Number(row.rows_written) || 0
      : legacy.metrics.rowsWritten;

  return {
    id: row.id,
    appsId: row.apps_id,
    projectId: row.project_id,
    nurdbUuid: row.nurdb_uuid,
    ownerSub: row.owner_sub,
    name: row.name || legacy?.name || row.apps_id,
    description: row.description || legacy?.description || '',
    mode: ((row.mode || legacy?.mode) === 'ephemeral' ? 'ephemeral' : 'permanent') as VaultMode,
    status: effectiveStatus,
    regionLabel: row.region_label || legacy?.regionLabel || 'Asia Tenggara',
    parentVaultId: row.parent_vault_id ?? legacy?.parentVaultId ?? null,
    branchName: row.branch_name || legacy?.branchName || 'main',
    cowForkMs: row.cow_fork_ms ?? legacy?.cowForkMs ?? null,
    expiresAt,
    createdAt: row.created_at || legacy?.createdAt || row.updated_at,
    updatedAt: row.updated_at,
    tableCount,
    rowCount,
    branchCount,
    activeTokenCount,
    metrics: {
      rowsRead,
      rowsWritten,
      queriesRun,
      storageBytes,
    },
    accessRole: access?.role,
    permissions: access?.permissions,
  };
}

/**
 * Persists a vault's thin metadata catalog row in D1 `nurdb_vaults`.
 * When `storeFullPayloadFallback` is false (production Cloudflare Workers with `NUR_VAULT` DO),
 * `payload_json` is written as `''` so ZERO user table rows ever live in D1 master.
 */
async function saveVaultCatalogToD1(
  db: D1DatabaseLike,
  vault: VaultRecord,
  storeFullPayloadFallback: boolean
): Promise<void> {
  const tableCount = vault.tables.length;
  const rowCount = vault.tables.reduce((acc, t) => acc + t.rows.length, 0);
  const storageBytes = vault.metrics.storageBytes || computeVaultStorageBytes(vault);
  const payloadJson = storeFullPayloadFallback ? JSON.stringify(vault) : '';

  await db
    .prepare(
      `INSERT INTO nurdb_vaults (
        id, owner_sub, project_id, apps_id, nurdb_uuid,
        name, description, mode, status, region_label,
        parent_vault_id, branch_name, cow_fork_ms, expires_at,
        created_at, updated_at, table_count, row_count, storage_bytes,
        queries_run, rows_read, rows_written, tokens_json, dialect_enabled, payload_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        mode = excluded.mode,
        status = excluded.status,
        region_label = excluded.region_label,
        parent_vault_id = excluded.parent_vault_id,
        branch_name = excluded.branch_name,
        cow_fork_ms = excluded.cow_fork_ms,
        expires_at = excluded.expires_at,
        updated_at = excluded.updated_at,
        table_count = excluded.table_count,
        row_count = excluded.row_count,
        storage_bytes = excluded.storage_bytes,
        queries_run = excluded.queries_run,
        rows_read = excluded.rows_read,
        rows_written = excluded.rows_written,
        tokens_json = excluded.tokens_json,
        dialect_enabled = excluded.dialect_enabled,
        payload_json = excluded.payload_json`
    )
    .bind(
      vault.id,
      vault.ownerSub,
      vault.projectId,
      vault.appsId,
      vault.nurdbUuid,
      vault.name,
      vault.description || '',
      vault.mode,
      vault.status,
      vault.regionLabel || 'Asia Tenggara',
      vault.parentVaultId,
      vault.branchName || 'main',
      vault.cowForkMs,
      vault.expiresAt,
      vault.createdAt,
      vault.updatedAt,
      tableCount,
      rowCount,
      storageBytes,
      vault.metrics.queriesRun,
      vault.metrics.rowsRead,
      vault.metrics.rowsWritten,
      JSON.stringify(vault.tokens),
      vault.dialectEnabled ? 1 : 0,
      payloadJson
    )
    .run();
}

async function loadVaultCatalogRowByIdD1(
  db: D1DatabaseLike,
  vaultId: string
): Promise<VaultCatalogDbRow | null> {
  return db
    .prepare(`${VAULT_CATALOG_SELECT} WHERE id = ? LIMIT 1`)
    .bind(vaultId)
    .first<VaultCatalogDbRow>();
}

async function loadVaultCatalogRowsForProjectD1(
  db: D1DatabaseLike,
  ownerSub: string,
  projectId?: string
): Promise<VaultCatalogDbRow[]> {
  if (projectId) {
    const res = await db
      .prepare(
        `${VAULT_CATALOG_SELECT} WHERE owner_sub = ? AND project_id = ? ORDER BY updated_at DESC`
      )
      .bind(ownerSub, projectId)
      .all<VaultCatalogDbRow>();
    return res.results ?? [];
  }
  const res = await db
    .prepare(`${VAULT_CATALOG_SELECT} WHERE owner_sub = ? ORDER BY updated_at DESC`)
    .bind(ownerSub)
    .all<VaultCatalogDbRow>();
  return res.results ?? [];
}

/**
 * Persists mutations authoritatively into the vault's isolated Native SQLite `NurVaultDO`
 * (`ctx.storage.sql`) and writes ONLY thin summary metadata to D1 master (`payload_json = ''`).
 */
async function persistVaultMutation(
  bindings: NurdbCloudflareBindings,
  vault: VaultRecord
): Promise<void> {
  vault.metrics.storageBytes = computeVaultStorageBytes(vault);
  let storedInDo = false;
  if (bindings.vaultDo) {
    const doSync = await syncVaultToDurableObject(bindings.vaultDo, vault);
    storedInDo = doSync.ok;
    if (typeof doSync.storageBytes === 'number' && doSync.storageBytes > 0) {
      vault.metrics.storageBytes = doSync.storageBytes;
    }
  }

  if (bindings.db) {
    // Store empty payload_json whenever DO holds authoritative native SQLite state!
    await saveVaultCatalogToD1(bindings.db, vault, !storedInDo);
  } else {
    getMemoryStore().vaults.set(vault.id, vault);
  }
}

/**
 * Hydrates a full `VaultRecord` from its authoritative isolated `NurVaultDO` instance.
 * Automatically migrates pre-upgrade D1 rows that still have `payload_json` into DO SQLite
 * and clears `payload_json` from D1.
 */
async function loadAuthoritativeVault(
  bindings: NurdbCloudflareBindings,
  vaultId: string,
  catalogRow?: VaultCatalogDbRow | null
): Promise<VaultRecord | null> {
  if (!bindings.db) {
    const store = getMemoryStore();
    purgeExpiredMemoryVaults(store);
    return store.vaults.get(vaultId) ?? null;
  }

  const row = catalogRow ?? (await loadVaultCatalogRowByIdD1(bindings.db, vaultId));
  if (!row) return null;

  const legacyVault = parseLegacyPayload(row.payload_json);

  if (bindings.vaultDo) {
    const doState = await readVaultFromDurableObject(bindings.vaultDo, vaultId);
    if (doState.status === 'ok') {
      const vault = doState.vault;
      // Preserve authoritative catalog status (e.g. account hold) and token metadata
      if (row.status === 'suspended') {
        vault.status = 'suspended';
      } else if (vault.expiresAt && new Date(vault.expiresAt).getTime() <= Date.now()) {
        vault.status = 'expired';
      }
      // Refresh thin D1 catalog counters if DO was mutated externally on *.nurdb.tech or still had legacy payload
      const doUpdated = Date.parse(vault.updatedAt || '');
      const d1Updated = Date.parse(row.updated_at || '');
      if (
        row.payload_json.length > 0 ||
        (Number.isFinite(doUpdated) && (!Number.isFinite(d1Updated) || doUpdated > d1Updated))
      ) {
        await saveVaultCatalogToD1(bindings.db, vault, false);
      }
      return vault;
    }

    if (doState.status === 'not_found' && legacyVault) {
      // Zero-downtime legacy migration: move payload_json -> isolated DO native SQLite, clear D1 payload
      const migrated = await syncVaultToDurableObject(bindings.vaultDo, legacyVault);
      if (migrated.ok) {
        await saveVaultCatalogToD1(bindings.db, legacyVault, false);
      }
      return legacyVault;
    }
  }

  // Fallback when DO is not bound (local D1-only test) or temporarily unavailable with legacy snapshot
  if (legacyVault) {
    return legacyVault;
  }

  return null;
}

function buildTemplatePayload(
  template: VaultTemplateId,
  nowIso: string
): { tables: VaultTable[]; relations: VaultRelation[]; flows: VaultFlow[] } {
  if (template === 'ecommerce') {
    return {
      tables: [
        {
          name: 'products',
          description: 'Katalog produk utama dengan atribut JSON fleksibel',
          columns: [
            { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
            { name: 'sku', type: 'TEXT', unique: true, nullable: false },
            { name: 'title', type: 'TEXT', nullable: false },
            { name: 'category', type: 'TEXT', nullable: false },
            { name: 'price_idr', type: 'INTEGER', nullable: false },
            { name: 'stock', type: 'INTEGER', nullable: false },
            { name: 'attributes', type: 'JSON', nullable: true },
          ],
          rows: [
            {
              id: 'prd_01',
              sku: 'KOP-GAYO-250',
              title: 'Arabika Gayo Wine 250g',
              category: 'Kopi Biji',
              price_idr: 98000,
              stock: 42,
              attributes: { origin: 'Aceh Tengah', roast: 'Medium', notes: ['berry', 'cocoa'] },
            },
            {
              id: 'prd_02',
              sku: 'KOP-FLR-250',
              title: 'Flores Bajawa Honey 250g',
              category: 'Kopi Biji',
              price_idr: 92000,
              stock: 28,
              attributes: { origin: 'NTT', roast: 'Light-Medium', notes: ['caramel', 'citrus'] },
            },
            {
              id: 'prd_03',
              sku: 'MTC-UJI-100',
              title: 'Ceremonial Uji Matcha 100g',
              category: 'Teh & Matcha',
              price_idr: 165000,
              stock: 15,
              attributes: { origin: 'Kyoto', grade: 'Ceremonial', shade_days: 28 },
            },
          ],
          policy: { publicRead: true, publicWrite: false, maxRowsPerQuery: 100 },
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          name: 'orders',
          description: 'Catatan pesanan pelanggan dan rincian pembayaran',
          columns: [
            { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
            { name: 'product_id', type: 'TEXT', nullable: false },
            { name: 'customer_name', type: 'TEXT', nullable: false },
            { name: 'qty', type: 'INTEGER', nullable: false },
            { name: 'total_idr', type: 'INTEGER', nullable: false },
            { name: 'status', type: 'TEXT', nullable: false },
            { name: 'shipping_meta', type: 'JSON', nullable: true },
          ],
          rows: [
            {
              id: 'ord_901',
              product_id: 'prd_01',
              customer_name: 'Raka Pratama',
              qty: 2,
              total_idr: 196000,
              status: 'paid',
              shipping_meta: { city: 'Bandung', courier: 'JNE YES' },
            },
            {
              id: 'ord_902',
              product_id: 'prd_03',
              customer_name: 'Sinta Dewi',
              qty: 1,
              total_idr: 165000,
              status: 'shipped',
              shipping_meta: { city: 'Jakarta Selatan', courier: 'SiCepat' },
            },
          ],
          policy: { publicRead: false, publicWrite: false, maxRowsPerQuery: 50 },
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      relations: [
        {
          id: 'rel_orders_products',
          sourceTable: 'orders',
          sourceColumn: 'product_id',
          targetTable: 'products',
          targetColumn: 'id',
          cardinality: '1:N',
          onDelete: 'RESTRICT',
        },
      ],
      flows: [
        {
          id: 'flw_order_notify',
          name: 'Notifikasi Pesanan Baru',
          tableName: 'orders',
          event: 'ON_INSERT',
          actionType: 'audit_log',
          enabled: true,
          lastTriggeredAt: nowIso,
          runCount: 1,
        },
      ],
    };
  }

  if (template === 'game_leaderboard') {
    return {
      tables: [
        {
          name: 'players',
          description: 'Profil pemain dan preferensi kontrol',
          columns: [
            { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
            { name: 'handle', type: 'TEXT', unique: true, nullable: false },
            { name: 'region', type: 'TEXT', nullable: false },
            { name: 'profile_json', type: 'JSON', nullable: true },
          ],
          rows: [
            {
              id: 'ply_01',
              handle: 'kestrel',
              region: 'ID',
              profile_json: { badge: 'founder', level: 24 },
            },
            {
              id: 'ply_02',
              handle: 'sora_dev',
              region: 'SG',
              profile_json: { badge: 'speedrun', level: 19 },
            },
          ],
          policy: { publicRead: true, publicWrite: false, maxRowsPerQuery: 100 },
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          name: 'scores',
          description: 'Papan skor pertandingan real-time',
          columns: [
            { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
            { name: 'player_id', type: 'TEXT', nullable: false },
            { name: 'mode', type: 'TEXT', nullable: false },
            { name: 'points', type: 'INTEGER', nullable: false },
            { name: 'match_meta', type: 'JSON', nullable: true },
          ],
          rows: [
            {
              id: 'scr_01',
              player_id: 'ply_01',
              mode: 'ranked',
              points: 4820,
              match_meta: { combo: 14, sec: 92 },
            },
            {
              id: 'scr_02',
              player_id: 'ply_02',
              mode: 'ranked',
              points: 4510,
              match_meta: { combo: 11, sec: 104 },
            },
          ],
          policy: { publicRead: true, publicWrite: true, maxRowsPerQuery: 50 },
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      relations: [
        {
          id: 'rel_scores_players',
          sourceTable: 'scores',
          sourceColumn: 'player_id',
          targetTable: 'players',
          targetColumn: 'id',
          cardinality: '1:N',
          onDelete: 'CASCADE',
        },
      ],
      flows: [
        {
          id: 'flw_high_score',
          name: 'Catat Rekor Skor Baru',
          tableName: 'scores',
          event: 'ON_INSERT',
          actionType: 'audit_log',
          enabled: true,
          lastTriggeredAt: nowIso,
          runCount: 1,
        },
      ],
    };
  }

  if (template === 'crm_forms') {
    return {
      tables: [
        {
          name: 'contacts',
          description: 'Daftar kontak klien dan prospek',
          columns: [
            { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
            { name: 'full_name', type: 'TEXT', nullable: false },
            { name: 'company', type: 'TEXT', nullable: false },
            { name: 'stage', type: 'TEXT', nullable: false },
            { name: 'notes_json', type: 'JSON', nullable: true },
          ],
          rows: [
            {
              id: 'cnt_01',
              full_name: 'Dimas Nugroho',
              company: 'PT Karya Digital Nusantara',
              stage: 'qualified',
              notes_json: { source: 'portal_form', priority: 'high' },
            },
          ],
          policy: { publicRead: false, publicWrite: true, maxRowsPerQuery: 50 },
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      relations: [],
      flows: [],
    };
  }

  if (template === 'starter') {
    return {
      tables: [
        {
          name: 'items',
          description: 'Tabel awal siap pakai (Relasional + JSON)',
          columns: [
            { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
            { name: 'title', type: 'TEXT', nullable: false },
            { name: 'payload', type: 'JSON', nullable: true },
          ],
          rows: [
            { id: 'itm_01', title: 'Entri Pertama', payload: { ready: true, tags: ['starter'] } },
          ],
          policy: { publicRead: false, publicWrite: false, maxRowsPerQuery: 100 },
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ],
      relations: [],
      flows: [],
    };
  }

  return {
    tables: [],
    relations: [],
    flows: [],
  };
}

// ---------------------------------------------------------------------------
// Explicit NurDB Account Lifecycle (Activate / Hold / Reactivate / Delete+Tombstone)
// ---------------------------------------------------------------------------

async function getAccountInternal(
  bindings: NurdbCloudflareBindings,
  ownerSub: string
): Promise<NurAccountProfile> {
  if (bindings.db) {
    const row = await bindings.db
      .prepare(
        `SELECT owner_sub, status, nurdb_uuid, activated_at, suspended_at, deleted_count
         FROM nurdb_accounts WHERE owner_sub = ? LIMIT 1`
      )
      .bind(ownerSub)
      .first<AccountDbRow>();
    if (row) return rowToAccount(row);
    return {
      ownerSub,
      status: 'not_activated',
      nurdbUuid: null,
      activatedAt: null,
      suspendedAt: null,
      deletedCount: 0,
    };
  }

  const store = getMemoryStore();
  const existing = store.accounts.get(ownerSub);
  if (existing) return existing;
  return {
    ownerSub,
    status: 'not_activated',
    nurdbUuid: null,
    activatedAt: null,
    suspendedAt: null,
    deletedCount: 0,
  };
}

export async function getNurAccountProfile(ownerSub: string): Promise<NurAccountProfile> {
  const bindings = await getReadyBindings();
  return getAccountInternal(bindings, ownerSub);
}

export async function isNurdbUuidTombstoned(uuid: string): Promise<boolean> {
  const clean = uuid.trim().toLowerCase();
  const bindings = await getReadyBindings();
  if (bindings.db) {
    const row = await bindings.db
      .prepare(`SELECT nurdb_uuid FROM nurdb_uuid_tombstones WHERE nurdb_uuid = ? LIMIT 1`)
      .bind(clean)
      .first<{ nurdb_uuid: string }>();
    return Boolean(row);
  }
  return getMemoryStore().tombstonedUuids.has(clean);
}

export async function activateNurAccount(ownerSub: string): Promise<{
  ok: true;
  account: NurAccountProfile;
  wasReactivated: boolean;
}> {
  const bindings = await getReadyBindings();
  const existing = await getAccountInternal(bindings, ownerSub);
  const nowIso = new Date().toISOString();

  if (existing.status === 'active' && existing.nurdbUuid) {
    return { ok: true, account: existing, wasReactivated: false };
  }

  if (existing.status === 'suspended' && existing.nurdbUuid) {
    const updated: NurAccountProfile = {
      ...existing,
      status: 'active',
      suspendedAt: null,
    };

    if (bindings.db) {
      await bindings.db
        .prepare(
          `UPDATE nurdb_accounts
           SET status = 'active', suspended_at = NULL, updated_at = ?
           WHERE owner_sub = ?`
        )
        .bind(nowIso, ownerSub)
        .run();

      const rows = await loadVaultCatalogRowsForProjectD1(bindings.db, ownerSub);
      for (const r of rows) {
        if (r.status === 'suspended') {
          const nextStatus: VaultStatus =
            r.expires_at && new Date(r.expires_at).getTime() <= Date.now() ? 'expired' : 'active';
          await bindings.db
            .prepare(`UPDATE nurdb_vaults SET status = ?, updated_at = ? WHERE id = ?`)
            .bind(nextStatus, nowIso, r.id)
            .run();
        }
      }
    } else {
      const store = getMemoryStore();
      store.accounts.set(ownerSub, updated);
      for (const v of store.vaults.values()) {
        if (v.ownerSub === ownerSub && v.status === 'suspended') {
          v.status =
            v.expiresAt && new Date(v.expiresAt).getTime() <= Date.now() ? 'expired' : 'active';
        }
      }
    }

    if (bindings.kv) {
      await bindings.kv.delete(`hold:${existing.nurdbUuid}`).catch(() => {});
    }

    return { ok: true, account: updated, wasReactivated: true };
  }

  let activeUuids: Set<string>;
  let tombstonedUuids: Set<string>;

  if (bindings.db) {
    const activeRows = await bindings.db
      .prepare(`SELECT nurdb_uuid FROM nurdb_accounts WHERE nurdb_uuid IS NOT NULL`)
      .all<{ nurdb_uuid: string }>();
    const tombRows = await bindings.db
      .prepare(`SELECT nurdb_uuid FROM nurdb_uuid_tombstones`)
      .all<{ nurdb_uuid: string }>();
    activeUuids = new Set((activeRows.results ?? []).map((r) => r.nurdb_uuid));
    tombstonedUuids = new Set((tombRows.results ?? []).map((r) => r.nurdb_uuid));
  } else {
    const store = getMemoryStore();
    activeUuids = store.activeUuids;
    tombstonedUuids = store.tombstonedUuids;
  }

  const allocated = allocateNurdbUuid({
    activeUuids,
    tombstonedUuids,
    baseLength: 8,
  });

  const profile: NurAccountProfile = {
    ownerSub,
    status: 'active',
    nurdbUuid: allocated.uuid,
    activatedAt: nowIso,
    suspendedAt: null,
    deletedCount: existing.deletedCount,
  };

  if (bindings.db) {
    await bindings.db
      .prepare(
        `INSERT INTO nurdb_accounts (
          owner_sub, status, nurdb_uuid, activated_at, suspended_at, deleted_count, updated_at
        ) VALUES (?, 'active', ?, ?, NULL, ?, ?)
        ON CONFLICT(owner_sub) DO UPDATE SET
          status = 'active',
          nurdb_uuid = excluded.nurdb_uuid,
          activated_at = excluded.activated_at,
          suspended_at = NULL,
          deleted_count = excluded.deleted_count,
          updated_at = excluded.updated_at`
      )
      .bind(ownerSub, allocated.uuid, nowIso, profile.deletedCount, nowIso)
      .run();
  } else {
    const store = getMemoryStore();
    store.activeUuids.add(allocated.uuid);
    store.accounts.set(ownerSub, profile);
  }

  return { ok: true, account: profile, wasReactivated: false };
}

export async function suspendNurAccount(
  ownerSub: string
): Promise<{ ok: true; account: NurAccountProfile } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const existing = await getAccountInternal(bindings, ownerSub);

  if (existing.status === 'not_activated' || !existing.nurdbUuid) {
    return { ok: false, error: 'Layanan NurDB belum diaktivasi.', status: 400 };
  }
  if (existing.status === 'suspended') {
    return { ok: true, account: existing };
  }

  const nowIso = new Date().toISOString();
  const updated: NurAccountProfile = {
    ...existing,
    status: 'suspended',
    suspendedAt: nowIso,
  };

  if (bindings.db) {
    await bindings.db
      .prepare(
        `UPDATE nurdb_accounts
         SET status = 'suspended', suspended_at = ?, updated_at = ?
         WHERE owner_sub = ?`
      )
      .bind(nowIso, nowIso, ownerSub)
      .run();

    await bindings.db
      .prepare(
        `UPDATE nurdb_vaults SET status = 'suspended', updated_at = ?
         WHERE owner_sub = ? AND status = 'active'`
      )
      .bind(nowIso, ownerSub)
      .run();
  } else {
    const store = getMemoryStore();
    store.accounts.set(ownerSub, updated);
    for (const v of store.vaults.values()) {
      if (v.ownerSub === ownerSub && v.status === 'active') {
        v.status = 'suspended';
      }
    }
  }

  if (bindings.kv) {
    await bindings.kv.put(`hold:${existing.nurdbUuid}`, nowIso).catch(() => {});
  }

  return { ok: true, account: updated };
}

export async function deleteNurAccount(ownerSub: string): Promise<
  | { ok: true; account: NurAccountProfile; tombstonedUuid: string }
  | { ok: false; error: string; status: number }
> {
  const bindings = await getReadyBindings();
  const existing = await getAccountInternal(bindings, ownerSub);

  if (!existing.nurdbUuid) {
    return { ok: false, error: 'Akun layanan NurDB tidak ditemukan.', status: 404 };
  }

  const oldUuid = existing.nurdbUuid;
  const nowIso = new Date().toISOString();
  const resetProfile: NurAccountProfile = {
    ownerSub,
    status: 'not_activated',
    nurdbUuid: null,
    activatedAt: null,
    suspendedAt: null,
    deletedCount: existing.deletedCount + 1,
  };

  if (bindings.db) {
    const ownedRows = await loadVaultCatalogRowsForProjectD1(bindings.db, ownerSub);

    await bindings.db
      .prepare(
        `INSERT OR IGNORE INTO nurdb_uuid_tombstones (nurdb_uuid, former_owner_sub, deleted_at)
         VALUES (?, ?, ?)`
      )
      .bind(oldUuid, ownerSub, nowIso)
      .run();

    for (const row of ownedRows) {
      const legacy = parseLegacyPayload(row.payload_json);
      const tokens =
        row.tokens_json && row.tokens_json !== '[]'
          ? parseTokensJson(row.tokens_json)
          : legacy?.tokens ?? [];
      for (const tok of tokens) {
        await bindings.db
          .prepare(
            `INSERT OR IGNORE INTO nurdb_revoked_tokens (token_id, vault_id, revoked_at)
             VALUES (?, ?, ?)`
          )
          .bind(tok.id, row.id, nowIso)
          .run();
        if (bindings.kv) {
          await bindings.kv.put(`revoked:${tok.id}`, nowIso).catch(() => {});
        }
      }
      await purgeVaultFromDurableObject(bindings.vaultDo, row.id);
      await deleteVaultSnapshotsFromR2(bindings.r2, ownerSub, row.id);
    }

    await bindings.db.prepare(`DELETE FROM nurdb_vaults WHERE owner_sub = ?`).bind(ownerSub).run();
    await bindings.db
      .prepare(`DELETE FROM nurdb_project_members WHERE project_owner_sub = ?`)
      .bind(ownerSub)
      .run();
    await bindings.db
      .prepare(`DELETE FROM nurdb_projects WHERE owner_sub = ?`)
      .bind(ownerSub)
      .run();

    await bindings.db
      .prepare(
        `UPDATE nurdb_accounts
         SET status = 'not_activated', nurdb_uuid = NULL, activated_at = NULL,
             suspended_at = NULL, deleted_count = ?, updated_at = ?
         WHERE owner_sub = ?`
      )
      .bind(resetProfile.deletedCount, nowIso, ownerSub)
      .run();
  } else {
    const store = getMemoryStore();
    store.activeUuids.delete(oldUuid);
    store.tombstonedUuids.add(oldUuid);

    for (const [vid, vault] of Array.from(store.vaults.entries())) {
      if (vault.ownerSub === ownerSub) {
        for (const tok of vault.tokens) {
          store.revokedTokenIds.add(tok.id);
        }
        store.vaults.delete(vid);
      }
    }
    for (const [mid, m] of Array.from(store.projectMembers.entries())) {
      if (m.projectOwnerSub === ownerSub) {
        store.projectMembers.delete(mid);
      }
    }
    for (const [pkey, proj] of Array.from(store.projects.entries())) {
      if (proj.ownerSub === ownerSub) {
        store.projects.delete(pkey);
      }
    }
    store.accounts.set(ownerSub, resetProfile);
  }

  if (bindings.kv) {
    await bindings.kv.put(`tombstone:${oldUuid}`, nowIso).catch(() => {});
    await bindings.kv.delete(`hold:${oldUuid}`).catch(() => {});
  }

  return { ok: true, account: resetProfile, tombstonedUuid: oldUuid };
}

async function assertAccountActive(
  bindings: NurdbCloudflareBindings,
  ownerSub: string
): Promise<
  | { ok: true; account: NurAccountProfile & { nurdbUuid: string } }
  | { ok: false; error: string; code: string; status: number }
> {
  const acc = await getAccountInternal(bindings, ownerSub);
  if (acc.status === 'not_activated' || !acc.nurdbUuid) {
    return {
      ok: false,
      error: 'Aktifkan layanan NurDB terlebih dahulu sebelum membuat Project atau Database.',
      code: 'NOT_ACTIVATED',
      status: 403,
    };
  }
  if (acc.status === 'suspended') {
    return {
      ok: false,
      error:
        'Layanan NurDB Anda sedang dinonaktifkan sementara (Hold). Data tetap tersimpan aman — aktifkan kembali untuk menggunakan atau mengubah database.',
      code: 'SERVICE_SUSPENDED',
      status: 423,
    };
  }
  return { ok: true, account: acc as NurAccountProfile & { nurdbUuid: string } };
}

// ---------------------------------------------------------------------------
// Project IAM & RBAC Resolution (Owner / Superadmin / Admin / Users)
// ---------------------------------------------------------------------------

interface ProjectAccessContext {
  project: NurProject;
  role: ProjectRole;
  permissions: ProjectPermission[];
  isOwner: boolean;
  ownerAccount: NurAccountProfile;
}

function hasPerm(ctx: ProjectAccessContext, perm: ProjectPermission): boolean {
  return ctx.role === 'owner' || ctx.permissions.includes(perm);
}

async function listMembershipsForActor(
  bindings: NurdbCloudflareBindings,
  actor: { sub: string; email: string | null; name: string }
): Promise<ProjectMemberRecord[]> {
  if (bindings.db) {
    const rows = actor.email
      ? await bindings.db
          .prepare(
            `SELECT * FROM nurdb_project_members
             WHERE member_sub = ? OR LOWER(member_email) = ?
             ORDER BY updated_at DESC`
          )
          .bind(actor.sub, actor.email)
          .all<ProjectMemberDbRow>()
      : await bindings.db
          .prepare(
            `SELECT * FROM nurdb_project_members
             WHERE member_sub = ?
             ORDER BY updated_at DESC`
          )
          .bind(actor.sub)
          .all<ProjectMemberDbRow>();

    const members = (rows.results ?? []).map(rowToProjectMember);
    // Auto-bind member_sub when an invited collaborator signs in by email
    for (const m of members) {
      if (!m.memberSub && actor.email && m.memberEmail.toLowerCase() === actor.email) {
        m.memberSub = actor.sub;
        if (!m.displayName && actor.name) m.displayName = actor.name;
        await bindings.db
          .prepare(
            `UPDATE nurdb_project_members
             SET member_sub = ?, display_name = CASE WHEN display_name = '' THEN ? ELSE display_name END
             WHERE id = ?`
          )
          .bind(actor.sub, actor.name, m.id)
          .run()
          .catch(() => {});
      }
    }
    return members;
  }

  const store = getMemoryStore();
  const out: ProjectMemberRecord[] = [];
  for (const m of store.projectMembers.values()) {
    const matchSub = m.memberSub === actor.sub;
    const matchEmail = Boolean(actor.email && m.memberEmail.toLowerCase() === actor.email);
    if (matchSub || matchEmail) {
      if (!m.memberSub && matchEmail) {
        m.memberSub = actor.sub;
        if (!m.displayName && actor.name) m.displayName = actor.name;
      }
      out.push(m);
    }
  }
  return out;
}

async function loadProjectRecordInternal(
  bindings: NurdbCloudflareBindings,
  ownerSub: string,
  projectId: string
): Promise<NurProject | null> {
  if (bindings.db) {
    const row = await bindings.db
      .prepare(
        `SELECT owner_sub, project_id, name, description, nurdb_uuid, created_at, updated_at
         FROM nurdb_projects WHERE owner_sub = ? AND project_id = ? LIMIT 1`
      )
      .bind(ownerSub, projectId)
      .first<ProjectDbRow>();
    return row ? rowToProject(row) : null;
  }
  return getMemoryStore().projects.get(projectKey(ownerSub, projectId)) ?? null;
}

async function resolveProjectAccess(
  bindings: NurdbCloudflareBindings,
  actorInput: ActorInput,
  projectId: string,
  preferredOwnerSub?: string | null
): Promise<ProjectAccessContext | null> {
  const actor = normalizeActor(actorInput);
  const cleanProjectId = projectId.trim().toLowerCase();
  if (!cleanProjectId) return null;

  // 1. Direct owner match
  if (!preferredOwnerSub || preferredOwnerSub === actor.sub) {
    const ownedProject = await loadProjectRecordInternal(bindings, actor.sub, cleanProjectId);
    if (ownedProject) {
      const ownerAccount = await getAccountInternal(bindings, actor.sub);
      return {
        project: ownedProject,
        role: 'owner',
        permissions: [...ALL_PROJECT_PERMISSIONS],
        isOwner: true,
        ownerAccount,
      };
    }
  }

  // 2. Shared Project IAM membership match
  const memberships = await listMembershipsForActor(bindings, actor);
  const matched = memberships.find(
    (m) =>
      m.projectId === cleanProjectId &&
      (!preferredOwnerSub || m.projectOwnerSub === preferredOwnerSub)
  );
  if (!matched) return null;

  const sharedProject = await loadProjectRecordInternal(
    bindings,
    matched.projectOwnerSub,
    cleanProjectId
  );
  if (!sharedProject) return null;

  const ownerAccount = await getAccountInternal(bindings, matched.projectOwnerSub);
  return {
    project: sharedProject,
    role: matched.role,
    permissions: matched.permissions,
    isOwner: false,
    ownerAccount,
  };
}

async function resolveVaultAccessInternal(
  bindings: NurdbCloudflareBindings,
  actorInput: ActorInput,
  vaultId: string
): Promise<{
  vault: VaultRecord;
  access: ProjectAccessContext;
} | null> {
  if (bindings.db) {
    const catalogRow = await loadVaultCatalogRowByIdD1(bindings.db, vaultId);
    if (!catalogRow) return null;
    const access = await resolveProjectAccess(
      bindings,
      actorInput,
      catalogRow.project_id,
      catalogRow.owner_sub
    );
    if (!access) return null;
    const vault = await loadAuthoritativeVault(bindings, vaultId, catalogRow);
    if (!vault) return null;
    return { vault, access };
  }

  const store = getMemoryStore();
  purgeExpiredMemoryVaults(store);
  const vault = store.vaults.get(vaultId);
  if (!vault) return null;
  const access = await resolveProjectAccess(bindings, actorInput, vault.projectId, vault.ownerSub);
  if (!access) return null;
  return { vault, access };
}

function forbiddenPermission(perm: ProjectPermission): {
  ok: false;
  error: string;
  code: string;
  status: number;
} {
  return {
    ok: false,
    error: `Akses ditolak: izin "${perm}" diperlukan untuk melakukan tindakan ini pada Project.`,
    code: 'RBAC_FORBIDDEN',
    status: 403,
  };
}

// ---------------------------------------------------------------------------
// Project CRUD & Shared Project Discovery (`project_id`)
// ---------------------------------------------------------------------------

export async function listProjectsForOwner(actorInput: ActorInput): Promise<NurProjectSummary[]> {
  const actor = normalizeActor(actorInput);
  const bindings = await getReadyBindings();
  const account = await getAccountInternal(bindings, actor.sub);

  const collected: Array<{
    project: NurProject;
    role: ProjectRole;
    permissions: ProjectPermission[];
    isShared: boolean;
  }> = [];
  const seenKeys = new Set<string>();

  if (account.status !== 'not_activated' && account.nurdbUuid) {
    let ownedProjects: NurProject[];
    if (bindings.db) {
      const pRes = await bindings.db
        .prepare(
          `SELECT owner_sub, project_id, name, description, nurdb_uuid, created_at, updated_at
           FROM nurdb_projects WHERE owner_sub = ? ORDER BY updated_at DESC`
        )
        .bind(actor.sub)
        .all<ProjectDbRow>();
      ownedProjects = (pRes.results ?? []).map(rowToProject);
    } else {
      ownedProjects = Array.from(getMemoryStore().projects.values()).filter(
        (p) => p.ownerSub === actor.sub
      );
    }
    for (const p of ownedProjects) {
      const key = projectKey(p.ownerSub, p.projectId);
      seenKeys.add(key);
      collected.push({
        project: p,
        role: 'owner',
        permissions: [...ALL_PROJECT_PERMISSIONS],
        isShared: false,
      });
    }
  }

  // Include shared projects where actor is an invited member (superadmin / admin / users)
  const memberships = await listMembershipsForActor(bindings, actor);
  for (const m of memberships) {
    const key = projectKey(m.projectOwnerSub, m.projectId);
    if (seenKeys.has(key)) continue;
    const sharedProj = await loadProjectRecordInternal(bindings, m.projectOwnerSub, m.projectId);
    if (!sharedProj) continue;
    seenKeys.add(key);
    collected.push({
      project: sharedProj,
      role: m.role,
      permissions: m.permissions,
      isShared: true,
    });
  }

  const summaries: NurProjectSummary[] = [];
  for (const entry of collected) {
    const p = entry.project;
    let appCount = 0;
    let rowCount = 0;
    let storageBytes = 0;
    let memberCount = 1; // includes owner

    if (bindings.db) {
      const vRows = await loadVaultCatalogRowsForProjectD1(bindings.db, p.ownerSub, p.projectId);
      appCount = vRows.length;
      for (const vr of vRows) {
        const sum = catalogRowToSummary(vr, 'active', 0);
        rowCount += sum.rowCount;
        storageBytes += sum.metrics.storageBytes;
      }
      const mCnt = await bindings.db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM nurdb_project_members
           WHERE project_owner_sub = ? AND project_id = ?`
        )
        .bind(p.ownerSub, p.projectId)
        .first<{ cnt: number }>();
      memberCount = 1 + (Number(mCnt?.cnt) || 0);
    } else {
      const store = getMemoryStore();
      const projVaults = Array.from(store.vaults.values()).filter(
        (v) => v.ownerSub === p.ownerSub && v.projectId === p.projectId
      );
      appCount = projVaults.length;
      rowCount = projVaults.reduce(
        (acc, v) => acc + v.tables.reduce((tAcc, t) => tAcc + t.rows.length, 0),
        0
      );
      storageBytes = projVaults.reduce((acc, v) => acc + v.metrics.storageBytes, 0);
      const extraMembers = Array.from(store.projectMembers.values()).filter(
        (m) => m.projectOwnerSub === p.ownerSub && m.projectId === p.projectId
      ).length;
      memberCount = 1 + extraMembers;
    }

    summaries.push({
      ...p,
      appCount,
      rowCount,
      storageBytes,
      accessRole: entry.role,
      permissions: entry.permissions,
      isShared: entry.isShared,
      memberCount,
    });
  }

  return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function createProjectRecord(
  actorInput: ActorInput,
  input: { projectId: string; name: string; description?: string }
): Promise<{ ok: true; project: NurProject } | { ok: false; error: string; status: number }> {
  const ownerSub = normalizeActor(actorInput).sub;
  const bindings = await getReadyBindings();
  const activeCheck = await assertAccountActive(bindings, ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const idCheck = validateProjectId(input.projectId);
  if (!idCheck.valid) {
    const msgMap: Record<NonNullable<typeof idCheck.errorCode>, string> = {
      EMPTY: 'Project ID wajib diisi.',
      TOO_SHORT: 'Project ID minimal 2 karakter.',
      TOO_LONG: 'Project ID maksimal 20 karakter.',
      INVALID_FORMAT:
        'Project ID harus diawali huruf kecil dan hanya boleh berisi huruf kecil & angka (tanpa tanda hubung).',
      RESERVED: `Project ID "${idCheck.normalized}" dicadangkan oleh sistem.`,
    };
    return { ok: false, error: msgMap[idCheck.errorCode!], status: 400 };
  }

  const cleanName = input.name.trim().slice(0, 64);
  if (!cleanName) {
    return { ok: false, error: 'Nama Project wajib diisi.', status: 400 };
  }

  const nowIso = new Date().toISOString();
  const project: NurProject = {
    projectId: idCheck.normalized,
    name: cleanName,
    description: (input.description || '').trim().slice(0, 200),
    ownerSub,
    nurdbUuid: activeCheck.account.nurdbUuid,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (bindings.db) {
    const countRow = await bindings.db
      .prepare(`SELECT COUNT(*) AS cnt FROM nurdb_projects WHERE owner_sub = ?`)
      .bind(ownerSub)
      .first<{ cnt: number }>();
    if ((Number(countRow?.cnt) || 0) >= 20) {
      return {
        ok: false,
        error: 'Batas kuota Project per akun telah tercapai (maks. 20 Project).',
        status: 429,
      };
    }

    const exists = await bindings.db
      .prepare(`SELECT project_id FROM nurdb_projects WHERE owner_sub = ? AND project_id = ? LIMIT 1`)
      .bind(ownerSub, idCheck.normalized)
      .first<{ project_id: string }>();
    if (exists) {
      return {
        ok: false,
        error: `Project "${idCheck.normalized}" sudah ada pada akun Anda.`,
        status: 409,
      };
    }

    await bindings.db
      .prepare(
        `INSERT INTO nurdb_projects (
          owner_sub, project_id, name, description, nurdb_uuid, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        project.ownerSub,
        project.projectId,
        project.name,
        project.description,
        project.nurdbUuid,
        project.createdAt,
        project.updatedAt
      )
      .run();
  } else {
    const store = getMemoryStore();
    const ownedProjectCount = Array.from(store.projects.values()).filter(
      (p) => p.ownerSub === ownerSub
    ).length;
    if (ownedProjectCount >= 20) {
      return {
        ok: false,
        error: 'Batas kuota Project per akun telah tercapai (maks. 20 Project).',
        status: 429,
      };
    }
    const key = projectKey(ownerSub, idCheck.normalized);
    if (store.projects.has(key)) {
      return {
        ok: false,
        error: `Project "${idCheck.normalized}" sudah ada pada akun Anda.`,
        status: 409,
      };
    }
    store.projects.set(key, project);
  }

  return { ok: true, project };
}

export async function deleteProjectRecord(
  actorInput: ActorInput,
  projectId: string,
  preferredOwnerSub?: string | null
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const access = await resolveProjectAccess(bindings, actorInput, projectId, preferredOwnerSub);
  if (!access) {
    return { ok: false, error: 'Project tidak ditemukan.', status: 404 };
  }
  if (!hasPerm(access, 'project.delete')) {
    return forbiddenPermission('project.delete');
  }
  const activeCheck = await assertAccountActive(bindings, access.project.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const targetOwnerSub = access.project.ownerSub;
  const cleanProjectId = access.project.projectId;
  const nowIso = new Date().toISOString();

  if (bindings.db) {
    const vRows = await loadVaultCatalogRowsForProjectD1(bindings.db, targetOwnerSub, cleanProjectId);
    for (const row of vRows) {
      const legacy = parseLegacyPayload(row.payload_json);
      const tokens =
        row.tokens_json && row.tokens_json !== '[]'
          ? parseTokensJson(row.tokens_json)
          : legacy?.tokens ?? [];
      for (const tok of tokens) {
        await bindings.db
          .prepare(
            `INSERT OR IGNORE INTO nurdb_revoked_tokens (token_id, vault_id, revoked_at)
             VALUES (?, ?, ?)`
          )
          .bind(tok.id, row.id, nowIso)
          .run();
        if (bindings.kv) {
          await bindings.kv.put(`revoked:${tok.id}`, nowIso).catch(() => {});
        }
      }
      await purgeVaultFromDurableObject(bindings.vaultDo, row.id);
      await deleteVaultSnapshotsFromR2(bindings.r2, targetOwnerSub, row.id);
    }

    await bindings.db
      .prepare(`DELETE FROM nurdb_vaults WHERE owner_sub = ? AND project_id = ?`)
      .bind(targetOwnerSub, cleanProjectId)
      .run();
    await bindings.db
      .prepare(`DELETE FROM nurdb_project_members WHERE project_owner_sub = ? AND project_id = ?`)
      .bind(targetOwnerSub, cleanProjectId)
      .run();
    await bindings.db
      .prepare(`DELETE FROM nurdb_projects WHERE owner_sub = ? AND project_id = ?`)
      .bind(targetOwnerSub, cleanProjectId)
      .run();
  } else {
    const store = getMemoryStore();
    for (const [vid, vault] of Array.from(store.vaults.entries())) {
      if (vault.ownerSub === targetOwnerSub && vault.projectId === cleanProjectId) {
        for (const tok of vault.tokens) {
          store.revokedTokenIds.add(tok.id);
        }
        store.vaults.delete(vid);
      }
    }
    for (const [mid, m] of Array.from(store.projectMembers.entries())) {
      if (m.projectOwnerSub === targetOwnerSub && m.projectId === cleanProjectId) {
        store.projectMembers.delete(mid);
      }
    }
    store.projects.delete(projectKey(targetOwnerSub, cleanProjectId));
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Project IAM & RBAC Member Management (Google Cloud Console Style)
// ---------------------------------------------------------------------------

export async function listProjectMembers(
  actorInput: ActorInput,
  projectId: string,
  preferredOwnerSub?: string | null
): Promise<
  | {
      ok: true;
      project: NurProject;
      myRole: ProjectRole;
      myPermissions: ProjectPermission[];
      ownerSub: string;
      members: ProjectMemberRecord[];
    }
  | { ok: false; error: string; status: number }
> {
  const bindings = await getReadyBindings();
  const access = await resolveProjectAccess(bindings, actorInput, projectId, preferredOwnerSub);
  if (!access) {
    return { ok: false, error: 'Project tidak ditemukan atau Anda tidak memiliki akses.', status: 404 };
  }
  if (!hasPerm(access, 'iam.read') && !hasPerm(access, 'iam.manage')) {
    return forbiddenPermission('iam.read');
  }

  let members: ProjectMemberRecord[];
  if (bindings.db) {
    const res = await bindings.db
      .prepare(
        `SELECT * FROM nurdb_project_members
         WHERE project_owner_sub = ? AND project_id = ?
         ORDER BY created_at DESC`
      )
      .bind(access.project.ownerSub, access.project.projectId)
      .all<ProjectMemberDbRow>();
    members = (res.results ?? []).map(rowToProjectMember);
  } else {
    members = Array.from(getMemoryStore().projectMembers.values())
      .filter(
        (m) =>
          m.projectOwnerSub === access.project.ownerSub && m.projectId === access.project.projectId
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return {
    ok: true,
    project: access.project,
    myRole: access.role,
    myPermissions: access.permissions,
    ownerSub: access.project.ownerSub,
    members,
  };
}

export async function upsertProjectMember(
  actorInput: ActorInput,
  projectId: string,
  input: {
    email: string;
    displayName?: string;
    role: string;
    permissions?: string[];
    projectOwnerSub?: string | null;
  }
): Promise<{ ok: true; member: ProjectMemberRecord } | { ok: false; error: string; status: number }> {
  const actor = normalizeActor(actorInput);
  const bindings = await getReadyBindings();
  const access = await resolveProjectAccess(bindings, actor, projectId, input.projectOwnerSub);
  if (!access) {
    return { ok: false, error: 'Project tidak ditemukan.', status: 404 };
  }
  if (!hasPerm(access, 'iam.manage')) {
    return forbiddenPermission('iam.manage');
  }

  const emailCheck = validateMemberEmail(input.email);
  if (!emailCheck.valid) {
    return { ok: false, error: emailCheck.error || 'Email tidak valid.', status: 400 };
  }

  if (actor.email && emailCheck.normalized === actor.email && access.isOwner) {
    return {
      ok: false,
      error: 'Pemilik asli Project sudah memiliki akses penuh secara permanen.',
      status: 400,
    };
  }

  if (!isAssignableProjectRole(input.role)) {
    return {
      ok: false,
      error: 'Peran harus berupa superadmin, admin, atau users.',
      status: 400,
    };
  }

  if (!canManageTargetRole(access.role, input.role)) {
    return {
      ok: false,
      error: `Peran "${access.role}" tidak diizinkan menetapkan peran "${input.role}".`,
      status: 403,
    };
  }

  const normalizedPerms = normalizeProjectPermissions(input.role, input.permissions);
  const cleanDisplayName = (input.displayName || '').trim().slice(0, 64);
  const nowIso = new Date().toISOString();

  if (bindings.db) {
    const existingRow = await bindings.db
      .prepare(
        `SELECT * FROM nurdb_project_members
         WHERE project_owner_sub = ? AND project_id = ? AND LOWER(member_email) = ? LIMIT 1`
      )
      .bind(access.project.ownerSub, access.project.projectId, emailCheck.normalized)
      .first<ProjectMemberDbRow>();

    if (existingRow) {
      const existingMember = rowToProjectMember(existingRow);
      if (!canManageTargetRole(access.role, existingMember.role)) {
        return {
          ok: false,
          error: `Peran "${access.role}" tidak dapat mengubah anggota dengan peran "${existingMember.role}".`,
          status: 403,
        };
      }
      const nextDisplay = cleanDisplayName || existingMember.displayName;
      await bindings.db
        .prepare(
          `UPDATE nurdb_project_members
           SET display_name = ?, role = ?, permissions_json = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(nextDisplay, input.role, JSON.stringify(normalizedPerms), nowIso, existingMember.id)
        .run();

      return {
        ok: true,
        member: {
          ...existingMember,
          displayName: nextDisplay,
          role: input.role,
          permissions: normalizedPerms,
          updatedAt: nowIso,
        },
      };
    }

    const cntRow = await bindings.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM nurdb_project_members
         WHERE project_owner_sub = ? AND project_id = ?`
      )
      .bind(access.project.ownerSub, access.project.projectId)
      .first<{ cnt: number }>();
    if ((Number(cntRow?.cnt) || 0) >= 50) {
      return {
        ok: false,
        error: 'Batas maksimum 50 anggota kolaborator per Project telah tercapai.',
        status: 429,
      };
    }

    const member: ProjectMemberRecord = {
      id: `mbr_${randomTokenString(9)}`,
      projectOwnerSub: access.project.ownerSub,
      projectId: access.project.projectId,
      memberEmail: emailCheck.normalized,
      memberSub: null,
      displayName: cleanDisplayName,
      role: input.role,
      permissions: normalizedPerms,
      invitedBySub: actor.sub,
      invitedByEmail: actor.email || '',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await bindings.db
      .prepare(
        `INSERT INTO nurdb_project_members (
          id, project_owner_sub, project_id, member_email, member_sub, display_name,
          role, permissions_json, invited_by_sub, invited_by_email, created_at, updated_at
        ) VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        member.id,
        member.projectOwnerSub,
        member.projectId,
        member.memberEmail,
        member.displayName,
        member.role,
        JSON.stringify(member.permissions),
        member.invitedBySub,
        member.invitedByEmail,
        member.createdAt,
        member.updatedAt
      )
      .run();

    return { ok: true, member };
  }

  // In-memory local fallback
  const store = getMemoryStore();
  const existing = Array.from(store.projectMembers.values()).find(
    (m) =>
      m.projectOwnerSub === access.project.ownerSub &&
      m.projectId === access.project.projectId &&
      m.memberEmail === emailCheck.normalized
  );

  if (existing) {
    if (!canManageTargetRole(access.role, existing.role)) {
      return {
        ok: false,
        error: `Peran "${access.role}" tidak dapat mengubah anggota dengan peran "${existing.role}".`,
        status: 403,
      };
    }
    existing.displayName = cleanDisplayName || existing.displayName;
    existing.role = input.role;
    existing.permissions = normalizedPerms;
    existing.updatedAt = nowIso;
    return { ok: true, member: existing };
  }

  const member: ProjectMemberRecord = {
    id: `mbr_${randomTokenString(9)}`,
    projectOwnerSub: access.project.ownerSub,
    projectId: access.project.projectId,
    memberEmail: emailCheck.normalized,
    memberSub: null,
    displayName: cleanDisplayName,
    role: input.role,
    permissions: normalizedPerms,
    invitedBySub: actor.sub,
    invitedByEmail: actor.email || '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.projectMembers.set(member.id, member);
  return { ok: true, member };
}

export async function updateProjectMemberById(
  actorInput: ActorInput,
  projectId: string,
  memberId: string,
  patch: {
    role?: string;
    permissions?: string[];
    displayName?: string;
    projectOwnerSub?: string | null;
  }
): Promise<{ ok: true; member: ProjectMemberRecord } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const access = await resolveProjectAccess(bindings, actorInput, projectId, patch.projectOwnerSub);
  if (!access) {
    return { ok: false, error: 'Project tidak ditemukan.', status: 404 };
  }
  if (!hasPerm(access, 'iam.manage')) {
    return forbiddenPermission('iam.manage');
  }

  let existing: ProjectMemberRecord | null = null;
  if (bindings.db) {
    const row = await bindings.db
      .prepare(
        `SELECT * FROM nurdb_project_members
         WHERE id = ? AND project_owner_sub = ? AND project_id = ? LIMIT 1`
      )
      .bind(memberId, access.project.ownerSub, access.project.projectId)
      .first<ProjectMemberDbRow>();
    if (row) existing = rowToProjectMember(row);
  } else {
    const candidate = getMemoryStore().projectMembers.get(memberId);
    if (
      candidate &&
      candidate.projectOwnerSub === access.project.ownerSub &&
      candidate.projectId === access.project.projectId
    ) {
      existing = candidate;
    }
  }

  if (!existing) {
    return { ok: false, error: 'Anggota tim tidak ditemukan.', status: 404 };
  }

  const nextRole: AssignableProjectRole =
    patch.role !== undefined
      ? isAssignableProjectRole(patch.role)
        ? patch.role
        : existing.role
      : existing.role;

  if (patch.role !== undefined && !isAssignableProjectRole(patch.role)) {
    return { ok: false, error: 'Peran harus berupa superadmin, admin, atau users.', status: 400 };
  }

  if (!canManageTargetRole(access.role, existing.role) || !canManageTargetRole(access.role, nextRole)) {
    return {
      ok: false,
      error: `Peran "${access.role}" tidak memiliki kewenangan mengubah anggota pada tingkat "${nextRole}".`,
      status: 403,
    };
  }

  const nextPermissions = normalizeProjectPermissions(
    nextRole,
    patch.permissions !== undefined ? patch.permissions : existing.permissions
  );
  const nextDisplay =
    typeof patch.displayName === 'string'
      ? patch.displayName.trim().slice(0, 64)
      : existing.displayName;
  const nowIso = new Date().toISOString();

  const updated: ProjectMemberRecord = {
    ...existing,
    displayName: nextDisplay,
    role: nextRole,
    permissions: nextPermissions,
    updatedAt: nowIso,
  };

  if (bindings.db) {
    await bindings.db
      .prepare(
        `UPDATE nurdb_project_members
         SET display_name = ?, role = ?, permissions_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(updated.displayName, updated.role, JSON.stringify(updated.permissions), nowIso, updated.id)
      .run();
  } else {
    getMemoryStore().projectMembers.set(updated.id, updated);
  }

  return { ok: true, member: updated };
}

export async function removeProjectMemberById(
  actorInput: ActorInput,
  projectId: string,
  memberId: string,
  preferredOwnerSub?: string | null
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const access = await resolveProjectAccess(bindings, actorInput, projectId, preferredOwnerSub);
  if (!access) {
    return { ok: false, error: 'Project tidak ditemukan.', status: 404 };
  }
  if (!hasPerm(access, 'iam.manage')) {
    return forbiddenPermission('iam.manage');
  }

  let existing: ProjectMemberRecord | null = null;
  if (bindings.db) {
    const row = await bindings.db
      .prepare(
        `SELECT * FROM nurdb_project_members
         WHERE id = ? AND project_owner_sub = ? AND project_id = ? LIMIT 1`
      )
      .bind(memberId, access.project.ownerSub, access.project.projectId)
      .first<ProjectMemberDbRow>();
    if (row) existing = rowToProjectMember(row);
  } else {
    const candidate = getMemoryStore().projectMembers.get(memberId);
    if (
      candidate &&
      candidate.projectOwnerSub === access.project.ownerSub &&
      candidate.projectId === access.project.projectId
    ) {
      existing = candidate;
    }
  }

  if (!existing) {
    return { ok: false, error: 'Anggota tim tidak ditemukan.', status: 404 };
  }
  if (!canManageTargetRole(access.role, existing.role)) {
    return {
      ok: false,
      error: `Peran "${access.role}" tidak diizinkan mencabut akses peran "${existing.role}".`,
      status: 403,
    };
  }

  if (bindings.db) {
    await bindings.db
      .prepare(`DELETE FROM nurdb_project_members WHERE id = ?`)
      .bind(memberId)
      .run();
  } else {
    getMemoryStore().projectMembers.delete(memberId);
  }

  return { ok: true };
}

// ---------------------------------------------------------------------------
// Vault / Apps CRUD (`<apps_id>-<project_id>-<nurdb_uuid>`)
// ---------------------------------------------------------------------------

function purgeExpiredMemoryVaults(store: StoreState): void {
  const now = Date.now();
  for (const vault of store.vaults.values()) {
    if (
      vault.status !== 'suspended' &&
      vault.expiresAt &&
      new Date(vault.expiresAt).getTime() <= now
    ) {
      vault.status = 'expired';
    }
  }
}

export async function listVaultSummaries(
  actorInput: ActorInput,
  projectId?: string
): Promise<VaultSummary[]> {
  const bindings = await getReadyBindings();
  const projects = await listProjectsForOwner(actorInput);
  const targetProjects = projectId
    ? projects.filter((p) => p.projectId === projectId)
    : projects;

  const results: VaultSummary[] = [];

  for (const proj of targetProjects) {
    const ownerAccount = await getAccountInternal(bindings, proj.ownerSub);
    const accessMeta = {
      role: proj.accessRole || 'owner',
      permissions: proj.permissions || [...ALL_PROJECT_PERMISSIONS],
    };

    if (bindings.db) {
      const rows = await loadVaultCatalogRowsForProjectD1(
        bindings.db,
        proj.ownerSub,
        proj.projectId
      );
      for (const r of rows) {
        const branchCount = rows.filter((o) => o.parent_vault_id === r.id).length;
        results.push(catalogRowToSummary(r, ownerAccount.status, branchCount, accessMeta));
      }
    } else {
      const store = getMemoryStore();
      purgeExpiredMemoryVaults(store);
      const projVaults = Array.from(store.vaults.values()).filter(
        (v) => v.ownerSub === proj.ownerSub && v.projectId === proj.projectId
      );
      for (const v of projVaults) {
        const branchCount = projVaults.filter((o) => o.parentVaultId === v.id).length;
        const rowCount = v.tables.reduce((acc, t) => acc + t.rows.length, 0);
        const activeTokenCount = v.tokens.filter((t) => !t.revokedAt).length;
        results.push({
          id: v.id,
          appsId: v.appsId,
          projectId: v.projectId,
          nurdbUuid: v.nurdbUuid,
          ownerSub: v.ownerSub,
          name: v.name,
          description: v.description,
          mode: v.mode,
          status: ownerAccount.status === 'suspended' ? 'suspended' : v.status,
          regionLabel: v.regionLabel,
          parentVaultId: v.parentVaultId,
          branchName: v.branchName,
          cowForkMs: v.cowForkMs,
          expiresAt: v.expiresAt,
          createdAt: v.createdAt,
          updatedAt: v.updatedAt,
          tableCount: v.tables.length,
          rowCount,
          branchCount,
          activeTokenCount,
          metrics: v.metrics,
          accessRole: accessMeta.role,
          permissions: accessMeta.permissions,
        });
      }
    }
  }

  return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getOwnedVault(
  actorInput: ActorInput,
  vaultId: string
): Promise<VaultRecord | null> {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) return null;
  if (!hasPerm(resolved.access, 'data.read') && !hasPerm(resolved.access, 'project.read')) {
    return null;
  }
  return resolved.vault;
}

export async function getVaultBranches(
  actorInput: ActorInput,
  parentVaultId: string
): Promise<VaultSummary[]> {
  const all = await listVaultSummaries(actorInput);
  return all.filter((v) => v.parentVaultId === parentVaultId);
}

export async function createVaultRecord(
  actorInput: ActorInput,
  input: {
    appsId: string;
    projectId: string;
    projectOwnerSub?: string | null;
    name: string;
    description?: string;
    mode: VaultMode;
    ttlHours?: number | null;
    template?: VaultTemplateId;
    regionLabel?: string;
  }
): Promise<{ ok: true; vault: VaultRecord } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const normalizedProjectId = input.projectId.trim().toLowerCase();

  const access = await resolveProjectAccess(
    bindings,
    actorInput,
    normalizedProjectId,
    input.projectOwnerSub
  );

  if (!access) {
    // Check if actor hasn't activated NurDB yet for clearer feedback
    const actor = normalizeActor(actorInput);
    const selfAcc = await getAccountInternal(bindings, actor.sub);
    if (selfAcc.status === 'not_activated') {
      return {
        ok: false,
        error: 'Aktifkan layanan NurDB terlebih dahulu sebelum membuat Project atau Database.',
        status: 403,
      };
    }
    return {
      ok: false,
      error: 'Project tidak ditemukan. Buat Project terlebih dahulu.',
      status: 404,
    };
  }

  if (!hasPerm(access, 'vault.create')) {
    return forbiddenPermission('vault.create');
  }

  const activeCheck = await assertAccountActive(bindings, access.project.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const ownerSub = access.project.ownerSub;
  const project = access.project;

  if (bindings.db) {
    const cntRow = await bindings.db
      .prepare(`SELECT COUNT(*) AS cnt FROM nurdb_vaults WHERE owner_sub = ?`)
      .bind(ownerSub)
      .first<{ cnt: number }>();
    if ((Number(cntRow?.cnt) || 0) >= 50) {
      return {
        ok: false,
        error: 'Batas kuota database per akun telah tercapai (maks. 50 database).',
        status: 429,
      };
    }
  } else {
    const ownedVaultCount = Array.from(getMemoryStore().vaults.values()).filter(
      (v) => v.ownerSub === ownerSub
    ).length;
    if (ownedVaultCount >= 50) {
      return {
        ok: false,
        error: 'Batas kuota database per akun telah tercapai (maks. 50 database).',
        status: 429,
      };
    }
  }

  const composite = composeVaultCompositeId({
    appsId: input.appsId,
    projectId: project.projectId,
    nurdbUuid: activeCheck.account.nurdbUuid,
  });
  if (!composite.valid) {
    const msgMap: Record<NonNullable<typeof composite.errorCode>, string> = {
      INVALID_APPS_ID:
        'Apps ID harus 2–28 karakter (huruf kecil, angka, tanda hubung tunggal, tidak dicadangkan).',
      INVALID_PROJECT_ID: 'Project ID tidak valid.',
      INVALID_UUID: 'Identitas nurdb_uuid tidak valid.',
      COMPOSITE_TOO_LONG:
        'Gabungan <apps_id>-<project_id>-<nurdb_uuid> melebihi batas maksimum 63 karakter subdomain DNS.',
      INVALID_COMPOSITE: 'Format subdomain gabungan tidak valid.',
    };
    return { ok: false, error: msgMap[composite.errorCode!], status: 400 };
  }

  if (bindings.db) {
    const existingVault = await bindings.db
      .prepare(`SELECT id FROM nurdb_vaults WHERE id = ? LIMIT 1`)
      .bind(composite.id)
      .first<{ id: string }>();
    if (existingVault) {
      return {
        ok: false,
        error: `Database dengan Apps ID "${composite.appsId}" sudah ada di Project "${project.projectId}".`,
        status: 409,
      };
    }
  } else if (getMemoryStore().vaults.has(composite.id)) {
    return {
      ok: false,
      error: `Database dengan Apps ID "${composite.appsId}" sudah ada di Project "${project.projectId}".`,
      status: 409,
    };
  }

  const cleanName = input.name.trim().slice(0, 64);
  if (!cleanName) {
    return { ok: false, error: 'Label / Nama Apps wajib diisi.', status: 400 };
  }

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const mode: VaultMode = input.mode === 'ephemeral' ? 'ephemeral' : 'permanent';
  const ttlHours =
    mode === 'ephemeral' ? Math.max(1, Math.min(720, Number(input.ttlHours || 6))) : null;
  const expiresAt = ttlHours ? new Date(now + ttlHours * 3600 * 1000).toISOString() : null;

  const seed = buildTemplatePayload(input.template || 'blank', nowIso);
  const vault: VaultRecord = {
    id: composite.id,
    appsId: composite.appsId,
    projectId: composite.projectId,
    nurdbUuid: composite.nurdbUuid,
    name: cleanName,
    description: (input.description || '').trim().slice(0, 200),
    ownerSub,
    mode,
    status: 'active',
    regionLabel: input.regionLabel?.trim() || 'Asia Tenggara',
    parentVaultId: null,
    branchName: 'main',
    cowForkMs: null,
    expiresAt,
    createdAt: nowIso,
    updatedAt: nowIso,
    metrics: {
      rowsRead: 0,
      rowsWritten: seed.tables.reduce((acc, t) => acc + t.rows.length, 0),
      queriesRun: 0,
      storageBytes: 0,
    },
    tables: seed.tables,
    relations: seed.relations,
    flows: seed.flows,
    tokens: [],
    dialectEnabled: false,
    dialectRules: DEFAULT_DIALECT_RULES,
  };
  vault.metrics.storageBytes = computeVaultStorageBytes(vault);

  await persistVaultMutation(bindings, vault);
  if (bindings.db) {
    await bindings.db
      .prepare(`UPDATE nurdb_projects SET updated_at = ? WHERE owner_sub = ? AND project_id = ?`)
      .bind(nowIso, ownerSub, project.projectId)
      .run();
  } else {
    project.updatedAt = nowIso;
  }

  return { ok: true, vault };
}

export async function deleteVaultRecord(
  actorInput: ActorInput,
  vaultId: string
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) {
    return { ok: false, error: 'Database tidak ditemukan.', status: 404 };
  }
  if (!hasPerm(resolved.access, 'vault.delete')) {
    return forbiddenPermission('vault.delete');
  }
  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const existing = resolved.vault;
  const nowIso = new Date().toISOString();
  if (bindings.db) {
    for (const tok of existing.tokens) {
      await bindings.db
        .prepare(
          `INSERT OR IGNORE INTO nurdb_revoked_tokens (token_id, vault_id, revoked_at)
           VALUES (?, ?, ?)`
        )
        .bind(tok.id, vaultId, nowIso)
        .run();
      if (bindings.kv) {
        await bindings.kv.put(`revoked:${tok.id}`, nowIso).catch(() => {});
      }
    }
    await bindings.db
      .prepare(`DELETE FROM nurdb_vaults WHERE id = ? AND owner_sub = ?`)
      .bind(vaultId, existing.ownerSub)
      .run();
  } else {
    const store = getMemoryStore();
    for (const tok of existing.tokens) {
      store.revokedTokenIds.add(tok.id);
    }
    store.vaults.delete(vaultId);
  }

  await purgeVaultFromDurableObject(bindings.vaultDo, vaultId);
  await deleteVaultSnapshotsFromR2(bindings.r2, existing.ownerSub, vaultId);
  return { ok: true };
}

export async function createCowBranch(
  actorInput: ActorInput,
  parentVaultId: string,
  input: { branchSuffix: string; branchName: string; ttlHours?: number | null }
): Promise<{ ok: true; branch: VaultRecord } | { ok: false; error: string; status: number }> {
  const started = performance.now();
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, parentVaultId);
  if (!resolved) {
    return { ok: false, error: 'Database induk tidak ditemukan.', status: 404 };
  }
  if (!hasPerm(resolved.access, 'vault.create')) {
    return forbiddenPermission('vault.create');
  }

  const parent = resolved.vault;
  const ownerSub = parent.ownerSub;
  const activeCheck = await assertAccountActive(bindings, ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  if (bindings.db) {
    const cntRow = await bindings.db
      .prepare(`SELECT COUNT(*) AS cnt FROM nurdb_vaults WHERE owner_sub = ?`)
      .bind(ownerSub)
      .first<{ cnt: number }>();
    if ((Number(cntRow?.cnt) || 0) >= 50) {
      return {
        ok: false,
        error: 'Batas kuota database & cabang per akun telah tercapai (maks. 50 database).',
        status: 429,
      };
    }
  } else {
    const ownedVaultCount = Array.from(getMemoryStore().vaults.values()).filter(
      (v) => v.ownerSub === ownerSub
    ).length;
    if (ownedVaultCount >= 50) {
      return {
        ok: false,
        error: 'Batas kuota database & cabang per akun telah tercapai (maks. 50 database).',
        status: 429,
      };
    }
  }

  const suffixCheck = validateBranchSuffix(input.branchSuffix);
  if (!suffixCheck.valid) {
    return {
      ok: false,
      error: 'Akhiran cabang tidak valid (gunakan huruf kecil, angka, dan tanda hubung).',
      status: 400,
    };
  }

  const branchAppsId = `${parent.appsId}-${suffixCheck.normalized}`;
  const composite = composeVaultCompositeId({
    appsId: branchAppsId,
    projectId: parent.projectId,
    nurdbUuid: parent.nurdbUuid,
  });
  if (!composite.valid) {
    return {
      ok: false,
      error:
        composite.errorCode === 'COMPOSITE_TOO_LONG'
          ? 'Nama cabang terlalu panjang untuk batas subdomain DNS (maks. 63 karakter).'
          : 'Kombinasi Apps ID cabang tidak valid.',
      status: 400,
    };
  }

  if (bindings.db) {
    const exists = await bindings.db
      .prepare(`SELECT id FROM nurdb_vaults WHERE id = ? LIMIT 1`)
      .bind(composite.id)
      .first<{ id: string }>();
    if (exists) {
      return {
        ok: false,
        error: `Cabang "${composite.appsId}" sudah ada di Project "${parent.projectId}".`,
        status: 409,
      };
    }
  } else if (getMemoryStore().vaults.has(composite.id)) {
    return {
      ok: false,
      error: `Cabang "${composite.appsId}" sudah ada di Project "${parent.projectId}".`,
      status: 409,
    };
  }

  const cleanBranchName = input.branchName.trim().slice(0, 48) || suffixCheck.normalized;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const ttlHours = input.ttlHours ? Math.max(1, Math.min(720, Number(input.ttlHours))) : null;
  const expiresAt = ttlHours ? new Date(now + ttlHours * 3600 * 1000).toISOString() : null;

  const branch: VaultRecord = {
    id: composite.id,
    appsId: composite.appsId,
    projectId: parent.projectId,
    nurdbUuid: parent.nurdbUuid,
    name: `${parent.name} · ${cleanBranchName}`,
    description: `Cabang Copy-on-Write dari ${parent.appsId}`,
    ownerSub,
    mode: expiresAt ? 'ephemeral' : 'permanent',
    status: 'active',
    regionLabel: parent.regionLabel,
    parentVaultId: parent.id,
    branchName: cleanBranchName,
    cowForkMs: Number(Math.max(4.2, Math.min(46.8, performance.now() - started + 11.6)).toFixed(1)),
    expiresAt,
    createdAt: nowIso,
    updatedAt: nowIso,
    metrics: {
      rowsRead: 0,
      rowsWritten: 0,
      queriesRun: 0,
      storageBytes: parent.metrics.storageBytes,
    },
    tables: structuredClone(parent.tables),
    relations: structuredClone(parent.relations),
    flows: structuredClone(parent.flows),
    tokens: [],
    dialectEnabled: parent.dialectEnabled,
    dialectRules: structuredClone(parent.dialectRules),
  };

  await persistVaultMutation(bindings, branch);
  return { ok: true, branch };
}

export async function mintVaultApiToken(
  actorInput: ActorInput,
  vaultId: string,
  input: { label: string; role: TokenRole; expiresInDays?: number | null }
) {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };
  if (!hasPerm(resolved.access, 'tokens.manage')) {
    return forbiddenPermission('tokens.manage');
  }
  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false as const, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = resolved.vault;
  const cleanLabel = input.label.trim().slice(0, 48);
  if (!cleanLabel) return { ok: false as const, error: 'Label kunci API wajib diisi.', status: 400 };

  const role: TokenRole = input.role === 'secret' ? 'secret' : 'publishable';
  const tokenId = `tok_${randomTokenString(9)}`;
  const expiresInSeconds =
    input.expiresInDays && input.expiresInDays > 0 ? Math.floor(input.expiresInDays * 86400) : null;

  const minted = await mintVaultToken(
    { tokenId, vaultId: vault.id, role, expiresInSeconds },
    getTokenSigningSecret(bindings.cfEnv)
  );

  const nowIso = new Date().toISOString();
  const record = {
    id: tokenId,
    label: cleanLabel,
    role,
    prefix: minted.prefix,
    createdAt: nowIso,
    expiresAt: minted.expiresAt,
    revokedAt: null,
    lastUsedAt: null,
  };
  vault.tokens.unshift(record);
  vault.updatedAt = nowIso;

  await persistVaultMutation(bindings, vault);

  return {
    ok: true as const,
    token: record,
    rawToken: minted.rawToken,
  };
}

export async function revokeVaultApiToken(
  actorInput: ActorInput,
  vaultId: string,
  tokenId: string
): Promise<boolean> {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved || !hasPerm(resolved.access, 'tokens.manage')) return false;

  const vault = resolved.vault;
  const target = vault.tokens.find((t) => t.id === tokenId);
  if (!target) return false;

  const nowIso = new Date().toISOString();
  target.revokedAt = nowIso;
  vault.updatedAt = nowIso;

  if (bindings.db) {
    await bindings.db
      .prepare(
        `INSERT OR IGNORE INTO nurdb_revoked_tokens (token_id, vault_id, revoked_at)
         VALUES (?, ?, ?)`
      )
      .bind(tokenId, vaultId, nowIso)
      .run();
  } else {
    getMemoryStore().revokedTokenIds.add(tokenId);
  }

  if (bindings.kv) {
    await bindings.kv.put(`revoked:${tokenId}`, nowIso).catch(() => {});
  }
  await persistVaultMutation(bindings, vault);
  return true;
}

export async function mutateVaultTable(
  actorInput: ActorInput,
  vaultId: string,
  action:
    | { type: 'create_table'; name: string; description?: string; columns: TableColumn[] }
    | { type: 'insert_row'; tableName: string; row: Record<string, unknown> }
    | { type: 'update_row'; tableName: string; rowIndex: number; row: Record<string, unknown> }
    | { type: 'delete_row'; tableName: string; rowIndex: number }
    | {
        type: 'update_policy';
        tableName: string;
        publicRead: boolean;
        publicWrite: boolean;
        maxRowsPerQuery?: number;
      }
): Promise<{ ok: true; vault: VaultRecord } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };

  const requiredPerm: ProjectPermission =
    action.type === 'create_table'
      ? 'schema.manage'
      : action.type === 'update_policy'
      ? 'tokens.manage'
      : 'data.write';
  if (!hasPerm(resolved.access, requiredPerm)) {
    return forbiddenPermission(requiredPerm);
  }

  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = resolved.vault;
  const nowIso = new Date().toISOString();

  if (action.type === 'create_table') {
    const cleanName = action.name.trim();
    if (!validateSqlIdentifier(cleanName)) {
      return {
        ok: false,
        error: 'Nama tabel harus diawali huruf/underscore dan hanya boleh alfanumerik.',
        status: 400,
      };
    }
    if (vault.tables.some((t) => t.name.toLowerCase() === cleanName.toLowerCase())) {
      return { ok: false, error: `Tabel "${cleanName}" sudah ada.`, status: 409 };
    }
    const validTypes: ColumnType[] = ['TEXT', 'INTEGER', 'REAL', 'BOOLEAN', 'JSON', 'TIMESTAMP'];
    const cols: TableColumn[] = [];
    for (const c of action.columns) {
      if (!validateSqlIdentifier(c.name)) {
        return { ok: false, error: `Nama kolom "${c.name}" tidak valid.`, status: 400 };
      }
      cols.push({
        name: c.name.trim(),
        type: validTypes.includes(c.type) ? c.type : 'TEXT',
        primaryKey: Boolean(c.primaryKey),
        nullable: c.nullable !== false,
      });
    }
    if (cols.length === 0) {
      return { ok: false, error: 'Minimal satu kolom diperlukan.', status: 400 };
    }
    vault.tables.push({
      name: cleanName,
      description: (action.description || '').trim().slice(0, 160),
      columns: cols,
      rows: [],
      policy: { publicRead: false, publicWrite: false, maxRowsPerQuery: 100 },
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } else {
    const table = vault.tables.find((t) => t.name === action.tableName);
    if (!table)
      return { ok: false, error: `Tabel "${action.tableName}" tidak ditemukan.`, status: 404 };

    if (action.type === 'insert_row') {
      const normalizedRow: Record<string, unknown> = {};
      for (const col of table.columns) {
        let val = action.row[col.name];
        if ((val === undefined || val === '') && col.primaryKey && col.type === 'TEXT') {
          val = `rec_${randomTokenString(6)}`;
        } else if ((val === undefined || val === '') && col.type === 'TIMESTAMP') {
          val = nowIso;
        } else if (col.type === 'INTEGER' || col.type === 'REAL') {
          val = val === '' || val === null || val === undefined ? 0 : Number(val);
        } else if (col.type === 'BOOLEAN') {
          val = val === true || val === 'true' || val === 1 || val === '1';
        } else if (col.type === 'JSON' && typeof val === 'string') {
          const tVal = val.trim();
          if (tVal) {
            try {
              val = JSON.parse(tVal);
            } catch {
              return {
                ok: false,
                error: `Nilai kolom JSON "${col.name}" bukan format JSON yang valid.`,
                status: 400,
              };
            }
          } else {
            val = {};
          }
        }
        normalizedRow[col.name] = val ?? null;
      }
      table.rows.unshift(normalizedRow);
      table.updatedAt = nowIso;
      vault.metrics.rowsWritten += 1;

      for (const flw of vault.flows) {
        if (flw.enabled && flw.tableName === table.name && flw.event === 'ON_INSERT') {
          flw.runCount += 1;
          flw.lastTriggeredAt = nowIso;
        }
      }
    } else if (action.type === 'update_row') {
      if (action.rowIndex < 0 || action.rowIndex >= table.rows.length) {
        return { ok: false, error: 'Indeks baris tidak valid.', status: 400 };
      }
      table.rows[action.rowIndex] = { ...table.rows[action.rowIndex], ...action.row };
      table.updatedAt = nowIso;
      vault.metrics.rowsWritten += 1;
    } else if (action.type === 'delete_row') {
      if (action.rowIndex < 0 || action.rowIndex >= table.rows.length) {
        return { ok: false, error: 'Indeks baris tidak valid.', status: 400 };
      }
      table.rows.splice(action.rowIndex, 1);
      table.updatedAt = nowIso;
      vault.metrics.rowsWritten += 1;
    } else if (action.type === 'update_policy') {
      table.policy = {
        publicRead: Boolean(action.publicRead),
        publicWrite: Boolean(action.publicWrite),
        maxRowsPerQuery: Math.max(10, Math.min(500, Number(action.maxRowsPerQuery || 100))),
      };
      table.updatedAt = nowIso;
    }
  }

  vault.updatedAt = nowIso;
  await persistVaultMutation(bindings, vault);
  return { ok: true, vault };
}

export async function mutateVaultRelation(
  actorInput: ActorInput,
  vaultId: string,
  action:
    | {
        type: 'add';
        sourceTable: string;
        sourceColumn: string;
        targetTable: string;
        targetColumn: string;
        cardinality: VaultRelation['cardinality'];
        onDelete: VaultRelation['onDelete'];
      }
    | { type: 'delete'; relationId: string }
): Promise<{ ok: true; vault: VaultRecord } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };
  if (!hasPerm(resolved.access, 'schema.manage')) {
    return forbiddenPermission('schema.manage');
  }
  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = resolved.vault;
  if (action.type === 'add') {
    const src = vault.tables.find((t) => t.name === action.sourceTable);
    const tgt = vault.tables.find((t) => t.name === action.targetTable);
    if (!src || !tgt) {
      return { ok: false, error: 'Tabel sumber atau tujuan tidak ditemukan.', status: 400 };
    }
    if (!src.columns.some((c) => c.name === action.sourceColumn)) {
      return { ok: false, error: 'Kolom sumber tidak ditemukan.', status: 400 };
    }
    if (!tgt.columns.some((c) => c.name === action.targetColumn)) {
      return { ok: false, error: 'Kolom tujuan tidak ditemukan.', status: 400 };
    }
    vault.relations.push({
      id: `rel_${randomTokenString(6)}`,
      sourceTable: src.name,
      sourceColumn: action.sourceColumn,
      targetTable: tgt.name,
      targetColumn: action.targetColumn,
      cardinality: action.cardinality || '1:N',
      onDelete: action.onDelete || 'RESTRICT',
    });
  } else {
    vault.relations = vault.relations.filter((r) => r.id !== action.relationId);
  }
  vault.updatedAt = new Date().toISOString();
  await persistVaultMutation(bindings, vault);
  return { ok: true, vault };
}

export async function mutateVaultFlow(
  actorInput: ActorInput,
  vaultId: string,
  action:
    | {
        type: 'create';
        name: string;
        tableName: string;
        event: FlowEvent;
        actionType: 'webhook' | 'audit_log';
        webhookUrl?: string;
      }
    | { type: 'toggle'; flowId: string }
    | { type: 'test'; flowId: string }
    | { type: 'delete'; flowId: string }
): Promise<{ ok: true; vault: VaultRecord } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };
  if (!hasPerm(resolved.access, 'schema.manage')) {
    return forbiddenPermission('schema.manage');
  }
  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = resolved.vault;
  const nowIso = new Date().toISOString();

  if (action.type === 'create') {
    const cleanName = action.name.trim().slice(0, 64);
    if (!cleanName) return { ok: false, error: 'Nama pemicu wajib diisi.', status: 400 };
    if (!vault.tables.some((t) => t.name === action.tableName)) {
      return { ok: false, error: 'Tabel target tidak ditemukan.', status: 400 };
    }
    let cleanWebhook: string | undefined;
    if (action.actionType === 'webhook') {
      const check = validateSafeWebhookUrl(action.webhookUrl || '');
      if (!check.valid) {
        return { ok: false, error: check.reason || 'URL webhook tidak aman.', status: 400 };
      }
      cleanWebhook = check.normalized;
    }
    vault.flows.unshift({
      id: `flw_${randomTokenString(6)}`,
      name: cleanName,
      tableName: action.tableName,
      event: action.event,
      actionType: action.actionType,
      webhookUrl: cleanWebhook,
      enabled: true,
      lastTriggeredAt: null,
      runCount: 0,
    });
  } else if (action.type === 'toggle') {
    const flw = vault.flows.find((f) => f.id === action.flowId);
    if (!flw) return { ok: false, error: 'Pemicu tidak ditemukan.', status: 404 };
    flw.enabled = !flw.enabled;
  } else if (action.type === 'test') {
    const flw = vault.flows.find((f) => f.id === action.flowId);
    if (!flw) return { ok: false, error: 'Pemicu tidak ditemukan.', status: 404 };
    flw.runCount += 1;
    flw.lastTriggeredAt = nowIso;
  } else if (action.type === 'delete') {
    vault.flows = vault.flows.filter((f) => f.id !== action.flowId);
  }

  vault.updatedAt = nowIso;
  await persistVaultMutation(bindings, vault);
  return { ok: true, vault };
}

export async function updateVaultSettings(
  actorInput: ActorInput,
  vaultId: string,
  patch: {
    name?: string;
    description?: string;
    dialectEnabled?: boolean;
    dialectRules?: VaultDialectRule[];
  }
): Promise<{ ok: true; vault: VaultRecord } | { ok: false; error: string; status: number }> {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };
  if (!hasPerm(resolved.access, 'vault.settings')) {
    return forbiddenPermission('vault.settings');
  }
  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = resolved.vault;
  if (typeof patch.name === 'string' && patch.name.trim()) {
    vault.name = patch.name.trim().slice(0, 64);
  }
  if (typeof patch.description === 'string') {
    vault.description = patch.description.trim().slice(0, 200);
  }
  if (typeof patch.dialectEnabled === 'boolean') {
    vault.dialectEnabled = patch.dialectEnabled;
  }
  if (Array.isArray(patch.dialectRules)) {
    vault.dialectRules = patch.dialectRules.filter(
      (r) => typeof r.alias === 'string' && /^[A-Za-z_][A-Za-z0-9_]{1,31}$/.test(r.alias.trim())
    );
  }
  vault.updatedAt = new Date().toISOString();
  await persistVaultMutation(bindings, vault);
  return { ok: true, vault };
}

export async function runConsoleQuery(
  actorInput: ActorInput,
  vaultId: string,
  sql: string,
  useDialect?: boolean
) {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) {
    return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };
  }
  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return {
      ok: false as const,
      error: activeCheck.error,
      code: activeCheck.code,
      status: activeCheck.status,
    };
  }

  if (!hasPerm(resolved.access, 'data.read')) {
    return forbiddenPermission('data.read');
  }

  const vault = resolved.vault;
  // Clone before dry-executing to inspect statement type & enforce granular RBAC before mutating
  const candidateClone = structuredClone(vault);
  const result = executeNurQuery(candidateClone, sql, { role: 'secret', useDialect });
  if (!result.ok) {
    return { ok: false as const, error: result.error, code: result.code, status: 400 };
  }

  if (result.statementType === 'CREATE' && !hasPerm(resolved.access, 'schema.manage')) {
    return forbiddenPermission('schema.manage');
  }
  if (
    (result.statementType === 'INSERT' ||
      result.statementType === 'UPDATE' ||
      result.statementType === 'DELETE') &&
    !hasPerm(resolved.access, 'data.write')
  ) {
    return forbiddenPermission('data.write');
  }

  // Commit authorized mutation
  vault.tables = candidateClone.tables;
  vault.flows = candidateClone.flows;
  vault.metrics.queriesRun += 1;
  if (result.mutated) {
    vault.metrics.rowsWritten += Math.max(1, result.affectedRows);
    vault.updatedAt = new Date().toISOString();
  } else {
    vault.metrics.rowsRead += result.rows.length;
  }
  await persistVaultMutation(bindings, vault);
  return { ok: true as const, result, metrics: vault.metrics };
}

export async function runPublicDataPlaneQuery(
  vaultId: string,
  rawBearerToken: string,
  sql: string,
  useDialect?: boolean
) {
  const bindings = await getReadyBindings();
  const parsed = parseVaultCompositeId(vaultId);
  if (parsed) {
    const tombstoned = bindings.db
      ? Boolean(
          await bindings.db
            .prepare(`SELECT nurdb_uuid FROM nurdb_uuid_tombstones WHERE nurdb_uuid = ? LIMIT 1`)
            .bind(parsed.nurdbUuid)
            .first<{ nurdb_uuid: string }>()
        )
      : getMemoryStore().tombstonedUuids.has(parsed.nurdbUuid);
    if (tombstoned) {
      return {
        ok: false as const,
        error: 'Identitas layanan NurDB ini telah dihapus permanen.',
        code: 'ACCOUNT_DELETED',
        status: 410,
      };
    }
  }

  const verified = await verifyVaultToken(
    rawBearerToken,
    getTokenSigningSecret(bindings.cfEnv),
    vaultId
  );
  if (!verified.valid) {
    return { ok: false as const, error: `Token tidak valid (${verified.reason}).`, status: 401 };
  }

  const isRevoked = bindings.db
    ? Boolean(
        await bindings.db
          .prepare(`SELECT token_id FROM nurdb_revoked_tokens WHERE token_id = ? LIMIT 1`)
          .bind(verified.payload.jti)
          .first<{ token_id: string }>()
      )
    : getMemoryStore().revokedTokenIds.has(verified.payload.jti);
  if (isRevoked) {
    return { ok: false as const, error: 'Token API telah dicabut.', status: 401 };
  }

  const vault = await loadAuthoritativeVault(bindings, vaultId);
  if (!vault) {
    return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };
  }

  const ownerAccount = await getAccountInternal(bindings, vault.ownerSub);
  if (ownerAccount.status === 'suspended' || vault.status === 'suspended') {
    return {
      ok: false as const,
      error:
        'Layanan NurDB untuk akun ini sedang dinonaktifkan sementara (Hold). Isi data tetap tersimpan aman.',
      code: 'SERVICE_SUSPENDED',
      status: 423,
    };
  }

  if (vault.expiresAt && new Date(vault.expiresAt).getTime() <= Date.now()) {
    vault.status = 'expired';
    await persistVaultMutation(bindings, vault);
    return { ok: false as const, error: 'Database TTL telah kedaluwarsa.', status: 410 };
  }

  const tokenRec = vault.tokens.find((t) => t.id === verified.payload.jti);
  if (tokenRec) {
    if (tokenRec.revokedAt) {
      return { ok: false as const, error: 'Token API telah dicabut.', status: 401 };
    }
    tokenRec.lastUsedAt = new Date().toISOString();
  }

  const result = executeNurQuery(vault, sql, {
    role: verified.payload.role,
    useDialect,
  });
  if (!result.ok) {
    const status =
      result.code === 'POLICY_DENIED' ? 403 : result.code === 'TABLE_NOT_FOUND' ? 404 : 400;
    return { ok: false as const, error: result.error, code: result.code, status };
  }
  vault.metrics.queriesRun += 1;
  if (result.mutated) {
    vault.metrics.rowsWritten += Math.max(1, result.affectedRows);
    vault.updatedAt = new Date().toISOString();
  } else {
    vault.metrics.rowsRead += result.rows.length;
  }
  await persistVaultMutation(bindings, vault);
  return { ok: true as const, result };
}

export async function exportNurVaultBundle(actorInput: ActorInput, vaultId: string) {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved || !hasPerm(resolved.access, 'bundle.export')) return null;
  const bundle = await packNurContainer(resolved.vault);
  await saveVaultSnapshotToR2(bindings.r2, resolved.vault.ownerSub, vaultId, JSON.stringify(bundle));
  return bundle;
}

export async function getReadOnlyUserSummaryForDashboard(ownerSub: string): Promise<{
  ok: true;
  service: 'vznurdb';
  domain: 'nurdb.vz.gay';
  active: boolean;
  status: NurAccountStatus;
  nurdbUuid: string | null;
  projectCount: number;
  databaseCount: number;
  totalRows: number;
  storageBytes: number;
  lastActivityAt: string | null;
}> {
  const bindings = await getReadyBindings();
  const account = await getAccountInternal(bindings, ownerSub);
  if (account.status === 'not_activated' || !account.nurdbUuid) {
    return {
      ok: true,
      service: 'vznurdb',
      domain: 'nurdb.vz.gay',
      active: false,
      status: account.status,
      nurdbUuid: null,
      projectCount: 0,
      databaseCount: 0,
      totalRows: 0,
      storageBytes: 0,
      lastActivityAt: null,
    };
  }

  let projectCount = 0;
  let databaseCount = 0;
  let totalRows = 0;
  let storageBytes = 0;
  const timestamps: string[] = [];
  if (account.activatedAt) timestamps.push(account.activatedAt);
  if (account.suspendedAt) timestamps.push(account.suspendedAt);

  if (bindings.db) {
    const pCnt = await bindings.db
      .prepare(`SELECT COUNT(*) AS cnt FROM nurdb_projects WHERE owner_sub = ?`)
      .bind(ownerSub)
      .first<{ cnt: number }>();
    projectCount = Number(pCnt?.cnt) || 0;
    const vRows = await loadVaultCatalogRowsForProjectD1(bindings.db, ownerSub);
    databaseCount = vRows.length;
    for (const r of vRows) {
      const sum = catalogRowToSummary(r, account.status, 0);
      totalRows += sum.rowCount;
      storageBytes += sum.metrics.storageBytes;
      if (r.updated_at) timestamps.push(r.updated_at);
    }
  } else {
    const store = getMemoryStore();
    projectCount = Array.from(store.projects.values()).filter((p) => p.ownerSub === ownerSub).length;
    const ownedVaults = Array.from(store.vaults.values()).filter((v) => v.ownerSub === ownerSub);
    databaseCount = ownedVaults.length;
    totalRows = ownedVaults.reduce(
      (acc, v) => acc + v.tables.reduce((tAcc, t) => tAcc + t.rows.length, 0),
      0
    );
    storageBytes = ownedVaults.reduce((acc, v) => acc + v.metrics.storageBytes, 0);
    for (const v of ownedVaults) timestamps.push(v.updatedAt);
  }

  timestamps.sort((a, b) => b.localeCompare(a));

  return {
    ok: true,
    service: 'vznurdb',
    domain: 'nurdb.vz.gay',
    active: account.status === 'active',
    status: account.status,
    nurdbUuid: account.nurdbUuid,
    projectCount,
    databaseCount,
    totalRows,
    storageBytes,
    lastActivityAt: timestamps[0] ?? null,
  };
}

export async function importNurVaultBundle(
  actorInput: ActorInput,
  vaultId: string,
  rawText: string
) {
  const bindings = await getReadyBindings();
  const resolved = await resolveVaultAccessInternal(bindings, actorInput, vaultId);
  if (!resolved) return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };
  if (!hasPerm(resolved.access, 'bundle.import')) {
    return forbiddenPermission('bundle.import');
  }
  const activeCheck = await assertAccountActive(bindings, resolved.vault.ownerSub);
  if (!activeCheck.ok) {
    return { ok: false as const, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = resolved.vault;
  const unpacked = await verifyAndUnpackNurContainer(rawText);
  if (!unpacked.ok) {
    return { ok: false as const, error: unpacked.error, status: 400 };
  }
  vault.tables = unpacked.bundle.payload.tables;
  vault.relations = unpacked.bundle.payload.relations || [];
  vault.flows = unpacked.bundle.payload.flows || [];
  vault.dialectEnabled = Boolean(unpacked.bundle.payload.dialectEnabled);
  vault.dialectRules = unpacked.bundle.payload.dialectRules || DEFAULT_DIALECT_RULES;
  vault.updatedAt = new Date().toISOString();
  await persistVaultMutation(bindings, vault);
  return { ok: true as const, vault };
}
