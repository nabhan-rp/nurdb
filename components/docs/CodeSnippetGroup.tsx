'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { CODE_LANGUAGES, type CodeLangId } from '@/lib/public-docs';
import { useApp } from '@/components/AppProviders';

const STORAGE_KEY = 'nurdb_docs_code_lang';
const CHANGE_EVENT = 'nurdb-docs-code-lang-change';

function isCodeLangId(value: string | null): value is CodeLangId {
  return (
    value === 'curl' ||
    value === 'javascript' ||
    value === 'python' ||
    value === 'go' ||
    value === 'php'
  );
}

function subscribeCodeLang(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => callback();
  window.addEventListener('storage', handler);
  window.addEventListener(CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener('storage', handler);
    window.removeEventListener(CHANGE_EVENT, handler);
  };
}

function getClientCodeLang(): CodeLangId {
  if (typeof window === 'undefined') return 'curl';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isCodeLangId(raw) ? raw : 'curl';
  } catch {
    return 'curl';
  }
}

function getServerCodeLang(): CodeLangId {
  return 'curl';
}

export function usePreferredCodeLang(): [CodeLangId, (next: CodeLangId) => void] {
  const active = useSyncExternalStore(subscribeCodeLang, getClientCodeLang, getServerCodeLang);

  const setLang = (next: CodeLangId) => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
      window.dispatchEvent(new Event(CHANGE_EVENT));
    } catch {
      // Ignore storage write failures in private contexts
    }
  };

  return [active, setLang];
}

interface CodeSnippetGroupProps {
  title?: string;
  snippets?: Partial<Record<CodeLangId, string>>;
  singleLang?: string;
  singleCode?: string;
}

export function CodeSnippetGroup({
  title,
  snippets,
  singleLang,
  singleCode,
}: CodeSnippetGroupProps) {
  const { lang } = useApp();
  const [preferredLang, setPreferredLang] = usePreferredCodeLang();
  const [copied, setCopied] = useState(false);

  const availableTabs = snippets
    ? CODE_LANGUAGES.filter((item) => Boolean(snippets[item.id]))
    : [];

  const activeTab: CodeLangId =
    availableTabs.find((tab) => tab.id === preferredLang)?.id ??
    availableTabs[0]?.id ??
    'curl';

  const codeToRender =
    singleCode ?? (snippets ? snippets[activeTab] ?? '' : '');

  const handleCopy = async () => {
    if (!codeToRender) return;
    try {
      await navigator.clipboard.writeText(codeToRender);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="my-5 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/90 px-3.5 py-2 dark:border-[#232732] dark:bg-[#13161C]">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {title && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Terminal className="h-3.5 w-3.5 text-slate-400 dark:text-[#6B7280]" />
              <span className="truncate">{title}</span>
            </span>
          )}
          {availableTabs.length > 0 ? (
            <div
              role="tablist"
              aria-label={lang === 'id' ? 'Pilih bahasa kode' : 'Select code language'}
              className="flex flex-wrap items-center gap-1"
            >
              {availableTabs.map((tab) => {
                const isActive = tab.id === activeTab;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setPreferredLang(tab.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:bg-[#1C212E] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          ) : singleLang ? (
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF]">
              {singleLang}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          aria-label={lang === 'id' ? 'Salin kode' : 'Copy code'}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-300 dark:hover:bg-[#1A1F2B] dark:hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{lang === 'id' ? 'Tersalin' : 'Copied'}</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>{lang === 'id' ? 'Salin' : 'Copy'}</span>
            </>
          )}
        </button>
      </div>

      <pre className="overflow-x-auto bg-[#0B0D11] p-4 font-mono text-[13px] leading-relaxed text-slate-100">
        <code>{codeToRender}</code>
      </pre>
    </div>
  );
}
