'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Braces,
  Check,
  Copy,
  Link2,
  Rss,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  PUBLIC_CHANGELOG_RELEASES,
  filterPublicReleases,
  formatReleaseDate,
  type ChangelogCategory,
} from '@/lib/public-changelog';
import { useApp } from '@/components/AppProviders';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';

type FilterId = 'all' | ChangelogCategory;

export function ChangelogView() {
  const { lang } = useApp();
  const [activeFilter, setActiveFilter] = useState<FilterId>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredReleases = useMemo(
    () => filterPublicReleases(PUBLIC_CHANGELOG_RELEASES, activeFilter),
    [activeFilter]
  );

  const filters: Array<{ id: FilterId; label: string }> = [
    { id: 'all', label: lang === 'id' ? 'Semua Rilis' : 'All Updates' },
    { id: 'feature', label: lang === 'id' ? 'Fitur Baru' : 'New Features' },
    { id: 'security', label: lang === 'id' ? 'Keamanan & Akses' : 'Security & Access' },
    { id: 'performance', label: lang === 'id' ? 'Performa & Keandalan' : 'Performance' },
  ];

  const categoryMeta: Record<
    ChangelogCategory,
    { label: string; color: string; icon: React.ComponentType<{ className?: string }> }
  > = {
    feature: {
      label: lang === 'id' ? 'Fitur Baru' : 'Feature',
      color: 'text-[#2563EB] dark:text-[#60A5FA]',
      icon: Sparkles,
    },
    security: {
      label: lang === 'id' ? 'Keamanan & Akses' : 'Security & Access',
      color: 'text-emerald-600 dark:text-emerald-400',
      icon: ShieldCheck,
    },
    performance: {
      label: lang === 'id' ? 'Performa & Keandalan' : 'Performance',
      color: 'text-amber-600 dark:text-amber-400',
      icon: Zap,
    },
  };

  const handleCopyText = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const buildAbsoluteUrl = (path: string) => {
    if (typeof window === 'undefined') return `https://nurdb.vz.gay${path}`;
    return `${window.location.origin}${path}`;
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0D11] dark:text-slate-100">
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        {/* Editorial Page Header */}
        <header className="border-b border-slate-200 pb-8 dark:border-[#232732]">
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-[#2563EB] dark:text-[#60A5FA]">
            {lang === 'id' ? 'Catatan Rilis Publik · nurdb.vz.gay/changelog' : 'Public Release Notes · nurdb.vz.gay/changelog'}
          </p>
          <div className="mt-3 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
                {lang === 'id' ? 'Changelog NurDB' : 'NurDB Changelog'}
              </h1>
              <p className="mt-3 text-base leading-7 text-slate-600 dark:text-[#9CA3AF]">
                {lang === 'id'
                  ? 'Ikuti setiap pembaruan fitur, peningkatan performa kueri, dan penguatan keamanan akses pada ekosistem NurDB.'
                  : 'Track every feature release, query performance improvement, and access security upgrade across NurDB.'}
              </p>
            </div>

            {/* Public RSS & JSON Feed Controls */}
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap">
              <a
                href="/changelog/rss.xml"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-[#2563EB]/60 hover:text-slate-950 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:border-[#3B82F6]/60 dark:hover:text-white"
              >
                <Rss className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                <span>RSS XML</span>
                <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
              </a>

              <a
                href="/changelog.json"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:border-[#2563EB]/60 hover:text-slate-950 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:border-[#3B82F6]/60 dark:hover:text-white"
              >
                <Braces className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>JSON Feed</span>
                <ArrowUpRight className="h-3.5 w-3.5 opacity-60" />
              </a>

              <button
                type="button"
                onClick={() => handleCopyText('rss', buildAbsoluteUrl('/changelog/rss.xml'))}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:border-[#232732] dark:bg-[#101319] dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white"
              >
                {copiedId === 'rss' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{lang === 'id' ? 'URL RSS Tersalin' : 'RSS URL Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>{lang === 'id' ? 'Salin RSS' : 'Copy RSS'}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Category Filter Bar */}
          <div
            role="tablist"
            aria-label={lang === 'id' ? 'Saring kategori changelog' : 'Filter changelog category'}
            className="mt-7 flex flex-wrap items-center gap-2"
          >
            {filters.map((filter) => {
              const isActive = activeFilter === filter.id;
              return (
                <button
                  key={filter.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveFilter(filter.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#2563EB] text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:border-[#232732] dark:bg-[#101319] dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white'
                  }`}
                >
                  {filter.label}
                </button>
              );
            })}
          </div>
        </header>

        {/* Vertical Editorial Timeline */}
        <div className="divide-y divide-slate-200 dark:divide-[#232732]">
          {filteredReleases.map((release) => {
            const anchorId = `v${release.version}`;
            const isCopiedAnchor = copiedId === anchorId;

            return (
              <article
                key={release.version}
                id={anchorId}
                className="grid scroll-mt-24 grid-cols-1 gap-6 py-10 md:grid-cols-[190px_1fr] md:gap-10"
              >
                {/* Left Sticky Version & Date Column */}
                <div className="md:sticky md:top-24 md:self-start">
                  <div className="flex items-center gap-2 font-mono text-sm font-bold text-slate-950 tabular-nums dark:text-white">
                    <span>v{release.version}</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText(anchorId, buildAbsoluteUrl(`/changelog#${anchorId}`))
                      }
                      aria-label={
                        lang === 'id'
                          ? `Salin tautan versi v${release.version}`
                          : `Copy link to v${release.version}`
                      }
                      className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-[#6B7280] dark:hover:bg-[#1A1F2B] dark:hover:text-white"
                    >
                      {isCopiedAnchor ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Link2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <time
                    dateTime={release.date}
                    className="mt-1 block font-mono text-xs text-slate-500 tabular-nums dark:text-[#9CA3AF]"
                  >
                    {formatReleaseDate(release.date, lang)}
                  </time>
                </div>

                {/* Right Content Column */}
                <div>
                  <h2 className="font-display text-xl font-bold tracking-tight text-slate-950 sm:text-2xl dark:text-white">
                    {release.headline[lang]}
                  </h2>
                  <p className="mt-2.5 text-[15px] leading-7 text-slate-600 dark:text-[#9CA3AF]">
                    {release.summary[lang]}
                  </p>

                  <ul className="mt-6 space-y-4">
                    {release.highlights.map((item, idx) => {
                      const meta = categoryMeta[item.category];
                      const Icon = meta.icon;
                      return (
                        <li
                          key={idx}
                          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <Icon className={`h-3.5 w-3.5 ${meta.color}`} />
                            <span className={`font-semibold ${meta.color}`}>{meta.label}</span>
                          </div>
                          <h3 className="mt-1.5 font-display text-sm font-semibold text-slate-950 dark:text-white">
                            {item.title[lang]}
                          </h3>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                            {item.description[lang]}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>

        {/* Bottom Docs Callout Strip */}
        <section className="mt-4 flex flex-col items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center dark:border-[#232732] dark:bg-[#101319]">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {lang === 'id'
                ? 'Ingin mencoba fitur terbaru melalui REST API?'
                : 'Ready to explore the latest features via REST API?'}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Baca panduan lengkap multi-halaman atau jalankan simulasi permintaan langsung di Interactive API Request Builder.'
                : 'Read the multi-page developer documentation or test payloads live in the Interactive API Request Builder.'}
            </p>
          </div>
          <Link
            href="/docs/rest-api"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <span>{lang === 'id' ? 'Buka Dokumentasi API' : 'Open API Docs'}</span>
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
