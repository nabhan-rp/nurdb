'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  History,
  Info,
  List,
  Search,
  X,
} from 'lucide-react';
import {
  DOC_GROUPS,
  PUBLIC_DOCS,
  type DocBlock,
  type DocPage,
} from '@/lib/public-docs';
import { getAdjacentDocPages, type ApiEndpointId } from '@/lib/public-docs-engine';
import { useApp } from '@/components/AppProviders';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { CodeSnippetGroup } from './CodeSnippetGroup';
import { ApiRequestBuilder } from './ApiRequestBuilder';
import { DocsSearchModal } from './DocsSearchModal';

interface DocsShellProps {
  page: DocPage;
}

export function DocsShell({ page }: DocsShellProps) {
  const { lang } = useApp();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeHeadingId, setActiveHeadingId] = useState<string>(
    page.sections[0]?.id ?? ''
  );

  const { prev, next } = getAdjacentDocPages(page.slug);
  const activeGroup = DOC_GROUPS.find((g) => g.id === page.group);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prevOpen) => !prevOpen);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Scroll-spy for right-hand "On This Page" TOC
  useEffect(() => {
    const ids = page.sections.map((sec) => sec.id);
    if (ids.length === 0) return;

    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveHeadingId(visible[0].target.id);
        }
      },
      {
        rootMargin: '-96px 0px -65% 0px',
        threshold: 0,
      }
    );

    for (const el of elements) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [page.slug, page.sections]);

  const renderBlock = (block: DocBlock, index: number) => {
    switch (block.type) {
      case 'paragraph':
        return (
          <p
            key={index}
            className="mt-3 text-[15px] leading-7 text-slate-700 dark:text-[#C8CDD8]"
          >
            {block.text[lang]}
          </p>
        );

      case 'list': {
        const ListTag = block.ordered ? 'ol' : 'ul';
        return (
          <ListTag
            key={index}
            className={`mt-4 space-y-2.5 pl-5 text-[15px] leading-7 text-slate-700 dark:text-[#C8CDD8] ${
              block.ordered ? 'list-decimal' : 'list-disc'
            }`}
          >
            {block.items.map((item, i) => (
              <li key={i}>
                {item.lead && (
                  <strong className="font-semibold text-slate-950 dark:text-white">
                    {item.lead[lang]}:{' '}
                  </strong>
                )}
                <span>{item.text[lang]}</span>
              </li>
            ))}
          </ListTag>
        );
      }

      case 'table':
        return (
          <div
            key={index}
            className="my-5 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]"
          >
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-[#232732] dark:bg-[#13161C]">
                  {block.headers[lang].map((header, i) => (
                    <th
                      key={i}
                      className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9CA3AF]"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-[#232732]">
                {block.rows.map((row, rowIdx) => (
                  <tr
                    key={rowIdx}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-[#141821]"
                  >
                    {row[lang].map((cell, cellIdx) => {
                      const isMono = block.monoColumns?.includes(cellIdx);
                      return (
                        <td
                          key={cellIdx}
                          className={`px-4 py-3 align-top text-slate-700 dark:text-[#C8CDD8] ${
                            isMono
                              ? 'whitespace-nowrap font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100'
                              : 'text-[13.5px] leading-relaxed'
                          }`}
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'callout': {
        const toneClasses =
          block.tone === 'warning'
            ? 'border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-100'
            : block.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-100'
              : 'border-blue-200 bg-blue-50/70 text-slate-900 dark:border-blue-900/50 dark:bg-blue-950/20 dark:text-slate-100';
        const Icon =
          block.tone === 'warning'
            ? AlertTriangle
            : block.tone === 'success'
              ? CheckCircle2
              : Info;
        const iconColor =
          block.tone === 'warning'
            ? 'text-amber-600 dark:text-amber-400'
            : block.tone === 'success'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-[#2563EB] dark:text-[#60A5FA]';

        return (
          <div
            key={index}
            className={`my-5 flex items-start gap-3 rounded-xl border p-4 ${toneClasses}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            <div className="min-w-0 space-y-1 text-sm">
              <p className="font-semibold">{block.title[lang]}</p>
              <p className="text-[13.5px] leading-relaxed opacity-90">{block.body[lang]}</p>
            </div>
          </div>
        );
      }

      case 'code':
        return (
          <CodeSnippetGroup
            key={index}
            title={block.title?.[lang]}
            snippets={block.snippets}
            singleLang={block.singleLang}
            singleCode={block.singleCode}
          />
        );

      case 'api-builder':
        return (
          <ApiRequestBuilder
            key={index}
            defaultEndpointId={(block.defaultEndpointId as ApiEndpointId) ?? 'query'}
          />
        );

      default:
        return null;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col gap-6">
      {/* Search Trigger */}
      <button
        type="button"
        onClick={() => {
          setMobileNavOpen(false);
          setSearchOpen(true);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900 dark:border-[#232732] dark:bg-[#13161C] dark:text-[#9CA3AF] dark:hover:border-[#323846] dark:hover:text-white"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {lang === 'id' ? 'Cari dokumentasi...' : 'Search docs...'}
          </span>
        </span>
        <kbd className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-[#232732] dark:bg-[#0B0D11] dark:text-[#9CA3AF]">
          ⌘K
        </kbd>
      </button>

      {/* Navigation Groups */}
      <nav
        aria-label={lang === 'id' ? 'Navigasi dokumentasi' : 'Documentation navigation'}
        className="space-y-6"
      >
        {DOC_GROUPS.map((group) => {
          const pages = PUBLIC_DOCS.filter((doc) => doc.group === group.id);
          return (
            <div key={group.id}>
              <p className="mb-2 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#6B7280]">
                {group.label[lang]}
              </p>
              <ul className="space-y-0.5">
                {pages.map((item) => {
                  const isActive = item.slug === page.slug;
                  return (
                    <li key={item.slug}>
                      <Link
                        href={`/docs/${item.slug}`}
                        onClick={() => setMobileNavOpen(false)}
                        className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] transition-colors ${
                          isActive
                            ? 'bg-[#2563EB]/10 font-semibold text-[#2563EB] dark:bg-[#2563EB]/15 dark:text-[#60A5FA]'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#161B24] dark:hover:text-white'
                        }`}
                      >
                        <span className="truncate">{item.shortTitle[lang]}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {/* Direct Changelog Link */}
        <div className="border-t border-slate-200 pt-4 dark:border-[#232732]">
          <Link
            href="/changelog"
            onClick={() => setMobileNavOpen(false)}
            className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#161B24] dark:hover:text-white"
          >
            <History className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>{lang === 'id' ? 'Changelog Publik' : 'Public Changelog'}</span>
          </Link>
        </div>
      </nav>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#0B0D11] dark:text-slate-100">
      <SiteHeader />

      {/* Mobile Docs Sub-bar */}
      <div className="sticky top-16 z-30 flex items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-md lg:hidden dark:border-[#232732] dark:bg-[#101319]/95">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#232732] dark:text-slate-200 dark:hover:bg-[#171B24]"
        >
          <List className="h-4 w-4" />
          <span>{lang === 'id' ? 'Daftar Bab' : 'Chapters'}</span>
        </button>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-500 hover:text-slate-900 dark:border-[#232732] dark:text-[#9CA3AF] dark:hover:text-white"
        >
          <Search className="h-3.5 w-3.5" />
          <span>{lang === 'id' ? 'Cari' : 'Search'}</span>
          <span className="font-mono text-[10px]">⌘K</span>
        </button>
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Menu bab dokumentasi' : 'Documentation chapters'}
        >
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-slate-200 bg-slate-50 p-5 dark:border-[#232732] dark:bg-[#101319]">
            <div className="mb-4 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-slate-950 dark:text-white">
                <BookOpen className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>{lang === 'id' ? 'Dokumentasi NurDB' : 'NurDB Docs'}</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label={lang === 'id' ? 'Tutup menu' : 'Close menu'}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-[#9CA3AF] dark:hover:bg-[#1A1F2B]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* 3-Column Mintlify Shell */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-8 px-4 py-8 sm:px-6 lg:px-8">
        {/* Left Sticky Sidebar (260px) */}
        <aside className="hidden w-[260px] shrink-0 lg:block">
          <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-3">
            {sidebarContent}
          </div>
        </aside>

        {/* Center Reading Column */}
        <main className="min-w-0 flex-1 max-w-3xl">
          {/* Breadcrumbs */}
          <div className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
            <Link href="/docs" className="hover:text-slate-950 dark:hover:text-white">
              {lang === 'id' ? 'Dokumentasi' : 'Docs'}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span>{activeGroup?.label[lang]}</span>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="font-medium text-slate-900 dark:text-slate-200">
              {page.shortTitle[lang]}
            </span>
          </div>

          {/* Page Header */}
          <header className="border-b border-slate-200 pb-6 dark:border-[#232732]">
            <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl dark:text-white">
              {page.title[lang]}
            </h1>
            <p className="mt-3 text-base leading-7 text-slate-600 dark:text-[#9CA3AF]">
              {page.summary[lang]}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 tabular-nums dark:text-[#6B7280]">
              <span>/docs/{page.slug}</span>
              <span>·</span>
              <span>
                {page.readMinutes} {lang === 'id' ? 'menit baca' : 'min read'}
              </span>
              <span>·</span>
              <span>REST API v1</span>
            </div>
          </header>

          {/* Sections */}
          <div className="divide-y divide-slate-200/80 dark:divide-[#232732]">
            {page.sections.map((section) => (
              <section
                key={section.id}
                id={section.id}
                className="scroll-mt-24 py-8 first:pt-7"
              >
                <h2 className="font-display text-xl font-bold tracking-tight text-slate-950 sm:text-2xl dark:text-white">
                  <a
                    href={`#${section.id}`}
                    className="group inline-flex items-center gap-2 hover:text-[#2563EB] dark:hover:text-[#60A5FA]"
                  >
                    <span>{section.title[lang]}</span>
                  </a>
                </h2>
                <div>{section.blocks.map((block, idx) => renderBlock(block, idx))}</div>
              </section>
            ))}
          </div>

          {/* Prev / Next Navigation Cards */}
          <nav
            aria-label={lang === 'id' ? 'Navigasi halaman' : 'Page pagination'}
            className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-200 pt-8 sm:grid-cols-2 dark:border-[#232732]"
          >
            {prev ? (
              <Link
                href={`/docs/${prev.slug}`}
                className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-[#2563EB]/60 dark:border-[#232732] dark:bg-[#101319] dark:hover:border-[#3B82F6]/60"
              >
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                  <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                  <span>{lang === 'id' ? 'Sebelumnya' : 'Previous'}</span>
                </span>
                <span className="mt-1.5 font-display text-sm font-semibold text-slate-950 group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-[#60A5FA]">
                  {prev.title[lang]}
                </span>
              </Link>
            ) : (
              <div />
            )}

            {next ? (
              <Link
                href={`/docs/${next.slug}`}
                className="group flex flex-col items-end justify-between rounded-xl border border-slate-200 bg-white p-4 text-right transition-colors hover:border-[#2563EB]/60 dark:border-[#232732] dark:bg-[#101319] dark:hover:border-[#3B82F6]/60"
              >
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
                  <span>{lang === 'id' ? 'Berikutnya' : 'Next'}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
                <span className="mt-1.5 font-display text-sm font-semibold text-slate-950 group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-[#60A5FA]">
                  {next.title[lang]}
                </span>
              </Link>
            ) : (
              <div />
            )}
          </nav>
        </main>

        {/* Right Sticky "On This Page" TOC (220px) */}
        <aside className="hidden w-[220px] shrink-0 xl:block">
          <div className="sticky top-24 space-y-6">
            <div>
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#6B7280]">
                {lang === 'id' ? 'Di Halaman Ini' : 'On This Page'}
              </p>
              <ul className="space-y-1.5 border-l border-slate-200 dark:border-[#232732]">
                {page.sections.map((section) => {
                  const isActive = activeHeadingId === section.id;
                  return (
                    <li key={section.id}>
                      <a
                        href={`#${section.id}`}
                        className={`-ml-px block border-l-2 py-1 pl-3 text-xs leading-snug transition-colors ${
                          isActive
                            ? 'border-[#2563EB] font-medium text-[#2563EB] dark:border-[#60A5FA] dark:text-[#60A5FA]'
                            : 'border-transparent text-slate-500 hover:border-slate-400 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:border-[#4B5563] dark:hover:text-white'
                        }`}
                      >
                        {section.title[lang]}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-4 text-xs dark:border-[#232732]">
              <Link
                href="/docs/rest-api#api-request-builder"
                className="block text-slate-600 transition-colors hover:text-[#2563EB] dark:text-[#9CA3AF] dark:hover:text-[#60A5FA]"
              >
                {lang === 'id' ? 'API Request Builder →' : 'API Request Builder →'}
              </Link>
              <Link
                href="/changelog"
                className="block text-slate-600 transition-colors hover:text-[#2563EB] dark:text-[#9CA3AF] dark:hover:text-[#60A5FA]"
              >
                {lang === 'id' ? 'Catatan Rilis Terbaru →' : 'Latest Release Notes →'}
              </Link>
              <Link
                href="/console"
                className="block text-slate-600 transition-colors hover:text-[#2563EB] dark:text-[#9CA3AF] dark:hover:text-[#60A5FA]"
              >
                {lang === 'id' ? 'Buka Konsol Vault →' : 'Open Vault Console →'}
              </Link>
            </div>
          </div>
        </aside>
      </div>

      <SiteFooter />
      <DocsSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
