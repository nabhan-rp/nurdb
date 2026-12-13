import type { Language } from './i18n';
import {
  PUBLIC_CHANGELOG_RELEASES,
  PUBLIC_SITE_ORIGIN,
  escapeXml,
} from './public-changelog';
import {
  CODE_LANGUAGES,
  DOC_GROUPS,
  PUBLIC_DOCS,
  type DocBlock,
  type DocPage,
} from './public-docs';
import { API_ENDPOINT_PRESETS, getDocPageBySlug } from './public-docs-engine';

export type LlmsLangMode = 'bilingual' | 'id' | 'en';

export const SEO_SITE_ORIGIN = PUBLIC_SITE_ORIGIN;
export const SEO_OG_IMAGE_PATH = '/og-nurdb.jpg';

export const AI_CRAWLER_USER_AGENTS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-Web',
  'anthropic-ai',
  'PerplexityBot',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'Meta-ExternalAgent',
  'Bytespider',
] as const;

export const DISALLOWED_CRAWLER_PATHS = [
  '/console',
  '/console/',
  '/api',
  '/api/',
  '/internal',
  '/internal/',
  '/v1',
  '/v1/',
] as const;

export function parseLlmsLangMode(raw: string | null | undefined): LlmsLangMode {
  const normalized = (raw ?? '').trim().toLowerCase();
  if (normalized === 'id') return 'id';
  if (normalized === 'en') return 'en';
  return 'bilingual';
}

export function normalizeOrigin(origin?: string): string {
  const candidate = (origin || process.env.APP_URL || SEO_SITE_ORIGIN).trim();
  return candidate.replace(/\/+$/, '') || SEO_SITE_ORIGIN;
}

function activeLanguages(mode: LlmsLangMode): Language[] {
  if (mode === 'id') return ['id'];
  if (mode === 'en') return ['en'];
  return ['id', 'en'];
}

function renderDualLine(text: Record<Language, string>, mode: LlmsLangMode): string {
  if (mode === 'id') return text.id;
  if (mode === 'en') return text.en;
  if (text.id === text.en) return text.id;
  return `${text.id} / ${text.en}`;
}

function renderBlockToMarkdown(block: DocBlock, lang: Language): string {
  switch (block.type) {
    case 'paragraph':
      return block.text[lang];

    case 'list':
      return block.items
        .map((item, idx) => {
          const prefix = block.ordered ? `${idx + 1}.` : '-';
          const lead = item.lead ? `**${item.lead[lang]}**: ` : '';
          return `${prefix} ${lead}${item.text[lang]}`;
        })
        .join('\n');

    case 'table': {
      const headers = block.headers[lang];
      const headerRow = `| ${headers.join(' | ')} |`;
      const dividerRow = `| ${headers.map(() => '---').join(' | ')} |`;
      const bodyRows = block.rows.map((row) => `| ${row[lang].join(' | ')} |`);
      return [headerRow, dividerRow, ...bodyRows].join('\n');
    }

    case 'callout':
      return `> **${block.title[lang]}**\n> ${block.body[lang]}`;

    case 'code': {
      const parts: string[] = [];
      if (block.title) {
        parts.push(`**${block.title[lang]}**`);
      }
      if (block.singleCode) {
        parts.push(`\`\`\`${block.singleLang ?? 'text'}\n${block.singleCode}\n\`\`\``);
      } else if (block.snippets) {
        for (const codeLang of CODE_LANGUAGES) {
          const snippet = block.snippets[codeLang.id];
          if (!snippet) continue;
          const fence =
            codeLang.id === 'curl'
              ? 'bash'
              : codeLang.id === 'javascript'
                ? 'ts'
                : codeLang.id;
          parts.push(`*${codeLang.label}*\n\`\`\`${fence}\n${snippet}\n\`\`\``);
        }
      }
      return parts.join('\n\n');
    }

    case 'api-builder': {
      const lines = API_ENDPOINT_PRESETS.map(
        (preset) => `- \`${preset.method} ${preset.path}\` — ${preset.description[lang]}`
      );
      return [
        lang === 'id'
          ? '**Ringkasan Endpoint Interaktif REST API v1:**'
          : '**Interactive REST API v1 Endpoints:**',
        ...lines,
      ].join('\n');
    }

    default:
      return '';
  }
}

export function buildDocPageMarkdown(
  slug: string,
  origin?: string,
  mode: LlmsLangMode = 'bilingual'
): string | null {
  const page = getDocPageBySlug(slug);
  if (!page) return null;

  const baseUrl = normalizeOrigin(origin);
  const langs = activeLanguages(mode);
  const lines: string[] = [
    `# ${renderDualLine(page.title, mode)}`,
    '',
    `> ${renderDualLine(page.summary, mode)}`,
    '',
    `- Canonical Web URL: ${baseUrl}/docs/${page.slug}`,
    `- Markdown URL: ${baseUrl}/docs/${page.slug}.md`,
    `- LLMs Index: ${baseUrl}/llms.txt`,
    `- Full Corpus: ${baseUrl}/llms-full.txt`,
    '',
  ];

  for (const lang of langs) {
    if (langs.length > 1) {
      lines.push(lang === 'id' ? '## Bahasa Indonesia' : '## English');
      lines.push('');
    }
    for (const section of page.sections) {
      lines.push(`### ${section.title[lang]}`);
      lines.push('');
      for (const block of section.blocks) {
        const rendered = renderBlockToMarkdown(block, lang);
        if (rendered) {
          lines.push(rendered);
          lines.push('');
        }
      }
    }
  }

  return `${lines.join('\n').trim()}\n`;
}

export function buildDocsIndexMarkdown(
  origin?: string,
  mode: LlmsLangMode = 'bilingual'
): string {
  const baseUrl = normalizeOrigin(origin);
  const lines: string[] = [
    '# NurDB Public Documentation Index / Indeks Dokumentasi Publik',
    '',
    '> Structured index of all 12 NurDB public documentation chapters (HTML and raw Markdown).',
    '',
  ];

  for (const group of DOC_GROUPS) {
    lines.push(`## ${renderDualLine(group.label, mode)}`);
    lines.push('');
    const pages = PUBLIC_DOCS.filter((doc) => doc.group === group.id);
    for (const page of pages) {
      lines.push(
        `- [${renderDualLine(page.title, mode)}](${baseUrl}/docs/${page.slug}.md) ([HTML](${baseUrl}/docs/${page.slug})): ${renderDualLine(page.summary, mode)}`
      );
    }
    lines.push('');
  }

  return `${lines.join('\n').trim()}\n`;
}

export function buildChangelogMarkdown(
  origin?: string,
  mode: LlmsLangMode = 'bilingual'
): string {
  const baseUrl = normalizeOrigin(origin);
  const langs = activeLanguages(mode);
  const lines: string[] = [
    '# NurDB Public Changelog / Catatan Rilis Publik',
    '',
    `- Web Timeline: ${baseUrl}/changelog`,
    `- RSS 2.0 XML: ${baseUrl}/changelog/rss.xml`,
    `- JSON Feed 1.1: ${baseUrl}/changelog.json`,
    '',
  ];

  for (const release of PUBLIC_CHANGELOG_RELEASES) {
    lines.push(`## v${release.version} (${release.date})`);
    lines.push(`Anchor: ${baseUrl}/changelog#v${release.version}`);
    lines.push('');
    for (const lang of langs) {
      if (langs.length > 1) {
        lines.push(`### ${lang === 'id' ? 'ID' : 'EN'} — ${release.headline[lang]}`);
      } else {
        lines.push(`### ${release.headline[lang]}`);
      }
      lines.push('');
      lines.push(release.summary[lang]);
      lines.push('');
      for (const item of release.highlights) {
        lines.push(`- **[${item.category}] ${item.title[lang]}**: ${item.description[lang]}`);
      }
      lines.push('');
    }
  }

  return `${lines.join('\n').trim()}\n`;
}

export function buildLlmsIndexMarkdown(
  origin?: string,
  mode: LlmsLangMode = 'bilingual'
): string {
  const baseUrl = normalizeOrigin(origin);
  const lines: string[] = [
    '# NurDB — Native Universal Rapid Databases',
    '',
    '> ID: Basis data multi-model (Relasional + Dokumen JSON) berkecepatan tinggi dalam kontainer portabel (.nur) dengan isolasi 3-tingkat hingga 10 GB/vault, cabang instan CoW (<50ms), Auto-Expire TTL, IAM kolaborasi tim, dan REST API v1 standar.',
    '> EN: High-speed multi-model database service (Relational + JSON Documents) inside portable .nur containers with 3-tier isolation up to 10 GB/vault, sub-50ms Copy-on-Write branching, Auto-Expire TTL, team IAM RBAC, and standard REST API v1.',
    '',
    '## Key Endpoints & Identity',
    `- Public Portal: ${baseUrl}`,
    `- Public Documentation: ${baseUrl}/docs`,
    `- Public Changelog: ${baseUrl}/changelog`,
    '- 3-Tier Database Endpoint Pattern: `https://<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech/v1/query`',
    '- REST v1 Fallback Pattern: `https://nurdb.vz.gay/v1/<apps_id>-<project_id>-<nurdb_uuid>/query`',
    '- Realtime WebSocket Pattern: `wss://<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech/v1/realtime`',
    '',
    '## AI Crawler & Machine-Readable Endpoints',
    `- [Full Bilingual Documentation Corpus (llms-full.txt)](${baseUrl}/llms-full.txt): Complete 12-chapter docs, REST API v1 reference, code snippets (cURL, JS/TS, Python, Go, PHP), and changelog in a single Markdown document.`,
    `- [Docs Markdown Index](${baseUrl}/docs.md): Markdown directory of every documentation chapter.`,
    `- [Changelog Markdown](${baseUrl}/changelog.md): Full public release notes in Markdown.`,
    `- [Changelog RSS 2.0 Feed](${baseUrl}/changelog/rss.xml): XML syndication feed for release trackers.`,
    `- [Changelog JSON Feed 1.1](${baseUrl}/changelog.json): Structured JSON feed of public releases.`,
    `- [XML Sitemap](${baseUrl}/sitemap.xml): Search engine sitemap of all public URLs.`,
    `- [Security Policy (RFC 9116)](${baseUrl}/.well-known/security.txt): Official security reporting contact and policy.`,
    '- Supported Aliases: `/llms`, `/llms.txt`, `/llms-full`, `/llms-full.txt`, `/llvm`, `/llvm.txt`, `/llvm-full`, `/llvm-full.txt`, `/ai.txt`, `/.well-known/llms.txt` (append `?lang=id` or `?lang=en` for single-language output).',
    '',
  ];

  for (const group of DOC_GROUPS) {
    lines.push(`## ${renderDualLine(group.label, mode)}`);
    const pages = PUBLIC_DOCS.filter((doc) => doc.group === group.id);
    for (const page of pages) {
      lines.push(
        `- [${renderDualLine(page.title, mode)}](${baseUrl}/docs/${page.slug}.md): ${renderDualLine(page.summary, mode)} (Web: ${baseUrl}/docs/${page.slug})`
      );
    }
    lines.push('');
  }

  lines.push('## Latest Public Releases');
  for (const release of PUBLIC_CHANGELOG_RELEASES) {
    lines.push(
      `- [v${release.version} (${release.date})](${baseUrl}/changelog#v${release.version}): ${renderDualLine(release.headline, mode)}`
    );
  }
  lines.push('');

  lines.push('## Ecosystem & Legal');
  lines.push('- Ecosystem Portal: https://vz.gay');
  lines.push('- Account Dashboard: https://myaccount.vz.gay');
  lines.push('- Support Center: https://support.vz.gay');
  lines.push('- Terms of Service: https://vz.gay/legal/terms');
  lines.push('- Privacy Policy: https://vz.gay/legal/privacy');
  lines.push('- Abuse & Security Policy: https://vz.gay/legal/abuse');
  lines.push('');

  return `${lines.join('\n').trim()}\n`;
}

export function buildLlmsFullMarkdown(
  origin?: string,
  mode: LlmsLangMode = 'bilingual'
): string {
  const baseUrl = normalizeOrigin(origin);
  const parts: string[] = [
    buildLlmsIndexMarkdown(baseUrl, mode).trim(),
    '',
    '---',
    '',
    '# Complete Public Documentation Corpus / Korpus Lengkap Dokumentasi Publik',
    '',
  ];

  for (const page of PUBLIC_DOCS) {
    const pageMd = buildDocPageMarkdown(page.slug, baseUrl, mode);
    if (pageMd) {
      parts.push(pageMd.trim());
      parts.push('');
      parts.push('---');
      parts.push('');
    }
  }

  parts.push(buildChangelogMarkdown(baseUrl, mode).trim());
  return `${parts.join('\n').trim()}\n`;
}

export function buildAiTxt(origin?: string): string {
  const baseUrl = normalizeOrigin(origin);
  return [
    '# ai.txt — AI Crawler Discovery & Policy for NurDB (nurdb.vz.gay)',
    `Site: ${baseUrl}`,
    `LLMs-Index: ${baseUrl}/llms.txt`,
    `LLMs-Full: ${baseUrl}/llms-full.txt`,
    `Sitemap: ${baseUrl}/sitemap.xml`,
    `Changelog-JSON: ${baseUrl}/changelog.json`,
    `Changelog-RSS: ${baseUrl}/changelog/rss.xml`,
    '',
    'User-Agent: *',
    'Allow: /',
    'Allow: /docs',
    'Allow: /changelog',
    'Allow: /llms.txt',
    'Allow: /llms-full.txt',
    'Allow: /llvm.txt',
    'Allow: /llvm-full.txt',
    'Disallow: /console',
    'Disallow: /api',
    'Disallow: /internal',
    'Disallow: /v1',
    '',
  ].join('\n');
}

export function buildRobotsTxt(origin?: string): string {
  const baseUrl = normalizeOrigin(origin);
  const lines: string[] = [
    '# NurDB robots.txt — Search Engine & AI Crawler Policy',
    `# LLMs Index: ${baseUrl}/llms.txt`,
    `# LLMs Full Corpus: ${baseUrl}/llms-full.txt`,
    '',
    'User-agent: *',
    'Allow: /',
    'Allow: /docs',
    'Allow: /changelog',
    'Allow: /llms',
    'Allow: /llms.txt',
    'Allow: /llms-full',
    'Allow: /llms-full.txt',
    'Allow: /llvm',
    'Allow: /llvm.txt',
    'Allow: /llvm-full',
    'Allow: /llvm-full.txt',
    'Allow: /ai.txt',
    'Allow: /.well-known/security.txt',
    ...DISALLOWED_CRAWLER_PATHS.map((path) => `Disallow: ${path}`),
    '',
  ];

  for (const bot of AI_CRAWLER_USER_AGENTS) {
    lines.push(`User-agent: ${bot}`);
    lines.push('Allow: /');
    lines.push('Allow: /docs');
    lines.push('Allow: /changelog');
    lines.push('Allow: /llms.txt');
    lines.push('Allow: /llms-full.txt');
    lines.push('Allow: /llvm.txt');
    lines.push('Allow: /llvm-full.txt');
    for (const path of DISALLOWED_CRAWLER_PATHS) {
      lines.push(`Disallow: ${path}`);
    }
    lines.push('');
  }

  lines.push(`Sitemap: ${baseUrl}/sitemap.xml`);
  lines.push('');
  return lines.join('\n');
}

export interface SitemapUrlEntry {
  url: string;
  lastModified: string;
  changeFrequency: 'daily' | 'weekly' | 'monthly';
  priority: number;
}

export function buildSitemapEntries(origin?: string): SitemapUrlEntry[] {
  const baseUrl = normalizeOrigin(origin);
  const latestDate = PUBLIC_CHANGELOG_RELEASES[0]?.date ?? '2026-04-12';

  const entries: SitemapUrlEntry[] = [
    { url: `${baseUrl}/`, lastModified: latestDate, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${baseUrl}/docs`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.95 },
    { url: `${baseUrl}/changelog`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.85 },
    { url: `${baseUrl}/llms.txt`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/llms-full.txt`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.75 },
    { url: `${baseUrl}/docs.md`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/changelog.md`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/changelog/rss.xml`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.6 },
    { url: `${baseUrl}/changelog.json`, lastModified: latestDate, changeFrequency: 'weekly', priority: 0.6 },
  ];

  for (const page of PUBLIC_DOCS) {
    entries.push({
      url: `${baseUrl}/docs/${page.slug}`,
      lastModified: latestDate,
      changeFrequency: 'weekly',
      priority: page.slug === 'quickstart' || page.slug === 'rest-api' ? 0.9 : 0.8,
    });
    entries.push({
      url: `${baseUrl}/docs/${page.slug}.md`,
      lastModified: latestDate,
      changeFrequency: 'weekly',
      priority: 0.65,
    });
  }

  return entries;
}

export function buildSitemapXml(origin?: string): string {
  const entries = buildSitemapEntries(origin);
  const body = entries
    .map((entry) =>
      [
        '  <url>',
        `    <loc>${escapeXml(entry.url)}</loc>`,
        `    <lastmod>${escapeXml(entry.lastModified)}</lastmod>`,
        `    <changefreq>${entry.changeFrequency}</changefreq>`,
        `    <priority>${entry.priority.toFixed(2)}</priority>`,
        '  </url>',
      ].join('\n')
    )
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    body,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildSecurityTxt(origin?: string): string {
  const baseUrl = normalizeOrigin(origin);
  return [
    'Contact: https://support.vz.gay',
    'Policy: https://vz.gay/legal/abuse',
    `Canonical: ${baseUrl}/.well-known/security.txt`,
    'Preferred-Languages: id, en',
    'Expires: 2027-12-31T23:59:59.000Z',
    '',
  ].join('\n');
}

export function buildHomeJsonLd(origin?: string): Record<string, unknown> {
  const baseUrl = normalizeOrigin(origin);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': 'https://vz.gay/#organization',
        name: 'vz.gay',
        legalName: 'PT Galeri Langkah Bahagia Yuwana',
        url: 'https://vz.gay',
        sameAs: ['https://nurdb.vz.gay', 'https://myaccount.vz.gay', 'https://support.vz.gay'],
      },
      {
        '@type': 'WebSite',
        '@id': `${baseUrl}/#website`,
        url: baseUrl,
        name: 'NurDB — Native Universal Rapid Databases',
        inLanguage: ['id-ID', 'en-US'],
        publisher: { '@id': 'https://vz.gay/#organization' },
      },
      {
        '@type': 'WebApplication',
        '@id': `${baseUrl}/#software`,
        name: 'NurDB',
        alternateName: 'Native Universal Rapid Databases',
        url: baseUrl,
        image: `${baseUrl}${SEO_OG_IMAGE_PATH}`,
        applicationCategory: 'DeveloperApplication',
        operatingSystem: 'All',
        inLanguage: ['id-ID', 'en-US'],
        softwareVersion: PUBLIC_CHANGELOG_RELEASES[0]?.version ?? '2.1.0',
        description:
          'Multi-model database service (Relational SQL + JSON Documents) in portable .nur containers with 3-tier isolation up to 10 GB/vault, <50ms CoW branching, Auto-Expire TTL, and team IAM.',
        featureList: [
          'Relational SQL + Schema-on-Read JSON Path queries (json_extract)',
          '3-tier isolated vaults up to 10 GB per application',
          'Sub-50ms Copy-on-Write instant branching & Auto-Expire TTL',
          'Portable .nur archive verified with SHA-256 checksums',
          'Six integrated NURDB Studio modules (Grids, Synapse, Lenses, Portals, Canvas, Flows)',
          'Project IAM RBAC with 4 roles and 13 granular permissions',
        ],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
        publisher: { '@id': 'https://vz.gay/#organization' },
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Apa itu NurDB dan apa keunggulan format kontainer .nur?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'NurDB adalah layanan basis data multi-model yang menyatukan tabel relasional dan dokumen JSON dalam satu kontainer portabel (.nur) terverifikasi SHA-256 hingga 10 GB per vault, lengkap dengan cabang instan CoW (<50ms) dan REST API v1.',
            },
          },
          {
            '@type': 'Question',
            name: 'How does NurDB 3-tier endpoint addressing work?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Every NurDB vault automatically receives a dedicated HTTPS endpoint formatted as https://<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech plus a REST v1 fallback path at https://nurdb.vz.gay/v1/<apps_id>-<project_id>-<nurdb_uuid>.',
            },
          },
          {
            '@type': 'Question',
            name: 'Does NurDB support instant branching and team collaboration?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Yes. NurDB provides sub-50ms Copy-on-Write branching with optional Auto-Expire TTL for previews, alongside Project IAM RBAC supporting Owner, Superadmin, Admin, and Users roles with 13 granular permissions.',
            },
          },
        ],
      },
    ],
  };
}

export function buildDocJsonLd(page: DocPage, origin?: string): Record<string, unknown> {
  const baseUrl = normalizeOrigin(origin);
  const pageUrl = `${baseUrl}/docs/${page.slug}`;
  const latestDate = PUBLIC_CHANGELOG_RELEASES[0]?.date ?? '2026-04-12';

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'TechArticle',
        '@id': `${pageUrl}#article`,
        headline: `${page.title.id} — ${page.title.en}`,
        description: page.summary.id,
        url: pageUrl,
        image: `${baseUrl}${SEO_OG_IMAGE_PATH}`,
        dateModified: latestDate,
        inLanguage: ['id-ID', 'en-US'],
        keywords: page.keywords.join(', '),
        isPartOf: {
          '@type': 'WebSite',
          name: 'NurDB Documentation',
          url: `${baseUrl}/docs`,
        },
        publisher: {
          '@type': 'Organization',
          name: 'vz.gay',
          url: 'https://vz.gay',
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'NurDB', item: baseUrl },
          { '@type': 'ListItem', position: 2, name: 'Documentation', item: `${baseUrl}/docs` },
          { '@type': 'ListItem', position: 3, name: page.shortTitle.id, item: pageUrl },
        ],
      },
    ],
  };
}

export function buildChangelogJsonLd(origin?: string): Record<string, unknown> {
  const baseUrl = normalizeOrigin(origin);
  return {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'NurDB Public Changelog',
    url: `${baseUrl}/changelog`,
    description:
      'Official public release notes for features, query performance upgrades, and security enhancements in NurDB.',
    inLanguage: ['id-ID', 'en-US'],
    blogPost: PUBLIC_CHANGELOG_RELEASES.map((release) => ({
      '@type': 'BlogPosting',
      headline: `v${release.version} — ${release.headline.id}`,
      description: release.summary.id,
      datePublished: `${release.date}T00:00:00Z`,
      url: `${baseUrl}/changelog#v${release.version}`,
      version: release.version,
    })),
  };
}

export function createMarkdownResponse(
  markdown: string,
  canonicalUrl: string,
  status = 200
): Response {
  return new Response(markdown, {
    status,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=900',
      'X-Robots-Tag': 'index, follow',
      'X-Content-Type-Options': 'nosniff',
      Link: `<${canonicalUrl}>; rel="canonical"`,
    },
  });
}
