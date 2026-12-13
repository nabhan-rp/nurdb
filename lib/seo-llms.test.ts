import test from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_DOCS } from './public-docs';
import {
  AI_CRAWLER_USER_AGENTS,
  buildAiTxt,
  buildChangelogJsonLd,
  buildChangelogMarkdown,
  buildDocJsonLd,
  buildDocPageMarkdown,
  buildDocsIndexMarkdown,
  buildHomeJsonLd,
  buildLlmsFullMarkdown,
  buildLlmsIndexMarkdown,
  buildRobotsTxt,
  buildSecurityTxt,
  buildSitemapEntries,
  buildSitemapXml,
  parseLlmsLangMode,
} from './seo-llms';

test('llms.txt index follows llmstxt.org structure with bilingual summaries and all 12 docs links', () => {
  const md = buildLlmsIndexMarkdown('https://nurdb.vz.gay', 'bilingual');
  assert.ok(md.startsWith('# NurDB — Native Universal Rapid Databases'));
  assert.ok(md.includes('> ID:'));
  assert.ok(md.includes('> EN:'));
  assert.ok(md.includes('https://nurdb.vz.gay/llms-full.txt'));
  assert.ok(md.includes('/llvm.txt'));
  for (const doc of PUBLIC_DOCS) {
    assert.ok(md.includes(`https://nurdb.vz.gay/docs/${doc.slug}.md`), `Missing .md link for ${doc.slug}`);
  }
});

test('llms-full.txt includes all 12 docs, REST API v1 endpoints, and changelog releases', () => {
  const full = buildLlmsFullMarkdown('https://nurdb.vz.gay', 'bilingual');
  assert.ok(full.length > 15000);
  assert.ok(full.includes('POST /v1/query'));
  assert.ok(full.includes('v2.1.0'));
  assert.ok(full.includes('v2.0.0'));
  assert.ok(full.includes('v1.0.0'));
  for (const doc of PUBLIC_DOCS) {
    assert.ok(full.includes(`https://nurdb.vz.gay/docs/${doc.slug}`), `Missing doc ${doc.slug} in full corpus`);
  }
});

test('single-doc Markdown and language mode parser handle valid and invalid slugs', () => {
  assert.equal(parseLlmsLangMode('id'), 'id');
  assert.equal(parseLlmsLangMode('EN'), 'en');
  assert.equal(parseLlmsLangMode(null), 'bilingual');

  const quickstartMd = buildDocPageMarkdown('quickstart', 'https://nurdb.vz.gay', 'bilingual');
  assert.ok(quickstartMd?.includes('## Bahasa Indonesia'));
  assert.ok(quickstartMd?.includes('## English'));

  const enOnly = buildDocPageMarkdown('rest-api', 'https://nurdb.vz.gay', 'en');
  assert.ok(enOnly?.includes('REST API v1 Reference'));
  assert.equal(enOnly?.includes('## Bahasa Indonesia'), false);

  assert.equal(buildDocPageMarkdown('does-not-exist', 'https://nurdb.vz.gay'), null);

  const docsIndex = buildDocsIndexMarkdown('https://nurdb.vz.gay');
  assert.ok(docsIndex.includes('/docs/iam-tim-rbac.md'));

  const changelogMd = buildChangelogMarkdown('https://nurdb.vz.gay');
  assert.ok(changelogMd.includes('## v2.1.0'));
});

test('robots.txt allows AI crawlers on public routes and strictly blocks /console, /api, /internal, /v1', () => {
  const robots = buildRobotsTxt('https://nurdb.vz.gay');
  assert.ok(robots.includes('# LLMs Index: https://nurdb.vz.gay/llms.txt'));
  assert.ok(robots.includes('Sitemap: https://nurdb.vz.gay/sitemap.xml'));
  assert.ok(robots.includes('Disallow: /console'));
  assert.ok(robots.includes('Disallow: /api'));
  assert.ok(robots.includes('Disallow: /internal'));
  assert.ok(robots.includes('Disallow: /v1'));

  for (const bot of AI_CRAWLER_USER_AGENTS) {
    assert.ok(robots.includes(`User-agent: ${bot}`), `Missing AI bot rule for ${bot}`);
  }
});

test('sitemap.xml, ai.txt, security.txt, and Schema.org JSON-LD are valid and complete', () => {
  const entries = buildSitemapEntries('https://nurdb.vz.gay');
  assert.ok(entries.some((e) => e.url === 'https://nurdb.vz.gay/'));
  assert.ok(entries.some((e) => e.url === 'https://nurdb.vz.gay/docs/rest-api'));
  assert.ok(entries.some((e) => e.url === 'https://nurdb.vz.gay/docs/rest-api.md'));
  assert.ok(entries.some((e) => e.url === 'https://nurdb.vz.gay/llms.txt'));
  assert.ok(entries.some((e) => e.url === 'https://nurdb.vz.gay/llms-full.txt'));
  assert.equal(entries.some((e) => e.url.includes('/console')), false);

  const xml = buildSitemapXml('https://nurdb.vz.gay');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));

  const aiTxt = buildAiTxt('https://nurdb.vz.gay');
  assert.ok(aiTxt.includes('LLMs-Index: https://nurdb.vz.gay/llms.txt'));
  assert.ok(aiTxt.includes('Disallow: /console'));

  const securityTxt = buildSecurityTxt('https://nurdb.vz.gay');
  assert.ok(securityTxt.includes('Contact: https://support.vz.gay'));
  assert.ok(securityTxt.includes('Canonical: https://nurdb.vz.gay/.well-known/security.txt'));
  assert.ok(securityTxt.includes('Expires: '));

  const homeLd = JSON.stringify(buildHomeJsonLd('https://nurdb.vz.gay'));
  assert.ok(homeLd.includes('WebApplication'));
  assert.ok(homeLd.includes('FAQPage'));
  assert.ok(homeLd.includes('Organization'));

  const docLd = JSON.stringify(buildDocJsonLd(PUBLIC_DOCS[0], 'https://nurdb.vz.gay'));
  assert.ok(docLd.includes('TechArticle'));
  assert.ok(docLd.includes('BreadcrumbList'));

  const changelogLd = JSON.stringify(buildChangelogJsonLd('https://nurdb.vz.gay'));
  assert.ok(changelogLd.includes('BlogPosting'));
});

test('all SEO and AI crawler outputs contain ZERO internal server infrastructure leaks', () => {
  const allOutputs = [
    buildLlmsIndexMarkdown('https://nurdb.vz.gay', 'bilingual'),
    buildLlmsFullMarkdown('https://nurdb.vz.gay', 'bilingual'),
    buildDocsIndexMarkdown('https://nurdb.vz.gay', 'bilingual'),
    buildChangelogMarkdown('https://nurdb.vz.gay', 'bilingual'),
    buildAiTxt('https://nurdb.vz.gay'),
    buildRobotsTxt('https://nurdb.vz.gay'),
    buildSitemapXml('https://nurdb.vz.gay'),
    buildSecurityTxt('https://nurdb.vz.gay'),
    JSON.stringify(buildHomeJsonLd('https://nurdb.vz.gay')),
    JSON.stringify(buildDocJsonLd(PUBLIC_DOCS[0], 'https://nurdb.vz.gay')),
    JSON.stringify(buildChangelogJsonLd('https://nurdb.vz.gay')),
  ]
    .join('\n')
    .toLowerCase();

  const bannedTerms = [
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

  for (const term of bannedTerms) {
    assert.equal(
      allOutputs.includes(term),
      false,
      `Found banned internal term "${term}" in public SEO/AI crawler output`
    );
  }
});
