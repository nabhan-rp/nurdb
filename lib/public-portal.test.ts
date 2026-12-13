import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_DOCS } from './public-docs';
import {
  buildEndpointUrls,
  generateApiSnippets,
  getAdjacentDocPages,
  getDocPageBySlug,
  searchPublicContent,
  simulateApiResponse,
  validateThreeTierParts,
} from './public-docs-engine';
import {
  PUBLIC_CHANGELOG_RELEASES,
  buildChangelogJsonFeed,
  buildChangelogRssXml,
  escapeXml,
  filterPublicReleases,
} from './public-changelog';

test('all 12 public docs pages resolve cleanly with prev/next navigation', () => {
  assert.equal(PUBLIC_DOCS.length, 12);
  const first = getDocPageBySlug('quickstart');
  assert.ok(first);
  const firstAdj = getAdjacentDocPages('quickstart');
  assert.equal(firstAdj.prev, null);
  assert.equal(firstAdj.next?.slug, 'konsep-3-tingkat');

  const last = PUBLIC_DOCS[PUBLIC_DOCS.length - 1];
  const lastAdj = getAdjacentDocPages(last.slug);
  assert.ok(lastAdj.prev);
  assert.equal(lastAdj.next, null);
});

test('searchPublicContent finds docs, sections, and changelog entries', () => {
  const starter = searchPublicContent('', 'id');
  assert.ok(starter.length >= 5);

  const jsonResults = searchPublicContent('json_extract', 'id');
  assert.ok(jsonResults.some((item) => item.href.startsWith('/docs/sql-json')));

  const rbacResults = searchPublicContent('RBAC', 'en');
  assert.ok(rbacResults.some((item) => item.href.startsWith('/docs/iam-tim-rbac')));

  const releaseResults = searchPublicContent('2.1.0', 'id');
  assert.ok(releaseResults.some((item) => item.kind === 'changelog' && item.href === '/changelog#v2.1.0'));

  const noMatch = searchPublicContent('zzzz_nonexistent_token_999', 'id');
  assert.equal(noMatch.length, 0);
});

test('validateThreeTierParts enforces formatting and 63-char DNS label limit', () => {
  const ok = validateThreeTierParts({
    appsId: 'garong-pr-1',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.fullLabel, 'garong-pr-1-kucingmeong-zz8mh2m5');

  const badProject = validateThreeTierParts({
    appsId: 'garong',
    projectId: 'kucing-meong',
    nurdbUuid: 'zz8mh2m5',
  });
  assert.equal(badProject.valid, false);

  const tooLong = validateThreeTierParts({
    appsId: 'aplikasi-sangat-panjang-sekali-untuk-testing-overflow',
    projectId: 'projectpanjang123456',
    nurdbUuid: 'zz8mh2m5',
  });
  assert.equal(tooLong.valid, false);
});

test('buildEndpointUrls and generateApiSnippets produce all 5 languages', () => {
  const urls = buildEndpointUrls({
    appsId: 'garong',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
    path: '/v1/query',
  });
  assert.equal(urls.primaryUrl, 'https://garong-kucingmeong-zz8mh2m5.nurdb.tech/v1/query');
  assert.equal(urls.fallbackUrl, 'https://nurdb.vz.gay/v1/garong-kucingmeong-zz8mh2m5/query');

  const snippets = generateApiSnippets({
    url: urls.primaryUrl,
    method: 'POST',
    token: 'nur_sec_demo',
    body: '{"sql":"SELECT * FROM items LIMIT 5;"}',
  });
  assert.ok(snippets.curl.includes('curl -X POST'));
  assert.ok(snippets.javascript.includes('fetch('));
  assert.ok(snippets.python.includes('requests.post'));
  assert.ok(snippets.go.includes('http.NewRequest'));
  assert.ok(snippets.php.includes('curl_init('));
});

test('simulateApiResponse handles success, error codes, and publishable restrictions', () => {
  const queryOk = simulateApiResponse({
    endpointId: 'query',
    appsId: 'garong',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
    tokenMode: 'secret',
    body: JSON.stringify({ sql: 'SELECT * FROM items;', useDialect: true }),
    scenario: 'success',
  });
  assert.equal(queryOk.status, 200);
  assert.equal(queryOk.body.dialectTranslated, true);

  const insertCreated = simulateApiResponse({
    endpointId: 'insert-row',
    appsId: 'garong',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
    tokenMode: 'secret',
    body: JSON.stringify({ title: 'Halo', payload: { ok: true } }),
    scenario: 'success',
  });
  assert.equal(insertCreated.status, 201);

  const pubExportDenied = simulateApiResponse({
    endpointId: 'export-nur',
    appsId: 'garong',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
    tokenMode: 'publishable',
    scenario: 'success',
  });
  assert.equal(pubExportDenied.status, 403);

  const held = simulateApiResponse({
    endpointId: 'health',
    appsId: 'garong',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
    tokenMode: 'secret',
    scenario: '423',
  });
  assert.equal(held.status, 423);

  const tombstoned = simulateApiResponse({
    endpointId: 'health',
    appsId: 'garong',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
    tokenMode: 'secret',
    scenario: '410',
  });
  assert.equal(tombstoned.status, 410);

  const invalidJson = simulateApiResponse({
    endpointId: 'query',
    appsId: 'garong',
    projectId: 'kucingmeong',
    nurdbUuid: 'zz8mh2m5',
    tokenMode: 'secret',
    body: '{broken json',
    scenario: 'success',
  });
  assert.equal(invalidJson.status, 400);
});

test('public changelog filtering and RSS 2.0 / JSON Feed 1.1 generation', () => {
  const all = filterPublicReleases(PUBLIC_CHANGELOG_RELEASES, 'all');
  assert.equal(all.length, PUBLIC_CHANGELOG_RELEASES.length);

  const securityOnly = filterPublicReleases(PUBLIC_CHANGELOG_RELEASES, 'security');
  assert.ok(securityOnly.length >= 2);
  for (const rel of securityOnly) {
    assert.ok(rel.highlights.every((item) => item.category === 'security'));
  }

  assert.equal(escapeXml(`<tag & "quote" 'single'>`), '&lt;tag &amp; &quot;quote&quot; &apos;single&apos;&gt;');

  const rss = buildChangelogRssXml('https://nurdb.vz.gay', 'id');
  assert.ok(rss.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(rss.includes('<rss version="2.0"'));
  assert.ok(rss.includes('https://nurdb.vz.gay/changelog/rss.xml'));
  assert.ok(rss.includes('v2.1.0'));

  const jsonFeed = buildChangelogJsonFeed('https://nurdb.vz.gay', 'en');
  assert.equal(jsonFeed.version, 'https://jsonfeed.org/version/1.1');
  assert.equal(jsonFeed.feed_url, 'https://nurdb.vz.gay/changelog.json');
  assert.equal(jsonFeed.items.length, PUBLIC_CHANGELOG_RELEASES.length);
  assert.equal(jsonFeed.items[0].id, 'nurdb-v2.1.0');
});

test('public docs, changelog, and feeds never leak internal server infrastructure terms', () => {
  const serializedPublicCorpus = [
    JSON.stringify(PUBLIC_DOCS),
    JSON.stringify(PUBLIC_CHANGELOG_RELEASES),
    buildChangelogRssXml('https://nurdb.vz.gay', 'id'),
    buildChangelogRssXml('https://nurdb.vz.gay', 'en'),
    JSON.stringify(buildChangelogJsonFeed('https://nurdb.vz.gay', 'id')),
    JSON.stringify(buildChangelogJsonFeed('https://nurdb.vz.gay', 'en')),
  ]
    .join('\n')
    .toLowerCase();

  const bannedInternalTerms = [
    'cloudflare',
    'wrangler',
    'durable object',
    'opennext',
    'vznurdb-engine',
    'vznurdb-db',
    'd1 database',
    'r2 bucket',
    'kv namespace',
    'worker_rpc',
  ];

  for (const term of bannedInternalTerms) {
    assert.equal(
      serializedPublicCorpus.includes(term),
      false,
      `Found banned internal term "${term}" in public docs/changelog output`
    );
  }
});
