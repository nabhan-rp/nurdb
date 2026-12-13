'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Database, Menu, X } from 'lucide-react';
import { COPY } from '@/lib/i18n';
import { useApp } from './AppProviders';

export function SiteHeader() {
  const { lang, setLang, theme, setTheme } = useApp();
  const pathname = usePathname();
  const t = COPY[lang];
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: '/#fitur', label: t.nav.features, active: false },
    { href: '/docs', label: t.nav.docs, active: Boolean(pathname?.startsWith('/docs')) },
    { href: '/changelog', label: t.nav.changelog, active: Boolean(pathname?.startsWith('/changelog')) },
    { href: '/console', label: t.nav.console, active: Boolean(pathname?.startsWith('/console')) },
    { href: 'https://vz.gay', label: t.nav.ecosystem, external: true, active: false },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-[#232732] dark:bg-[#101319]/92">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        {/* Left Zone: Brand Wordmark */}
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 text-slate-950 transition-opacity hover:opacity-90 dark:text-white"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
            <Database className="h-4 w-4" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight">NurDB</span>
        </Link>

        {/* Center Zone: Clean single-line navigation */}
        <nav
          aria-label="Navigasi utama"
          className="hidden items-center gap-7 md:flex"
        >
          {navItems.map((item) =>
            item.external ? (
              <a
                key={item.href}
                href={item.href}
                rel="noopener noreferrer"
                className="whitespace-nowrap text-sm font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white"
              >
                {item.label}
              </a>
            ) : (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap text-sm font-medium transition-colors ${
                  item.active
                    ? 'text-[#2563EB] underline decoration-[#2563EB] decoration-2 underline-offset-8 dark:text-[#60A5FA] dark:decoration-[#3B82F6]'
                    : 'text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            )
          )}
        </nav>

        {/* Right Zone: Single primary CTA + Mobile Drawer Trigger */}
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/console"
            className="inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <span>{t.nav.openConsole}</span>
            <ArrowUpRight className="h-4 w-4" />
          </Link>

          <button
            type="button"
            aria-label="Menu navigasi"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition-colors hover:bg-slate-100 md:hidden dark:border-[#232732] dark:text-slate-200 dark:hover:bg-[#171B24]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden dark:border-[#232732] dark:bg-[#101319]">
          <nav className="flex flex-col gap-1">
            {navItems.map((item) =>
              item.external ? (
                <a
                  key={item.href}
                  href={item.href}
                  rel="noopener noreferrer"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#171B24]"
                >
                  {item.label}
                </a>
              ) : (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-[#171B24]"
                >
                  {item.label}
                </Link>
              )
            )}
          </nav>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-[#232732]">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 p-1 dark:border-[#232732]">
              {(['id', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold uppercase ${
                    lang === code
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 dark:text-[#9CA3AF]'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 p-1 dark:border-[#232732]">
              {(['system', 'light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTheme(mode)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    theme === mode
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 dark:text-[#9CA3AF]'
                  }`}
                >
                  {t.theme[mode]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
