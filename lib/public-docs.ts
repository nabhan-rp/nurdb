import type { Language } from './i18n';

export type CodeLangId = 'curl' | 'javascript' | 'python' | 'go' | 'php';

export type DocGroupId = 'getting-started' | 'core-guides' | 'api-reference';

export interface DocCalloutBlock {
  type: 'callout';
  tone: 'info' | 'warning' | 'success';
  title: Record<Language, string>;
  body: Record<Language, string>;
}

export interface DocParagraphBlock {
  type: 'paragraph';
  text: Record<Language, string>;
}

export interface DocListBlock {
  type: 'list';
  ordered?: boolean;
  items: Array<{
    lead?: Record<Language, string>;
    text: Record<Language, string>;
  }>;
}

export interface DocTableBlock {
  type: 'table';
  headers: Record<Language, string[]>;
  rows: Array<Record<Language, string[]>>;
  monoColumns?: number[];
}

export interface DocCodeBlock {
  type: 'code';
  title?: Record<Language, string>;
  snippets?: Partial<Record<CodeLangId, string>>;
  singleLang?: string;
  singleCode?: string;
}

export interface DocApiBuilderBlock {
  type: 'api-builder';
  defaultEndpointId?: string;
}

export type DocBlock =
  | DocParagraphBlock
  | DocListBlock
  | DocTableBlock
  | DocCalloutBlock
  | DocCodeBlock
  | DocApiBuilderBlock;

export interface DocSection {
  id: string;
  title: Record<Language, string>;
  blocks: DocBlock[];
}

export interface DocPage {
  slug: string;
  group: DocGroupId;
  title: Record<Language, string>;
  shortTitle: Record<Language, string>;
  summary: Record<Language, string>;
  readMinutes: number;
  keywords: string[];
  sections: DocSection[];
}

export const DOC_GROUPS: Array<{ id: DocGroupId; label: Record<Language, string> }> = [
  { id: 'getting-started', label: { id: 'Mulai Cepat', en: 'Getting Started' } },
  { id: 'core-guides', label: { id: 'Panduan Inti', en: 'Core Guides' } },
  { id: 'api-reference', label: { id: 'Referensi API', en: 'API Reference' } },
];

export const CODE_LANGUAGES: Array<{ id: CodeLangId; label: string }> = [
  { id: 'curl', label: 'cURL' },
  { id: 'javascript', label: 'JS / TS' },
  { id: 'python', label: 'Python' },
  { id: 'go', label: 'Go' },
  { id: 'php', label: 'PHP' },
];

export const PUBLIC_DOCS: DocPage[] = [
  {
    slug: 'quickstart',
    group: 'getting-started',
    title: {
      id: 'Pengantar & Quickstart',
      en: 'Introduction & Quickstart',
    },
    shortTitle: {
      id: 'Quickstart',
      en: 'Quickstart',
    },
    summary: {
      id: 'Aktifkan layanan NurDB, buat vault pertama Anda, dan jalankan kueri SQL + JSON pertama dalam waktu kurang dari dua menit lewat HTTPS standar.',
      en: 'Activate NurDB, create your first isolated vault, and run your first hybrid SQL + JSON query in under two minutes over standard HTTPS.',
    },
    readMinutes: 3,
    keywords: ['quickstart', 'mulai', 'install', 'vault', 'pertama', 'endpoint', 'hello world'],
    sections: [
      {
        id: 'ringkasan-nurdb',
        title: { id: 'Apa itu NurDB?', en: 'What is NurDB?' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'NurDB (Native Universal Rapid Databases) adalah layanan basis data multi-model yang menyatukan tabel relasional terstruktur dengan dokumen JSON fleksibel dalam satu kontainer portabel (.nur). Setiap aplikasi mendapatkan ruang terisolasi hingga 10 GB dengan endpoint HTTPS khusus.',
              en: 'NurDB (Native Universal Rapid Databases) is a multi-model database service uniting structured relational tables and flexible JSON documents inside a portable container (.nur). Each application receives up to 10 GB of isolated storage with its own dedicated HTTPS endpoint.',
            },
          },
          {
            type: 'list',
            items: [
              {
                lead: { id: 'Tanpa Driver Rumit', en: 'Zero Driver Friction' },
                text: {
                  id: 'Terhubung langsung melalui REST API v1 berbasis HTTPS dan JSON standar dari backend, frontend, CLI, maupun bahasa pemrograman apa pun.',
                  en: 'Connect directly over standard HTTPS and JSON via REST API v1 from any backend, frontend, CLI, or language runtime.',
                },
              },
              {
                lead: { id: 'Cabang Instan & TTL', en: 'Instant Branches & TTL' },
                text: {
                  id: 'Buat cabang Copy-on-Write (<50ms) untuk pratinjau fitur atau database sementara dengan kedaluwarsa otomatis.',
                  en: 'Fork Copy-on-Write branches (<50ms) for feature previews or spin up ephemeral vaults with automatic TTL expiration.',
                },
              },
              {
                lead: { id: 'Portabilitas Penuh', en: 'Full Portability' },
                text: {
                  id: 'Unduh seluruh tabel, skema relasi, formulir, dan aturan pemicu sebagai satu berkas .nur terverifikasi SHA-256 kapan saja.',
                  en: 'Download all tables, relation schemas, forms, and trigger rules as a single SHA-256 verified .nur archive anytime.',
                },
              },
            ],
          },
        ],
      },
      {
        id: 'langkah-pertama',
        title: { id: '4 Langkah Menjalankan Kueri Pertama', en: '4 Steps to Your First Query' },
        blocks: [
          {
            type: 'list',
            ordered: true,
            items: [
              {
                lead: { id: 'Aktivasi 1-Klik di Konsol', en: '1-Click Console Activation' },
                text: {
                  id: 'Masuk ke /console menggunakan Akun VZ, lalu klik "Aktifkan Layanan NurDB". Akun Anda otomatis memperoleh nurdb_uuid unik 8 karakter (contoh: zz8mh2m5).',
                  en: 'Sign in to /console with your VZ Account and click "Activate NurDB Service". Your account automatically receives a unique 8-character nurdb_uuid (e.g., zz8mh2m5).',
                },
              },
              {
                lead: { id: 'Buat Project & Vault Aplikasi', en: 'Create a Project & App Vault' },
                text: {
                  id: 'Buat Project (misal: toko) lalu tambahkan App/Vault (misal: kasir). Endpoint https://kasir-toko-zz8mh2m5.nurdb.tech langsung aktif bersama tabel awal items.',
                  en: 'Create a Project (e.g., store) and add an App/Vault (e.g., pos). The endpoint https://pos-store-zz8mh2m5.nurdb.tech activates immediately with a starter items table.',
                },
              },
              {
                lead: { id: 'Terbitkan Kunci API', en: 'Issue an API Key' },
                text: {
                  id: 'Buka tab Kunci API di Studio, lalu buat kunci nur_sec_ untuk server backend atau nur_pub_ untuk akses klien terbatas.',
                  en: 'Open the API Keys tab in Studio and issue a nur_sec_ key for backend services or a nur_pub_ key for policy-scoped browser clients.',
                },
              },
              {
                lead: { id: 'Kirim Permintaan HTTPS Pertama', en: 'Send Your First HTTPS Request' },
                text: {
                  id: 'Salin salah satu cuplikan 5 bahasa di bawah ini dan ganti endpoint serta token Anda.',
                  en: 'Copy any of the 5-language snippets below and replace the endpoint and token with your vault credentials.',
                },
              },
            ],
          },
          {
            type: 'code',
            title: { id: 'Kueri Pertama — POST /v1/query', en: 'First Query — POST /v1/query' },
            snippets: {
              curl: `curl -X POST "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query" \\
  -H "Authorization: Bearer nur_sec_your_secret_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "sql": "SELECT id, title, json_extract(payload, '\''$.tags[0]'\'') AS tag FROM items LIMIT 10;"
  }'`,
              javascript: `const res = await fetch('https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer nur_sec_your_secret_key',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    sql: "SELECT id, title, json_extract(payload, '$.tags[0]') AS tag FROM items LIMIT 10;",
  }),
});

const data = await res.json();
console.log(data.rows);`,
              python: `import requests

response = requests.post(
    "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query",
    headers={
        "Authorization": "Bearer nur_sec_your_secret_key",
        "Content-Type": "application/json",
    },
    json={
        "sql": "SELECT id, title, json_extract(payload, '$.tags[0]') AS tag FROM items LIMIT 10;"
    },
    timeout=10,
)
response.raise_for_status()
print(response.json()["rows"])`,
              go: `package main

import (
\t"bytes"
\t"fmt"
\t"io"
\t"net/http"
)

func main() {
\tbody := []byte(\`{"sql":"SELECT id, title, json_extract(payload, '$.tags[0]') AS tag FROM items LIMIT 10;"}\`)
\treq, _ := http.NewRequest("POST", "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query", bytes.NewBuffer(body))
\treq.Header.Set("Authorization", "Bearer nur_sec_your_secret_key")
\treq.Header.Set("Content-Type", "application/json")

\tresp, err := http.DefaultClient.Do(req)
\tif err != nil {
\t\tpanic(err)
\t}
\tdefer resp.Body.Close()

\traw, _ := io.ReadAll(resp.Body)
\tfmt.Println(string(raw))
}`,
              php: `<?php
$ch = curl_init('https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer nur_sec_your_secret_key',
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode([
        'sql' => "SELECT id, title, json_extract(payload, '$.tags[0]') AS tag FROM items LIMIT 10;",
    ]),
]);

$response = curl_exec($ch);
curl_close($ch);
print_r(json_decode($response, true));`,
            },
          },
          {
            type: 'callout',
            tone: 'info',
            title: {
              id: 'Ingin langsung mencoba payload & melihat respons JSON?',
              en: 'Want to test payloads and inspect JSON responses right away?',
            },
            body: {
              id: 'Buka bab Referensi REST API v1 untuk menggunakan Interactive API Request Builder lengkap dengan kustomisasi endpoint 3-tingkat dan simulasi kode status HTTP.',
              en: 'Open the REST API v1 Reference chapter to use the Interactive API Request Builder with live 3-tier endpoint customization and HTTP status simulations.',
            },
          },
        ],
      },
    ],
  },
  {
    slug: 'konsep-3-tingkat',
    group: 'getting-started',
    title: {
      id: 'Konsep 3-Tingkat & Siklus Hidup',
      en: '3-Tier Architecture & Lifecycle',
    },
    shortTitle: {
      id: 'Konsep 3-Tingkat',
      en: '3-Tier Concept',
    },
    summary: {
      id: 'Pahami struktur alamat <apps_id>-<project_id>-<nurdb_uuid>, aturan panjang DNS 63 karakter, serta status siklus hidup layanan Aktif, Hold (423), dan Hapus Permanen (410).',
      en: 'Understand the <apps_id>-<project_id>-<nurdb_uuid> address format, 63-character DNS rules, and the Active, Hold (423), and Permanent Removal (410) service lifecycle.',
    },
    readMinutes: 4,
    keywords: ['3-tingkat', 'three tier', 'apps_id', 'project_id', 'nurdb_uuid', 'hold', '423', '410', 'tombstone', 'lifecycle'],
    sections: [
      {
        id: 'struktur-identitas',
        title: { id: 'Struktur Identitas 3-Tingkat', en: '3-Tier Identity Structure' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Setiap vault database di NurDB diidentifikasi secara deterministik oleh gabungan tiga komponen yang dipisahkan tanda hubung. Desain ini menjamin isolasi namespace per akun sekaligus menjaga URL tetap ringkas dan mudah dibaca.',
              en: 'Every vault in NurDB is deterministically addressed by three hyphen-delimited segments. This guarantees per-account namespace isolation while keeping URLs clean and human-readable.',
            },
          },
          {
            type: 'table',
            monoColumns: [0, 1],
            headers: {
              id: ['Segmen', 'Aturan Format', 'Peran'],
              en: ['Segment', 'Format Rule', 'Role'],
            },
            rows: [
              {
                id: ['apps_id', 'a-z, 0-9, tanda hubung', 'Nama aplikasi atau cabang database di dalam project (contoh: kasir, kasir-pr-1).'],
                en: ['apps_id', 'a-z, 0-9, hyphens', 'Application or branch database name within the project (e.g., pos, pos-pr-1).'],
              },
              {
                id: ['project_id', 'a-z, 0-9 (tanpa hubung)', 'Pengelompokan lingkungan atau produk beserta anggota tim IAM-nya.'],
                en: ['project_id', 'a-z, 0-9 (no hyphens)', 'Product or workspace grouping that owns shared IAM team memberships.'],
              },
              {
                id: ['nurdb_uuid', '8 karakter alfanumerik', 'Identitas layanan unik milik akun Anda, diterbitkan sekali saat aktivasi 1-klik.'],
                en: ['nurdb_uuid', '8 alphanumeric chars', 'Unique service identifier assigned to your account upon 1-click activation.'],
              },
            ],
          },
          {
            type: 'callout',
            tone: 'warning',
            title: { id: 'Batas Label DNS 63 Karakter', en: '63-Character DNS Label Limit' },
            body: {
              id: 'Total panjang gabungan <apps_id>-<project_id>-<nurdb_uuid> tidak boleh melebihi 63 karakter agar subdomain *.nurdb.tech selalu valid dengan sertifikat TLS wildcard. Sisakan ruang untuk akhiran cabang seperti -pr-12.',
              en: 'The combined <apps_id>-<project_id>-<nurdb_uuid> label cannot exceed 63 characters so *.nurdb.tech wildcard TLS certificates remain valid. Leave headroom for branch suffixes such as -pr-12.',
            },
          },
        ],
      },
      {
        id: 'endpoint-ganda',
        title: { id: 'Subdomain Khusus & Jalur Fallback REST v1', en: 'Dedicated Subdomain & REST v1 Fallback' },
        blocks: [
          {
            type: 'table',
            monoColumns: [1],
            headers: {
              id: ['Jenis Alamat', 'Format URL', 'Kapan Dipakai'],
              en: ['Address Type', 'URL Format', 'When to Use'],
            },
            rows: [
              {
                id: ['Primary Subdomain', 'https://<apps>-<project>-<uuid>.nurdb.tech/v1/query', 'Rekomendasi utama untuk aplikasi produksi, SDK, dan WebSocket realtime.'],
                en: ['Primary Subdomain', 'https://<apps>-<project>-<uuid>.nurdb.tech/v1/query', 'Recommended default for production apps, SDKs, and realtime WebSocket streams.'],
              },
              {
                id: ['REST v1 Fallback Path', 'https://nurdb.vz.gay/v1/<apps>-<project>-<uuid>/query', 'Alternatif saat jaringan klien membatasi subdomain kustom atau firewall hanya mengizinkan domain utama.'],
                en: ['REST v1 Fallback Path', 'https://nurdb.vz.gay/v1/<apps>-<project>-<uuid>/query', 'Useful when corporate firewalls restrict custom subdomains and only allow the apex service host.'],
              },
            ],
          },
        ],
      },
      {
        id: 'siklus-hidup-layanan',
        title: { id: 'Siklus Hidup: Aktif, Hold (423), & Hapus Layanan (410)', en: 'Lifecycle: Active, Hold (423) & Service Deletion (410)' },
        blocks: [
          {
            type: 'table',
            monoColumns: [0, 1],
            headers: {
              id: ['Status', 'Kode HTTP', 'Perilaku Endpoint & Data'],
              en: ['State', 'HTTP Status', 'Endpoint & Data Behavior'],
            },
            rows: [
              {
                id: ['Aktif (Active)', '200 / 201', 'Seluruh operasi baca, tulis, kueri SQL/JSON, WebSocket, dan ekspor berjalan normal.'],
                en: ['Active', '200 / 201', 'All reads, writes, SQL/JSON queries, WebSocket streams, and exports operate normally.'],
              },
              {
                id: ['Hold / Dijeda', '423 Locked', 'Data tetap aman dan utuh, tetapi seluruh lalu lintas API ditolak sementara hingga layanan diaktifkan kembali.'],
                en: ['On Hold / Paused', '423 Locked', 'All stored data remains intact, while every API call is temporarily rejected until reactivated.'],
              },
              {
                id: ['Dihapus (Tombstone)', '410 Gone', 'Seluruh proyek dan vault dihapus permanen. nurdb_uuid lama masuk daftar tombstone dan tidak dapat digunakan ulang; aktivasi ulang menerbitkan nurdb_uuid baru.'],
                en: ['Deleted (Tombstone)', '410 Gone', 'All projects and vaults are permanently removed. The previous nurdb_uuid is permanently tombstoned; reactivating issues a fresh nurdb_uuid.'],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'autentikasi-token',
    group: 'getting-started',
    title: {
      id: 'Autentikasi & Kunci API',
      en: 'Authentication & API Keys',
    },
    shortTitle: {
      id: 'Autentikasi & Kunci',
      en: 'Auth & API Keys',
    },
    summary: {
      id: 'Pelajari perbedaan kunci server nur_sec_ dan kunci klien nur_pub_, konfigurasi kebijakan per tabel, serta praktik terbaik rotasi kunci.',
      en: 'Learn the difference between server-side nur_sec_ keys and browser-safe nur_pub_ keys, per-table policy rules, and key rotation best practices.',
    },
    readMinutes: 3,
    keywords: ['auth', 'token', 'bearer', 'nur_sec', 'nur_pub', 'api key', 'publicRead', 'publicWrite', 'security'],
    sections: [
      {
        id: 'jenis-kunci',
        title: { id: 'Perbandingan Kunci nur_sec_ vs nur_pub_', en: 'Comparing nur_sec_ vs nur_pub_ Keys' },
        blocks: [
          {
            type: 'table',
            monoColumns: [0],
            headers: {
              id: ['Prefiks Kunci', 'Lingkungan', 'Hak Akses'],
              en: ['Key Prefix', 'Environment', 'Access Scope'],
            },
            rows: [
              {
                id: ['nur_sec_...', 'Server / Backend / CI', 'Akses penuh ke seluruh tabel, DDL (CREATE/ALTER/DROP), kueri SQL, cabang CoW, dan ekspor .nur. Wajib dirahasiakan.'],
                en: ['nur_sec_...', 'Server / Backend / CI', 'Full access to all tables, DDL (CREATE/ALTER/DROP), SQL queries, CoW branches, and .nur export. Keep strictly secret.'],
              },
              {
                id: ['nur_pub_...', 'Frontend / Browser / Mobile', 'Hanya diizinkan mengakses tabel yang secara eksplisit mengaktifkan kebijakan publicRead, publicWrite, atau allowQuery.'],
                en: ['nur_pub_...', 'Frontend / Browser / Mobile', 'Restricted strictly to tables that explicitly opt in to publicRead, publicWrite, or allowQuery policies.'],
              },
            ],
          },
          {
            type: 'callout',
            tone: 'warning',
            title: { id: 'Jangan Pernah Menaruh nur_sec_ di Kode Klien', en: 'Never Embed nur_sec_ in Client Code' },
            body: {
              id: 'Selalu simpan kunci nur_sec_ pada variabel lingkungan server Anda. Gunakan kunci nur_pub_ bila formulir atau aplikasi frontend perlu membaca atau mengirim entri langsung ke tabel tertentu.',
              en: 'Always store nur_sec_ keys inside server-side environment variables. Use nur_pub_ keys whenever frontend apps or Portals forms interact directly with scoped tables.',
            },
          },
        ],
      },
      {
        id: 'kebijakan-tabel',
        title: { id: 'Kebijakan Keamanan per Tabel', en: 'Per-Table Security Policies' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Setiap tabel memiliki tiga saklar kebijakan independen yang dapat diubah kapan saja melalui tab Kunci API di NURDB Studio:',
              en: 'Every table exposes three independent policy switches configurable anytime from the API Keys tab inside NURDB Studio:',
            },
          },
          {
            type: 'table',
            monoColumns: [0],
            headers: {
              id: ['Kebijakan', 'Default', 'Efek untuk Kunci nur_pub_'],
              en: ['Policy', 'Default', 'Effect on nur_pub_ Keys'],
            },
            rows: [
              {
                id: ['publicRead', 'false', 'Mengizinkan pembacaan baris melalui GET /v1/tables/:table dan SELECT sederhana.'],
                en: ['publicRead', 'false', 'Allows reading rows via GET /v1/tables/:table and read-only SELECT queries.'],
              },
              {
                id: ['publicWrite', 'false', 'Mengizinkan penambahan baris baru via POST /v1/tables/:table atau formulir Portals publik.'],
                en: ['publicWrite', 'false', 'Allows inserting new rows via POST /v1/tables/:table or public Portals form submissions.'],
              },
              {
                id: ['allowQuery', 'false', 'Mengizinkan pengiriman kueri terfilter ke /v1/query terhadap tabel terkait (tetap memblokir DDL).'],
                en: ['allowQuery', 'false', 'Allows filtered queries to /v1/query against the table while keeping DDL statements blocked.'],
              },
            ],
          },
          {
            type: 'code',
            title: { id: 'Header Autentikasi Standar', en: 'Standard Authorization Header' },
            snippets: {
              curl: `curl "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/tables/items?limit=20" \\
  -H "Authorization: Bearer nur_pub_your_publishable_key"`,
              javascript: `const res = await fetch('https://kasir-toko-zz8mh2m5.nurdb.tech/v1/tables/items?limit=20', {
  headers: { Authorization: 'Bearer nur_pub_your_publishable_key' },
});
const { rows } = await res.json();`,
              python: `import requests

res = requests.get(
    "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/tables/items",
    params={"limit": 20},
    headers={"Authorization": "Bearer nur_pub_your_publishable_key"},
    timeout=10,
)
print(res.json()["rows"])`,
              go: `req, _ := http.NewRequest("GET", "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/tables/items?limit=20", nil)
req.Header.Set("Authorization", "Bearer nur_pub_your_publishable_key")
resp, _ := http.DefaultClient.Do(req)`,
              php: `<?php
$ch = curl_init('https://kasir-toko-zz8mh2m5.nurdb.tech/v1/tables/items?limit=20');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer nur_pub_your_publishable_key'],
]);
$data = json_decode(curl_exec($ch), true);`,
            },
          },
        ],
      },
    ],
  },
  {
    slug: 'sql-json',
    group: 'core-guides',
    title: {
      id: 'SQL Relasional & JSON Path',
      en: 'Relational SQL & JSON Paths',
    },
    shortTitle: {
      id: 'SQL & JSON Path',
      en: 'SQL & JSON Path',
    },
    summary: {
      id: 'Gabungkan integritas tabel relasional dengan kolom JSON dinamis menggunakan fungsi json_extract, penyaringan bersarang, dan tipe data tervalidasi.',
      en: 'Combine relational table integrity with dynamic JSON columns using json_extract, nested path filtering, and validated column types.',
    },
    readMinutes: 4,
    keywords: ['sql', 'json', 'json_extract', 'create table', 'insert', 'select', 'update', 'delete', 'schema'],
    sections: [
      {
        id: 'tipe-kolom',
        title: { id: 'Tipe Data Kolom yang Didukung', en: 'Supported Column Types' },
        blocks: [
          {
            type: 'table',
            monoColumns: [0, 2],
            headers: {
              id: ['Tipe', 'Kegunaan', 'Contoh Nilai'],
              en: ['Type', 'Usage', 'Example Value'],
            },
            rows: [
              {
                id: ['TEXT', 'Teks UTF-8, ID unik, slug, atau email.', '"ord_2026_01"'],
                en: ['TEXT', 'UTF-8 strings, unique IDs, slugs, or emails.', '"ord_2026_01"'],
              },
              {
                id: ['INTEGER / REAL', 'Bilangan bulat, penghitung stok, atau angka desimal.', '42 / 149500.50'],
                en: ['INTEGER / REAL', 'Whole numbers, counters, or floating-point amounts.', '42 / 149.50'],
              },
              {
                id: ['JSON', 'Dokumen bebas skema (Schema-on-Read) yang dapat diindeks dan diekstrak.', '{"tier":"pro","tags":["fast"]}'],
                en: ['JSON', 'Schema-on-Read JSON payloads queryable via path expressions.', '{"tier":"pro","tags":["fast"]}'],
              },
              {
                id: ['BOOLEAN / DATETIME', 'Bendera aktif/nonaktif dan penanda waktu ISO-8601.', 'true / "2026-04-12T08:00:00Z"'],
                en: ['BOOLEAN / DATETIME', 'Boolean flags and ISO-8601 timestamps.', 'true / "2026-04-12T08:00:00Z"'],
              },
            ],
          },
        ],
      },
      {
        id: 'kueri-hibrida',
        title: { id: 'Kueri Hibrida Relasional + json_extract', en: 'Hybrid Relational + json_extract Queries' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Anda dapat membuat tabel relasional standar lalu menyertakan kolom bertipe JSON untuk atribut dinamis. Fungsi json_extract(kolom, "$.jalur") dapat dipakai di bagian SELECT, WHERE, maupun ORDER BY.',
              en: 'Create standard relational tables alongside JSON columns for flexible attributes. Use json_extract(column, "$.path") across SELECT, WHERE, and ORDER BY clauses.',
            },
          },
          {
            type: 'code',
            title: { id: 'Contoh DDL & Kueri JSON Path', en: 'DDL & JSON Path Query Example' },
            singleLang: 'sql',
            singleCode: `CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  customer_email TEXT NOT NULL,
  total INTEGER NOT NULL,
  meta JSON
);

INSERT INTO orders (id, customer_email, total, meta)
VALUES (
  'ord_01',
  'ani@example.com',
  250000,
  '{"channel":"web","priority":"express","items":3}'
);

SELECT
  id,
  customer_email,
  json_extract(meta, '$.channel') AS channel,
  json_extract(meta, '$.priority') AS priority
FROM orders
WHERE json_extract(meta, '$.priority') = 'express'
ORDER BY total DESC
LIMIT 25;`,
          },
        ],
      },
    ],
  },
  {
    slug: 'dialek-kustom',
    group: 'core-guides',
    title: {
      id: 'Dialek Kustom (Custom Dialect)',
      en: 'Custom Query Dialect',
    },
    shortTitle: {
      id: 'Dialek Kustom',
      en: 'Custom Dialect',
    },
    summary: {
      id: 'Tulis kueri menggunakan kosakata lokal atau kamus token kustom per vault dengan mengaktifkan opsi useDialect: true di Lenses maupun REST API.',
      en: 'Write queries using localized keywords or a per-vault custom tokenizer dictionary by setting useDialect: true in Lenses or the REST API.',
    },
    readMinutes: 3,
    keywords: ['dialek', 'dialect', 'useDialect', 'AMBIL', 'DARI', 'DIMANA', 'BAHASA', 'lenses', 'tokenizer'],
    sections: [
      {
        id: 'cara-kerja-dialek',
        title: { id: 'Cara Kerja Pemetaan Token', en: 'How Token Mapping Works' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Ketika useDialect diaktifkan, NurDB menerjemahkan kata kunci kustom (di luar string literal) ke sintaks SQL standar secara aman sebelum dieksekusi. Fitur ini sangat membantu tim pendidikan, analis non-teknis, maupun DSL internal perusahaan.',
              en: 'When useDialect is enabled, NurDB safely translates custom keywords (outside quoted string literals) into standard SQL prior to execution. This helps educational teams, business analysts, and internal domain DSLs.',
            },
          },
          {
            type: 'table',
            monoColumns: [0, 1],
            headers: {
              id: ['Token Dialek (Contoh ID)', 'Padanan SQL Standar', 'Fungsi'],
              en: ['Dialect Token (ID Example)', 'Standard SQL Equivalent', 'Purpose'],
            },
            rows: [
              {
                id: ['AMBIL', 'SELECT', 'Memilih kolom atau ekspresi dari tabel.'],
                en: ['AMBIL', 'SELECT', 'Selects columns or expressions from a table.'],
              },
              {
                id: ['DARI', 'FROM', 'Menentukan tabel sumber kueri.'],
                en: ['DARI', 'FROM', 'Specifies the target table.'],
              },
              {
                id: ['DIMANA', 'WHERE', 'Menyaring baris berdasarkan kondisi.'],
                en: ['DIMANA', 'WHERE', 'Filters rows by predicate condition.'],
              },
              {
                id: ['URUTKAN', 'ORDER BY', 'Mengurutkan hasil berdasarkan kolom.'],
                en: ['URUTKAN', 'ORDER BY', 'Orders query results by column.'],
              },
              {
                id: ['BATAS', 'LIMIT', 'Membatasi jumlah maksimum baris hasil.'],
                en: ['BATAS', 'LIMIT', 'Caps the maximum number of returned rows.'],
              },
            ],
          },
          {
            type: 'code',
            title: { id: 'Menjalankan Kueri dengan useDialect: true', en: 'Running Queries with useDialect: true' },
            snippets: {
              curl: `curl -X POST "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query" \\
  -H "Authorization: Bearer nur_sec_your_secret_key" \\
  -H "Content-Type: application/json" \\
  -d '{
    "sql": "AMBIL id, title DARI items BATAS 5;",
    "useDialect": true
  }'`,
              javascript: `const res = await fetch('https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query', {
  method: 'POST',
  headers: {
    'Authorization': 'Bearer nur_sec_your_secret_key',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    sql: 'AMBIL id, title DARI items BATAS 5;',
    useDialect: true,
  }),
});
console.log(await res.json());`,
              python: `import requests

res = requests.post(
    "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query",
    headers={"Authorization": "Bearer nur_sec_your_secret_key"},
    json={"sql": "AMBIL id, title DARI items BATAS 5;", "useDialect": True},
    timeout=10,
)
print(res.json())`,
              go: `body := []byte(\`{"sql":"AMBIL id, title DARI items BATAS 5;","useDialect":true}\`)
req, _ := http.NewRequest("POST", "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/query", bytes.NewBuffer(body))
req.Header.Set("Authorization", "Bearer nur_sec_your_secret_key")
req.Header.Set("Content-Type", "application/json")`,
              php: `<?php
$payload = json_encode([
    'sql' => 'AMBIL id, title DARI items BATAS 5;',
    'useDialect' => true,
]);`,
            },
          },
        ],
      },
    ],
  },
  {
    slug: 'studio-modules',
    group: 'core-guides',
    title: {
      id: 'Panduan NURDB Studio (6 Modul)',
      en: 'NURDB Studio Guide (6 Modules)',
    },
    shortTitle: {
      id: 'Panduan Studio',
      en: 'Studio Modules',
    },
    summary: {
      id: 'Eksplorasi enam modul visual di dalam konsol NurDB: Grids, Synapse, Lenses, Portals, Canvas, dan Flows untuk pengelolaan data menyeluruh.',
      en: 'Explore all six visual modules inside the NurDB console: Grids, Synapse, Lenses, Portals, Canvas, and Flows for end-to-end data workflows.',
    },
    readMinutes: 4,
    keywords: ['studio', 'grids', 'synapse', 'lenses', 'portals', 'canvas', 'flows', 'webhook', 'relasi'],
    sections: [
      {
        id: 'enam-modul',
        title: { id: 'Ringkasan 6 Modul Terpadu', en: 'Overview of All 6 Integrated Modules' },
        blocks: [
          {
            type: 'table',
            monoColumns: [0],
            headers: {
              id: ['Modul', 'Fokus Utama', 'Kemampuan Kunci'],
              en: ['Module', 'Primary Focus', 'Key Capabilities'],
            },
            rows: [
              {
                id: ['Grids', 'Tabel & Dokumen', 'Sunting baris relasional dan isi JSON langsung seperti spreadsheet dengan pencarian dan penyaringan instan.'],
                en: ['Grids', 'Tables & Documents', 'Inspect and edit relational rows and JSON fields inline like a spreadsheet with live search and filters.'],
              },
              {
                id: ['Synapse', 'Relasi Visual', 'Petakan hubungan 1:1, 1:N, dan N:M antar tabel lengkap dengan aturan ON DELETE (RESTRICT, CASCADE, SET NULL).'],
                en: ['Synapse', 'Visual Relations', 'Map 1:1, 1:N, and N:M links between tables complete with ON DELETE referential rules.'],
              },
              {
                id: ['Lenses', 'Konsol Kueri', 'Jalankan SQL, json_extract, dan Dialek Kustom dengan tombol preset kueri cepat dan pratinjau hasil terstruktur.'],
                en: ['Lenses', 'Query Console', 'Execute SQL, json_extract, and Custom Dialect queries with quick presets and structured result inspection.'],
              },
              {
                id: ['Portals', 'Formulir Otomatis', 'Hasilkan formulir entri tervalidasi dari skema tabel secara otomatis dan langsung memicu Flows ON_INSERT.'],
                en: ['Portals', 'Auto Data Forms', 'Generate schema-validated entry forms automatically and trigger ON_INSERT Flows on every submission.'],
              },
              {
                id: ['Canvas', 'Laporan & Ringkasan', 'Pantau distribusi baris per tabel, ukuran penyimpanan aktif, total relasi Synapse, dan statistik eksekusi Flows.'],
                en: ['Canvas', 'Reports & Metrics', 'Track row distribution per table, active storage footprint, Synapse relation counts, and Flows execution totals.'],
              },
              {
                id: ['Flows', 'Pemicu & Webhook', 'Kirim notifikasi HTTPS terverifikasi atau catat log audit otomatis pada peristiwa ON_INSERT, ON_UPDATE, ON_DELETE, dan ON_TTL_EXPIRE.'],
                en: ['Flows', 'Triggers & Webhooks', 'Dispatch verified HTTPS webhooks or record audit entries on ON_INSERT, ON_UPDATE, ON_DELETE, and ON_TTL_EXPIRE events.'],
              },
            ],
          },
        ],
      },
      {
        id: 'payload-webhook-flows',
        title: { id: 'Format Payload Webhook Flows', en: 'Flows Webhook Payload Format' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Saat pemicu Flows bertipe HTTPS Webhook aktif, NurDB mengirimkan permintaan HTTP POST berformat JSON berikut ke URL tujuan Anda:',
              en: 'When an HTTPS Webhook Flows trigger fires, NurDB dispatches the following JSON HTTP POST payload to your target endpoint:',
            },
          },
          {
            type: 'code',
            title: { id: 'Contoh Payload Webhook ON_INSERT', en: 'ON_INSERT Webhook Payload Example' },
            singleLang: 'json',
            singleCode: `{
  "event": "ON_INSERT",
  "triggerName": "Sync Webhook Pesanan",
  "vault": "kasir-toko-zz8mh2m5",
  "table": "items",
  "timestamp": "2026-04-12T08:15:30.000Z",
  "record": {
    "id": "itm_02",
    "title": "Pesanan Express",
    "payload": { "source": "portal", "priority": "high" }
  }
}`,
          },
        ],
      },
    ],
  },
  {
    slug: 'cabang-cow-ttl',
    group: 'core-guides',
    title: {
      id: 'Cabang Instan CoW & Auto-Expire TTL',
      en: 'Instant CoW Branching & Auto-Expire TTL',
    },
    shortTitle: {
      id: 'Cabang CoW & TTL',
      en: 'Branching & TTL',
    },
    summary: {
      id: 'Gandakan database produksi menjadi cabang terisolasi di bawah 50ms untuk pengujian skema, pratinjau PR, dan lingkungan sementara dengan kedaluwarsa otomatis.',
      en: 'Fork production vaults into isolated branches in under 50ms for schema experiments, PR previews, and ephemeral environments with automatic TTL cleanup.',
    },
    readMinutes: 3,
    keywords: ['branch', 'cabang', 'cow', 'copy-on-write', 'ttl', 'ephemeral', 'fork', 'staging', 'preview'],
    sections: [
      {
        id: 'mekanisme-cow',
        title: { id: 'Cara Kerja Cabang Copy-on-Write (<50ms)', en: 'How Copy-on-Write Branching Works (<50ms)' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Membuat cabang di NurDB tidak menyalin ulang data secara lambat. Cabang baru mewarisi cuplikan skema dan baris dari vault induk di dalam Project yang sama dengan akhiran baru pada apps_id — misalnya kasir menjadi kasir-pr-1 — dan memiliki ruang isolasi data sendiri.',
              en: 'Branching in NurDB avoids slow full data dumps. A new branch inherits a snapshot of schema and rows from its parent vault inside the same Project using a suffix on apps_id — e.g., pos becomes pos-pr-1 — with complete write isolation.',
            },
          },
          {
            type: 'list',
            items: [
              {
                lead: { id: 'Uji Migrasi Tanpa Risiko', en: 'Zero-Risk Schema Migrations' },
                text: {
                  id: 'Uji perubahan tabel, relasi Synapse, atau kueri destruktif di cabang staging sebelum menerapkannya ke cabang main.',
                  en: 'Validate table alterations, Synapse relations, or destructive queries on a staging branch before touching main.',
                },
              },
              {
                lead: { id: 'Database per Pull Request', en: 'Database per Pull Request' },
                text: {
                  id: 'Kombinasikan akhiran pr-<nomor> dengan Auto-Expire TTL (misal 24 jam) agar lingkungan uji otomatis dibersihkan setelah PR selesai.',
                  en: 'Pair pr-<number> suffixes with an Auto-Expire TTL (such as 24 hours) so preview vaults clean up automatically once review wraps.',
                },
              },
            ],
          },
        ],
      },
      {
        id: 'ttl-otomatis',
        title: { id: 'Kebijakan Auto-Expire TTL', en: 'Auto-Expire TTL Behavior' },
        blocks: [
          {
            type: 'callout',
            tone: 'info',
            title: { id: 'Pemicu ON_TTL_EXPIRE', en: 'ON_TTL_EXPIRE Trigger Hook' },
            body: {
              id: 'Bila Anda memasang pemicu Flows untuk peristiwa ON_TTL_EXPIRE, NurDB dapat mengirimkan notifikasi webhook tepat sebelum vault sementara dibersihkan.',
              en: 'If you attach a Flows trigger for ON_TTL_EXPIRE, NurDB notifies your webhook endpoint right before the ephemeral vault is purged.',
            },
          },
        ],
      },
    ],
  },
  {
    slug: 'kontainer-nur',
    group: 'core-guides',
    title: {
      id: 'Kontainer Portabel (.nur) & Ekspor Terbuka',
      en: 'Portable .nur Containers & Open Exports',
    },
    shortTitle: {
      id: 'Kontainer .nur',
      en: '.nur Container',
    },
    summary: {
      id: 'Cadangkan, pindahkan, atau pulihkan seluruh database dalam satu berkas .nur terverifikasi checksum SHA-256, atau ekspor tabel ke format terbuka CSV, JSON, dan SQL.',
      en: 'Back up, migrate, or restore complete databases in a single SHA-256 verified .nur archive, or export tables to open CSV, JSON, and SQL formats.',
    },
    readMinutes: 3,
    keywords: ['.nur', 'backup', 'export', 'import', 'sha-256', 'csv', 'json', 'sql', 'portabel', 'restore'],
    sections: [
      {
        id: 'anatomi-berkas-nur',
        title: { id: 'Anatomi Berkas .nur', en: 'Anatomy of a .nur File' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Setiap berkas .nur menyimpan manifest metadata, definisi seluruh tabel beserta tipe kolom, seluruh baris relasional & dokumen JSON, peta relasi Synapse, konfigurasi dialek kustom, definisi Flows, serta checksum SHA-256 untuk memverifikasi keutuhan berkas saat diimpor kembali.',
              en: 'Each .nur archive encapsulates a versioned manifest, full table definitions, all relational rows and JSON documents, Synapse relation maps, custom dialect dictionaries, Flows rules, and a SHA-256 integrity checksum verified on import.',
            },
          },
          {
            type: 'code',
            title: { id: 'Unduh Cadangan .nur via REST API', en: 'Download a .nur Backup via REST API' },
            snippets: {
              curl: `curl -L "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/export.nur" \\
  -H "Authorization: Bearer nur_sec_your_secret_key" \\
  -o kasir-backup.nur`,
              javascript: `const res = await fetch('https://kasir-toko-zz8mh2m5.nurdb.tech/v1/export.nur', {
  headers: { Authorization: 'Bearer nur_sec_your_secret_key' },
});
const bundle = await res.json();
console.log('Checksum SHA-256:', bundle.checksum);`,
              python: `import requests

res = requests.get(
    "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/export.nur",
    headers={"Authorization": "Bearer nur_sec_your_secret_key"},
    timeout=30,
)
with open("kasir-backup.nur", "wb") as f:
    f.write(res.content)`,
              go: `req, _ := http.NewRequest("GET", "https://kasir-toko-zz8mh2m5.nurdb.tech/v1/export.nur", nil)
req.Header.Set("Authorization", "Bearer nur_sec_your_secret_key")
resp, _ := http.DefaultClient.Do(req)`,
              php: `<?php
$ch = curl_init('https://kasir-toko-zz8mh2m5.nurdb.tech/v1/export.nur');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer nur_sec_your_secret_key'],
]);
file_put_contents('kasir-backup.nur', curl_exec($ch));`,
            },
          },
        ],
      },
    ],
  },
  {
    slug: 'iam-tim-rbac',
    group: 'core-guides',
    title: {
      id: 'IAM & Kolaborasi Tim (RBAC)',
      en: 'Team IAM & Role-Based Access (RBAC)',
    },
    shortTitle: {
      id: 'IAM & Tim (RBAC)',
      en: 'Team IAM (RBAC)',
    },
    summary: {
      id: 'Atur kolaborator di level Project menggunakan empat peran terstruktur (Pemilik, Superadmin, Admin, Users) dan 13 izin granular untuk kontrol akses yang presisi.',
      en: 'Manage Project collaborators using four structured roles (Owner, Superadmin, Admin, Users) and 13 granular permissions for precise access governance.',
    },
    readMinutes: 4,
    keywords: ['iam', 'rbac', 'tim', 'team', 'superadmin', 'admin', 'users', 'owner', 'pemilik', 'permission', 'izin'],
    sections: [
      {
        id: 'matriks-peran',
        title: { id: 'Empat Peran Utama Project IAM', en: 'Four Project IAM Roles' },
        blocks: [
          {
            type: 'table',
            monoColumns: [0],
            headers: {
              id: ['Peran', 'Ringkasan Hak Default', 'Cocok Untuk'],
              en: ['Role', 'Default Permission Profile', 'Best Suited For'],
            },
            rows: [
              {
                id: ['Pemilik (Owner)', 'Kendali mutlak atas project, seluruh vault, anggota IAM, dan penghapusan project.', 'Pembuat project atau penanggung jawab utama akun.'],
                en: ['Owner', 'Unrestricted control over the project, all vaults, IAM membership, and project deletion.', 'Project creator or primary account owner.'],
              },
              {
                id: ['Superadmin', 'Seluruh 13 izin termasuk kelola anggota tim, kunci API, cabang CoW, dan hapus vault.', 'Tech lead, DevOps, atau arsitek database tim.'],
                en: ['Superadmin', 'All 13 permissions including team IAM management, API keys, CoW branching, and vault deletion.', 'Tech leads, DevOps engineers, or database architects.'],
              },
              {
                id: ['Admin', 'Kelola tabel, baris, kueri SQL, relasi, cabang, Flows, dan kunci API tanpa kelola anggota IAM.', 'Backend & full-stack developer aktif.'],
                en: ['Admin', 'Manage tables, rows, SQL queries, relations, branches, Flows, and API keys without IAM admin privileges.', 'Active backend and full-stack developers.'],
              },
              {
                id: ['Users', 'Akses baca/kueri dan pengiriman formulir Portals; dapat diperluas secara granular per izin.', 'Analis data, QA, atau staf operasional.'],
                en: ['Users', 'Read/query access and Portals form entry; can be selectively expanded per individual permission.', 'Data analysts, QA engineers, or operations staff.'],
              },
            ],
          },
        ],
      },
      {
        id: 'izin-granular',
        title: { id: 'Daftar 13 Izin Granular', en: 'All 13 Granular Permissions' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Setiap anggota non-Pemilik dapat dikustomisasi hak aksesnya di luar preset bawaan peran menggunakan selector izin di panel Anggota & IAM Proyek:',
              en: 'Any non-Owner member can be customized beyond their role preset using the permission selector inside the Project IAM panel:',
            },
          },
          {
            type: 'table',
            monoColumns: [0],
            headers: {
              id: ['Kunci Izin', 'Cakupan Operasi'],
              en: ['Permission Key', 'Operation Scope'],
            },
            rows: [
              {
                id: ['project.read / project.manage', 'Melihat informasi project atau mengubah nama/deskripsi project.'],
                en: ['project.read / project.manage', 'View project details or update project metadata.'],
              },
              {
                id: ['iam.manage', 'Mengundang, mengubah peran/izin, dan menghapus anggota tim project.'],
                en: ['iam.manage', 'Invite, update roles/permissions, and remove project collaborators.'],
              },
              {
                id: ['vault.create / vault.delete', 'Membuat vault aplikasi baru atau menghapus vault secara permanen.'],
                en: ['vault.create / vault.delete', 'Provision new app vaults or permanently delete existing vaults.'],
              },
              {
                id: ['data.read / data.write', 'Membaca baris tabel atau menambah, mengubah, dan menghapus data.'],
                en: ['data.read / data.write', 'Read table rows or insert, update, and delete records.'],
              },
              {
                id: ['schema.manage / query.execute', 'Mengubah struktur tabel & relasi Synapse, atau mengeksekusi kueri di Lenses.'],
                en: ['schema.manage / query.execute', 'Alter tables & Synapse relations, or run queries inside Lenses.'],
              },
              {
                id: ['branch.manage / flows.manage', 'Membuat cabang CoW baru atau mengonfigurasi pemicu webhook Flows.'],
                en: ['branch.manage / flows.manage', 'Fork Copy-on-Write branches or manage Flows webhook triggers.'],
              },
              {
                id: ['keys.manage / container.transfer', 'Menerbitkan/mencabut kunci API vault atau ekspor & impor berkas .nur.'],
                en: ['keys.manage / container.transfer', 'Issue/revoke vault API keys or export and import .nur archives.'],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'rest-api',
    group: 'api-reference',
    title: {
      id: 'Referensi REST API v1',
      en: 'REST API v1 Reference',
    },
    shortTitle: {
      id: 'REST API v1',
      en: 'REST API v1',
    },
    summary: {
      id: 'Daftar lengkap endpoint HTTPS publik NurDB beserta Interactive API Request Builder untuk mencoba payload dan meninjau format respons JSON secara langsung.',
      en: 'Complete reference for NurDB public HTTPS endpoints paired with an Interactive API Request Builder to test payloads and inspect JSON responses live.',
    },
    readMinutes: 5,
    keywords: ['rest', 'api', 'v1', 'query', 'tables', 'health', 'export', 'import', 'builder', 'playground', 'endpoint'],
    sections: [
      {
        id: 'api-request-builder',
        title: { id: 'Interactive API Request Builder', en: 'Interactive API Request Builder' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Sesuaikan identitas 3-tingkat Anda di bawah ini, pilih endpoint serta skenario respons, lalu jalankan simulasi untuk melihat struktur respons JSON, header HTTP, dan kode siap salin dalam 5 bahasa.',
              en: 'Customize your 3-tier identity below, pick an endpoint and response scenario, then run a simulation to inspect formatted JSON responses, HTTP headers, and copy-ready 5-language snippets.',
            },
          },
          {
            type: 'api-builder',
            defaultEndpointId: 'query',
          },
        ],
      },
      {
        id: 'daftar-endpoint',
        title: { id: 'Ringkasan Endpoint REST v1', en: 'REST v1 Endpoint Matrix' },
        blocks: [
          {
            type: 'table',
            monoColumns: [0, 1, 2],
            headers: {
              id: ['Metode', 'Path', 'Kunci Minimum', 'Fungsi'],
              en: ['Method', 'Path', 'Minimum Key', 'Description'],
            },
            rows: [
              {
                id: ['GET', '/v1/health', 'Publik / Opsional', 'Memeriksa ketersediaan endpoint vault dan status aktif/hold/tombstone.'],
                en: ['GET', '/v1/health', 'Public / Optional', 'Checks vault endpoint reachability and active/hold/tombstone status.'],
              },
              {
                id: ['POST', '/v1/query', 'nur_sec_ / nur_pub_*', 'Mengeksekusi pernyataan SQL, json_extract, atau Dialek Kustom (*nur_pub_ tunduk pada kebijakan allowQuery).'],
                en: ['POST', '/v1/query', 'nur_sec_ / nur_pub_*', 'Executes SQL, json_extract, or Custom Dialect statements (*nur_pub_ obeys allowQuery table policy).'],
              },
              {
                id: ['GET', '/v1/tables/:table', 'nur_sec_ / nur_pub_*', 'Mengambil daftar baris tabel dengan dukungan parameter ?limit= dan ?offset=.'],
                en: ['GET', '/v1/tables/:table', 'nur_sec_ / nur_pub_*', 'Lists table rows with optional ?limit= and ?offset= pagination parameters.'],
              },
              {
                id: ['POST', '/v1/tables/:table', 'nur_sec_ / nur_pub_*', 'Menyisipkan baris baru tervalidasi dan memicu Flows ON_INSERT.'],
                en: ['POST', '/v1/tables/:table', 'nur_sec_ / nur_pub_*', 'Inserts a validated row and triggers ON_INSERT Flows rules.'],
              },
              {
                id: ['GET', '/v1/export.nur', 'nur_sec_', 'Mengunduh bundel lengkap kontainer .nur terverifikasi SHA-256.'],
                en: ['GET', '/v1/export.nur', 'nur_sec_', 'Downloads a complete SHA-256 verified .nur container archive.'],
              },
              {
                id: ['POST', '/v1/import.nur', 'nur_sec_', 'Memulihkan skema dan data dari berkas .nur dengan validasi checksum otomatis.'],
                en: ['POST', '/v1/import.nur', 'nur_sec_', 'Restores schema and rows from a .nur archive with automatic checksum verification.'],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    slug: 'realtime-websocket',
    group: 'api-reference',
    title: {
      id: 'Realtime WebSocket',
      en: 'Realtime WebSocket',
    },
    shortTitle: {
      id: 'Realtime WebSocket',
      en: 'WebSocket',
    },
    summary: {
      id: 'Berlangganan peristiwa perubahan tabel secara langsung menggunakan WebSocket standar lengkap dengan heartbeat ping/pong otomatis yang hemat sumber daya.',
      en: 'Subscribe to live table change events over standard WebSockets with lightweight automatic ping/pong keepalives.',
    },
    readMinutes: 3,
    keywords: ['websocket', 'realtime', 'wss', 'ping', 'pong', 'subscribe', 'stream', 'live'],
    sections: [
      {
        id: 'koneksi-ws',
        title: { id: 'Membuka Koneksi Realtime', en: 'Opening a Realtime Connection' },
        blocks: [
          {
            type: 'paragraph',
            text: {
              id: 'Gunakan alamat wss://<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech/v1/realtime untuk menerima notifikasi langsung setiap kali baris ditambah, diubah, atau dihapus.',
              en: 'Connect to wss://<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech/v1/realtime to receive instant notifications whenever rows are inserted, updated, or deleted.',
            },
          },
          {
            type: 'code',
            title: { id: 'Contoh Klien WebSocket & Heartbeat ping/pong', en: 'WebSocket Client & ping/pong Heartbeat' },
            snippets: {
              javascript: `const ws = new WebSocket(
  'wss://kasir-toko-zz8mh2m5.nurdb.tech/v1/realtime?token=nur_pub_your_key'
);

ws.addEventListener('open', () => {
  ws.send(JSON.stringify({ type: 'subscribe', table: 'items' }));
});

// Kirim 'ping' ringan untuk menjaga sesi tetap hidup
const heartbeat = setInterval(() => {
  if (ws.readyState === WebSocket.OPEN) ws.send('ping');
}, 30000);

ws.addEventListener('message', (event) => {
  if (event.data === 'pong') return;
  const payload = JSON.parse(event.data);
  console.log('Peristiwa tabel:', payload);
});

ws.addEventListener('close', () => clearInterval(heartbeat));`,
              python: `import asyncio, json, websockets

async def listen():
    uri = "wss://kasir-toko-zz8mh2m5.nurdb.tech/v1/realtime?token=nur_pub_your_key"
    async with websockets.connect(uri) as ws:
        await ws.send(json.dumps({"type": "subscribe", "table": "items"}))
        async for message in ws:
            if message != "pong":
                print("Event:", json.loads(message))

asyncio.run(listen())`,
              go: `// Gunakan gorilla/websocket atau nhooyr.io/websocket ke:
// wss://kasir-toko-zz8mh2m5.nurdb.tech/v1/realtime?token=nur_pub_your_key
// Kirim frame teks {"type":"subscribe","table":"items"} dan "ping" tiap 30 detik.`,
              curl: `# Uji jabat tangan WebSocket menggunakan websocat:
websocat "wss://kasir-toko-zz8mh2m5.nurdb.tech/v1/realtime?token=nur_pub_your_key"`,
              php: `<?php
// Gunakan pustaka Ratchet/Pawl atau Swoole WebSocket Client ke:
// wss://kasir-toko-zz8mh2m5.nurdb.tech/v1/realtime?token=nur_pub_your_key
// Kirim pesan teks "ping" untuk menerima balasan otomatis "pong".`,
            },
          },
          {
            type: 'callout',
            tone: 'success',
            title: { id: 'Mode Siaga Otomatis saat Idle', en: 'Automatic Idle Efficiency' },
            body: {
              id: 'Kirim pesan teks polos "ping" tiap 30–60 detik bila perlu mengecek koneksi; server akan langsung membalas "pong" tanpa mengganggu jalur peristiwa data Anda.',
              en: 'Send a plain text "ping" frame every 30–60 seconds when verifying liveness; the endpoint replies "pong" immediately without interrupting your event stream.',
            },
          },
        ],
      },
    ],
  },
  {
    slug: 'kode-error-batas',
    group: 'api-reference',
    title: {
      id: 'Kode Error & Batas Penggunaan',
      en: 'Error Codes & Service Limits',
    },
    shortTitle: {
      id: 'Kode Error & Batas',
      en: 'Errors & Limits',
    },
    summary: {
      id: 'Referensi lengkap kode status HTTP NurDB, struktur objek error JSON, serta batas kapasitas penyimpanan dan panjang identitas.',
      en: 'Complete reference of NurDB HTTP status codes, JSON error payloads, storage capacity caps, and identifier limits.',
    },
    readMinutes: 3,
    keywords: ['error', 'status', '400', '401', '403', '404', '410', '423', '429', 'limit', 'batas', '10gb'],
    sections: [
      {
        id: 'kode-status-http',
        title: { id: 'Daftar Kode Status HTTP', en: 'HTTP Status Code Reference' },
        blocks: [
          {
            type: 'table',
            monoColumns: [0, 1],
            headers: {
              id: ['Kode', 'Nama', 'Penyebab & Solusi'],
              en: ['Code', 'Status', 'Cause & Resolution'],
            },
            rows: [
              {
                id: ['200 / 201', 'OK / Created', 'Permintaan berhasil diproses atau entri baru berhasil disimpan.'],
                en: ['200 / 201', 'OK / Created', 'Request succeeded or a new record was persisted.'],
              },
              {
                id: ['400', 'Bad Request', 'Sintaks SQL tidak valid, JSON body rusak, atau kolom wajib tidak diisi.'],
                en: ['400', 'Bad Request', 'Malformed SQL syntax, invalid JSON payload, or missing required columns.'],
              },
              {
                id: ['401', 'Unauthorized', 'Header Authorization tidak ada, token salah, kedaluwarsa, atau sudah dicabut.'],
                en: ['401', 'Unauthorized', 'Missing Authorization header, invalid token, expired key, or revoked key.'],
              },
              {
                id: ['403', 'Forbidden', 'Kunci nur_pub_ tidak memiliki izin kebijakan tabel (publicRead/publicWrite/allowQuery) atau anggota IAM tidak berhak.'],
                en: ['403', 'Forbidden', 'A nur_pub_ key lacks the required table policy (publicRead/publicWrite/allowQuery) or IAM permission.'],
              },
              {
                id: ['404', 'Not Found', 'Vault atau nama tabel tidak ditemukan pada endpoint yang dituju.'],
                en: ['404', 'Not Found', 'The target vault or table name does not exist on this endpoint.'],
              },
              {
                id: ['410', 'Gone', 'Layanan pada nurdb_uuid ini telah dihapus permanen (Tombstone). Gunakan nurdb_uuid baru setelah aktivasi ulang.'],
                en: ['410', 'Gone', 'The service for this nurdb_uuid was permanently deleted (Tombstone). Switch to your new nurdb_uuid after reactivation.'],
              },
              {
                id: ['423', 'Locked', 'Layanan NurDB sedang dalam status Hold. Aktifkan kembali dari Konsol untuk melanjutkan lalu lintas API.'],
                en: ['423', 'Locked', 'The NurDB service is currently on Hold. Resume the service from Console to restore API access.'],
              },
              {
                id: ['429', 'Too Many Requests', 'Batas laju permintaan per detik terlampaui. Terapkan jeda exponential backoff sebelum mencoba ulang.'],
                en: ['429', 'Too Many Requests', 'Per-second request burst limit exceeded. Retry using exponential backoff.'],
              },
            ],
          },
        ],
      },
      {
        id: 'batas-layanan',
        title: { id: 'Batas Kapasitas & Parameter', en: 'Capacity & Parameter Limits' },
        blocks: [
          {
            type: 'table',
            monoColumns: [1],
            headers: {
              id: ['Parameter', 'Batas', 'Catatan'],
              en: ['Parameter', 'Limit', 'Notes'],
            },
            rows: [
              {
                id: ['Kapasitas per Vault', '10 GB', 'Terisolasi penuh untuk setiap apps_id / cabang.'],
                en: ['Storage per Vault', '10 GB', 'Strictly isolated per apps_id or branch.'],
              },
              {
                id: ['Panjang Label Subdomain', '63 karakter', 'Total gabungan <apps_id>-<project_id>-<nurdb_uuid>.'],
                en: ['Subdomain Label Length', '63 chars', 'Combined length of <apps_id>-<project_id>-<nurdb_uuid>.'],
              },
              {
                id: ['Ukuran Payload JSON/SQL', '2 MB / request', 'Gunakan impor .nur bertahap untuk migrasi dataset besar.'],
                en: ['JSON/SQL Request Payload', '2 MB / request', 'Use .nur container import for bulk dataset migrations.'],
              },
              {
                id: ['Batas Default Baris SELECT', '1.000 baris', 'Gunakan LIMIT dan OFFSET untuk paginasi dataset besar.'],
                en: ['Default SELECT Row Cap', '1,000 rows', 'Use LIMIT and OFFSET pagination for larger result sets.'],
              },
            ],
          },
        ],
      },
    ],
  },
];
