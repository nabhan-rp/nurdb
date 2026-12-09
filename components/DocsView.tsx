'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Copy, KeyRound, Lock, Terminal } from 'lucide-react';
import { useApp } from './AppProviders';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

type SnippetLang = 'curl' | 'js' | 'python';

export function DocsView() {
  const { lang } = useApp();
  const [appsId, setAppsId] = useState('prod');
  const [projectId, setProjectId] = useState('kedaikopi');
  const [nurdbUuid, setNurdbUuid] = useState('a7f9c2d1');
  const [codeLang, setCodeLang] = useState<SnippetLang>('curl');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const safeApps = appsId.trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'prod';
  const safeProject = projectId.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'kedaikopi';
  const safeUuid = nurdbUuid.trim().toLowerCase().replace(/[^a-z0-9]/g, '') || 'a7f9c2d1';
  const safeVaultId = `${safeApps}-${safeProject}-${safeUuid}`;

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const querySnippets: Record<SnippetLang, string> = {
    curl: `curl -X POST "https://${safeVaultId}.nurdb.tech/query" \\
  -H "Authorization: Bearer nur_sec_YOUR_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "sql": "SELECT sku, title, price_idr, json_extract(attributes, '\''$.origin'\'') AS origin FROM products LIMIT 10"
  }'`,
    js: `const res = await fetch("https://${safeVaultId}.nurdb.tech/query", {
  method: "POST",
  headers: {
    "Authorization": "Bearer nur_sec_YOUR_API_TOKEN",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    sql: "SELECT sku, title, price_idr, json_extract(attributes, '$.origin') AS origin FROM products LIMIT 10",
  }),
});

const data = await res.json();
console.log(data.rows);`,
    python: `import requests

resp = requests.post(
    "https://${safeVaultId}.nurdb.tech/query",
    headers={"Authorization": "Bearer nur_sec_YOUR_API_TOKEN"},
    json={
        "sql": "SELECT sku, title, price_idr, json_extract(attributes, '$.origin') AS origin FROM products LIMIT 10"
    },
    timeout=10,
)
print(resp.json()["rows"])`,
  };

  const dialectSnippet = `curl -X POST "https://${safeVaultId}.nurdb.tech/query" \\
  -H "Authorization: Bearer nur_pub_YOUR_CLIENT_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "useDialect": true,
    "sql": "AMBIL sku, title, price_idr DARI products DIMANA stock > 10 URUTKAN price_idr TURUN BATAS 5"
  }'`;

  const endpoints = [
    {
      label: lang === 'id' ? 'Endpoint Utama (<apps_id>-<project_id>-<nurdb_uuid>)' : 'Primary Endpoint (<apps_id>-<project_id>-<nurdb_uuid>)',
      url: `https://${safeVaultId}.nurdb.tech/query`,
      note:
        lang === 'id'
          ? 'Subdomain khusus per aplikasi & proyek di bawah identitas publik nurdb_uuid.'
          : 'Dedicated per-app subdomain scoped by project_id and your public nurdb_uuid.',
    },
    {
      label: lang === 'id' ? 'Alias Ekosistem vz.gay' : 'vz.gay Ecosystem Alias',
      url: `https://${safeVaultId}-nurdb.vz.gay/query`,
      note: lang === 'id' ? 'Subdomain alternatif di bawah domain vz.gay.' : 'Alternative subdomain under vz.gay.',
    },
    {
      label: lang === 'id' ? 'Gerbang Path REST v1' : 'REST v1 Path Gateway',
      url: `https://nurdb.vz.gay/v1/${safeVaultId}/query`,
      note: lang === 'id' ? 'Akses langsung lewat jalur path pada domain utama.' : 'Path-routed endpoint on the primary domain.',
    },
  ];

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F8FAFC] text-slate-900 dark:bg-[#0B0D11] dark:text-[#F3F4F6]">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 border-b border-slate-200 pb-8 lg:flex-row lg:items-end dark:border-[#232732]">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs font-semibold tracking-wider text-[#2563EB] uppercase dark:text-[#60A5FA]">
              NurDB Public REST API · v1
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
              {lang === 'id' ? 'Dokumentasi REST API NurDB' : 'NurDB Public REST API Reference'}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Kirim kueri SQL dan dokumen JSON langsung ke endpoint <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech menggunakan header Authorization Bearer.'
                : 'Execute SQL and JSON document queries directly against <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech using Bearer token authentication.'}
            </p>
          </div>

          <div className="grid w-full gap-2 sm:grid-cols-3 lg:max-w-md">
            <div>
              <label
                htmlFor="docs-apps-id"
                className="block font-mono text-[11px] font-semibold text-slate-600 dark:text-[#9CA3AF]"
              >
                apps_id
              </label>
              <input
                id="docs-apps-id"
                type="text"
                value={appsId}
                onChange={(e) => setAppsId(e.target.value)}
                placeholder="prod"
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#13161C] dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="docs-project-id"
                className="block font-mono text-[11px] font-semibold text-slate-600 dark:text-[#9CA3AF]"
              >
                project_id
              </label>
              <input
                id="docs-project-id"
                type="text"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                placeholder="kedaikopi"
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#13161C] dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="docs-nurdb-uuid"
                className="block font-mono text-[11px] font-semibold text-slate-600 dark:text-[#9CA3AF]"
              >
                nurdb_uuid
              </label>
              <input
                id="docs-nurdb-uuid"
                type="text"
                value={nurdbUuid}
                onChange={(e) => setNurdbUuid(e.target.value)}
                placeholder="a7f9c2d1"
                className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#13161C] dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="mt-10 grid gap-10 lg:grid-cols-12">
          {/* Quick Index Sidebar */}
          <aside className="min-w-0 space-y-1 lg:col-span-3">
            <div className="sticky top-24 space-y-1">
              {[
                { href: '#endpoints', label: lang === 'id' ? '1. Alamat Endpoint Vault' : '1. Vault Endpoints' },
                { href: '#auth', label: lang === 'id' ? '2. Autentikasi Token' : '2. Token Authentication' },
                { href: '#query', label: lang === 'id' ? '3. Eksekusi Kueri SQL & JSON' : '3. SQL & JSON Queries' },
                { href: '#dialect', label: lang === 'id' ? '4. Dialek Token Kustom' : '4. Custom Dialect Rules' },
                { href: '#portable', label: lang === 'id' ? '5. Ekspor Kontainer .nur' : '5. Portable .nur Export' },
              ].map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white"
                >
                  {item.label}
                </a>
              ))}

              <div className="pt-4">
                <Link
                  href="/console"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  <span>{lang === 'id' ? 'Buat Token di Konsol' : 'Generate Token in Console'}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </aside>

          {/* Main Documentation Body */}
          <div className="min-w-0 space-y-12 lg:col-span-9">
            {/* Section 1: Endpoints */}
            <section id="endpoints" className="space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                {lang === 'id' ? '1. Alamat Endpoint Vault' : '1. Vault Endpoints'}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                {lang === 'id'
                  ? 'Setiap vault NurDB memiliki tiga rute HTTPS aktif secara otomatis. Pilih subdomain langsung untuk performa tercepat atau gunakan jalur path REST v1.'
                  : 'Every NurDB vault automatically exposes three HTTPS routes. Use the dedicated subdomain for lowest latency or the REST v1 path gateway.'}
              </p>

              <div className="grid gap-3">
                {endpoints.map((ep) => (
                  <div
                    key={ep.url}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center dark:border-[#232732] dark:bg-[#13161C]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-500 dark:text-[#9CA3AF]">
                        {ep.label}
                      </div>
                      <div className="mt-1 truncate font-mono text-sm font-medium text-slate-950 dark:text-white">
                        {ep.url}
                      </div>
                      <div className="mt-1 text-xs text-slate-500 dark:text-[#6B7280]">
                        {ep.note}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(ep.url, ep.url)}
                      className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:self-center dark:border-[#232732] dark:text-slate-200 dark:hover:bg-[#1A1F2B]"
                    >
                      {copiedId === ep.url ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === ep.url ? (lang === 'id' ? 'Disalin' : 'Copied') : lang === 'id' ? 'Salin' : 'Copy'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {/* Section 2: Authentication */}
            <section id="auth" className="space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                {lang === 'id' ? '2. Autentikasi Kunci API (Bearer Token)' : '2. API Key Authentication'}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
                  <div className="flex items-center gap-2 text-slate-950 dark:text-white">
                    <Lock className="h-4 w-4 text-amber-500" />
                    <span className="font-mono text-sm font-bold">nur_sec_...</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                    {lang === 'id'
                      ? 'Secret Key dengan akses baca/tulis penuh ke seluruh tabel dan skema. Gunakan hanya di sisi aplikasi backend atau proses server Anda.'
                      : 'Secret Key with full read/write access across all tables and schema operations. Keep strictly in backend code.'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
                  <div className="flex items-center gap-2 text-slate-950 dark:text-white">
                    <KeyRound className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span className="font-mono text-sm font-bold">nur_pub_...</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                    {lang === 'id'
                      ? 'Publishable Key untuk aplikasi klien/browser. Dibatasi secara ketat oleh kebijakan publicRead dan publicWrite per tabel pada Konsol NurDB.'
                      : 'Publishable Key for client apps. Strictly constrained by per-table publicRead and publicWrite policies configured in the console.'}
                  </p>
                </div>
              </div>
            </section>

            {/* Section 3: Query Execution */}
            <section id="query" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                  {lang === 'id' ? '3. Eksekusi Kueri SQL & JSON' : '3. Execute SQL & JSON Queries'}
                </h2>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#232732] dark:bg-[#13161C]">
                  {(
                    [
                      { id: 'curl', label: 'cURL' },
                      { id: 'js', label: 'JavaScript' },
                      { id: 'python', label: 'Python' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCodeLang(item.id)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold ${
                        codeLang === item.id
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-600 dark:text-[#9CA3AF]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#13161C]">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-[#232732] dark:bg-[#101319]">
                  <span className="inline-flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                    <Terminal className="h-3.5 w-3.5" />
                    POST /query
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('main-query', querySnippets[codeLang])}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white"
                  >
                    {copiedId === 'main-query' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === 'main-query' ? (lang === 'id' ? 'Disalin' : 'Copied') : lang === 'id' ? 'Salin' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto p-5 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                  <code>{querySnippets[codeLang]}</code>
                </pre>
              </div>
            </section>

            {/* Section 4: Custom Dialect */}
            <section id="dialect" className="space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                {lang === 'id' ? '4. Dialek Token Kustom (Polymorphic Tokenizer)' : '4. Custom Keyword Dialect'}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                {lang === 'id'
                  ? 'Aktifkan opsi useDialect: true untuk menerjemahkan kata kunci kueri kustom yang Anda definisikan di modul Lenses secara otomatis sebelum dieksekusi.'
                  : 'Pass useDialect: true to automatically translate vault-specific keyword aliases configured in the Lenses studio module prior to execution.'}
              </p>
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#13161C]">
                <pre className="overflow-x-auto p-5 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                  <code>{dialectSnippet}</code>
                </pre>
              </div>
            </section>

            {/* Section 5: Portable Container */}
            <section id="portable" className="space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                {lang === 'id' ? '5. Format Kontainer Portabel (.nur)' : '5. Portable .nur Container Format'}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                {lang === 'id'
                  ? 'Setiap berkas .nur menyimpan skema tabel, seluruh baris data, dokumen JSON, definisi relasi Synapse, aturan pemicu Flows, dan checksum integritas SHA-256 dalam satu bundel terbuka yang dapat diimpor ulang di vault lain.'
                  : 'Each .nur archive encapsulates table schemas, rows, JSON documents, Synapse relation definitions, Flows triggers, and a SHA-256 integrity checksum inside a single portable file.'}
              </p>
              <div className="rounded-xl border border-slate-200 bg-white p-5 font-mono text-xs text-slate-700 dark:border-[#232732] dark:bg-[#13161C] dark:text-slate-300">
                GET /api/vaults/{safeVaultId}/export?format=nur | csv | json | sql
              </div>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
