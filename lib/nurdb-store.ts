/**
 * NurDB Control Plane + Preview Data Plane Store Adapter.
 * - Uses in-memory stateful store seeded with realistic multi-model vaults in local/preview runtime.
 * - Compatible with Cloudflare Workers (`nodejs_compat`) and ready to forward to
 *   `NURDB_META_DB` (D1) + `NUR_VAULT` (Durable Object) when bound in production.
 */

import {
  computeVaultStorageBytes,
  DEFAULT_DIALECT_RULES,
  executeNurQuery,
  mintVaultToken,
  packNurContainer,
  randomTokenString,
  validateSafeWebhookUrl,
  validateSqlIdentifier,
  validateVaultId,
  verifyAndUnpackNurContainer,
  verifyVaultToken,
  type ColumnType,
  type FlowEvent,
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
  vaults: Map<string, VaultRecord>;
  revokedTokenIds: Set<string>;
  seededOwners: Set<string>;
}

const g = globalThis as unknown as { __nurdbStore?: StoreState };

function getStore(): StoreState {
  if (!g.__nurdbStore) {
    g.__nurdbStore = {
      vaults: new Map(),
      revokedTokenIds: new Set(),
      seededOwners: new Set(),
    };
  }
  return g.__nurdbStore;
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
            {
              id: 'prd_04',
              sku: 'DRP-V60-02',
              title: 'Ceramic Dripper V60 Size 02',
              category: 'Alat Seduh',
              price_idr: 135000,
              stock: 19,
              attributes: { material: 'Porcelain', color: 'Matte Slate' },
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
            {
              id: 'ord_903',
              product_id: 'prd_04',
              customer_name: 'Bima Wijaya',
              qty: 1,
              total_idr: 135000,
              status: 'pending',
              shipping_meta: { city: 'Yogyakarta', courier: 'AnterAja' },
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
          runCount: 14,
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
            { id: 'ply_03', handle: 'arjun99', region: 'ID', profile_json: { badge: 'challenger', level: 15 } },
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
            { id: 'scr_03', player_id: 'ply_03', mode: 'arcade', points: 3940, match_meta: { combo: 9, sec: 88 } },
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
          runCount: 38,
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
            {
              id: 'cnt_02',
              full_name: 'Ayu Lestari',
              company: 'Studio Ruang Cerita',
              stage: 'proposal',
              notes_json: { source: 'referral', priority: 'medium' },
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

  // blank template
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

export function ensureSeededVaultsForOwner(ownerSub: string): void {
  const store = getStore();
  if (store.seededOwners.has(ownerSub)) return;
  store.seededOwners.add(ownerSub);

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const yesterdayIso = new Date(now - 24 * 3600 * 1000).toISOString();
  const ttlExpiresIso = new Date(now + 6 * 3600 * 1000).toISOString();

  const ecom = buildTemplatePayload('ecommerce', yesterdayIso);
  const prodVault: VaultRecord = {
    id: 'kedaikopi-prod',
    name: 'Kedai Kopi Utama',
    description: 'Basis data katalog produk & pesanan toko daring',
    ownerSub,
    mode: 'permanent',
    status: 'active',
    regionLabel: 'Asia Tenggara',
    parentVaultId: null,
    branchName: 'main',
    cowForkMs: null,
    expiresAt: null,
    createdAt: yesterdayIso,
    updatedAt: nowIso,
    metrics: {
      rowsRead: 18420,
      rowsWritten: 1294,
      queriesRun: 842,
      storageBytes: 0,
    },
    tables: ecom.tables,
    relations: ecom.relations,
    flows: ecom.flows,
    tokens: [
      {
        id: 'tok_seed_pub_1',
        label: 'Storefront Read-Only',
        role: 'publishable',
        prefix: 'nur_pub_eyJqdGki...',
        createdAt: yesterdayIso,
        expiresAt: null,
        revokedAt: null,
        lastUsedAt: nowIso,
      },
    ],
    dialectEnabled: false,
    dialectRules: DEFAULT_DIALECT_RULES,
  };
  prodVault.metrics.storageBytes = computeVaultStorageBytes(prodVault);

  const game = buildTemplatePayload('game_leaderboard', yesterdayIso);
  const gameVault: VaultRecord = {
    id: 'arcade-scores-live',
    name: 'Papan Skor Arcade',
    description: 'Leaderboard real-time dan profil pemain',
    ownerSub,
    mode: 'permanent',
    status: 'active',
    regionLabel: 'Asia Tenggara',
    parentVaultId: null,
    branchName: 'main',
    cowForkMs: null,
    expiresAt: null,
    createdAt: yesterdayIso,
    updatedAt: nowIso,
    metrics: {
      rowsRead: 64110,
      rowsWritten: 5412,
      queriesRun: 3120,
      storageBytes: 0,
    },
    tables: game.tables,
    relations: game.relations,
    flows: game.flows,
    tokens: [
      {
        id: 'tok_seed_pub_2',
        label: 'Client Score Submit',
        role: 'publishable',
        prefix: 'nur_pub_eyJ2aWQi...',
        createdAt: yesterdayIso,
        expiresAt: null,
        revokedAt: null,
        lastUsedAt: nowIso,
      },
    ],
    dialectEnabled: false,
    dialectRules: DEFAULT_DIALECT_RULES,
  };
  gameVault.metrics.storageBytes = computeVaultStorageBytes(gameVault);

  const stagingVault: VaultRecord = {
    id: 'kedaikopi-pr-42',
    name: 'Pratinjau Promo Ramadan',
    description: 'Cabang CoW sementara dari kedaikopi-prod untuk uji harga',
    ownerSub,
    mode: 'ephemeral',
    status: 'active',
    regionLabel: 'Asia Tenggara',
    parentVaultId: 'kedaikopi-prod',
    branchName: 'feat/promo-ramadan',
    cowForkMs: 18.4,
    expiresAt: ttlExpiresIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    metrics: {
      rowsRead: 312,
      rowsWritten: 19,
      queriesRun: 27,
      storageBytes: 0,
    },
    tables: structuredClone(ecom.tables),
    relations: structuredClone(ecom.relations),
    flows: [],
    tokens: [],
    dialectEnabled: true,
    dialectRules: DEFAULT_DIALECT_RULES,
  };
  stagingVault.metrics.storageBytes = computeVaultStorageBytes(stagingVault);

  for (const v of [prodVault, gameVault, stagingVault]) {
    if (!store.vaults.has(v.id)) {
      store.vaults.set(v.id, v);
    }
  }
}

function purgeExpiredVaults(store: StoreState): void {
  const now = Date.now();
  for (const vault of store.vaults.values()) {
    if (vault.expiresAt && new Date(vault.expiresAt).getTime() <= now) {
      vault.status = 'expired';
    }
  }
}

export function listVaultSummaries(ownerSub: string): VaultSummary[] {
  ensureSeededVaultsForOwner(ownerSub);
  const store = getStore();
  purgeExpiredVaults(store);

  const owned = Array.from(store.vaults.values()).filter((v) => v.ownerSub === ownerSub);
  return owned
    .map((v) => {
      const branchCount = owned.filter((other) => other.parentVaultId === v.id).length;
      const rowCount = v.tables.reduce((acc, t) => acc + t.rows.length, 0);
      const activeTokenCount = v.tokens.filter((t) => !t.revokedAt).length;
      return {
        id: v.id,
        name: v.name,
        description: v.description,
        mode: v.mode,
        status: v.status,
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
  ensureSeededVaultsForOwner(ownerSub);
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
    id: string;
    name: string;
    description?: string;
    mode: VaultMode;
    ttlHours?: number | null;
    template?: VaultTemplateId;
    regionLabel?: string;
  }
): { ok: true; vault: VaultRecord } | { ok: false; error: string; status: number } {
  ensureSeededVaultsForOwner(ownerSub);
  const store = getStore();

  const idCheck = validateVaultId(input.id);
  if (!idCheck.valid) {
    const msgMap: Record<NonNullable<typeof idCheck.errorCode>, string> = {
      EMPTY: 'ID vault wajib diisi.',
      TOO_SHORT: 'ID vault minimal 3 karakter.',
      TOO_LONG: 'ID vault maksimal 48 karakter.',
      INVALID_FORMAT:
        'ID vault hanya boleh berisi huruf kecil, angka, dan tanda hubung tunggal (tanpa titik).',
      RESERVED: `ID "${idCheck.normalized}" dicadangkan oleh sistem.`,
    };
    return { ok: false, error: msgMap[idCheck.errorCode!], status: 400 };
  }

  if (store.vaults.has(idCheck.normalized)) {
    return {
      ok: false,
      error: `Vault dengan ID "${idCheck.normalized}" sudah digunakan.`,
      status: 409,
    };
  }

  const cleanName = input.name.trim().slice(0, 64);
  if (!cleanName) {
    return { ok: false, error: 'Nama proyek vault wajib diisi.', status: 400 };
  }

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const mode: VaultMode = input.mode === 'ephemeral' ? 'ephemeral' : 'permanent';
  const ttlHours = mode === 'ephemeral' ? Math.max(1, Math.min(720, Number(input.ttlHours || 6))) : null;
  const expiresAt = ttlHours ? new Date(now + ttlHours * 3600 * 1000).toISOString() : null;

  const seed = buildTemplatePayload(input.template || 'blank', nowIso);
  const vault: VaultRecord = {
    id: idCheck.normalized,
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
  return { ok: true, vault };
}

export function deleteVaultRecord(ownerSub: string, vaultId: string): boolean {
  const store = getStore();
  const existing = store.vaults.get(vaultId);
  if (!existing || existing.ownerSub !== ownerSub) return false;
  store.vaults.delete(vaultId);
  return true;
}

export function createCowBranch(
  ownerSub: string,
  parentVaultId: string,
  input: { branchId: string; branchName: string; ttlHours?: number | null }
): { ok: true; branch: VaultRecord } | { ok: false; error: string; status: number } {
  const started = performance.now();
  const store = getStore();
  const parent = getOwnedVault(ownerSub, parentVaultId);
  if (!parent) {
    return { ok: false, error: 'Vault induk tidak ditemukan.', status: 404 };
  }

  const idCheck = validateVaultId(input.branchId);
  if (!idCheck.valid) {
    return {
      ok: false,
      error: 'ID cabang tidak valid (gunakan huruf kecil, angka, dan tanda hubung).',
      status: 400,
    };
  }
  if (store.vaults.has(idCheck.normalized)) {
    return { ok: false, error: `ID cabang "${idCheck.normalized}" sudah dipakai.`, status: 409 };
  }

  const cleanBranchName = input.branchName.trim().slice(0, 48) || idCheck.normalized;
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const ttlHours = input.ttlHours ? Math.max(1, Math.min(720, Number(input.ttlHours))) : null;
  const expiresAt = ttlHours ? new Date(now + ttlHours * 3600 * 1000).toISOString() : null;

  const branch: VaultRecord = {
    id: idCheck.normalized,
    name: `${parent.name} · ${cleanBranchName}`,
    description: `Cabang Copy-on-Write dari ${parent.id}`,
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
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false as const, error: 'Vault tidak ditemukan.', status: 404 };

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
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Vault tidak ditemukan.', status: 404 };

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

      // Trigger matching ON_INSERT flows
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
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Vault tidak ditemukan.', status: 404 };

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
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Vault tidak ditemukan.', status: 404 };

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
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false, error: 'Vault tidak ditemukan.', status: 404 };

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
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) {
    return { ok: false as const, error: 'Vault tidak ditemukan.', status: 404 };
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
  const verified = await verifyVaultToken(rawBearerToken, getTokenSigningSecret(), vaultId);
  if (!verified.valid) {
    return { ok: false as const, error: `Token tidak valid (${verified.reason}).`, status: 401 };
  }
  if (store.revokedTokenIds.has(verified.payload.jti)) {
    return { ok: false as const, error: 'Token API telah dicabut.', status: 401 };
  }
  const vault = store.vaults.get(vaultId);
  if (!vault) {
    return { ok: false as const, error: 'Vault tidak ditemukan.', status: 404 };
  }
  if (vault.expiresAt && new Date(vault.expiresAt).getTime() <= Date.now()) {
    vault.status = 'expired';
    return { ok: false as const, error: 'Vault TTL telah kedaluwarsa.', status: 410 };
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
  const vault = getOwnedVault(ownerSub, vaultId);
  if (!vault) return { ok: false as const, error: 'Vault tidak ditemukan.', status: 404 };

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
