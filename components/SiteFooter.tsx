'use client';

import React from 'react';
import Link from 'next/link';
import { Monitor, Moon, Sun } from 'lucide-react';
import { COPY } from '@/lib/i18n';
import { useApp } from './AppProviders';

export function SiteFooter() {
  const { lang, setLang, theme, setTheme } = useApp();
  const t = COPY[lang];

  return (
    <footer className="border-t border-slate-200 bg-slate-50 dark:border-[#232732] dark:bg-[#101319]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-900 dark:text-white">
              <span className="font-display font-bold">vz.gay</span>
              <span className="text-slate-400 dark:text-[#6B7280]">·</span>
              <span className="text-slate-600 dark:text-[#9CA3AF]">{t.footer.rights}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-[#6B7280]">{t.footer.umbrellaNote}</p>
          </div>

          {/* Language & Theme Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="group"
              aria-label="Bahasa"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#232732] dark:bg-[#13161C]"
            >
              {(['id', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold uppercase transition-colors ${
                    lang === code
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Tema tampilan"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#232732] dark:bg-[#13161C]"
            >
              {(
                [
                  { id: 'system', icon: Monitor, label: t.theme.system },
                  { id: 'light', icon: Sun, label: t.theme.light },
                  { id: 'dark', icon: Moon, label: t.theme.dark },
                ] as const
              ).map(({ id, icon: Icon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTheme(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    theme === id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-200/80 pt-6 text-xs text-slate-600 dark:border-[#232732] dark:text-[#9CA3AF]">
          <Link href="/console" className="hover:text-slate-950 dark:hover:text-white">
            {t.nav.console}
          </Link>
          <Link href="/docs" className="hover:text-slate-950 dark:hover:text-white">
            {t.nav.docs}
          </Link>
          <Link href="/docs/quickstart" className="hover:text-slate-950 dark:hover:text-white">
            {t.footer.quickstartLink}
          </Link>
          <Link href="/docs/rest-api" className="hover:text-slate-950 dark:hover:text-white">
            {t.footer.restApiLink}
          </Link>
          <Link href="/changelog" className="font-medium text-slate-800 hover:text-[#2563EB] dark:text-slate-200 dark:hover:text-[#60A5FA]">
            {t.footer.changelogLink}
          </Link>
          <a href="/changelog/rss.xml" className="hover:text-slate-950 dark:hover:text-white">
            {t.footer.rssLink}
          </a>
          <a href="/llms.txt" className="font-mono hover:text-slate-950 dark:hover:text-white">
            llms.txt
          </a>
          <a
            href="https://vz.gay/legal/terms"
            rel="noopener noreferrer"
            className="hover:text-slate-950 dark:hover:text-white"
          >
            {t.footer.termsLink}
          </a>
          <a
            href="https://vz.gay/legal/privacy"
            rel="noopener noreferrer"
            className="hover:text-slate-950 dark:hover:text-white"
          >
            {t.footer.privacyLink}
          </a>
          <a
            href="https://vz.gay/legal/abuse"
            rel="noopener noreferrer"
            className="hover:text-slate-950 dark:hover:text-white"
          >
            {t.footer.abuseLink}
          </a>
          <a
            href="https://myaccount.vz.gay"
            rel="noopener noreferrer"
            className="hover:text-slate-950 dark:hover:text-white"
          >
            {t.footer.dashboardLink}
          </a>
          <a
            href="https://support.vz.gay"
            rel="noopener noreferrer"
            className="hover:text-slate-950 dark:hover:text-white"
          >
            {t.footer.supportLink}
          </a>
          <a
            href="https://vz.gay"
            rel="noopener noreferrer"
            className="hover:text-slate-950 dark:hover:text-white"
          >
            {t.footer.portalLink}
          </a>
          <a
            href="https://jajanserver.com"
            rel="noopener noreferrer"
            className="hover:text-slate-950 dark:hover:text-white"
          >
            {t.footer.sponsorLink}
          </a>
        </div>
      </div>
    </footer>
  );
}
