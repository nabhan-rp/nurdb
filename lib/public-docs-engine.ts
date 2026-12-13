import type { Language } from './i18n';
import { PUBLIC_CHANGELOG_RELEASES } from './public-changelog';
import { PUBLIC_DOCS, type CodeLangId, type DocPage } from './public-docs';

export interface SearchResultItem {
  id: string;
  kind: 'doc' | 'section' | 'changelog';
  title: string;
  subtitle: string;
  href: string;
  groupLabel: string;
  score: number;
}

export interface ThreeTierInput {
  appsId: string;
  projectId: string;
  nurdbUuid: string;
}

export interface ThreeTierValidation {
  valid: boolean;
  fullLabel: string;
  length: number;
  error?: { id: string; en: string };
}

export type ApiEndpointId =
  | 'query'
  | 'health'
  | 'list-rows'
  | 'insert-row'
  | 'export-nur'
  | 'import-nur';

export type SimScenarioId = 'success' | '401' | '403' | '423' | '410';

export interface ApiEndpointPreset {
  id: ApiEndpointId;
  method: 'GET' | 'POST';
  path: string;
  label: Record<Language, string>;
  description: Record<Language, string>;
  defaultBody?: string;
}

export const API_ENDPOINT_PRESETS: ApiEndpointPreset[] = [
  {
    id: 'query',
    method: 'POST',
    path: '/v1/query',
    label: { id: 'Jalankan Kueri SQL / JSON', en: 'Execute SQL / JSON Query' },
    description: {
      id: 'Menjalankan SELECT, INSERT, UPDATE, json_extract, atau Dialek Kustom.',
      en: 'Runs SELECT, INSERT, UPDATE, json_extract, or Custom Dialect statements.',
    },
    defaultBody: JSON.stringify(
      {
        sql: "SELECT id, title, json_extract(payload, '$.tags[0]') AS primary_tag FROM items LIMIT 10;",
        useDialect: false,
      },
      null,
      2
    ),
  },
  {
    id: 'health',
    method: 'GET',
    path: '/v1/health',
    label: { id: 'Cek Kesehatan Endpoint', en: 'Check Endpoint Health' },
    description: {
      id: 'Memverifikasi status aktif vault, cabang aktif, dan keterjangkauan API.',
      en: 'Verifies vault availability, active branch, and API reachability.',
    },
  },
  {
    id: 'list-rows',
    method: 'GET',
    path: '/v1/tables/items?limit=10',
    label: { id: 'Ambil Daftar Baris Tabel', en: 'List Table Rows' },
    description: {
      id: 'Mengambil baris tabel secara langsung dengan dukungan paginasi limit & offset.',
      en: 'Retrieves rows directly from a table with limit & offset pagination.',
    },
  },
  {
    id: 'insert-row',
    method: 'POST',
    path: '/v1/tables/items',
    label: { id: 'Sisipkan Baris Baru', en: 'Insert Table Row' },
    description: {
      id: 'Memvalidasi kolom, menyimpan entri baru, dan memicu Flows ON_INSERT.',
      en: 'Validates column types, inserts a new record, and fires ON_INSERT Flows.',
    },
    defaultBody: JSON.stringify(
      {
        title: 'Entri API Builder',
        payload: { source: 'docs-builder', ready: true, tags: ['starter', 'verified'] },
      },
      null,
      2
    ),
  },
  {
    id: 'export-nur',
    method: 'GET',
    path: '/v1/export.nur',
    label: { id: 'Ekspor Kontainer .nur', en: 'Export .nur Container' },
    description: {
      id: 'Mengunduh bundel lengkap skema, baris, relasi, dan checksum SHA-256.',
      en: 'Downloads a complete schema, row, relation, and SHA-256 verified bundle.',
    },
  },
  {
    id: 'import-nur',
    method: 'POST',
    path: '/v1/import.nur',
    label: { id: 'Impor Kontainer .nur', en: 'Import .nur Container' },
    description: {
      id: 'Memulihkan kontainer .nur dengan validasi integritas checksum otomatis.',
      en: 'Restores a .nur container with automatic checksum integrity verification.',
    },
    defaultBody: JSON.stringify(
      {
        format: 'nur-v1',
        checksum: 'sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
        tables: ['items'],
      },
      null,
      2
    ),
  },
];

export function getDocPageBySlug(slug: string): DocPage | undefined {
  return PUBLIC_DOCS.find((page) => page.slug === slug);
}

export function getAdjacentDocPages(slug: string): {
  prev: DocPage | null;
  next: DocPage | null;
} {
  const index = PUBLIC_DOCS.findIndex((page) => page.slug === slug);
  if (index === -1) {
    return { prev: null, next: null };
  }
  return {
    prev: index > 0 ? PUBLIC_DOCS[index - 1] : null,
    next: index < PUBLIC_DOCS.length - 1 ? PUBLIC_DOCS[index + 1] : null,
  };
}

export function searchPublicContent(rawQuery: string, lang: Language): SearchResultItem[] {
  const query = rawQuery.trim().toLowerCase();
  const results: SearchResultItem[] = [];

  if (!query) {
    // Return top starter recommendations when search box is empty
    const recommendedSlugs = ['quickstart', 'rest-api', 'konsep-3-tingkat', 'sql-json', 'iam-tim-rbac'];
    for (const slug of recommendedSlugs) {
      const page = getDocPageBySlug(slug);
      if (!page) continue;
      results.push({
        id: `doc:${page.slug}`,
        kind: 'doc',
        title: page.title[lang],
        subtitle: page.summary[lang],
        href: `/docs/${page.slug}`,
        groupLabel: lang === 'id' ? 'Dokumentasi Populer' : 'Popular Docs',
        score: 100,
      });
    }
    const latest = PUBLIC_CHANGELOG_RELEASES[0];
    if (latest) {
      results.push({
        id: `changelog:${latest.version}`,
        kind: 'changelog',
        title: `v${latest.version} — ${latest.headline[lang]}`,
        subtitle: latest.summary[lang],
        href: `/changelog#v${latest.version}`,
        groupLabel: lang === 'id' ? 'Rilis Terbaru' : 'Latest Release',
        score: 90,
      });
    }
    return results;
  }

  const terms = query.split(/\s+/).filter(Boolean);

  for (const page of PUBLIC_DOCS) {
    const titleLower = page.title[lang].toLowerCase();
    const summaryLower = page.summary[lang].toLowerCase();
    const keywordsJoined = page.keywords.join(' ').toLowerCase();

    let pageScore = 0;
    for (const term of terms) {
      if (titleLower.includes(term)) pageScore += 20;
      if (page.slug.includes(term)) pageScore += 15;
      if (keywordsJoined.includes(term)) pageScore += 12;
      if (summaryLower.includes(term)) pageScore += 6;
    }

    if (pageScore > 0) {
      results.push({
        id: `doc:${page.slug}`,
        kind: 'doc',
        title: page.title[lang],
        subtitle: page.summary[lang],
        href: `/docs/${page.slug}`,
        groupLabel: lang === 'id' ? 'Halaman Dokumentasi' : 'Documentation',
        score: pageScore,
      });
    }

    for (const section of page.sections) {
      const secTitle = section.title[lang].toLowerCase();
      const secText = section.blocks
        .map((block) => {
          if (block.type === 'paragraph') return block.text[lang];
          if (block.type === 'callout') return `${block.title[lang]} ${block.body[lang]}`;
          if (block.type === 'list') {
            return block.items
              .map((it) => `${it.lead ? it.lead[lang] : ''} ${it.text[lang]}`)
              .join(' ');
          }
          if (block.type === 'table') {
            return block.rows.map((r) => r[lang].join(' ')).join(' ');
          }
          if (block.type === 'code') {
            return `${block.title ? block.title[lang] : ''} ${block.singleCode ?? ''}`;
          }
          return '';
        })
        .join(' ')
        .toLowerCase();

      let secScore = 0;
      for (const term of terms) {
        if (secTitle.includes(term)) secScore += 18;
        if (secText.includes(term)) secScore += 5;
      }

      if (secScore > 0) {
        results.push({
          id: `section:${page.slug}#${section.id}`,
          kind: 'section',
          title: section.title[lang],
          subtitle: `${page.shortTitle[lang]} · /docs/${page.slug}#${section.id}`,
          href: `/docs/${page.slug}#${section.id}`,
          groupLabel: lang === 'id' ? 'Bagian' : 'Section',
          score: secScore,
        });
      }
    }
  }

  for (const release of PUBLIC_CHANGELOG_RELEASES) {
    const haystack = [
      `v${release.version}`,
      release.version,
      release.headline[lang],
      release.summary[lang],
      ...release.highlights.map((h) => `${h.title[lang]} ${h.description[lang]}`),
    ]
      .join(' ')
      .toLowerCase();

    let relScore = 0;
    for (const term of terms) {
      if (release.version.includes(term) || `v${release.version}`.includes(term)) relScore += 22;
      if (release.headline[lang].toLowerCase().includes(term)) relScore += 14;
      if (haystack.includes(term)) relScore += 5;
    }

    if (relScore > 0) {
      results.push({
        id: `changelog:${release.version}`,
        kind: 'changelog',
        title: `v${release.version} — ${release.headline[lang]}`,
        subtitle: release.summary[lang],
        href: `/changelog#v${release.version}`,
        groupLabel: 'Changelog',
        score: relScore,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 12);
}

export function validateThreeTierParts(input: ThreeTierInput): ThreeTierValidation {
  const appsId = input.appsId.trim().toLowerCase();
  const projectId = input.projectId.trim().toLowerCase();
  const nurdbUuid = input.nurdbUuid.trim().toLowerCase();
  const fullLabel = `${appsId}-${projectId}-${nurdbUuid}`;

  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(appsId)) {
    return {
      valid: false,
      fullLabel,
      length: fullLabel.length,
      error: {
        id: 'apps_id hanya boleh berisi huruf kecil, angka, dan tanda hubung di tengah.',
        en: 'apps_id may only contain lowercase letters, numbers, and inner hyphens.',
      },
    };
  }

  if (!/^[a-z0-9]{2,24}$/.test(projectId)) {
    return {
      valid: false,
      fullLabel,
      length: fullLabel.length,
      error: {
        id: 'project_id harus 2–24 karakter alfanumerik kecil tanpa tanda hubung.',
        en: 'project_id must be 2–24 lowercase alphanumeric characters without hyphens.',
      },
    };
  }

  if (!/^[a-z0-9]{6,12}$/.test(nurdbUuid)) {
    return {
      valid: false,
      fullLabel,
      length: fullLabel.length,
      error: {
        id: 'nurdb_uuid harus berupa 6–12 karakter alfanumerik kecil (standar 8 karakter).',
        en: 'nurdb_uuid must be 6–12 lowercase alphanumeric characters (8 by default).',
      },
    };
  }

  if (fullLabel.length > 63) {
    return {
      valid: false,
      fullLabel,
      length: fullLabel.length,
      error: {
        id: `Panjang label gabungan (${fullLabel.length} karakter) melebihi batas DNS 63 karakter.`,
        en: `Combined label length (${fullLabel.length} chars) exceeds the 63-character DNS limit.`,
      },
    };
  }

  return {
    valid: true,
    fullLabel,
    length: fullLabel.length,
  };
}

export function buildEndpointUrls(input: ThreeTierInput & { path: string }): {
  primaryUrl: string;
  fallbackUrl: string;
  fullLabel: string;
} {
  const apps = input.appsId.trim().toLowerCase() || 'kasir';
  const project = input.projectId.trim().toLowerCase() || 'toko';
  const uuid = input.nurdbUuid.trim().toLowerCase() || 'zz8mh2m5';
  const fullLabel = `${apps}-${project}-${uuid}`;
  const cleanPath = input.path.startsWith('/') ? input.path : `/${input.path}`;
  const strippedV1 = cleanPath.replace(/^\/v1/, '') || '/health';

  return {
    fullLabel,
    primaryUrl: `https://${fullLabel}.nurdb.tech${cleanPath}`,
    fallbackUrl: `https://nurdb.vz.gay/v1/${fullLabel}${strippedV1}`,
  };
}

export function generateApiSnippets(params: {
  url: string;
  method: 'GET' | 'POST';
  token: string;
  body?: string;
}): Record<CodeLangId, string> {
  const { url, method, token } = params;
  const trimmedBody = params.body?.trim();
  const hasBody = method === 'POST' && Boolean(trimmedBody);
  const compactJson = (() => {
    if (!hasBody || !trimmedBody) return '';
    try {
      return JSON.stringify(JSON.parse(trimmedBody));
    } catch {
      return trimmedBody.replace(/\s+/g, ' ');
    }
  })();

  const curlSingleQuoted = compactJson.replace(/'/g, `'\\''`);

  const curl = hasBody
    ? `curl -X POST "${url}" \\\n  -H "Authorization: Bearer ${token}" \\\n  -H "Content-Type: application/json" \\\n  -d '${curlSingleQuoted}'`
    : `curl -X GET "${url}" \\\n  -H "Authorization: Bearer ${token}"`;

  const javascript = hasBody
    ? `const response = await fetch('${url}', {\n  method: 'POST',\n  headers: {\n    'Authorization': 'Bearer ${token}',\n    'Content-Type': 'application/json',\n  },\n  body: JSON.stringify(${trimmedBody}),\n});\n\nconst data = await response.json();\nconsole.log(response.status, data);`
    : `const response = await fetch('${url}', {\n  headers: {\n    'Authorization': 'Bearer ${token}',\n  },\n});\n\nconst data = await response.json();\nconsole.log(response.status, data);`;

  const python = hasBody
    ? `import json, requests\n\npayload = json.loads(r'''${compactJson}''')\nresponse = requests.post(\n    "${url}",\n    headers={\n        "Authorization": "Bearer ${token}",\n        "Content-Type": "application/json",\n    },\n    json=payload,\n    timeout=10,\n)\nprint(response.status_code, response.json())`
    : `import requests\n\nresponse = requests.get(\n    "${url}",\n    headers={"Authorization": "Bearer ${token}"},\n    timeout=10,\n)\nprint(response.status_code, response.json())`;

  const go = hasBody
    ? `package main\n\nimport (\n\t"bytes"\n\t"fmt"\n\t"io"\n\t"net/http"\n)\n\nfunc main() {\n\tpayload := []byte(${JSON.stringify(compactJson)})\n\treq, _ := http.NewRequest("POST", "${url}", bytes.NewBuffer(payload))\n\treq.Header.Set("Authorization", "Bearer ${token}")\n\treq.Header.Set("Content-Type", "application/json")\n\n\tresp, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer resp.Body.Close()\n\tbody, _ := io.ReadAll(resp.Body)\n\tfmt.Println(resp.StatusCode, string(body))\n}`
    : `package main\n\nimport (\n\t"fmt"\n\t"io"\n\t"net/http"\n)\n\nfunc main() {\n\treq, _ := http.NewRequest("GET", "${url}", nil)\n\treq.Header.Set("Authorization", "Bearer ${token}")\n\n\tresp, err := http.DefaultClient.Do(req)\n\tif err != nil {\n\t\tpanic(err)\n\t}\n\tdefer resp.Body.Close()\n\tbody, _ := io.ReadAll(resp.Body)\n\tfmt.Println(resp.StatusCode, string(body))\n}`;

  const phpBodyLiteral = compactJson.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const php = hasBody
    ? `<?php\n$ch = curl_init('${url}');\ncurl_setopt_array($ch, [\n    CURLOPT_POST => true,\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_HTTPHEADER => [\n        'Authorization: Bearer ${token}',\n        'Content-Type: application/json',\n    ],\n    CURLOPT_POSTFIELDS => '${phpBodyLiteral}',\n]);\n\n$raw = curl_exec($ch);\n$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);\ncurl_close($ch);\nvar_dump($status, json_decode($raw, true));`
    : `<?php\n$ch = curl_init('${url}');\ncurl_setopt_array($ch, [\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_HTTPHEADER => [\n        'Authorization: Bearer ${token}',\n    ],\n]);\n\n$raw = curl_exec($ch);\n$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);\ncurl_close($ch);\nvar_dump($status, json_decode($raw, true));`;

  return { curl, javascript, python, go, php };
}

export interface SimulatedApiResponse {
  status: number;
  statusText: string;
  durationMs: number;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

export function simulateApiResponse(params: {
  endpointId: ApiEndpointId;
  appsId: string;
  projectId: string;
  nurdbUuid: string;
  tokenMode: 'secret' | 'publishable';
  body?: string;
  scenario: SimScenarioId;
}): SimulatedApiResponse {
  const validation = validateThreeTierParts({
    appsId: params.appsId,
    projectId: params.projectId,
    nurdbUuid: params.nurdbUuid,
  });

  if (!validation.valid) {
    return {
      status: 400,
      statusText: 'Bad Request',
      durationMs: 4,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'x-nurdb-request-id': 'req_sim_invalid_host',
      },
      body: {
        ok: false,
        error: 'INVALID_THREE_TIER_ID',
        message: validation.error?.en ?? 'Invalid 3-tier endpoint identifier.',
      },
    };
  }

  const baseHeaders: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'x-nurdb-vault': validation.fullLabel,
    'x-nurdb-request-id': `req_${params.endpointId.replace('-', '_')}_94c2`,
  };

  if (params.scenario === '401') {
    return {
      status: 401,
      statusText: 'Unauthorized',
      durationMs: 6,
      headers: baseHeaders,
      body: {
        ok: false,
        error: 'UNAUTHORIZED',
        message: 'Invalid, expired, or revoked Bearer API key.',
      },
    };
  }

  if (params.scenario === '403') {
    return {
      status: 403,
      statusText: 'Forbidden',
      durationMs: 7,
      headers: baseHeaders,
      body: {
        ok: false,
        error: 'POLICY_DENIED',
        message:
          'Publishable key (nur_pub_) requires explicit table policy (publicRead / publicWrite / allowQuery).',
      },
    };
  }

  if (params.scenario === '423') {
    return {
      status: 423,
      statusText: 'Locked',
      durationMs: 5,
      headers: baseHeaders,
      body: {
        ok: false,
        error: 'SERVICE_ON_HOLD',
        message: `NurDB service (${params.nurdbUuid}) is currently on Hold. Resume from Console to restore traffic.`,
      },
    };
  }

  if (params.scenario === '410') {
    return {
      status: 410,
      statusText: 'Gone',
      durationMs: 5,
      headers: baseHeaders,
      body: {
        ok: false,
        error: 'SERVICE_TOMBSTONED',
        message: `NurDB identifier (${params.nurdbUuid}) was permanently deleted and cannot be reused.`,
      },
    };
  }

  // Automatic guard: publishable key cannot export/import .nur
  if (
    params.tokenMode === 'publishable' &&
    (params.endpointId === 'export-nur' || params.endpointId === 'import-nur')
  ) {
    return {
      status: 403,
      statusText: 'Forbidden',
      durationMs: 7,
      headers: baseHeaders,
      body: {
        ok: false,
        error: 'SECRET_KEY_REQUIRED',
        message: 'Container .nur export/import endpoints require a server secret key (nur_sec_).',
      },
    };
  }

  let parsedBody: Record<string, unknown> | null = null;
  if (
    params.endpointId === 'query' ||
    params.endpointId === 'insert-row' ||
    params.endpointId === 'import-nur'
  ) {
    try {
      parsedBody = params.body ? (JSON.parse(params.body) as Record<string, unknown>) : {};
    } catch {
      return {
        status: 400,
        statusText: 'Bad Request',
        durationMs: 4,
        headers: baseHeaders,
        body: {
          ok: false,
          error: 'INVALID_JSON',
          message: 'Request body must be valid JSON.',
        },
      };
    }
  }

  switch (params.endpointId) {
    case 'health':
      return {
        status: 200,
        statusText: 'OK',
        durationMs: 9,
        headers: baseHeaders,
        body: {
          ok: true,
          serviceStatus: 'active',
          vault: validation.fullLabel,
          branch: 'main',
          mode: 'permanent',
          tablesCount: 1,
        },
      };
    case 'list-rows':
      return {
        status: 200,
        statusText: 'OK',
        durationMs: 12,
        headers: baseHeaders,
        body: {
          ok: true,
          table: 'items',
          count: 2,
          rows: [
            {
              id: 'itm_01',
              title: 'Entri Pertama',
              payload: { ready: true, tags: ['starter'] },
            },
            {
              id: 'itm_02',
              title: 'Katalog Produk',
              payload: { ready: true, tags: ['catalog', 'featured'] },
            },
          ],
        },
      };
    case 'insert-row': {
      const title =
        typeof parsedBody?.title === 'string' && parsedBody.title.trim()
          ? parsedBody.title.trim()
          : 'Entri Baru';
      const payload =
        parsedBody?.payload && typeof parsedBody.payload === 'object'
          ? parsedBody.payload
          : { source: 'api' };
      return {
        status: 201,
        statusText: 'Created',
        durationMs: 14,
        headers: baseHeaders,
        body: {
          ok: true,
          table: 'items',
          inserted: {
            id: 'itm_03',
            title,
            payload,
          },
          flowsTriggered: 1,
        },
      };
    }
    case 'export-nur':
      return {
        status: 200,
        statusText: 'OK',
        durationMs: 19,
        headers: {
          ...baseHeaders,
          'content-disposition': `attachment; filename="${validation.fullLabel}.nur"`,
        },
        body: {
          format: 'nur-v1',
          vault: validation.fullLabel,
          exportedAt: '2026-04-12T08:30:00.000Z',
          checksum: 'sha256:4f1e88a2d5a0c4b1e7b0d6f9a32f9e10c7426d938f7c3314f6c8d942b8e11a2c',
          summary: {
            tables: 1,
            rows: 2,
            relations: 0,
            flows: 1,
            sizeBytes: 1248,
          },
        },
      };
    case 'import-nur':
      return {
        status: 200,
        statusText: 'OK',
        durationMs: 24,
        headers: baseHeaders,
        body: {
          ok: true,
          vault: validation.fullLabel,
          checksumVerified: true,
          restoredTables: Array.isArray(parsedBody?.tables) ? parsedBody.tables : ['items'],
          rowsRestored: 2,
        },
      };
    case 'query':
    default: {
      const sqlText = typeof parsedBody?.sql === 'string' ? parsedBody.sql.trim() : '';
      if (!sqlText) {
        return {
          status: 400,
          statusText: 'Bad Request',
          durationMs: 5,
          headers: baseHeaders,
          body: {
            ok: false,
            error: 'EMPTY_SQL',
            message: 'Field "sql" is required and cannot be empty.',
          },
        };
      }
      return {
        status: 200,
        statusText: 'OK',
        durationMs: 11,
        headers: baseHeaders,
        body: {
          ok: true,
          vault: validation.fullLabel,
          dialectTranslated: Boolean(parsedBody?.useDialect),
          rowCount: 2,
          rows: [
            { id: 'itm_01', title: 'Entri Pertama', primary_tag: 'starter' },
            { id: 'itm_02', title: 'Katalog Produk', primary_tag: 'catalog' },
          ],
          metrics: {
            rowsRead: 2,
            rowsWritten: 0,
          },
        },
      };
    }
  }
}
