import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateNurAccount,
  createCowBranch,
  createProjectRecord,
  createVaultRecord,
  deleteNurAccount,
  getNurAccountProfile,
  isNurdbUuidTombstoned,
  listProjectsForOwner,
  listVaultSummaries,
  mintVaultApiToken,
  mutateVaultTable,
  runConsoleQuery,
  runPublicDataPlaneQuery,
  suspendNurAccount,
} from './nurdb-store';

test('NurDB explicit activation, 3-tier Project->Apps, non-destructive Hold (423), and Delete+Tombstone', async () => {
  const ownerSub = `vz_user_lifecycle_${Date.now()}`;

  // 1. Fresh VZ Account is NOT auto-activated
  const initial = getNurAccountProfile(ownerSub);
  assert.equal(initial.status, 'not_activated');
  assert.equal(initial.nurdbUuid, null);

  // Blocked from creating projects before activation
  const preProj = createProjectRecord(ownerSub, { projectId: 'kedaikopi', name: 'Kedai Kopi' });
  assert.equal(preProj.ok, false);
  if (!preProj.ok) assert.equal(preProj.status, 403);

  // 2. Explicit 1-click Activation issues 8-char compact UUID & starts empty
  const activated = activateNurAccount(ownerSub);
  assert.equal(activated.ok, true);
  assert.equal(activated.wasReactivated, false);
  const firstUuid = activated.account.nurdbUuid;
  assert.ok(firstUuid && /^[a-z0-9]{8,16}$/.test(firstUuid));
  assert.equal(listProjectsForOwner(ownerSub).length, 0);
  assert.equal(listVaultSummaries(ownerSub).length, 0);

  // 3. Create Project (`kedaikopi`) & App (`prod`) -> composite `<apps_id>-<project_id>-<nurdb_uuid>`
  const projRes = createProjectRecord(ownerSub, {
    projectId: 'kedaikopi',
    name: 'Kedai Kopi Nusantara',
    description: 'Platform transaksi gerai',
  });
  assert.equal(projRes.ok, true);

  const appRes = createVaultRecord(ownerSub, {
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
  const insertRes = mutateVaultTable(ownerSub, expectedCompositeId, {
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
  const branchRes = createCowBranch(ownerSub, expectedCompositeId, {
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
  const suspRes = suspendNurAccount(ownerSub);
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

  const heldConsole = runConsoleQuery(ownerSub, expectedCompositeId, 'SELECT id FROM products');
  assert.equal(heldConsole.ok, false);
  if (!heldConsole.ok) assert.equal(heldConsole.status, 423);

  // Projects & vaults remain visible with suspended status
  assert.equal(listProjectsForOwner(ownerSub).length, 1);
  const suspendedSummaries = listVaultSummaries(ownerSub, 'kedaikopi');
  assert.equal(suspendedSummaries.length, 2);
  assert.equal(suspendedSummaries[0].status, 'suspended');

  // 6. Reactivate from Hold -> EXACT SAME nurdb_uuid & ALL DATA INTACT
  const reactivated = activateNurAccount(ownerSub);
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
  const delRes = deleteNurAccount(ownerSub);
  assert.equal(delRes.ok, true);
  if (!delRes.ok) throw new Error('expected delete ok');
  assert.equal(delRes.tombstonedUuid, firstUuid);
  assert.equal(isNurdbUuidTombstoned(firstUuid), true);
  assert.equal(listProjectsForOwner(ownerSub).length, 0);
  assert.equal(listVaultSummaries(ownerSub).length, 0);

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
  const reActivated = activateNurAccount(ownerSub);
  assert.equal(reActivated.ok, true);
  assert.equal(reActivated.wasReactivated, false);
  assert.ok(reActivated.account.nurdbUuid);
  assert.notEqual(reActivated.account.nurdbUuid, firstUuid);
  assert.equal(isNurdbUuidTombstoned(firstUuid), true);
});
