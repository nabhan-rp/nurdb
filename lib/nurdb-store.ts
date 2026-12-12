/**
 * NurDB Control Plane + Preview Data Plane Store Adapter.
 * - Enforces explicit per-VZ-account service activation (`not_activated` -> `active`),
 *   non-destructive Hold/Suspend (`active` -> `suspended`, preserving all DB data),
 *   and NurDB-only Account Deletion with permanent UUID tombstones (never reclaimed).
 * - Organizes databases in strict 3-tier hierarchy:
 *   Account (`nurdb_uuid`) -> Project (`project_id`) -> Apps/Database (`apps_id`)
 *   with composite subdomain ID `<apps_id>-<project_id>-<nurdb_uuid>`.
 */

import {
  allocateNurdbUuid,
  composeVaultCompositeId,
  computeVaultStorageBytes,
  DEFAULT_DIALECT_RULES,
  executeNurQuery,
  mintVaultToken,
  packNurContainer,
  parseVaultCompositeId,
  randomTokenString,
  validateBranchSuffix,
  validateProjectId,
  validateSafeWebhookUrl,
  validateSqlIdentifier,
  verifyAndUnpackNurContainer,
  verifyVaultToken,
  type ColumnType,
  type FlowEvent,
  type NurAccountProfile,
  type NurProject,
  type NurProjectSummary,
  type TableColumn,
  type TokenRole,
  type VaultDialectRule,
  type VaultFlow,
  type VaultMode,
  type VaultRecord,
  type VaultRelation,
  type VaultSummary,
  type VaultTable,
} from '@/shared/nurdb-core';
import { getTokenSigningSecret } from './server-auth';

export type VaultTemplateId = 'blank' | 'ecommerce' | 'game_leaderboard' | 'crm_forms';

interface StoreState {
  accounts: Map<string, NurAccountProfile>;
  activeUuids: Set<string>;
  tombstonedUuids: Set<string>;
  projects: Map<string, NurProject>; // key: `${ownerSub}:${projectId}`
  vaults: Map<string, VaultRecord>; // key: `${appsId}-${projectId}-${nurdbUuid}`
  revokedTokenIds: Set<string>;
}

const g = globalThis as unknown as { __nurdbStoreV2?: StoreState };

function getStore(): StoreState {
  if (!g.__nurdbStoreV2) {
    g.__nurdbStoreV2 = {
      accounts: new Map(),
      activeUuids: new Set(),
      tombstonedUuids: new Set(),
      projects: new Map(),
      vaults: new Map(),
      revokedTokenIds: new Set(),
    };
  }
  return g.__nurdbStoreV2;
}

function projectKey(ownerSub: string, projectId: string): string {
  return `${ownerSub}:${projectId}`;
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
            { id: 'ply_01', handle: 'kestrel', region: 'ID', profile_json: { badge: 'founder', level: 24 } },
            { id: 'ply_02', handle: 'sora_dev', region: 'SG', profile_json: { badge: 'speedrun', level: 19 } },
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
            { id: 'scr_01', player_id: 'ply_01', mode: 'ranked', points: 4820, match_meta: { combo: 14, sec: 92 } },
            { id: 'scr_02', player_id: 'ply_02', mode: 'ranked', points: 4510, match_meta: { combo: 11, sec: 104 } },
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

// ---------------------------------------------------------------------------
// Explicit NurDB Account Lifecycle (Activate / Hold / Reactivate / Delete+Tombstone)
// ---------------------------------------------------------------------------

export function getNurAccountProfile(ownerSub: string): NurAccountProfile {
  const store = getStore();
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

export function isNurdbUuidTombstoned(uuid: string): boolean {
  return getStore().tombstonedUuids.has(uuid.trim().toLowerCase());
}

export function activateNurAccount(ownerSub: string): {
  ok: true;
  account: NurAccountProfile;
  wasReactivated: boolean;
} {
  const store = getStore();
  const existing = store.accounts.get(ownerSub);
  const nowIso = new Date().toISOString();

  if (existing && existing.status === 'active' && existing.nurdbUuid) {
    return { ok: true, account: existing, wasReactivated: false };
  }

  // Reactivating a temporarily suspended/held account keeps the EXACT same nurdb_uuid & all DB data!
  if (existing && existing.status === 'suspended' && existing.nurdbUuid) {
    existing.status = 'active';
    existing.suspendedAt = null;
    for (const v of store.vaults.values()) {
      if (v.ownerSub === ownerSub && v.status === 'suspended') {
        v.status = v.expiresAt && new Date(v.expiresAt).getTime() <= Date.now() ? 'expired' : 'active';
      }
    }
    return { ok: true, account: existing, wasReactivated: true };
  }

  // Fresh activation: allocate unique public nurdb_uuid (starts at 8 chars, auto-grows 9, 10...; never reclaims tombstones)
  const allocated = allocateNurdbUuid({
    activeUuids: store.activeUuids,
    tombstonedUuids: store.tombstonedUuids,
    baseLength: 8,
  });
  store.activeUuids.add(allocated.uuid);

  const profile: NurAccountProfile = {
    ownerSub,
    status: 'active',
    nurdbUuid: allocated.uuid,
    activatedAt: nowIso,
    suspendedAt: null,
    deletedCount: existing?.deletedCount ?? 0,
  };
  store.accounts.set(ownerSub, profile);
  return { ok: true, account: profile, wasReactivated: false };
}

export function suspendNurAccount(ownerSub: string):
  | { ok: true; account: NurAccountProfile }
  | { ok: false; error: string; status: number } {
  const store = getStore();
  const existing = store.accounts.get(ownerSub);
  if (!existing || existing.status === 'not_activated' || !existing.nurdbUuid) {
    return { ok: false, error: 'Layanan NurDB belum diaktivasi.', status: 400 };
  }
  if (existing.status === 'suspended') {
    return { ok: true, account: existing };
  }

  const nowIso = new Date().toISOString();
  existing.status = 'suspended';
  existing.suspendedAt = nowIso;

  // Hold all user vaults without deleting ANY data
  for (const v of store.vaults.values()) {
    if (v.ownerSub === ownerSub && v.status === 'active') {
      v.status = 'suspended';
    }
  }
  return { ok: true, account: existing };
}

/**
 * Deletes ONLY the user's NurDB service account & databases (never touches their main VZ Account).
 * Permanently tombstones the old `nurdb_uuid` so it can NEVER be reclaimed or reissued.
 */
export function deleteNurAccount(ownerSub: string):
  | { ok: true; account: NurAccountProfile; tombstonedUuid: string }
  | { ok: false; error: string; status: number } {
  const store = getStore();
  const existing = store.accounts.get(ownerSub);
  if (!existing || !existing.nurdbUuid) {
    return { ok: false, error: 'Akun layanan NurDB tidak ditemukan.', status: 404 };
  }

  const oldUuid = existing.nurdbUuid;
  store.activeUuids.delete(oldUuid);
  store.tombstonedUuids.add(oldUuid); // Tombstone forever!

  // Remove user's NurDB vaults and revoke their tokens
  for (const [vid, vault] of Array.from(store.vaults.entries())) {
    if (vault.ownerSub === ownerSub) {
      for (const tok of vault.tokens) {
        store.revokedTokenIds.add(tok.id);
      }
      store.vaults.delete(vid);
    }
  }

  // Remove user's NurDB projects
  for (const [pkey, proj] of Array.from(store.projects.entries())) {
    if (proj.ownerSub === ownerSub) {
      store.projects.delete(pkey);
    }
  }

  const resetProfile: NurAccountProfile = {
    ownerSub,
    status: 'not_activated',
    nurdbUuid: null,
    activatedAt: null,
    suspendedAt: null,
    deletedCount: existing.deletedCount + 1,
  };
  store.accounts.set(ownerSub, resetProfile);
  return { ok: true, account: resetProfile, tombstonedUuid: oldUuid };
}

function assertAccountActive(ownerSub: string):
  | { ok: true; account: NurAccountProfile & { nurdbUuid: string } }
  | { ok: false; error: string; code: string; status: number } {
  const acc = getNurAccountProfile(ownerSub);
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
// Project CRUD (`project_id`)
// ---------------------------------------------------------------------------

export function listProjectsForOwner(ownerSub: string): NurProjectSummary[] {
  const store = getStore();
  const account = getNurAccountProfile(ownerSub);
  if (account.status === 'not_activated' || !account.nurdbUuid) {
    return [];
  }

  const ownedVaults = Array.from(store.vaults.values()).filter((v) => v.ownerSub === ownerSub);
  return Array.from(store.projects.values())
    .filter((p) => p.ownerSub === ownerSub)
    .map((p) => {
      const projVaults = ownedVaults.filter((v) => v.projectId === p.projectId);
      const rowCount = projVaults.reduce(
        (acc, v) => acc + v.tables.reduce((tAcc, t) => tAcc + t.rows.length, 0),
        0
      );
      const storageBytes = projVaults.reduce((acc, v) => acc + v.metrics.storageBytes, 0);
      return {
        ...p,
        appCount: projVaults.length,
        rowCount,
        storageBytes,
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function createProjectRecord(
  ownerSub: string,
  input: { projectId: string; name: string; description?: string }
): { ok: true; project: NurProject } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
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

  const store = getStore();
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
  store.projects.set(key, project);
  return { ok: true, project };
}

export function deleteProjectRecord(
  ownerSub: string,
  projectId: string
): { ok: true } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const store = getStore();
  const key = projectKey(ownerSub, projectId);
  if (!store.projects.has(key)) {
    return { ok: false, error: 'Project tidak ditemukan.', status: 404 };
  }

  // Delete vaults under this project
  for (const [vid, vault] of Array.from(store.vaults.entries())) {
    if (vault.ownerSub === ownerSub && vault.projectId === projectId) {
      for (const tok of vault.tokens) {
        store.revokedTokenIds.add(tok.id);
      }
      store.vaults.delete(vid);
    }
  }
  store.projects.delete(key);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Vault / Apps CRUD (`<apps_id>-<project_id>-<nurdb_uuid>`)
// ---------------------------------------------------------------------------

function purgeExpiredVaults(store: StoreState): void {
  const now = Date.now();
  for (const vault of store.vaults.values()) {
    if (vault.status !== 'suspended' && vault.expiresAt && new Date(vault.expiresAt).getTime() <= now) {
      vault.status = 'expired';
    }
  }
}

export function listVaultSummaries(ownerSub: string, projectId?: string): VaultSummary[] {
  const store = getStore();
  purgeExpiredVaults(store);
  const account = getNurAccountProfile(ownerSub);
  if (account.status === 'not_activated') return [];

  const owned = Array.from(store.vaults.values()).filter((v) => v.ownerSub === ownerSub);
  const filtered = projectId ? owned.filter((v) => v.projectId === projectId) : owned;

  return filtered
    .map((v) => {
      const branchCount = owned.filter((other) => other.parentVaultId === v.id).length;
      const rowCount = v.tables.reduce((acc, t) => acc + t.rows.length, 0);
      const activeTokenCount = v.tokens.filter((t) => !t.revokedAt).length;
      return {
        id: v.id,
        appsId: v.appsId,
        projectId: v.projectId,
        nurdbUuid: v.nurdbUuid,
        name: v.name,
        description: v.description,
        mode: v.mode,
        status: account.status === 'suspended' ? 'suspended' : v.status,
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
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getOwnedVault(ownerSub: string, vaultId: string): VaultRecord | null {
  const store = getStore();
  purgeExpiredVaults(store);
  const v = store.vaults.get(vaultId);
  if (!v || v.ownerSub !== ownerSub) return null;
  return v;
}

export function getVaultBranches(ownerSub: string, parentVaultId: string): VaultSummary[] {
  return listVaultSummaries(ownerSub).filter((v) => v.parentVaultId === parentVaultId);
}

export function createVaultRecord(
  ownerSub: string,
  input: {
    appsId: string;
    projectId: string;
    name: string;
    description?: string;
    mode: VaultMode;
    ttlHours?: number | null;
    template?: VaultTemplateId;
    regionLabel?: string;
  }
): { ok: true; vault: VaultRecord } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const store = getStore();
  const ownedVaultCount = Array.from(store.vaults.values()).filter(
    (v) => v.ownerSub === ownerSub
  ).length;
  if (ownedVaultCount >= 50) {
    return {
      ok: false,
      error: 'Batas kuota database per akun telah tercapai (maks. 50 database).',
      status: 429,
    };
  }
  const project = store.projects.get(projectKey(ownerSub, input.projectId.trim().toLowerCase()));
  if (!project) {
    return { ok: false, error: 'Project tidak ditemukan. Buat Project terlebih dahulu.', status: 404 };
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

  if (store.vaults.has(composite.id)) {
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
  const ttlHours = mode === 'ephemeral' ? Math.max(1, Math.min(720, Number(input.ttlHours || 6))) : null;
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
  store.vaults.set(vault.id, vault);
  project.updatedAt = nowIso;
  return { ok: true, vault };
}

export function deleteVaultRecord(
  ownerSub: string,
  vaultId: string
): { ok: true } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }
  const store = getStore();
  const existing = store.vaults.get(vaultId);
  if (!existing || existing.ownerSub !== ownerSub) {
    return { ok: false, error: 'Database tidak ditemukan.', status: 404 };
  }
  for (const tok of existing.tokens) {
    store.revokedTokenIds.add(tok.id);
  }
  store.vaults.delete(vaultId);
  return { ok: true };
}

export function createCowBranch(
  ownerSub: string,
  parentVaultId: string,
  input: { branchSuffix: string; branchName: string; ttlHours?: number | null }
): { ok: true; branch: VaultRecord } | { ok: false; error: string; status: number } {
  const started = performance.now();
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const store = getStore();
  const ownedVaultCount = Array.from(store.vaults.values()).filter(
    (v) => v.ownerSub === ownerSub
  ).length;
  if (ownedVaultCount >= 50) {
    return {
      ok: false,
      error: 'Batas kuota database & cabang per akun telah tercapai (maks. 50 database).',
      status: 429,
    };
  }
  const parent = getOwnedVault(ownerSub, parentVaultId);
  if (!parent) {
    return { ok: false, error: 'Database induk tidak ditemukan.', status: 404 };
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
  if (store.vaults.has(composite.id)) {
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

  store.vaults.set(branch.id, branch);
  return { ok: true, branch };
}

export async function mintVaultApiToken(
  ownerSub: string,
  vaultId: string,
  input: { label: string; role: TokenRole; expiresInDays?: number | null }
) {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false as const, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };

  const cleanLabel = input.label.trim().slice(0, 48);
  if (!cleanLabel) return { ok: false as const, error: 'Label kunci API wajib diisi.', status: 400 };

  const role: TokenRole = input.role === 'secret' ? 'secret' : 'publishable';
  const tokenId = `tok_${randomTokenString(9)}`;
  const expiresInSeconds =
    input.expiresInDays && input.expiresInDays > 0 ? Math.floor(input.expiresInDays * 86400) : null;

  const minted = await mintVaultToken(
    { tokenId, vaultId: vault.id, role, expiresInSeconds },
    getTokenSigningSecret()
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

  return {
    ok: true as const,
    token: record,
    rawToken: minted.rawToken,
  };
}

export function revokeVaultApiToken(ownerSub: string, vaultId: string, tokenId: string): boolean {
  const store = getStore();
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return false;
  const target = vault.tokens.find((t) => t.id === tokenId);
  if (!target) return false;
  target.revokedAt = new Date().toISOString();
  store.revokedTokenIds.add(tokenId);
  vault.updatedAt = target.revokedAt;
  return true;
}

export function mutateVaultTable(
  ownerSub: string,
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
): { ok: true; vault: VaultRecord } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };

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
    if (!table) return { ok: false, error: `Tabel "${action.tableName}" tidak ditemukan.`, status: 404 };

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
  vault.metrics.storageBytes = computeVaultStorageBytes(vault);
  return { ok: true, vault };
}

export function mutateVaultRelation(
  ownerSub: string,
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
): { ok: true; vault: VaultRecord } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };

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
  vault.metrics.storageBytes = computeVaultStorageBytes(vault);
  return { ok: true, vault };
}

export function mutateVaultFlow(
  ownerSub: string,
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
): { ok: true; vault: VaultRecord } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };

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
  vault.metrics.storageBytes = computeVaultStorageBytes(vault);
  return { ok: true, vault };
}

export function updateVaultSettings(
  ownerSub: string,
  vaultId: string,
  patch: {
    name?: string;
    description?: string;
    dialectEnabled?: boolean;
    dialectRules?: VaultDialectRule[];
  }
): { ok: true; vault: VaultRecord } | { ok: false; error: string; status: number } {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Database tidak ditemukan.', status: 404 };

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
  return { ok: true, vault };
}

export function runConsoleQuery(
  ownerSub: string,
  vaultId: string,
  sql: string,
  useDialect?: boolean
) {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return {
      ok: false as const,
      error: activeCheck.error,
      code: activeCheck.code,
      status: activeCheck.status,
    };
  }

  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) {
    return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };
  }
  const result = executeNurQuery(vault, sql, { role: 'secret', useDialect });
  if (!result.ok) {
    return { ok: false as const, error: result.error, code: result.code, status: 400 };
  }
  vault.metrics.queriesRun += 1;
  if (result.mutated) {
    vault.metrics.rowsWritten += Math.max(1, result.affectedRows);
    vault.updatedAt = new Date().toISOString();
    vault.metrics.storageBytes = computeVaultStorageBytes(vault);
  } else {
    vault.metrics.rowsRead += result.rows.length;
  }
  return { ok: true as const, result, metrics: vault.metrics };
}

export async function runPublicDataPlaneQuery(
  vaultId: string,
  rawBearerToken: string,
  sql: string,
  useDialect?: boolean
) {
  const store = getStore();
  const parsed = parseVaultCompositeId(vaultId);
  if (parsed && store.tombstonedUuids.has(parsed.nurdbUuid)) {
    return {
      ok: false as const,
      error: 'Identitas layanan NurDB ini telah dihapus permanen.',
      code: 'ACCOUNT_DELETED',
      status: 410,
    };
  }

  const verified = await verifyVaultToken(rawBearerToken, getTokenSigningSecret(), vaultId);
  if (!verified.valid) {
    return { ok: false as const, error: `Token tidak valid (${verified.reason}).`, status: 401 };
  }
  if (store.revokedTokenIds.has(verified.payload.jti)) {
    return { ok: false as const, error: 'Token API telah dicabut.', status: 401 };
  }
  const vault = store.vaults.get(vaultId);
  if (!vault) {
    return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };
  }

  // Enforce Account Hold/Suspend: blocks all DB usage while keeping data completely safe
  const ownerAccount = getNurAccountProfile(vault.ownerSub);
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
    vault.metrics.storageBytes = computeVaultStorageBytes(vault);
  } else {
    vault.metrics.rowsRead += result.rows.length;
  }
  return { ok: true as const, result };
}

export async function exportNurVaultBundle(ownerSub: string, vaultId: string) {
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return null;
  return packNurContainer(vault);
}

export async function importNurVaultBundle(ownerSub: string, vaultId: string, rawText: string) {
  const activeCheck = assertAccountActive(ownerSub);
  if (!activeCheck.ok) {
    return { ok: false as const, error: activeCheck.error, status: activeCheck.status };
  }

  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false as const, error: 'Database tidak ditemukan.', status: 404 };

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
  vault.metrics.storageBytes = computeVaultStorageBytes(vault);
  return { ok: true as const, vault };
}
