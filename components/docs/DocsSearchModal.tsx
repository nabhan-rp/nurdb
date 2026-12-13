'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, BookOpen, FileText, Hash, History, Search, X } from 'lucide-react';
import { searchPublicContent, type SearchResultItem } from '@/lib/public-docs-engine';
import { useApp } from '@/components/AppProviders';

interface DocsSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function DocsSearchModal({ open, onClose }: DocsSearchModalProps) {
  const { lang } = useApp();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const results = useMemo(() => searchPublicContent(query, lang), [query, lang]);
  const safeSelectedIndex =
    results.length === 0 ? 0 : Math.min(selectedIndex, results.length - 1);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const navigateToResult = (item: SearchResultItem) => {
    onClose();
    setQuery('');
    setSelectedIndex(0);
    router.push(item.href);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % results.length);
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + results.length) % results.length);
      }
      return;
    }
    if (event.key === 'Enter') {
      const target = results[safeSelectedIndex];
      if (target) {
        event.preventDefault();
        navigateToResult(target);
      }
    }
  };

  const renderIcon = (kind: SearchResultItem['kind']) => {
    if (kind === 'changelog') {
      return <History className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />;
    }
    if (kind === 'section') {
      return <Hash className="h-4 w-4 shrink-0 text-slate-400 dark:text-[#6B7280]" />;
    }
    return <BookOpen className="h-4 w-4 shrink-0 text-slate-500 dark:text-[#9CA3AF]" />;
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-16 backdrop-blur-xs sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Pencarian dokumentasi NurDB' : 'Search NurDB documentation'}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-[#232732] dark:bg-[#101319]"
          >
            {/* Search Input Header */}
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-[#232732]">
              <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-[#6B7280]" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  lang === 'id'
                    ? 'Cari bab, endpoint API, json_extract, 423, RBAC, atau rilis...'
                    : 'Search docs, endpoints, json_extract, 423, RBAC, or releases...'
                }
                className="w-full bg-transparent text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-[#6B7280]"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label={lang === 'id' ? 'Tutup pencarian' : 'Close search'}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#9CA3AF] dark:hover:bg-[#1C212E] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Results List */}
            <div className="max-h-[60vh] overflow-y-auto p-2">
              {results.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-4 py-10 text-center">
                  <FileText className="mb-2 h-6 w-6 text-slate-400 dark:text-[#6B7280]" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {lang === 'id'
                      ? `Tidak ada hasil untuk "${query}"`
                      : `No results found for "${query}"`}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
                    {lang === 'id'
                      ? 'Coba kata kunci seperti quickstart, json_extract, RBAC, .nur, atau 423.'
                      : 'Try keywords like quickstart, json_extract, RBAC, .nur, or 423.'}
                  </p>
                </div>
              ) : (
                <ul role="listbox" className="space-y-1">
                  {results.map((item, idx) => {
                    const isSelected = idx === safeSelectedIndex;
                    return (
                      <li key={item.id} role="option" aria-selected={isSelected}>
                        <button
                          type="button"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => navigateToResult(item)}
                          className={`flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                            isSelected
                              ? 'bg-[#2563EB]/10 text-slate-950 dark:bg-[#2563EB]/20 dark:text-white'
                              : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-[#171B24]'
                          }`}
                        >
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span className="mt-0.5">{renderIcon(item.kind)}</span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                                <span className="truncate">{item.title}</span>
                                <span className="text-slate-400 dark:text-[#6B7280]">·</span>
                                <span className="text-[11px] font-normal text-slate-500 dark:text-[#9CA3AF]">
                                  {item.groupLabel}
                                </span>
                              </div>
                              <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
                                {item.subtitle}
                              </p>
                            </div>
                          </div>
                          <ArrowRight
                            className={`mt-1 h-3.5 w-3.5 shrink-0 ${
                              isSelected
                                ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                : 'text-slate-300 dark:text-[#333A4A]'
                            }`}
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Footer Hints */}
            <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-500 dark:border-[#232732] dark:bg-[#13161C] dark:text-[#9CA3AF]">
              <div className="flex items-center gap-3">
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-[#2E3444] dark:bg-[#0B0D11]">
                    ↑↓
                  </kbd>{' '}
                  {lang === 'id' ? 'Navigasi' : 'Navigate'}
                </span>
                <span>
                  <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-[#2E3444] dark:bg-[#0B0D11]">
                    ↵
                  </kbd>{' '}
                  {lang === 'id' ? 'Buka' : 'Open'}
                </span>
              </div>
              <span>
                <kbd className="rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-[#2E3444] dark:bg-[#0B0D11]">
                  ESC
                </kbd>{' '}
                {lang === 'id' ? 'Tutup' : 'Close'}
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
