'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  Clock,
  Copy,
  Check,
  Database,
  FileCode2,
  GitBranch,
  Layers,
  Network,
  Package,
  Table2,
  Terminal,
  Webhook,
} from 'lucide-react';
import { COPY } from '@/lib/i18n';
import { useApp } from './AppProviders';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';

type PreviewTab = 'query' | 'json' | 'nur';
type StudioModuleId = 'grids' | 'synapse' | 'lenses' | 'portals' | 'canvas' | 'flows';

const PREVIEW_SNIPPETS: Record<PreviewTab, { endpoint: string; code: string; meta: string }> = {
  query: {
    endpoint: 'POST https://prod-kedaikopi-a7f9c2d1.nurdb.tech/query',
    meta: '4 baris · 3.8 ms',
    code: `SELECT
  sku,
  title,
  price_idr,
  json_extract(attributes, '$.origin') AS origin
FROM products
WHERE price_idr >= 95000
ORDER BY price_idr DESC
LIMIT 4;`,
  },
  json: {
    endpoint: '200 OK · application/json',
    meta: 'Schema-on-Read JSON + Relasional',
    code: `{
  "vaultId": "prod-kedaikopi-a7f9c2d1",
  "durationMs": 3.8,
  "rows": [
    {
      "sku": "MTC-UJI-100",
      "title": "Ceremonial Uji Matcha 100g",
      "price_idr": 165000,
      "origin": "Kyoto"
    },
    {
      "sku": "KOP-GAYO-250",
      "title": "Arabika Gayo Wine 250g",
      "price_idr": 98000,
      "origin": "Aceh Tengah"
    }
  ]
}`,
  },
  nur: {
    endpoint: 'prod-kedaikopi-a7f9c2d1.nur · Kontainer Portabel',
    meta: 'SHA-256 Terverifikasi',
    code: `{
  "format": "nurdb-container",
  "version": "1.0.0",
  "vaultId": "prod-kedaikopi-a7f9c2d1",
  "checksumSha256": "8c4e7b19...a21f90d4",
  "payload": {
    "tables": ["products", "orders"],
    "relations": ["orders.product_id -> products.id"],
    "flows": ["ON_INSERT orders -> webhook"]
  }
}`,
  },
};

const CAPABILITY_ICONS = [Database, GitBranch, Layers, Clock, Package];

const STUDIO_ICONS: Record<StudioModuleId, React.ComponentType<{ className?: string }>> = {
  grids: Table2,
  synapse: Network,
  lenses: Terminal,
  portals: FileCode2,
  canvas: BarChart3,
  flows: Webhook,
};

export function LandingView() {
  const { lang } = useApp();
  const t = COPY[lang];
  const [previewTab, setPreviewTab] = useState<PreviewTab>('query');
  const [activeStudio, setActiveStudio] = useState<StudioModuleId>('grids');
  const [copied, setCopied] = useState(false);

  const activeSnippet = PREVIEW_SNIPPETS[previewTab];
  const activeStudioItem =
    t.studioShowcase.modules.find((m) => m.id === activeStudio) || t.studioShowcase.modules[0];

  const handleCopyPreview = () => {
    void navigator.clipboard?.writeText(activeSnippet.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[#F8FAFC] text-slate-900 dark:bg-[#0B0D11] dark:text-[#F3F4F6]">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="border-b border-slate-200/80 dark:border-[#232732]">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
            <div className="grid items-center gap-12 lg:grid-cols-12">
              <motion.div
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="min-w-0 space-y-6 lg:col-span-6"
              >
                <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] uppercase dark:text-[#60A5FA]">
                  {t.hero.eyebrow}
                </p>

                <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl lg:text-[3.25rem] lg:leading-[1.08] dark:text-white">
                  {t.hero.title}
                </h1>

                <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-[#9CA3AF]">
                  {t.hero.subtitle}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    href="/console"
                    className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                  >
                    <span>{t.hero.primaryCta}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/docs"
                    className="inline-flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-[#2A303E] dark:bg-[#13161C] dark:text-slate-100 dark:hover:bg-[#1A1F2B]"
                  >
                    <span>{t.hero.secondaryCta}</span>
                  </Link>
                </div>

                {/* Metric Strip */}
                <div className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-6 sm:grid-cols-4 dark:border-[#232732]">
                  {t.hero.stats.map((stat) => (
                    <div key={stat.label}>
                      <div className="font-display text-xl font-bold tracking-tight text-slate-950 tabular-nums dark:text-white">
                        {stat.value}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                        {stat.label}
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>

              {/* Interactive Vault Preview Workbench */}
              <motion.div
                initial={false}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="min-w-0 lg:col-span-6"
              >
                <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-[#232732] dark:bg-[#13161C]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#232732] dark:bg-[#101319]">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'query', label: 'SQL + JSON' },
                          { id: 'json', label: 'REST JSON' },
                          { id: 'nur', label: 'Kontainer .nur' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPreviewTab(tab.id)}
                          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                            previewTab === tab.id
                              ? 'bg-[#2563EB] text-white'
                              : 'text-slate-600 hover:bg-slate-200/70 dark:text-[#9CA3AF] dark:hover:bg-[#1A1F2B]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyPreview}
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:text-slate-950 dark:border-[#232732] dark:bg-[#13161C] dark:text-[#9CA3AF] dark:hover:text-white"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copied ? (lang === 'id' ? 'Disalin' : 'Copied') : lang === 'id' ? 'Salin' : 'Copy'}</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 font-mono text-[11px] text-slate-500 dark:border-[#1E222D] dark:text-[#9CA3AF]">
                    <span className="truncate">{activeSnippet.endpoint}</span>
                    <span className="shrink-0 tabular-nums text-[#2563EB] dark:text-[#60A5FA]">
                      {activeSnippet.meta}
                    </span>
                  </div>

                  <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-relaxed text-slate-800 dark:text-[#E5E7EB]">
                    <code>{activeSnippet.code}</code>
                  </pre>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500 dark:border-[#232732] dark:bg-[#101319] dark:text-[#9CA3AF]">
                    <span className="truncate font-mono">
                      https://&lt;apps_id&gt;-&lt;project_id&gt;-&lt;nurdb_uuid&gt;.nurdb.tech
                    </span>
                    <Link
                      href="/console"
                      className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                    >
                      <span>{lang === 'id' ? 'Jalankan di Konsol' : 'Try in Console'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Capabilities Bento Grid */}
        <section id="fitur" className="border-b border-slate-200/80 dark:border-[#232732]">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="max-w-2xl space-y-3">
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                {t.capabilities.title}
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-[#9CA3AF]">
                {t.capabilities.subtitle}
              </p>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-6">
              {t.capabilities.items.map((item, idx) => {
                const Icon = CAPABILITY_ICONS[idx] || Database;
                const spanClass =
                  idx === 0
                    ? 'md:col-span-4'
                    : idx === 1
                    ? 'md:col-span-2'
                    : idx === 2
                    ? 'md:col-span-2'
                    : idx === 3
                    ? 'md:col-span-2'
                    : 'md:col-span-2';
                return (
                  <div
                    key={item.index}
                    className={`${spanClass} flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 transition-colors hover:border-slate-300 dark:border-[#232732] dark:bg-[#13161C] dark:hover:border-[#333B4D]`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#2563EB] dark:border-[#232732] dark:bg-[#171B24] dark:text-[#60A5FA]">
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums dark:text-[#6B7280]">
                          {item.index}
                        </span>
                      </div>

                      <h3 className="mt-5 font-display text-lg font-bold tracking-tight text-slate-950 dark:text-white">
                        {item.title}
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Interactive 6-Module NURDB Studio Showcase */}
        <section id="studio" className="border-b border-slate-200/80 dark:border-[#232732]">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl space-y-3">
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                  {t.studioShowcase.title}
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 sm:text-base dark:text-[#9CA3AF]">
                  {t.studioShowcase.subtitle}
                </p>
              </div>
              <Link
                href="/console"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
              >
                <span>{lang === 'id' ? 'Coba NURDB Studio langsung' : 'Launch NURDB Studio'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-10 grid gap-6 lg:grid-cols-12">
              {/* Module Selector List */}
              <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
                {t.studioShowcase.modules.map((mod) => {
                  const modId = mod.id as StudioModuleId;
                  const Icon = STUDIO_ICONS[modId];
                  const isActive = activeStudio === modId;
                  return (
                    <button
                      key={mod.id}
                      type="button"
                      onClick={() => setActiveStudio(modId)}
                      className={`flex items-start gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                        isActive
                          ? 'border-[#2563EB] bg-[#2563EB]/5 dark:border-[#3B82F6] dark:bg-[#2563EB]/10'
                          : 'border-slate-200 bg-white hover:border-slate-300 dark:border-[#232732] dark:bg-[#13161C] dark:hover:border-[#333B4D]'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          isActive
                            ? 'bg-[#2563EB] text-white'
                            : 'border border-slate-200 bg-slate-50 text-slate-600 dark:border-[#232732] dark:bg-[#171B24] dark:text-[#9CA3AF]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="font-display text-sm font-bold text-slate-950 dark:text-white">
                            {mod.name}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-[#9CA3AF]">
                            {mod.role}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                          {mod.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Interactive Module Visual Preview */}
              <div className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-[#232732] dark:bg-[#13161C]">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-[#232732]">
                    <div>
                      <div className="font-mono text-xs text-[#2563EB] dark:text-[#60A5FA]">
                        NURDB Studio · {activeStudioItem.role}
                      </div>
                      <h3 className="mt-1 font-display text-xl font-bold text-slate-950 dark:text-white">
                        {activeStudioItem.name}
                      </h3>
                    </div>
                    <span className="font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                      prod-kedaikopi-a7f9c2d1
                    </span>
                  </div>

                  <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                    {activeStudioItem.desc}
                  </p>

                  {/* Contextual Mini-Surface */}
                  <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#232732] dark:bg-[#0E1117]">
                    {activeStudio === 'grids' && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left font-mono text-xs">
                          <thead className="border-b border-slate-200 text-slate-500 dark:border-[#232732] dark:text-[#9CA3AF]">
                            <tr>
                              <th className="py-2 pr-4">sku</th>
                              <th className="py-2 pr-4">title</th>
                              <th className="py-2 pr-4 text-right">price_idr</th>
                              <th className="py-2">attributes (JSON)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/70 text-slate-800 dark:divide-[#1E222D] dark:text-slate-200">
                            <tr>
                              <td className="py-2 pr-4">KOP-GAYO-250</td>
                              <td className="py-2 pr-4 font-sans">Arabika Gayo Wine</td>
                              <td className="py-2 pr-4 text-right tabular-nums">98000</td>
                              <td className="py-2 text-[#2563EB] dark:text-[#60A5FA]">{`{"origin":"Aceh Tengah"}`}</td>
                            </tr>
                            <tr>
                              <td className="py-2 pr-4">MTC-UJI-100</td>
                              <td className="py-2 pr-4 font-sans">Ceremonial Uji Matcha</td>
                              <td className="py-2 pr-4 text-right tabular-nums">165000</td>
                              <td className="py-2 text-[#2563EB] dark:text-[#60A5FA]">{`{"origin":"Kyoto"}`}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {activeStudio === 'synapse' && (
                      <div className="grid items-center gap-4 sm:grid-cols-3">
                        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#232732] dark:bg-[#13161C]">
                          <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            orders
                          </div>
                          <div className="mt-2 space-y-1 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                            <div>PK id · TEXT</div>
                            <div className="text-[#2563EB] dark:text-[#60A5FA]">
                              FK product_id · TEXT
                            </div>
                            <div>total_idr · INTEGER</div>
                          </div>
                        </div>
                        <div className="text-center font-mono text-xs text-[#2563EB] dark:text-[#60A5FA]">
                          1:N · ON DELETE RESTRICT
                          <div className="mt-1 h-px w-full bg-[#2563EB]/40" />
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-[#232732] dark:bg-[#13161C]">
                          <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                            products
                          </div>
                          <div className="mt-2 space-y-1 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                            <div className="text-[#2563EB] dark:text-[#60A5FA]">PK id · TEXT</div>
                            <div>sku · TEXT</div>
                            <div>attributes · JSON</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {activeStudio === 'lenses' && (
                      <div className="space-y-3 font-mono text-xs">
                        <div className="text-slate-500 dark:text-[#9CA3AF]">
                          Dialek kustom aktif: AMBIL → SELECT · DARI → FROM · DIMANA → WHERE
                        </div>
                        <div className="rounded border border-slate-200 bg-white p-3 text-slate-800 dark:border-[#232732] dark:bg-[#13161C] dark:text-slate-200">
                          AMBIL sku, title, price_idr DARI products DIMANA stock &gt; 15;
                        </div>
                        <div className="text-emerald-600 dark:text-emerald-400">
                          → SELECT sku, title, price_idr FROM products WHERE stock &gt; 15; (3.1 ms)
                        </div>
                      </div>
                    )}

                    {activeStudio === 'portals' && (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
                            sku (TEXT)
                          </div>
                          <div className="mt-1 rounded border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-[#232732] dark:bg-[#13161C]">
                            KOP-TOR-250
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
                            price_idr (INTEGER)
                          </div>
                          <div className="mt-1 rounded border border-slate-200 bg-white px-3 py-2 font-mono text-xs tabular-nums dark:border-[#232732] dark:bg-[#13161C]">
                            105000
                          </div>
                        </div>
                      </div>
                    )}

                    {activeStudio === 'canvas' && (
                      <div className="space-y-3">
                        {[
                          { label: 'Kopi Biji', pct: 64, val: '70 unit' },
                          { label: 'Alat Seduh', pct: 22, val: '19 unit' },
                          { label: 'Teh & Matcha', pct: 14, val: '15 unit' },
                        ].map((row) => (
                          <div key={row.label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-slate-700 dark:text-slate-200">
                                {row.label}
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-[#9CA3AF]">
                                {row.val}
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1F2430]">
                              <div
                                className="h-full rounded-full bg-[#2563EB]"
                                style={{ width: `${row.pct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeStudio === 'flows' && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-200 bg-white p-3 dark:border-[#232732] dark:bg-[#13161C]">
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            Notifikasi Pesanan Baru
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                            ON_INSERT · orders → HTTPS Webhook
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                          14 eksekusi
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-[#232732] dark:text-[#9CA3AF]">
                  <span>
                    {lang === 'id'
                      ? 'Seluruh 6 modul sudah aktif di dalam Konsol NurDB.'
                      : 'All 6 studio modules are ready inside the NurDB Console.'}
                  </span>
                  <Link
                    href="/console"
                    className="font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                  >
                    {t.nav.openConsole} →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA Band */}
        <section>
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
            <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-slate-200 bg-white p-8 sm:flex-row sm:items-center sm:p-10 dark:border-[#232732] dark:bg-[#13161C]">
              <div className="max-w-xl space-y-2">
                <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                  {lang === 'id'
                    ? 'Mulai Bangun Vault Pertama Anda'
                    : 'Launch Your First Isolated Vault'}
                </h2>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                  {lang === 'id'
                    ? 'Buat basis data relasional + JSON, uji kueri langsung di Lenses, buat cabang CoW instan, dan ekspor kontainer .nur kapan saja.'
                    : 'Create a relational + JSON vault, query live in Lenses, fork instant CoW branches, and export your portable .nur container anytime.'}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-3">
                <Link
                  href="/console"
                  className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  <span>{t.hero.primaryCta}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/docs"
                  className="inline-flex h-11 items-center rounded-lg border border-slate-300 px-5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-[#2A303E] dark:text-slate-100 dark:hover:bg-[#1A1F2B]"
                >
                  {t.hero.secondaryCta}
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
