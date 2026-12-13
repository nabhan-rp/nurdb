import type { Language } from './i18n';

export type ChangelogCategory = 'feature' | 'security' | 'performance';

export interface ChangelogItem {
  category: ChangelogCategory;
  title: Record<Language, string>;
  description: Record<Language, string>;
}

export interface PublicRelease {
  version: string;
  date: string; // ISO YYYY-MM-DD
  headline: Record<Language, string>;
  summary: Record<Language, string>;
  highlights: ChangelogItem[];
}

export const PUBLIC_SITE_ORIGIN = 'https://nurdb.vz.gay';

export const PUBLIC_CHANGELOG_RELEASES: PublicRelease[] = [
  {
    version: '2.1.0',
    date: '2026-04-12',
    headline: {
      id: 'Portal Dokumentasi Interaktif, Koneksi Realtime Lebih Hemat, & Changelog Publik',
      en: 'Interactive Documentation Portal, Efficient Realtime Connections & Public Changelog',
    },
    summary: {
      id: 'Pembaruan ini menghadirkan portal dokumentasi 3 kolom dengan pencarian cepat Cmd+K, Interactive API Request Builder, penyempurnaan koneksi WebSocket realtime, serta halaman catatan rilis publik lengkap dengan RSS dan JSON Feed.',
      en: 'This release introduces a 3-column developer documentation portal with Cmd+K search, an Interactive API Request Builder, more resilient WebSocket realtime connections, and a public changelog with RSS and JSON Feeds.',
    },
    highlights: [
      {
        category: 'feature',
        title: {
          id: 'Portal Dokumentasi Multi-Halaman & API Builder Interaktif',
          en: 'Multi-Page Developer Docs & Interactive API Builder',
        },
        description: {
          id: 'Dokumentasi publik kini dibagi ke dalam 12 bab terstruktur dengan contoh kode 5 bahasa (cURL, JavaScript/TypeScript, Python, Go, PHP) dan simulator permintaan REST API langsung di browser.',
          en: 'Public documentation is now organized into 12 structured chapters featuring 5-language snippets (cURL, JavaScript/TypeScript, Python, Go, PHP) and an in-browser REST API request simulator.',
        },
      },
      {
        category: 'performance',
        title: {
          id: 'Mode Siaga Otomatis untuk Koneksi WebSocket Realtime',
          en: 'Automatic Idle Efficiency for Realtime WebSocket Streams',
        },
        description: {
          id: 'Koneksi WebSocket pada setiap vault kini mendukung heartbeat ping/pong otomatis yang hemat sumber daya saat idle tanpa memutus langganan perubahan baris.',
          en: 'Per-vault WebSocket connections now support lightweight automatic ping/pong heartbeats during idle periods without dropping live table subscriptions.',
        },
      },
      {
        category: 'performance',
        title: {
          id: 'Kueri Baca (SELECT) Lebih Ringan & Responsif',
          en: 'Lighter, Faster Read Queries (SELECT)',
        },
        description: {
          id: 'Eksekusi kueri baca kini melewatkan penulisan ulang metadata yang tidak perlu sehingga latensi konsol Lenses dan endpoint GET/POST /v1/query terasa lebih cepat.',
          en: 'Read-only queries now skip redundant metadata rewrites, lowering tail latency across Lenses console queries and /v1/query endpoints.',
        },
      },
      {
        category: 'feature',
        title: {
          id: 'Changelog Publik dengan RSS 2.0 & JSON Feed 1.1',
          en: 'Public Changelog with RSS 2.0 & JSON Feed 1.1',
        },
        description: {
          id: 'Tim dan developer kini dapat memantau seluruh rilis produk secara terbuka melalui /changelog atau berlangganan otomatis lewat /changelog/rss.xml dan /changelog.json.',
          en: 'Teams and developers can now follow every product release at /changelog or subscribe automatically via /changelog/rss.xml and /changelog.json.',
        },
      },
    ],
  },
  {
    version: '2.0.0',
    date: '2026-04-06',
    headline: {
      id: 'Isolasi Penuh per Vault Database & IAM Kolaborasi Tim (RBAC)',
      en: 'Dedicated Per-Vault Database Isolation & Team IAM (RBAC)',
    },
    summary: {
      id: 'Setiap aplikasi kini berjalan di ruang penyimpanan terisolasi penuh hingga 10 GB per vault, disertai manajemen anggota tim berbasis peran (Pemilik, Superadmin, Admin, Users) dengan 13 izin granular per project.',
      en: 'Every application now runs inside a fully isolated database vault with up to 10 GB capacity, paired with role-based team collaboration (Owner, Superadmin, Admin, Users) and 13 granular project permissions.',
    },
    highlights: [
      {
        category: 'performance',
        title: {
          id: 'Ruang Penyimpanan Terisolasi per Vault hingga 10 GB',
          en: 'Dedicated Isolated Storage per Vault up to 10 GB',
        },
        description: {
          id: 'Data tabel, dokumen JSON, relasi Synapse, formulir Portals, dan alur Flows setiap aplikasi disimpan terpisah penuh untuk performa konsisten dan isolasi antar-proyek yang ketat.',
          en: 'Tables, JSON documents, Synapse relations, Portals forms, and Flows triggers for each app are strictly separated for predictable speed and tenant isolation.',
        },
      },
      {
        category: 'security',
        title: {
          id: 'IAM Proyek dengan 4 Peran & 13 Izin Granular',
          en: 'Project IAM with 4 Roles & 13 Granular Permissions',
        },
        description: {
          id: 'Undang kolaborator berdasarkan email atau identitas akun ke dalam project sebagai Superadmin, Admin, atau Users, lalu atur izin spesifik untuk kelola tabel, kueri SQL, cabang CoW, kunci API, hingga ekspor .nur.',
          en: 'Invite collaborators by email or account identity as Superadmin, Admin, or Users, and fine-tune permissions across tables, SQL queries, CoW branches, API keys, and .nur exports.',
        },
      },
      {
        category: 'security',
        title: {
          id: 'Kontrol Siklus Hidup Layanan: Aktivasi, Hold (423), & Hapus Permanen (410)',
          en: 'Service Lifecycle Controls: Activation, Hold (423) & Permanent Removal (410)',
        },
        description: {
          id: 'Pemilik akun dapat menjeda seluruh endpoint dengan status HTTP 423 Locked saat pemeliharaan, atau menghapus layanan secara permanen dengan status 410 Gone dan proteksi penggunaan ulang identitas.',
          en: 'Account owners can pause all database traffic with HTTP 423 Locked during maintenance, or permanently remove the service with HTTP 410 Gone and identity tombstone protection.',
        },
      },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-03-18',
    headline: {
      id: 'Peluncuran Perdana NurDB — Multi-Model Vault, NURDB Studio, & Kontainer .nur',
      en: 'Initial Launch of NurDB — Multi-Model Vaults, NURDB Studio & .nur Containers',
    },
    summary: {
      id: 'Rilis perdana NurDB sebagai basis data multi-model (Relasional + Dokumen JSON) dengan arsitektur alamat 3-tingkat, cabang instan Copy-on-Write (<50ms), dialek kustom, dan 6 modul NURDB Studio.',
      en: 'The inaugural release of NurDB combining relational tables and flexible JSON documents with 3-tier addressing, sub-50ms Copy-on-Write branching, custom query dialects, and 6 NURDB Studio modules.',
    },
    highlights: [
      {
        category: 'feature',
        title: {
          id: 'Identitas 3-Tingkat & Endpoint HTTPS Otomatis',
          en: '3-Tier Identity & Automatic HTTPS Endpoints',
        },
        description: {
          id: 'Setiap database mendapatkan alamat otomatis <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech dan jalur REST v1 yang siap dipakai sejak detik pertama dibuat.',
          en: 'Each database receives an automatic <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech endpoint and REST v1 path ready immediately upon creation.',
        },
      },
      {
        category: 'feature',
        title: {
          id: '6 Modul Terpadu NURDB Studio',
          en: 'Six Integrated NURDB Studio Modules',
        },
        description: {
          id: 'Kelola data secara visual menggunakan Grids, peta relasi Synapse, konsol kueri Lenses dengan Dialek Kustom, formulir otomatis Portals, ringkasan Canvas, dan pemicu webhook Flows.',
          en: 'Manage your data visually with Grids, Synapse relation maps, Lenses SQL & custom-dialect console, Portals forms, Canvas summaries, and Flows webhook triggers.',
        },
      },
      {
        category: 'feature',
        title: {
          id: 'Cabang Instan CoW (<50ms), TTL Otomatis, & Berkas Portabel .nur',
          en: 'Instant CoW Branches (<50ms), Auto-Expire TTL & Portable .nur Bundles',
        },
        description: {
          id: 'Gandakan database untuk uji coba fitur atau PR dalam milidetik, tetapkan masa kedaluwarsa otomatis, dan unduh seluruh isi vault dalam satu berkas .nur terverifikasi SHA-256.',
          en: 'Fork databases for staging or PR previews in milliseconds, attach automatic expiration TTLs, and export complete vaults into SHA-256 verified .nur archives.',
        },
      },
      {
        category: 'security',
        title: {
          id: 'Kunci API Terpisah (nur_sec_ & nur_pub_) dengan Kebijakan per Tabel',
          en: 'Scoped API Keys (nur_sec_ & nur_pub_) with Per-Table Policies',
        },
        description: {
          id: 'Pisahkan kunci server penuh (nur_sec_) dari kunci klien frontend (nur_pub_) yang dibatasi oleh aturan publicRead, publicWrite, dan allowQuery pada masing-masing tabel.',
          en: 'Separate full-access server secrets (nur_sec_) from browser-safe publishable keys (nur_pub_) constrained by per-table publicRead, publicWrite, and allowQuery policies.',
        },
      },
    ],
  },
];

export function filterPublicReleases(
  releases: PublicRelease[],
  category: 'all' | ChangelogCategory
): PublicRelease[] {
  if (category === 'all') {
    return releases;
  }
  return releases
    .map((release) => ({
      ...release,
      highlights: release.highlights.filter((item) => item.category === category),
    }))
    .filter((release) => release.highlights.length > 0);
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function formatReleaseDate(isoDate: string, lang: Language): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

export function buildChangelogRssXml(
  origin: string = PUBLIC_SITE_ORIGIN,
  lang: Language = 'id'
): string {
  const baseUrl = origin.replace(/\/+$/, '');
  const channelTitle = lang === 'id' ? 'NurDB — Changelog Publik' : 'NurDB — Public Changelog';
  const channelDesc =
    lang === 'id'
      ? 'Catatan rilis resmi fitur, peningkatan performa, dan keamanan layanan basis data multi-model NurDB.'
      : 'Official release notes for features, performance upgrades, and security updates on NurDB.';

  const itemsXml = PUBLIC_CHANGELOG_RELEASES.map((release) => {
    const link = `${baseUrl}/changelog#v${release.version}`;
    const pubDate = new Date(`${release.date}T00:00:00Z`).toUTCString();
    const bulletLines = release.highlights
      .map((item) => `• ${item.title[lang]}: ${item.description[lang]}`)
      .join('\n');
    const fullDescription = `${release.summary[lang]}\n\n${bulletLines}`;
    const categories = Array.from(new Set(release.highlights.map((h) => h.category)))
      .map((cat) => `      <category>${escapeXml(cat)}</category>`)
      .join('\n');

    return [
      '    <item>',
      `      <title>${escapeXml(`v${release.version} — ${release.headline[lang]}`)}</title>`,
      `      <link>${escapeXml(link)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
      `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
      categories,
      `      <description>${escapeXml(fullDescription)}</description>`,
      '    </item>',
    ].join('\n');
  }).join('\n');

  const lastBuildDate = new Date(`${PUBLIC_CHANGELOG_RELEASES[0].date}T00:00:00Z`).toUTCString();

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(channelTitle)}</title>`,
    `    <link>${escapeXml(`${baseUrl}/changelog`)}</link>`,
    `    <description>${escapeXml(channelDesc)}</description>`,
    `    <language>${lang === 'id' ? 'id-ID' : 'en-US'}</language>`,
    `    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(`${baseUrl}/changelog/rss.xml`)}" rel="self" type="application/rss+xml" />`,
    itemsXml,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

export interface JsonFeedPayload {
  version: string;
  title: string;
  home_page_url: string;
  feed_url: string;
  description: string;
  language: string;
  items: Array<{
    id: string;
    url: string;
    title: string;
    summary: string;
    content_text: string;
    date_published: string;
    tags: string[];
  }>;
}

export function buildChangelogJsonFeed(
  origin: string = PUBLIC_SITE_ORIGIN,
  lang: Language = 'id'
): JsonFeedPayload {
  const baseUrl = origin.replace(/\/+$/, '');
  return {
    version: 'https://jsonfeed.org/version/1.1',
    title: lang === 'id' ? 'NurDB — Changelog Publik' : 'NurDB — Public Changelog',
    home_page_url: `${baseUrl}/changelog`,
    feed_url: `${baseUrl}/changelog.json`,
    description:
      lang === 'id'
        ? 'Catatan rilis resmi fitur, peningkatan performa, dan keamanan layanan basis data multi-model NurDB.'
        : 'Official release notes for features, performance upgrades, and security updates on NurDB.',
    language: lang === 'id' ? 'id-ID' : 'en-US',
    items: PUBLIC_CHANGELOG_RELEASES.map((release) => {
      const url = `${baseUrl}/changelog#v${release.version}`;
      const details = release.highlights
        .map((item) => `- ${item.title[lang]}: ${item.description[lang]}`)
        .join('\n');
      return {
        id: `nurdb-v${release.version}`,
        url,
        title: `v${release.version} — ${release.headline[lang]}`,
        summary: release.summary[lang],
        content_text: `${release.summary[lang]}\n\n${details}`,
        date_published: `${release.date}T00:00:00Z`,
        tags: Array.from(new Set([`v${release.version}`, ...release.highlights.map((h) => h.category)])),
      };
    }),
  };
}
