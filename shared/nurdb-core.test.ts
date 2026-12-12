import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateNurdbUuid,
  buildVzAccountsAuthorizeUrl,
  composeVaultCompositeId,
  computeTtlStatus,
  DEFAULT_DIALECT_RULES,
  executeNurQuery,
  exportTableToCsv,
  exportVaultToSql,
  generatePkcePair,
  mintVaultToken,
  packNurContainer,
  parseVaultCompositeId,
  translatePolymorphicDialect,
  validateAppsId,
  validateProjectId,
  validateSafeWebhookUrl,
  validateVaultId,
  verifyAndUnpackNurContainer,
  verifyVaultToken,
  type VaultRecord,
} from './nurdb-core';

function createSampleVault(): VaultRecord {
  const now = new Date().toISOString();
  return {
    id: 'prod-kedaikopi-a7f9c2d1',
    appsId: 'prod',
    projectId: 'kedaikopi',
    nurdbUuid: 'a7f9c2d1',
    name: 'Toko Kopi Produksi',
    description: 'Database katalog dan pesanan',
    ownerSub: 'vzu_test_owner',
    mode: 'permanent',
    status: 'active',
    regionLabel: 'Asia Tenggara',
    parentVaultId: null,
    branchName: 'main',
    cowForkMs: null,
    expiresAt: null,
    createdAt: now,
    updatedAt: now,
    metrics: { rowsRead: 100, rowsWritten: 20, queriesRun: 12, storageBytes: 4096 },
    tables: [
      {
        name: 'products',
        description: 'Katalog produk',
        columns: [
          { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
          { name: 'name', type: 'TEXT', nullable: false },
          { name: 'price', type: 'INTEGER', nullable: false },
          { name: 'meta', type: 'JSON', nullable: true },
        ],
        rows: [
          { id: 'p1', name: 'Espresso Gayo', price: 28000, meta: { origin: 'Aceh', roast: 'dark' } },
          { id: 'p2', name: 'Matcha Latte', price: 34000, meta: { origin: 'Uji', roast: 'none' } },
        ],
        policy: { publicRead: true, publicWrite: false, maxRowsPerQuery: 100 },
        createdAt: now,
        updatedAt: now,
      },
    ],
    relations: [],
    flows: [],
    tokens: [],
    dialectEnabled: false,
    dialectRules: DEFAULT_DIALECT_RULES,
  };
}

test('validateVaultId enforces subdomain-safe format and blocks reserved slugs', () => {
  assert.equal(validateVaultId('prod-kedaikopi-a7f9c2d1').valid, true);
  assert.equal(validateVaultId('prod-pr-42-kedaikopi-a7f9c2d1').valid, true);
  assert.equal(validateVaultId('admin').valid, false);
  assert.equal(validateVaultId('admin').errorCode, 'RESERVED');
  assert.equal(validateVaultId('sub.domain').valid, false);
  assert.equal(validateVaultId('bad--hyphen').valid, false);
  assert.equal(validateVaultId('ab').errorCode, 'TOO_SHORT');
});

test('3-tier composite ID (<apps_id>-<project_id>-<nurdb_uuid>) validates, composes, and parses branch suffixes unambiguously', () => {
  assert.equal(validateProjectId('kedaikopi').valid, true);
  assert.equal(validateProjectId('kedai-kopi').valid, false); // project_id must not contain hyphen
  assert.equal(validateAppsId('prod-pr-42').valid, true);

  const composed = composeVaultCompositeId({
    appsId: 'prod-pr-42',
    projectId: 'kedaikopi',
    nurdbUuid: 'a7f9c2d1',
  });
  assert.equal(composed.valid, true);
  assert.equal(composed.id, 'prod-pr-42-kedaikopi-a7f9c2d1');
  assert.ok(composed.remainingChars >= 0);

  const parsed = parseVaultCompositeId('prod-pr-42-kedaikopi-a7f9c2d1');
  assert.ok(parsed);
  assert.equal(parsed.appsId, 'prod-pr-42');
  assert.equal(parsed.projectId, 'kedaikopi');
  assert.equal(parsed.nurdbUuid, 'a7f9c2d1');

  // Enforce RFC 1035 63-char DNS label limit for <id>.nurdb.tech
  const tooLong = composeVaultCompositeId({
    appsId: 'aplikasi-super-panjang-sekali-banget',
    projectId: 'proyekpanjangbanget1',
    nurdbUuid: 'a7f9c2d199',
  });
  assert.equal(tooLong.valid, false);
});

test('allocateNurdbUuid starts at 8 chars, never reclaims tombstones, and auto-expands length to 9+ on saturation', () => {
  const active = new Set<string>(['aaaa1111']);
  const tombstones = new Set<string>(['dead2222', 'bbbb3333']);

  // Deterministic generator: returns collided/tombstoned 8-char values, then fresh 9-char value
  const allocated = allocateNurdbUuid({
    activeUuids: active,
    tombstonedUuids: tombstones,
    baseLength: 8,
    maxAttemptsPerLength: 4,
    generator: (len) => {
      if (len === 8) return 'dead2222'; // always tombstoned!
      if (len === 9) return 'c9f8e7d61';
      return 'x'.repeat(len);
    },
  });

  assert.equal(allocated.length, 9);
  assert.equal(allocated.uuid, 'c9f8e7d61');
  assert.equal(tombstones.has(allocated.uuid), false);

  // Also test 8 -> 9 -> 10 scaling
  const active9 = new Set<string>(['c9f8e7d61']);
  const scaledTo10 = allocateNurdbUuid({
    activeUuids: active9,
    tombstonedUuids: tombstones,
    baseLength: 8,
    maxAttemptsPerLength: 2,
    generator: (len) => {
      if (len === 8) return 'dead2222';
      if (len === 9) return 'c9f8e7d61';
      return 'z10k9m8n7p';
    },
  });
  assert.equal(scaledTo10.length, 10);
  assert.equal(scaledTo10.uuid, 'z10k9m8n7p');
});

test('HMAC-SHA256 vault tokens mint, verify, and reject vault mismatch or tampering', async () => {
  const secret = 'test-signing-secret-for-unit-test-only';
  const minted = await mintVaultToken(
    { tokenId: 'tok_1', vaultId: 'toko-kopi-prod', role: 'secret', expiresInSeconds: 3600 },
    secret
  );
  assert.ok(minted.rawToken.startsWith('nur_sec_'));

  const ok = await verifyVaultToken(minted.rawToken, secret, 'toko-kopi-prod');
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.payload.vid, 'toko-kopi-prod');
    assert.equal(ok.payload.role, 'secret');
  }

  const mismatch = await verifyVaultToken(minted.rawToken, secret, 'other-vault');
  assert.equal(mismatch.valid, false);
  if (!mismatch.valid) assert.equal(mismatch.reason, 'VAULT_MISMATCH');

  const tampered = await verifyVaultToken(minted.rawToken + 'x', secret, 'toko-kopi-prod');
  assert.equal(tampered.valid, false);
  if (!tampered.valid) assert.equal(tampered.reason, 'BAD_SIGNATURE');
});

test('SQL and JSON query engine supports SELECT, json_extract, INSERT, UPDATE, DELETE and blocks injection', () => {
  const vault = createSampleVault();

  const resSelect = executeNurQuery(
    vault,
    "SELECT name, json_extract(meta, '$.origin') AS origin FROM products WHERE price > 30000"
  );
  assert.equal(resSelect.ok, true);
  if (resSelect.ok) {
    assert.equal(resSelect.rows.length, 1);
    assert.equal(resSelect.rows[0].name, 'Matcha Latte');
    assert.equal(resSelect.rows[0].origin, 'Uji');
  }

  // Publishable key policy enforcement
  const pubInsert = executeNurQuery(
    vault,
    "INSERT INTO products (id, name, price) VALUES ('p3', 'V60', 30000)",
    { role: 'publishable' }
  );
  assert.equal(pubInsert.ok, false);
  if (!pubInsert.ok) assert.equal(pubInsert.code, 'POLICY_DENIED');

  // Secret key INSERT + UPDATE + DELETE
  const secInsert = executeNurQuery(
    vault,
    "INSERT INTO products (id, name, price) VALUES ('p3', 'V60 Flores', 32000)",
    { role: 'secret' }
  );
  assert.equal(secInsert.ok, true);
  assert.equal(vault.tables[0].rows.length, 3);

  const secUpdate = executeNurQuery(
    vault,
    "UPDATE products SET price = 35000 WHERE id = 'p3'",
    { role: 'secret' }
  );
  assert.equal(secUpdate.ok, true);
  if (secUpdate.ok) assert.equal(secUpdate.affectedRows, 1);

  const secDelete = executeNurQuery(
    vault,
    "DELETE FROM products WHERE id = 'p3'",
    { role: 'secret' }
  );
  assert.equal(secDelete.ok, true);
  assert.equal(vault.tables[0].rows.length, 2);

  // Forbidden multi-statement / PRAGMA
  const blocked = executeNurQuery(vault, 'SELECT * FROM products; DROP TABLE products');
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.code, 'FORBIDDEN_SQL');
});

test('polymorphic custom dialect translates keywords without corrupting quoted string literals', () => {
  const translated = translatePolymorphicDialect(
    "FETCH name IN_VAULT products MATCHING name = 'FETCH IN_VAULT' CAP 5",
    DEFAULT_DIALECT_RULES,
    true
  );
  assert.equal(
    translated,
    "SELECT name FROM products WHERE name = 'FETCH IN_VAULT' LIMIT 5"
  );
});

test('portable .nur container pack/unpack verifies SHA-256 integrity and CSV/SQL export works', async () => {
  const vault = createSampleVault();
  const bundle = await packNurContainer(vault);
  assert.equal(bundle.format, 'nurdb.vault/v1');
  assert.equal(bundle.checksum.length, 64);

  const unpacked = await verifyAndUnpackNurContainer(JSON.stringify(bundle));
  assert.equal(unpacked.ok, true);

  // Tamper checksum detection
  const broken = { ...bundle, payload: { ...bundle.payload, name: 'Tampered' } };
  const tamperedRes = await verifyAndUnpackNurContainer(JSON.stringify(broken));
  assert.equal(tamperedRes.ok, false);

  // CSV formula neutralization
  vault.tables[0].rows.push({ id: 'p9', name: '=CMD()', price: 1000, meta: {} });
  const csv = exportTableToCsv(vault.tables[0]);
  assert.ok(csv.includes("'=CMD()"));

  const sql = exportVaultToSql(vault);
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS products'));
  assert.ok(sql.includes('INSERT INTO products'));
});

test('webhook SSRF validator rejects private, loopback, metadata, and non-HTTPS URLs', () => {
  assert.equal(validateSafeWebhookUrl('https://hooks.example.com/nurdb').valid, true);
  assert.equal(validateSafeWebhookUrl('http://hooks.example.com/nurdb').valid, false);
  assert.equal(validateSafeWebhookUrl('https://127.0.0.1/hook').valid, false);
  assert.equal(validateSafeWebhookUrl('https://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validateSafeWebhookUrl('https://10.0.0.5/internal').valid, false);
  assert.equal(validateSafeWebhookUrl('https://localhost:3000/api').valid, false);
});

test('OIDC PKCE S256 builder targets accounts.vz.gay cleanly and TTL calculator works', async () => {
  const { verifier, challenge } = await generatePkcePair();
  assert.ok(verifier.length >= 32);
  assert.ok(challenge.length >= 32);

  const url = buildVzAccountsAuthorizeUrl({
    redirectUri: 'https://nurdb.vz.gay/api/auth/callback',
    state: 'st_123',
    codeChallenge: challenge,
  });
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://accounts.vz.gay');
  assert.equal(parsed.pathname, '/oauth/authorize');
  assert.equal(parsed.searchParams.get('client_id'), 'vznurdb');
  assert.equal(parsed.searchParams.get('code_challenge_method'), 'S256');

  const now = Date.now();
  const ttlActive = computeTtlStatus(new Date(now + 2 * 3600 * 1000).toISOString(), now);
  assert.equal(ttlActive.isEphemeral, true);
  assert.equal(ttlActive.isExpired, false);
  assert.ok(ttlActive.labelId.includes('2j'));

  const ttlExpired = computeTtlStatus(new Date(now - 5000).toISOString(), now);
  assert.equal(ttlExpired.isExpired, true);
});
