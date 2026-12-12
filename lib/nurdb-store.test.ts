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
