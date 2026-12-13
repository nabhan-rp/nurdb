import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  activateNurAccount,
  createCowBranch,
  createProjectRecord,
  createVaultRecord,
  deleteNurAccount,
  exportNurVaultBundle,
  getNurAccountProfile,
  getOwnedVault,
  getReadOnlyUserSummaryForDashboard,
  isNurdbUuidTombstoned,
  listProjectsForOwner,
  listVaultSummaries,
  mintVaultApiToken,
  mutateVaultTable,
  runConsoleQuery,
  runPublicDataPlaneQuery,
  suspendNurAccount,
} from './nurdb-store';
import {
  setTestCloudflareBindings,
  type D1DatabaseLike,
  type D1PreparedStatementLike,
  type DurableObjectNamespaceLike,
  type KVNamespaceLike,
  type R2BucketLike,
} from './nurdb-d1';
import type { VaultRecord } from '@/shared/nurdb-core';

function createRealSqliteD1Adapter(): D1DatabaseLike {
  const sqlite = new DatabaseSync(':memory:');
  const wrapStmt = (query: string, bound: unknown[] = []): D1PreparedStatementLike => ({
    bind(...values: unknown[]) {
      return wrapStmt(query, values);
    },
    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const stmt = sqlite.prepare(query);
      const row = stmt.get(...(bound as never[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      if (colName) return (row[colName] as T) ?? null;
      return row as T;
    },
    async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
      const stmt = sqlite.prepare(query);
      const rows = stmt.all(...(bound as never[])) as T[];
      return { results: rows };
    },
    async run(): Promise<{ success?: boolean; meta?: Record<string, unknown> }> {
      const stmt = sqlite.prepare(query);
      stmt.run(...(bound as never[]));
      return { success: true };
    },
  });
  return {
    prepare(query: string) {
      return wrapStmt(query);
    },
  };
}

test('NurDB explicit activation, 3-tier Project->Apps, non-destructive Hold (423), and Delete+Tombstone', async () => {
  setTestCloudflareBindings(null);
  const ownerSub = `vz_user_lifecycle_${Date.now()}`;

  // 1. Fresh VZ Account is NOT auto-activated
  const initial = await getNurAccountProfile(ownerSub);
  assert.equal(initial.status, 'not_activated');
  assert.equal(initial.nurdbUuid, null);

  // Blocked from creating projects before activation
  const preProj = await createProjectRecord(ownerSub, { projectId: 'kedaikopi', name: 'Kedai Kopi' });
  assert.equal(preProj.ok, false);
  if (!preProj.ok) assert.equal(preProj.status, 403);

  // 2. Explicit 1-click Activation issues 8-char compact UUID & starts empty
  const activated = await activateNurAccount(ownerSub);
  assert.equal(activated.ok, true);
  assert.equal(activated.wasReactivated, false);
  const firstUuid = activated.account.nurdbUuid;
  assert.ok(firstUuid && /^[a-z0-9]{8,16}$/.test(firstUuid));
  assert.equal((await listProjectsForOwner(ownerSub)).length, 0);
  assert.equal((await listVaultSummaries(ownerSub)).length, 0);

  // 3. Create Project (`kedaikopi`) & App (`prod`) -> composite `<apps_id>-<project_id>-<nurdb_uuid>`
  const projRes = await createProjectRecord(ownerSub, {
    projectId: 'kedaikopi',
    name: 'Kedai Kopi Nusantara',
    description: 'Platform transaksi gerai',
  });
  assert.equal(projRes.ok, true);

  const appRes = await createVaultRecord(ownerSub, {
    appsId: 'prod',
    projectId: 'kedaikopi',
    name: 'Utama Produksi',
    mode: 'permanent',
    template: 'ecommerce',
  });
  assert.equal(appRes.ok, true);
  if (!appRes.ok) throw new Error('expected ok');
  const expectedCompositeId = `prod-kedaikopi-${firstUuid}`;
  assert.equal(appRes.vault.id, expectedCompositeId);
  assert.equal(appRes.vault.appsId, 'prod');
  assert.equal(appRes.vault.projectId, 'kedaikopi');
  assert.equal(appRes.vault.nurdbUuid, firstUuid);

  // Insert custom sentinel row to verify data survives Hold/Suspend
  const insertRes = await mutateVaultTable(ownerSub, expectedCompositeId, {
    type: 'insert_row',
    tableName: 'products',
    row: {
      id: 'prd_sentinel',
      sku: 'SNT-HOLD-01',
      title: 'Kopi Sentinel Tahan Hold',
      category: 'Uji',
      price_idr: 55000,
      stock: 99,
      attributes: { safe: true },
    },
  });
  assert.equal(insertRes.ok, true);

  // 4. CoW Branch appends suffix to apps_id in the SAME Project & UUID
  const branchRes = await createCowBranch(ownerSub, expectedCompositeId, {
    branchSuffix: 'pr-42',
    branchName: 'feat/promo-ramadan',
    ttlHours: 24,
  });
  assert.equal(branchRes.ok, true);
  if (!branchRes.ok) throw new Error('expected branch ok');
  assert.equal(branchRes.branch.id, `prod-pr-42-kedaikopi-${firstUuid}`);
  assert.equal(branchRes.branch.projectId, 'kedaikopi');
  assert.equal(branchRes.branch.nurdbUuid, firstUuid);

  // Mint API token & verify live Data Plane query returns 200
  const tokRes = await mintVaultApiToken(ownerSub, expectedCompositeId, {
    label: 'Backend Test',
    role: 'secret',
  });
  assert.equal(tokRes.ok, true);
  if (!tokRes.ok) throw new Error('expected token ok');

  const liveQuery = await runPublicDataPlaneQuery(
    expectedCompositeId,
    tokRes.rawToken,
    'SELECT id, title FROM products'
  );
  assert.equal(liveQuery.ok, true);
  if (liveQuery.ok) {
    assert.ok(liveQuery.result.rows.some((r) => r.id === 'prd_sentinel'));
  }

  // 5. Non-destructive Hold / Suspend: blocks Data Plane (HTTP 423) & Studio queries, KEEPS ALL DATA SAFE
  const suspRes = await suspendNurAccount(ownerSub);
  assert.equal(suspRes.ok, true);
  if (suspRes.ok) assert.equal(suspRes.account.status, 'suspended');

  const heldDataPlane = await runPublicDataPlaneQuery(
    expectedCompositeId,
    tokRes.rawToken,
    'SELECT id FROM products'
  );
  assert.equal(heldDataPlane.ok, false);
  if (!heldDataPlane.ok) {
    assert.equal(heldDataPlane.status, 423);
    assert.equal(heldDataPlane.code, 'SERVICE_SUSPENDED');
  }

  const heldConsole = await runConsoleQuery(ownerSub, expectedCompositeId, 'SELECT id FROM products');
  assert.equal(heldConsole.ok, false);
  if (!heldConsole.ok) assert.equal(heldConsole.status, 423);

  // Projects & vaults remain visible with suspended status
  assert.equal((await listProjectsForOwner(ownerSub)).length, 1);
  const suspendedSummaries = await listVaultSummaries(ownerSub, 'kedaikopi');
  assert.equal(suspendedSummaries.length, 2);
  assert.equal(suspendedSummaries[0].status, 'suspended');

  // 6. Reactivate from Hold -> EXACT SAME nurdb_uuid & ALL DATA INTACT
  const reactivated = await activateNurAccount(ownerSub);
  assert.equal(reactivated.ok, true);
  assert.equal(reactivated.wasReactivated, true);
  assert.equal(reactivated.account.nurdbUuid, firstUuid);

  const resumedQuery = await runPublicDataPlaneQuery(
    expectedCompositeId,
    tokRes.rawToken,
    'SELECT id, title FROM products'
  );
  assert.equal(resumedQuery.ok, true);
  if (resumedQuery.ok) {
    assert.ok(
      resumedQuery.result.rows.some((r) => r.id === 'prd_sentinel'),
      'Sentinel row must remain intact after Hold -> Reactivate'
    );
  }

  // 7. Delete NurDB Service Account ONLY -> wipes NurDB projects/DBs & permanently tombstones old UUID
  const delRes = await deleteNurAccount(ownerSub);
  assert.equal(delRes.ok, true);
  if (!delRes.ok) throw new Error('expected delete ok');
  assert.equal(delRes.tombstonedUuid, firstUuid);
  assert.equal(await isNurdbUuidTombstoned(firstUuid), true);
  assert.equal((await listProjectsForOwner(ownerSub)).length, 0);
  assert.equal((await listVaultSummaries(ownerSub)).length, 0);

  // Tombstoned UUID endpoint returns HTTP 410 Gone
  const deletedQuery = await runPublicDataPlaneQuery(
    expectedCompositeId,
    tokRes.rawToken,
    'SELECT id FROM products'
  );
  assert.equal(deletedQuery.ok, false);
  if (!deletedQuery.ok) {
    assert.equal(deletedQuery.status, 410);
    assert.equal(deletedQuery.code, 'ACCOUNT_DELETED');
  }

  // 8. Re-activating after NurDB account deletion ALWAYS issues a brand-new UUID (never reclaims tombstone)
  const reActivated = await activateNurAccount(ownerSub);
  assert.equal(reActivated.ok, true);
  assert.equal(reActivated.wasReactivated, false);
  assert.ok(reActivated.account.nurdbUuid);
  assert.notEqual(reActivated.account.nurdbUuid, firstUuid);
  assert.equal(await isNurdbUuidTombstoned(firstUuid), true);
});

test('Cloudflare D1 (NURDB_META_DB) Auto-DDL, KV (NURDB_TOKEN_KV) Hold/Tombstone sync, and Durable Object (NUR_VAULT) hydration persist cleanly across isolates', async () => {
  const db = createRealSqliteD1Adapter();
  const kvMap = new Map<string, string>();
  const kv: KVNamespaceLike = {
    async get(key) {
      return kvMap.get(key) ?? null;
    },
    async put(key, value) {
      kvMap.set(key, value);
    },
    async delete(key) {
      kvMap.delete(key);
    },
  };

  const r2Map = new Map<string, string>();
  const r2: R2BucketLike = {
    async put(key, value) {
      r2Map.set(key, typeof value === 'string' ? value : new TextDecoder().decode(value));
    },
    async delete(key) {
      r2Map.delete(key);
    },
  };

  const doStateMap = new Map<string, VaultRecord>();
  const doCalls: Array<{ vaultId: string; path: string; method: string }> = [];
  const vaultDo: DurableObjectNamespaceLike = {
    idFromName(name) {
      return name;
    },
    get(id) {
      const vaultId = String(id);
      return {
        async fetch(input, init) {
          const url = new URL(typeof input === 'string' ? input : input.toString());
          const method = init?.method || 'GET';
          doCalls.push({ vaultId, path: url.pathname, method });
          if (url.pathname === '/internal/init' && method === 'POST' && typeof init?.body === 'string') {
            doStateMap.set(vaultId, JSON.parse(init.body) as VaultRecord);
            return Response.json({ ok: true });
          }
          if (url.pathname === '/internal/state' && method === 'GET') {
            const current = doStateMap.get(vaultId);
            if (!current) return Response.json({ ok: false }, { status: 404 });
            return Response.json({ ok: true, vault: current });
          }
          if (url.pathname === '/internal/purge' && method === 'DELETE') {
            doStateMap.delete(vaultId);
            return Response.json({ ok: true });
          }
          return Response.json({ ok: true });
        },
      };
    },
  };

  setTestCloudflareBindings({
    db,
    kv,
    r2,
    vaultDo,
    cfEnv: { NURDB_TOKEN_SIGNING_SECRET: 'd1-test-token-signing-secret-32chars-min' },
  });

  try {
    const ownerSub = 'vzu_real_d1_isolate_test';

    // Isolate A activates NurDB
    const act = await activateNurAccount(ownerSub);
    assert.equal(act.ok, true);
    const uuid = act.account.nurdbUuid!;
    assert.match(uuid, /^[a-z0-9]{8,}$/);

    // Simulate a completely cold / different Cloudflare Worker isolate by wiping in-memory store
    delete (globalThis as unknown as { __nurdbStoreV2?: unknown }).__nurdbStoreV2;

    // Isolate B creates project `kucinglucu` — MUST succeed using D1!
    const proj = await createProjectRecord(ownerSub, {
      projectId: 'kucinglucu',
      name: 'empuk',
      description: 'hehee test',
    });
    assert.equal(proj.ok, true);

    // Isolate B creates database `utama` -> hydrates Durable Object `/internal/init`
    const vaultRes = await createVaultRecord(ownerSub, {
      appsId: 'utama',
      projectId: 'kucinglucu',
      name: 'Database Utama',
      mode: 'permanent',
      template: 'ecommerce',
    });
    assert.equal(vaultRes.ok, true);
    if (!vaultRes.ok) throw new Error('expected vault ok');
    const vaultId = `utama-kucinglucu-${uuid}`;
    assert.equal(vaultRes.vault.id, vaultId);
    assert.ok(doCalls.some((c) => c.vaultId === vaultId && c.path === '/internal/init'));

    // Simulate external write directly via `https://*.nurdb.tech` mutating NurVaultDO
    const liveDoVault = structuredClone(doStateMap.get(vaultId)!);
    liveDoVault.tables[0].rows.unshift({
      id: 'prd_edge_live',
      sku: 'EDGE-DO-01',
      title: 'Ditulis dari *.nurdb.tech',
      category: 'Live',
      price_idr: 77000,
      stock: 7,
      attributes: { edge: true },
    });
    liveDoVault.updatedAt = new Date(Date.now() + 5000).toISOString();
    doStateMap.set(vaultId, liveDoVault);

    // Control Plane reconciles fresh row from NurVaultDO automatically
    const reconciled = await getOwnedVault(ownerSub, vaultId);
    assert.ok(reconciled?.tables[0].rows.some((r) => r.id === 'prd_edge_live'));

    // Export archives `.nur` snapshot into R2 bucket `NURDB_SNAPSHOTS_R2`
    const exported = await exportNurVaultBundle(ownerSub, vaultId);
    assert.ok(exported);
    assert.ok(r2Map.has(`snapshots/${ownerSub}/${vaultId}.nur`));

    // Read-only `vzdashboard` user-summary reflects D1 metrics cleanly
    const dashSummary = await getReadOnlyUserSummaryForDashboard(ownerSub);
    assert.equal(dashSummary.service, 'vznurdb');
    assert.equal(dashSummary.active, true);
    assert.equal(dashSummary.nurdbUuid, uuid);
    assert.equal(dashSummary.projectCount, 1);
    assert.equal(dashSummary.databaseCount, 1);
    assert.ok(dashSummary.totalRows >= 6);

    // Mint token & verify D1-backed Data Plane query works
    const tok = await mintVaultApiToken(ownerSub, vaultId, { label: 'App Key', role: 'secret' });
    assert.equal(tok.ok, true);
    if (!tok.ok) throw new Error('expected token ok');

    const q1 = await runPublicDataPlaneQuery(vaultId, tok.rawToken, 'SELECT id FROM products');
    assert.equal(q1.ok, true);

    // Hold account -> sets KV `hold:<uuid>` and returns 423 while preserving D1 data
    const hold = await suspendNurAccount(ownerSub);
    assert.equal(hold.ok, true);
    assert.ok(kvMap.has(`hold:${uuid}`));

    const qHeld = await runPublicDataPlaneQuery(vaultId, tok.rawToken, 'SELECT id FROM products');
    assert.equal(qHeld.ok, false);
    if (!qHeld.ok) assert.equal(qHeld.status, 423);

    // Reactivate -> removes KV `hold:<uuid>` and keeps exact UUID + data
    const resume = await activateNurAccount(ownerSub);
    assert.equal(resume.wasReactivated, true);
    assert.equal(resume.account.nurdbUuid, uuid);
    assert.equal(kvMap.has(`hold:${uuid}`), false);

    // Delete NurDB account -> tombstones UUID in D1 + KV, revokes token in KV, purges DO & R2
    const del = await deleteNurAccount(ownerSub);
    assert.equal(del.ok, true);
    assert.equal(await isNurdbUuidTombstoned(uuid), true);
    assert.ok(kvMap.has(`tombstone:${uuid}`));
    assert.ok(kvMap.has(`revoked:${tok.token.id}`));
    assert.ok(doCalls.some((c) => c.vaultId === vaultId && c.path === '/internal/purge'));
    assert.equal(r2Map.has(`snapshots/${ownerSub}/${vaultId}.nur`), false);
    assert.equal((await listProjectsForOwner(ownerSub)).length, 0);
  } finally {
    setTestCloudflareBindings(null);
  }
});

test('Option A: Real Native SQLite NurVaultDO (1 DO per vault) + Thin D1 Catalog (zero payload_json in D1) + Legacy Migration', async () => {
  const { NurVaultDO } = await import('../engine/src/vault-do');
  const d1Sqlite = new DatabaseSync(':memory:');
  const wrapD1 = (query: string, bound: unknown[] = []): D1PreparedStatementLike => ({
    bind(...values: unknown[]) {
      return wrapD1(query, values);
    },
    async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
      const row = d1Sqlite.prepare(query).get(...(bound as never[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      if (colName) return (row[colName] as T) ?? null;
      return row as T;
    },
    async all<T = Record<string, unknown>>(): Promise<{ results?: T[] }> {
      return { results: d1Sqlite.prepare(query).all(...(bound as never[])) as T[] };
    },
    async run(): Promise<{ success?: boolean }> {
      d1Sqlite.prepare(query).run(...(bound as never[]));
      return { success: true };
    },
  });
  const db: D1DatabaseLike = { prepare: (q) => wrapD1(q) };

  const doInstances = new Map<
    string,
    {
      sqlite: DatabaseSync;
      kv: Map<string, unknown>;
      instance: InstanceType<typeof NurVaultDO>;
    }
  >();

  const getOrCreateDo = (vaultId: string) => {
    let entry = doInstances.get(vaultId);
    if (!entry) {
      const sqlite = new DatabaseSync(':memory:');
      const kv = new Map<string, unknown>();
      const state = {
        storage: {
          sql: {
            exec(query: string, ...bindings: unknown[]) {
              const stmt = sqlite.prepare(query);
              const trimmed = query.trim().toUpperCase();
              if (trimmed.startsWith('SELECT') || trimmed.startsWith('PRAGMA')) {
                const rows = stmt.all(...(bindings as never[])) as Record<string, unknown>[];
                return {
                  toArray: () => rows,
                  one: () => rows[0] ?? {},
                };
              }
              stmt.run(...(bindings as never[]));
              return { toArray: () => [] };
            },
            get databaseSize() {
              const row = sqlite.prepare('PRAGMA page_count').get() as { page_count?: number } | undefined;
              const pageSize = sqlite.prepare('PRAGMA page_size').get() as { page_size?: number } | undefined;
              return (row?.page_count ?? 1) * (pageSize?.page_size ?? 4096);
            },
          },
          transactionSync<T>(closure: () => T): T {
            sqlite.exec('BEGIN');
            try {
              const res = closure();
              sqlite.exec('COMMIT');
              return res;
            } catch (err) {
              sqlite.exec('ROLLBACK');
              throw err;
            }
          },
          async get<T>(key: string): Promise<T | undefined> {
            return kv.get(key) as T | undefined;
          },
          async put(key: string, value: unknown): Promise<void> {
            kv.set(key, value);
          },
          async delete(key: string): Promise<boolean> {
            return kv.delete(key);
          },
          async deleteAll(): Promise<void> {
            kv.clear();
          },
          async setAlarm(): Promise<void> {},
          async deleteAlarm(): Promise<void> {},
        },
      };
      const engineEnv = {
        NUR_VAULT: vaultDo,
        NURDB_TOKEN_SIGNING_SECRET: 'native-do-sqlite-test-secret-32chars',
      };
      entry = {
        sqlite,
        kv,
        instance: new NurVaultDO(state, engineEnv),
      };
      doInstances.set(vaultId, entry);
    }
    return entry;
  };

  const vaultDo: DurableObjectNamespaceLike = {
    idFromName(name) {
      return name;
    },
    get(id) {
      const vaultId = String(id);
      return {
        async fetch(input, init) {
          const entry = getOrCreateDo(vaultId);
          const req = new Request(typeof input === 'string' ? input : input.toString(), init);
          return entry.instance.fetch(req);
        },
      };
    },
  };

  setTestCloudflareBindings({
    db,
    vaultDo,
    cfEnv: { NURDB_TOKEN_SIGNING_SECRET: 'native-do-sqlite-test-secret-32chars' },
  });

  try {
    const ownerSub = 'vzu_native_do_sqlite_owner';
    const act = await activateNurAccount(ownerSub);
    const uuid = act.account.nurdbUuid!;

    const proj = await createProjectRecord(ownerSub, {
      projectId: 'kucingmeong',
      name: 'Kucing Meong',
    });
    assert.equal(proj.ok, true);

    const created = await createVaultRecord(ownerSub, {
      appsId: 'garong',
      projectId: 'kucingmeong',
      name: 'Garong Primary',
      mode: 'permanent',
      template: 'ecommerce',
    });
    assert.equal(created.ok, true);
    if (!created.ok) throw new Error('expected vault created');
    const vaultId = created.vault.id;
    assert.equal(vaultId, `garong-kucingmeong-${uuid}`);

    // 1. Verify D1 master `nurdb_vaults` is THIN CATALOG ONLY (`payload_json === ''`!)
    const d1Row = d1Sqlite
      .prepare('SELECT payload_json, table_count, row_count, storage_bytes FROM nurdb_vaults WHERE id = ?')
      .get(vaultId) as { payload_json: string; table_count: number; row_count: number; storage_bytes: number };
    assert.equal(d1Row.payload_json, '', 'D1 master must NOT store table rows/payload_json when NUR_VAULT DO is bound');
    assert.equal(d1Row.table_count, 2);
    assert.ok(d1Row.row_count >= 5);
    assert.ok(d1Row.storage_bytes > 0);

    // 2. Verify Native DO SQLite normalized tables inside this isolated vault DO
    const doEntry = doInstances.get(vaultId);
    assert.ok(doEntry, 'Expected dedicated NurVaultDO instance for this vault');
    const doTableCount = doEntry.sqlite.prepare('SELECT COUNT(*) as cnt FROM _nur_tables').get() as { cnt: number };
    const doRowCount = doEntry.sqlite.prepare('SELECT COUNT(*) as cnt FROM _nur_rows').get() as { cnt: number };
    assert.equal(doTableCount.cnt, 2);
    assert.equal(doRowCount.cnt, d1Row.row_count);

    // 3. Insert row via Control Plane -> persists in DO SQLite, D1 payload_json stays ''
    const ins = await mutateVaultTable(ownerSub, vaultId, {
      type: 'insert_row',
      tableName: 'products',
      row: {
        id: 'prd_native_01',
        sku: 'NAT-01',
        title: 'Kopi Native SQLite DO',
        category: 'Beans',
        price_idr: 88000,
        stock: 15,
        attributes: { isolated: true },
      },
    });
    assert.equal(ins.ok, true);

    const d1AfterInsert = d1Sqlite
      .prepare('SELECT payload_json, row_count FROM nurdb_vaults WHERE id = ?')
      .get(vaultId) as { payload_json: string; row_count: number };
    assert.equal(d1AfterInsert.payload_json, '');
    assert.equal(d1AfterInsert.row_count, d1Row.row_count + 1);

    const doRowAfterInsert = doEntry.sqlite
      .prepare('SELECT row_json FROM _nur_rows WHERE table_name = ? AND row_id LIKE ?')
      .get('products', 'pk:prd_native_01:%') as { row_json: string } | undefined;
    assert.ok(doRowAfterInsert);
    assert.equal(JSON.parse(doRowAfterInsert.row_json).title, 'Kopi Native SQLite DO');

    // 4. CoW branch spawns a SECOND completely isolated NurVaultDO SQLite instance
    const branchRes = await createCowBranch(ownerSub, vaultId, {
      branchSuffix: 'staging',
      branchName: 'staging',
      ttlHours: 12,
    });
    assert.equal(branchRes.ok, true);
    if (!branchRes.ok) throw new Error('expected branch created');
    const branchId = branchRes.branch.id;
    assert.notEqual(branchId, vaultId);
    assert.ok(doInstances.has(branchId), 'CoW branch must have its own isolated NurVaultDO');

    // Mutate branch and verify parent DO is untouched
    await mutateVaultTable(ownerSub, branchId, {
      type: 'insert_row',
      tableName: 'products',
      row: {
        id: 'prd_branch_only',
        sku: 'BR-01',
        title: 'Khusus Staging',
        category: 'Test',
        price_idr: 1000,
        stock: 1,
        attributes: {},
      },
    });
    const parentCheck = doEntry.sqlite
      .prepare('SELECT COUNT(*) as cnt FROM _nur_rows WHERE row_id LIKE ?')
      .get('pk:prd_branch_only:%') as { cnt: number };
    assert.equal(parentCheck.cnt, 0, 'Parent DO must stay strictly isolated from branch writes');

    // 5. Seamless Legacy D1 `payload_json` Auto-Migration (pre-upgrade production vault)
    const legacyVaultId = `legacy-kucingmeong-${uuid}`;
    const legacySnapshot: VaultRecord = structuredClone(created.vault);
    legacySnapshot.id = legacyVaultId;
    legacySnapshot.appsId = 'legacy';
    legacySnapshot.name = 'Legacy Pre-Upgrade Vault';
    legacySnapshot.tables[0].rows.push({
      id: 'prd_legacy_survive',
      sku: 'LEG-99',
      title: 'Baris Lama Dari D1',
      category: 'Migrated',
      price_idr: 42000,
      stock: 5,
      attributes: { legacy: true },
    });
    d1Sqlite
      .prepare(
        `INSERT INTO nurdb_vaults
          (id, apps_id, project_id, nurdb_uuid, owner_sub, name, mode, branch_name, payload_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        legacyVaultId,
        'legacy',
        'kucingmeong',
        uuid,
        ownerSub,
        'Legacy Pre-Upgrade Vault',
        'permanent',
        'main',
        JSON.stringify(legacySnapshot),
        legacySnapshot.createdAt,
        legacySnapshot.updatedAt
      );

    // Reading legacy vault auto-migrates it into its own Native DO SQLite & clears D1 payload_json
    const migrated = await getOwnedVault(ownerSub, legacyVaultId);
    assert.ok(migrated);
    assert.ok(migrated.tables[0].rows.some((r) => r.id === 'prd_legacy_survive'));
    assert.ok(doInstances.has(legacyVaultId));
    const legacyD1After = d1Sqlite
      .prepare('SELECT payload_json, row_count FROM nurdb_vaults WHERE id = ?')
      .get(legacyVaultId) as { payload_json: string; row_count: number };
    assert.equal(legacyD1After.payload_json, '', 'Legacy D1 payload_json must be cleared after DO SQLite hydration');
    assert.equal(legacyD1After.row_count, migrated.tables.reduce((acc, t) => acc + t.rows.length, 0));

    // 6. Legacy KV `vault_state` inside NurVaultDO auto-migrates to `_nur_*` SQLite tables
    const legacyKvVaultId = `kvold-kucingmeong-${uuid}`;
    const kvDoEntry = getOrCreateDo(legacyKvVaultId);
    const kvSnapshot: VaultRecord = structuredClone(created.vault);
    kvSnapshot.id = legacyKvVaultId;
    kvSnapshot.appsId = 'kvold';
    kvDoEntry.kv.set('vault_state', kvSnapshot);

    const kvReadRes = await kvDoEntry.instance.fetch(
      new Request('https://nurvault.internal/internal/state', {
        headers: { 'x-nurdb-internal': '1' },
      })
    );
    assert.equal(kvReadRes.status, 200);
    const kvJson = (await kvReadRes.json()) as { ok: boolean; storageEngine?: string; vault?: VaultRecord };
    assert.equal(kvJson.ok, true);
    assert.equal(kvJson.storageEngine, 'do_sqlite');
    assert.equal(kvDoEntry.kv.has('vault_state'), false, 'Legacy KV key must be removed after SQLite migration');
    const migratedRows = kvDoEntry.sqlite.prepare('SELECT COUNT(*) as cnt FROM _nur_rows').get() as { cnt: number };
    assert.ok(migratedRows.cnt >= 5);
  } finally {
    setTestCloudflareBindings(null);
  }
});

test('Project IAM & RBAC: owner, superadmin, admin, users, granular permission selector, and anti-privilege-escalation', async () => {
  const {
    listProjectMembers,
    upsertProjectMember,
    updateProjectMemberById,
    removeProjectMemberById,
  } = await import('./nurdb-store');

  const db = createRealSqliteD1Adapter();
  setTestCloudflareBindings({
    db,
    cfEnv: { NURDB_TOKEN_SIGNING_SECRET: 'rbac-test-signing-secret-32chars-min' },
  });

  try {
    const owner = { sub: 'vzu_owner_1', email: 'owner@vz.gay', name: 'Pemilik Utama' };
    const superAdmin = { sub: 'vzu_sa_2', email: 'superadmin@vz.gay', name: 'Lead Superadmin' };
    const admin = { sub: 'vzu_adm_3', email: 'admin@vz.gay', name: 'Ops Admin' };
    const memberUser = { sub: 'vzu_usr_4', email: 'analyst@vz.gay', name: 'Analis Data' };

    // Only owner activates NurDB — collaborators do NOT need personal activation to collaborate!
    const act = await activateNurAccount(owner.sub);
    assert.equal(act.ok, true);
    const proj = await createProjectRecord(owner, {
      projectId: 'tokonusantara',
      name: 'Toko Nusantara',
    });
    assert.equal(proj.ok, true);

    const v1 = await createVaultRecord(owner, {
      appsId: 'utama',
      projectId: 'tokonusantara',
      name: 'DB Utama',
      mode: 'permanent',
      template: 'ecommerce',
    });
    assert.equal(v1.ok, true);
    if (!v1.ok) throw new Error('expected v1');
    const vaultId = v1.vault.id;

    // 1. Owner invites superadmin, admin, and read-only users collaborator
    const addSa = await upsertProjectMember(owner, 'tokonusantara', {
      email: superAdmin.email,
      displayName: superAdmin.name,
      role: 'superadmin',
    });
    assert.equal(addSa.ok, true);

    const addAdm = await upsertProjectMember(owner, 'tokonusantara', {
      email: admin.email,
      displayName: admin.name,
      role: 'admin',
      // Attempt to sneak `project.delete` into admin role -> MUST be stripped by normalizeProjectPermissions
      permissions: ['project.view', 'vault.create', 'data.read', 'data.write', 'iam.manage', 'project.delete'],
    });
    assert.equal(addAdm.ok, true);
    if (!addAdm.ok) throw new Error('expected admin added');
    assert.equal(
      addAdm.member.permissions.includes('project.delete'),
      false,
      'Non-superadmin role must never retain project.delete permission'
    );

    const addUsr = await upsertProjectMember(owner, 'tokonusantara', {
      email: memberUser.email,
      displayName: memberUser.name,
      role: 'users',
      // Default users permissions: project.view, data.read, query.select
    });
    assert.equal(addUsr.ok, true);
    if (!addUsr.ok) throw new Error('expected user added');

    // 2. Unactivated collaborator sees shared project & vaults immediately via email binding
    const userProjects = await listProjectsForOwner(memberUser);
    assert.equal(userProjects.length, 1);
    assert.equal(userProjects[0].projectId, 'tokonusantara');
    assert.equal(userProjects[0].isShared, true);
    assert.equal(userProjects[0].accessRole, 'users');

    const userVaults = await listVaultSummaries(memberUser, 'tokonusantara');
    assert.equal(userVaults.length, 1);
    assert.equal(userVaults[0].id, vaultId);

    // 3. `users` (read-only) can run SELECT, but is BLOCKED (403) from writes, DDL, vault creation, tokens, IAM
    const selOk = await runConsoleQuery(memberUser, vaultId, 'SELECT id, title FROM products');
    assert.equal(selOk.ok, true);

    const insBlocked = await mutateVaultTable(memberUser, vaultId, {
      type: 'insert_row',
      tableName: 'products',
      row: { id: 'p_x', sku: 'X', title: 'Blocked', category: 'X', price_idr: 100, stock: 1, attributes: {} },
    });
    assert.equal(insBlocked.ok, false);
    if (!insBlocked.ok) assert.equal(insBlocked.status, 403);

    const createVaultBlocked = await createVaultRecord(memberUser, {
      appsId: 'rogue',
      projectId: 'tokonusantara',
      projectOwnerSub: owner.sub,
      name: 'Rogue DB',
      mode: 'permanent',
      template: 'blank',
    });
    assert.equal(createVaultBlocked.ok, false);
    if (!createVaultBlocked.ok) assert.equal(createVaultBlocked.status, 403);

    const tokenBlocked = await mintVaultApiToken(memberUser, vaultId, { label: 'Bad Key', role: 'secret' });
    assert.equal(tokenBlocked.ok, false);
    if (!tokenBlocked.ok) assert.equal(tokenBlocked.status, 403);

    const iamBlocked = await upsertProjectMember(memberUser, 'tokonusantara', {
      email: 'someone@vz.gay',
      role: 'users',
    });
    assert.equal(iamBlocked.ok, false);
    if (!iamBlocked.ok) assert.equal(iamBlocked.status, 403);

    // 4. Granular Permission Selector: Grant `data.write` ONLY to `memberUser` -> unlocks INSERT, still blocks DDL
    const grantWrite = await updateProjectMemberById(admin, 'tokonusantara', addUsr.member.id, {
      permissions: ['project.view', 'data.read', 'data.write', 'query.select'],
      projectOwnerSub: owner.sub,
    });
    assert.equal(grantWrite.ok, true);

    const insNowAllowed = await mutateVaultTable(memberUser, vaultId, {
      type: 'insert_row',
      tableName: 'products',
      row: {
        id: 'p_collab_ok',
        sku: 'COL-01',
        title: 'Ditulis Kolaborator',
        category: 'Tim',
        price_idr: 25000,
        stock: 4,
        attributes: {},
      },
    });
    assert.equal(insNowAllowed.ok, true);

    const ddlStillBlocked = await mutateVaultTable(memberUser, vaultId, {
      type: 'create_table',
      tableName: 'forbidden_table',
      columns: [{ name: 'id', type: 'TEXT', primaryKey: true }],
    });
    assert.equal(ddlStillBlocked.ok, false);
    if (!ddlStillBlocked.ok) assert.equal(ddlStillBlocked.status, 403);

    // 5. Anti-Privilege-Escalation: `admin` CANNOT invite or edit `superadmin`
    const escalateNew = await upsertProjectMember(admin, 'tokonusantara', {
      email: 'hacker@vz.gay',
      role: 'superadmin',
      projectOwnerSub: owner.sub,
    });
    assert.equal(escalateNew.ok, false);
    if (!escalateNew.ok) assert.equal(escalateNew.status, 403);

    if (!addSa.ok) throw new Error('expected sa');
    const editSaByAdmin = await updateProjectMemberById(admin, 'tokonusantara', addSa.member.id, {
      role: 'users',
      projectOwnerSub: owner.sub,
    });
    assert.equal(editSaByAdmin.ok, false);
    if (!editSaByAdmin.ok) assert.equal(editSaByAdmin.status, 403);

    // 6. `admin` CAN create a new database in the shared project under the owner's `nurdb_uuid`
    const sharedVaultByAdmin = await createVaultRecord(admin, {
      appsId: 'kasir',
      projectId: 'tokonusantara',
      projectOwnerSub: owner.sub,
      name: 'DB Kasir Cabang',
      mode: 'permanent',
      template: 'blank',
    });
    assert.equal(sharedVaultByAdmin.ok, true);
    if (!sharedVaultByAdmin.ok) throw new Error('expected admin vault ok');
    assert.equal(sharedVaultByAdmin.vault.nurdbUuid, act.account.nurdbUuid);
    assert.equal(sharedVaultByAdmin.vault.ownerSub, owner.sub);

    // 7. `superadmin` CAN manage `admin` & list members, then revoke `memberUser`
    const membersList = await listProjectMembers(superAdmin, 'tokonusantara', owner.sub);
    assert.equal(membersList.ok, true);
    if (membersList.ok) {
      assert.equal(membersList.members.length, 3);
    }

    const revoked = await removeProjectMemberById(superAdmin, 'tokonusantara', addUsr.member.id, owner.sub);
    assert.equal(revoked.ok, true);

    // Revoked user immediately loses visibility & access (404 avoids vault enumeration)
    assert.equal((await listProjectsForOwner(memberUser)).length, 0);
    const postRevokeRead = await runConsoleQuery(memberUser, vaultId, 'SELECT id FROM products');
    assert.equal(postRevokeRead.ok, false);
    if (!postRevokeRead.ok) assert.equal(postRevokeRead.status, 404);
  } finally {
    setTestCloudflareBindings(null);
  }
});

test('NurVaultDO Cost & Security Guards: WebSocket Hibernation auto-response, connection cap (429), ghost rejection (404), payload cap (1009), and zero-rewrite SELECT metrics', async () => {
  const { NurVaultDO } = await import('../engine/src/vault-do');
  const sqlite = new DatabaseSync(':memory:');
  const executedWriteSql: string[] = [];
  const acceptedSockets: Array<{
    tags?: string[];
    sent: string[];
    closed?: { code?: number; reason?: string };
    send(msg: string): void;
    close(code?: number, reason?: string): void;
  }> = [];
  let autoResponsePair: { req: string; res: string } | null = null;

  class MockPair {
    req: string;
    res: string;
    constructor(req: string, res: string) {
      this.req = req;
      this.res = res;
    }
  }
  class MockWebSocketPair {
    0: Record<string, unknown>;
    1: Record<string, unknown>;
    constructor() {
      const makeSock = () => ({
        sent: [] as string[],
        closed: undefined as { code?: number; reason?: string } | undefined,
        send(msg: string) {
          this.sent.push(msg);
        },
        close(code?: number, reason?: string) {
          this.closed = { code, reason };
        },
      });
      this[0] = makeSock();
      this[1] = makeSock();
    }
  }

  const g = globalThis as unknown as {
    WebSocketRequestResponsePair?: typeof MockPair;
    WebSocketPair?: typeof MockWebSocketPair;
  };
  const prevPair = g.WebSocketRequestResponsePair;
  const prevWsPair = g.WebSocketPair;
  g.WebSocketRequestResponsePair = MockPair;
  g.WebSocketPair = MockWebSocketPair;

  try {
    const state = {
      storage: {
        sql: {
          exec(query: string, ...bindings: unknown[]) {
            const trimmed = query.trim().toUpperCase();
            if (!trimmed.startsWith('SELECT') && !trimmed.startsWith('PRAGMA') && !trimmed.startsWith('CREATE')) {
              executedWriteSql.push(trimmed);
            }
            const stmt = sqlite.prepare(query);
            if (trimmed.startsWith('SELECT') || trimmed.startsWith('PRAGMA')) {
              const rows = stmt.all(...(bindings as never[])) as Record<string, unknown>[];
              return { toArray: () => rows, one: () => rows[0] ?? {} };
            }
            stmt.run(...(bindings as never[]));
            return { toArray: () => [] };
          },
          databaseSize: 4096,
        },
        transactionSync<T>(closure: () => T): T {
          sqlite.exec('BEGIN');
          try {
            const res = closure();
            sqlite.exec('COMMIT');
            return res;
          } catch (err) {
            sqlite.exec('ROLLBACK');
            throw err;
          }
        },
        async get<T>(): Promise<T | undefined> {
          return undefined;
        },
        async put(): Promise<void> {},
        async delete(): Promise<boolean> {
          return true;
        },
        async deleteAll(): Promise<void> {},
        async setAlarm(): Promise<void> {},
        async deleteAlarm(): Promise<void> {},
      },
      setWebSocketAutoResponse(pair: unknown) {
        autoResponsePair = pair as { req: string; res: string };
      },
      acceptWebSocket(ws: WebSocket, tags?: string[]) {
        const s = ws as unknown as (typeof acceptedSockets)[number];
        s.tags = tags;
        acceptedSockets.push(s);
      },
      getWebSockets() {
        return acceptedSockets.filter((s) => !s.closed) as unknown as WebSocket[];
      },
    };

    const doInstance = new NurVaultDO(state, {
      NUR_VAULT: {
        idFromName: (n) => n,
        get: () => ({ fetch: async () => new Response('ok') }),
      },
      NURDB_MAX_WS_CONNECTIONS: '2',
    });

    // 1. Constructor registers zero-billing ping->pong auto-response for WebSocket Hibernation
    assert.ok(autoResponsePair, 'NurVaultDO must register WebSocketRequestResponsePair auto-response');
    assert.equal((autoResponsePair as { req: string; res: string }).req, 'ping');
    assert.equal((autoResponsePair as { req: string; res: string }).res, 'pong');

    // 2. WebSocket upgrade against uninitialized/ghost vault is rejected BEFORE accepting socket (404)
    const ghostWsRes = await doInstance.fetch(
      new Request('https://ghost-proj-abcd1234.nurdb.tech/ws', {
        headers: { Upgrade: 'websocket', 'X-NurDB-Vault-Id': 'ghost-proj-abcd1234' },
      })
    );
    assert.equal(ghostWsRes.status, 404);
    assert.equal(acceptedSockets.length, 0);

    // Hydrate a real vault via /internal/init
    const sampleVault: VaultRecord = {
      id: 'app-proj-abcd1234',
      appsId: 'app',
      projectId: 'proj',
      nurdbUuid: 'abcd1234',
      name: 'Cost Guard Vault',
      description: '',
      ownerSub: 'vzu_cost_guard',
      mode: 'permanent',
      status: 'active',
      regionLabel: 'Asia Tenggara',
      parentVaultId: null,
      branchName: 'main',
      cowForkMs: null,
      expiresAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metrics: { rowsRead: 0, rowsWritten: 0, queriesRun: 0, storageBytes: 0 },
      tokens: [],
      dialectEnabled: false,
      dialectRules: [],
      relations: [],
      flows: [],
      tables: [
        {
          name: 'items',
          description: '',
          columns: [
            { name: 'id', type: 'TEXT', primaryKey: true },
            { name: 'title', type: 'TEXT' },
          ],
          rows: [
            { id: 'i1', title: 'Satu' },
            { id: 'i2', title: 'Dua' },
          ],
          policy: { publicRead: true, publicWrite: false, maxRowsPerQuery: 100 },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    };

    const initRes = await doInstance.fetch(
      new Request('https://nurvault.internal/internal/init', {
        method: 'POST',
        headers: { 'X-NurDB-Internal': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify(sampleVault),
      })
    );
    assert.equal(initRes.status, 200);

    // 3. SELECT query MUST update ONLY `_nur_meta` (ZERO DELETE/INSERT on `_nur_rows`!)
    executedWriteSql.length = 0;
    const selectRes = await doInstance.fetch(
      new Request('https://app-proj-abcd1234.nurdb.tech/v1/query', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-NurDB-Vault-Id': 'app-proj-abcd1234',
          'X-NurDB-Token-Role': 'secret',
        },
        body: JSON.stringify({ sql: 'SELECT id, title FROM items' }),
      })
    );
    assert.equal(selectRes.status, 200);
    assert.equal(executedWriteSql.length, 1, 'SELECT should perform exactly 1 lightweight _nur_meta write');
    assert.ok(executedWriteSql[0].includes('_NUR_META'));
    assert.equal(
      executedWriteSql.some((s) => s.includes('_NUR_ROWS') || s.includes('DELETE FROM')),
      false,
      'SELECT must NEVER rewrite _nur_rows'
    );

    // 4. WebSocket connection limit (`NURDB_MAX_WS_CONNECTIONS = 2`) blocks 3rd socket with 429
    // Note: Standard Node Response constructor rejects status 101 (unlike workerd), so we simulate
    // 2 already-accepted sockets in the hibernated pool and verify the 3rd upgrade hits 429 cleanly.
    const sock1 = new MockWebSocketPair()[1] as unknown as WebSocket;
    const sock2 = new MockWebSocketPair()[1] as unknown as WebSocket;
    state.acceptWebSocket(sock1, ['publishable']);
    state.acceptWebSocket(sock2, ['publishable']);

    const cappedWsRes = await doInstance.fetch(
      new Request('https://app-proj-abcd1234.nurdb.tech/ws', {
        headers: { Upgrade: 'websocket', 'X-NurDB-Vault-Id': 'app-proj-abcd1234' },
      })
    );
    assert.equal(cappedWsRes.status, 429);
    const capBody = (await cappedWsRes.json()) as { code?: string };
    assert.equal(capBody.code, 'WS_LIMIT_EXCEEDED');

    // 5. webSocketMessage closes oversized (>4KB) abusive payload with 1009, replies pong on ping
    doInstance.webSocketMessage(sock1, 'ping');
    assert.deepEqual(acceptedSockets[0].sent, ['pong']);
    doInstance.webSocketMessage(sock1, 'x'.repeat(5000));
    assert.equal(acceptedSockets[0].closed?.code, 1009);

    // 6. Purging vault closes all remaining open hibernated WebSockets (1001)
    const purgeRes = await doInstance.fetch(
      new Request('https://nurvault.internal/internal/purge', {
        method: 'DELETE',
        headers: { 'X-NurDB-Internal': '1', 'X-NurDB-Vault-Id': 'app-proj-abcd1234' },
      })
    );
    assert.equal(purgeRes.status, 200);
    assert.equal(acceptedSockets[1].closed?.code, 1001);
  } finally {
    g.WebSocketRequestResponsePair = prevPair;
    g.WebSocketPair = prevWsPair;
  }
});

test('Blank/Clean template creates truly empty 0-table database while Starter template seeds 1 items table', async () => {
  const db = createRealSqliteD1Adapter();
  setTestCloudflareBindings({
    db,
    cfEnv: { NURDB_TOKEN_SIGNING_SECRET: 'blank-clean-test-secret-32chars-min' },
  });

  try {
    const ownerSub = `vzu_blank_clean_${Date.now()}`;
    const act = await activateNurAccount(ownerSub);
    assert.equal(act.ok, true);

    const proj = await createProjectRecord(ownerSub, {
      projectId: 'bersih',
      name: 'Project Bersih',
    });
    assert.equal(proj.ok, true);

    // 1. Blank/Clean vault -> strictly 0 tables, 0 rows, 0 relations, 0 flows
    const blankRes = await createVaultRecord(ownerSub, {
      appsId: 'kosong',
      projectId: 'bersih',
      name: 'Database Bersih',
      mode: 'permanent',
      template: 'blank',
    });
    assert.equal(blankRes.ok, true);
    if (!blankRes.ok) throw new Error('expected blank vault ok');
    assert.equal(blankRes.vault.tables.length, 0);
    assert.equal(blankRes.vault.relations.length, 0);
    assert.equal(blankRes.vault.flows.length, 0);

    // Reload from store & verify summary reports 0 tables, 0 rows
    const summaries = await listVaultSummaries(ownerSub, 'bersih');
    const blankSummary = summaries.find((s) => s.id === blankRes.vault.id);
    assert.ok(blankSummary);
    assert.equal(blankSummary.tableCount, 0);
    assert.equal(blankSummary.rowCount, 0);

    // Create first table on the blank database via console SQL & inspect
    const createSqlRes = await runConsoleQuery(
      ownerSub,
      blankRes.vault.id,
      'CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT);'
    );
    assert.equal(createSqlRes.ok, true);

    const afterCreate = await getOwnedVault(ownerSub, blankRes.vault.id);
    assert.ok(afterCreate);
    assert.equal(afterCreate.tables.length, 1);
    assert.equal(afterCreate.tables[0].name, 'notes');
    assert.equal(afterCreate.tables[0].rows.length, 0);

    // 2. Starter template -> explicitly seeds 1 items table with 1 starter row
    const starterRes = await createVaultRecord(ownerSub, {
      appsId: 'starter1',
      projectId: 'bersih',
      name: 'Database Starter',
      mode: 'permanent',
      template: 'starter',
    });
    assert.equal(starterRes.ok, true);
    if (!starterRes.ok) throw new Error('expected starter vault ok');
    assert.equal(starterRes.vault.tables.length, 1);
    assert.equal(starterRes.vault.tables[0].name, 'items');
    assert.equal(starterRes.vault.tables[0].rows.length, 1);
  } finally {
    setTestCloudflareBindings(null);
  }
});


