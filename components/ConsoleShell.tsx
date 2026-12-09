'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  Database,
  ExternalLink,
  GitBranch,
  Globe,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import { COPY } from '@/lib/i18n';
import type { VaultSummary } from '@/shared/nurdb-core';
import { useApp } from './AppProviders';

interface ConsoleShellProps {
  children: React.ReactNode;
  vaults?: VaultSummary[];
  activeVaultId?: string;
}

export function ConsoleShell({ children, vaults = [], activeVaultId }: ConsoleShellProps) {
  const { lang, setLang, theme, setTheme, user, signOut } = useApp();
  const pathname = usePathname();
  const t = COPY[lang];
  const [drawerOpen, setDrawerOpen] = useState(false);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-[#101319]">
      <div className="flex flex-col overflow-y-auto">
        {/* Brand Row */}
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-[#232732]">
          <Link href="/" className="flex items-center gap-2.5 text-slate-950 dark:text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2563EB] text-white">
              <Database className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <div className="font-display text-sm font-bold tracking-tight">NurDB</div>
              <div className="font-mono text-[10px] text-slate-500 dark:text-[#9CA3AF]">
                nurdb.vz.gay
              </div>
            </div>
          </Link>
          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setDrawerOpen(false)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:text-[#9CA3AF] dark:hover:bg-[#1A1F2B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Workspace Navigation */}
        <nav className="space-y-1 p-3">
          <Link
            href="/console"
            onClick={() => setDrawerOpen(false)}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              pathname === '/console'
                ? 'bg-[#2563EB]/10 text-[#2563EB] dark:bg-[#2563EB]/15 dark:text-[#60A5FA]'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white'
            }`}
          >
            <Database className="h-4 w-4 shrink-0" />
            <span>{lang === 'id' ? 'Daftar Vault' : 'All Vaults'}</span>
          </Link>

          <Link
            href="/docs"
            onClick={() => setDrawerOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white"
          >
            <BookOpen className="h-4 w-4 shrink-0" />
            <span>{t.nav.docs}</span>
          </Link>

          <a
            href="https://myaccount.vz.gay"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white"
          >
            <span className="flex items-center gap-2.5">
              <UserCircle2 className="h-4 w-4 shrink-0" />
              <span>{t.nav.myAccount}</span>
            </span>
            <ExternalLink className="h-3.5 w-3.5 opacity-60" />
          </a>

          <a
            href="https://vz.gay"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white"
          >
            <span className="flex items-center gap-2.5">
              <Globe className="h-4 w-4 shrink-0" />
              <span>vz.gay</span>
            </span>
            <ExternalLink className="h-3.5 w-3.5 opacity-60" />
          </a>
        </nav>

        {/* Quick Vault Switcher */}
        {vaults.length > 0 && (
          <div className="border-t border-slate-200 px-3 py-3 dark:border-[#232732]">
            <div className="px-3 pb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-[#6B7280]">
              {lang === 'id' ? 'Vault Aktif' : 'Active Vaults'}
            </div>
            <div className="space-y-0.5">
              {vaults.slice(0, 8).map((v) => {
                const isActive = activeVaultId === v.id;
                return (
                  <Link
                    key={v.id}
                    href={`/console/${v.id}`}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors ${
                      isActive
                        ? 'bg-[#2563EB]/10 font-semibold text-[#2563EB] dark:bg-[#2563EB]/15 dark:text-[#60A5FA]'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:bg-[#171B24] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {v.parentVaultId ? (
                        <GitBranch className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      ) : (
                        <Database className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      )}
                      <span className="truncate font-mono">{v.id}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums opacity-70">
                      {v.tableCount}t
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Preferences & Account */}
      <div className="space-y-3 border-t border-slate-200 p-3 dark:border-[#232732]">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-slate-200 p-0.5 dark:border-[#232732]">
            {(['id', 'en'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                  lang === code
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-500 dark:text-[#9CA3AF]'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-md border border-slate-200 p-0.5 dark:border-[#232732]">
            {(
              [
                { id: 'system', icon: Monitor, title: t.theme.system },
                { id: 'light', icon: Sun, title: t.theme.light },
                { id: 'dark', icon: Moon, title: t.theme.dark },
              ] as const
            ).map(({ id, icon: Icon, title }) => (
              <button
                key={id}
                type="button"
                title={title}
                aria-label={title}
                onClick={() => setTheme(id)}
                className={`rounded p-1 ${
                  theme === id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        </div>

        {user && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-[#232732] dark:bg-[#13161C]">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                {user.name}
              </div>
              <div className="truncate font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              title={t.nav.signOut}
              aria-label={t.nav.signOut}
              className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:bg-[#1F2430] dark:hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900 dark:bg-[#0B0D11] dark:text-[#F3F4F6]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 lg:block dark:border-[#232732]">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[85vw] border-r border-slate-200 dark:border-[#232732]">
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur-sm lg:hidden dark:border-[#232732] dark:bg-[#101319]/95">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Buka navigasi konsol"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 dark:border-[#232732] dark:text-slate-200"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/console" className="font-display text-sm font-bold text-slate-950 dark:text-white">
              NurDB Console
            </Link>
          </div>
          <Link
            href="/docs"
            className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]"
          >
            API Docs
          </Link>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
