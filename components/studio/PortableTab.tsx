'use client';

import React, { useState } from 'react';
import { CheckCircle2, Download, FileArchive, Upload } from 'lucide-react';
import { formatBytes, type VaultRecord } from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface PortableTabProps {
  vault: VaultRecord;
  onVaultUpdated: (vault: VaultRecord) => void;
}

export function PortableTab({ vault, onVaultUpdated }: PortableTabProps) {
  const { lang } = useApp();
  const [csvTable, setCsvTable] = useState(vault.tables[0]?.name || '');
  const effectiveCsvTable = vault.tables.some((t) => t.name === csvTable)
    ? csvTable
    : vault.tables[0]?.name || '';
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImportText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImporting(true);
    setImportStatus(null);
    setImportError(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/import`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({ content: importText }),
      });
      const data = (await res.json()) as { vault?: VaultRecord; error?: string };
      if (!res.ok || !data.vault) {
        setImportError(data.error || 'Impor kontainer .nur gagal.');
        return;
      }
      onVaultUpdated(data.vault);
      setImportText('');
      setImportStatus(
        lang === 'id'
          ? 'Checksum SHA-256 terverifikasi. Skema, data, relasi, dan alur berhasil diimpor.'
          : 'SHA-256 checksum verified. Schema, data, relations, and flows imported.'
      );
    } finally {
      setImporting(false);
    }
  };

  const baseExportUrl = `/api/vaults/${encodeURIComponent(vault.id)}/export`;

  return (
    <div className="space-y-6">
      {/* Export Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <div className="flex items-center gap-2">
          <FileArchive className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            {lang === 'id' ? 'Ekspor Kontainer Portabel (.nur) & Format Terbuka' : 'Export Portable (.nur) & Open Formats'}
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
          {lang === 'id'
            ? `Estimasi ukuran bundel saat ini: ${formatBytes(vault.metrics.storageBytes)}. Berkas .nur memuat data, skema relasi, dialek kustom, pemicu Flows, dan tanda tangan integritas SHA-256.`
            : `Estimated bundle size: ${formatBytes(vault.metrics.storageBytes)}. The .nur container packs rows, relations, dialect rules, Flows, and a SHA-256 checksum.`}
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <a
            href={`${baseExportUrl}?format=nur`}
            download={`${vault.id}.nur`}
            className="flex flex-col justify-between rounded-xl border border-[#2563EB] bg-[#2563EB]/5 p-4 transition-colors hover:bg-[#2563EB]/10 dark:border-[#3B82F6]"
          >
            <div className="font-mono text-sm font-bold text-[#2563EB] dark:text-[#60A5FA]">
              .nur Container
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-[#9CA3AF]">
              {lang === 'id' ? 'Bundel penuh + SHA-256' : 'Full bundle + SHA-256'}
            </div>
            <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA]">
              <Download className="h-3.5 w-3.5" />
              <span>{lang === 'id' ? 'Unduh .nur' : 'Download .nur'}</span>
            </div>
          </a>

          <a
            href={`${baseExportUrl}?format=sql`}
            download={`${vault.id}.sql`}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 transition-colors hover:border-slate-300 dark:border-[#232732] dark:bg-[#0E1117]"
          >
            <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
              SQL Dump
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-[#9CA3AF]">
              CREATE TABLE + INSERT
            </div>
            <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Download className="h-3.5 w-3.5" />
              <span>{lang === 'id' ? 'Unduh .sql' : 'Download .sql'}</span>
            </div>
          </a>

          <a
            href={`${baseExportUrl}?format=json`}
            download={`${vault.id}.json`}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 transition-colors hover:border-slate-300 dark:border-[#232732] dark:bg-[#0E1117]"
          >
            <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
              JSON Snapshot
            </div>
            <div className="mt-1 text-xs text-slate-600 dark:text-[#9CA3AF]">
              {lang === 'id' ? 'Seluruh tabel sebagai JSON' : 'All tables as JSON'}
            </div>
            <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Download className="h-3.5 w-3.5" />
              <span>{lang === 'id' ? 'Unduh .json' : 'Download .json'}</span>
            </div>
          </a>

          <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#232732] dark:bg-[#0E1117]">
            <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
              CSV Export
            </div>
            {vault.tables.length === 0 ? (
              <div className="mt-2 text-xs text-slate-500 dark:text-[#9CA3AF]">
                {lang === 'id' ? 'Belum ada tabel untuk diekspor.' : 'No tables to export yet.'}
              </div>
            ) : (
              <>
                <select
                  value={effectiveCsvTable}
                  onChange={(e) => setCsvTable(e.target.value)}
                  className="mt-1.5 h-8 rounded border border-slate-300 bg-white px-2 font-mono text-[11px] dark:border-[#2A303E] dark:bg-[#13161C]"
                >
                  {vault.tables.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <a
                  href={`${baseExportUrl}?format=csv&table=${encodeURIComponent(effectiveCsvTable)}`}
                  download={`${vault.id}-${effectiveCsvTable}.csv`}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-[#2563EB] dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{lang === 'id' ? 'Unduh .csv' : 'Download .csv'}</span>
                </a>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Import .nur Container */}
      <form
        onSubmit={handleImport}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]"
      >
        <div className="flex items-center gap-2">
          <Upload className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {lang === 'id' ? 'Impor Kontainer .nur (Verifikasi SHA-256)' : 'Import .nur Container (SHA-256 Verified)'}
          </h3>
        </div>

        {importStatus && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{importStatus}</span>
          </div>
        )}
        {importError && (
          <div className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {importError}
          </div>
        )}

        <div className="mt-3 space-y-3">
          <input
            type="file"
            accept=".nur,.json"
            onChange={handleFileUpload}
            className="block text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#2563EB] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white dark:text-[#9CA3AF]"
          />
          <textarea
            rows={5}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder={
              lang === 'id'
                ? 'Atau tempelkan isi berkas .nur di sini...'
                : 'Or paste .nur container JSON payload here...'
            }
            className="w-full rounded-lg border border-slate-300 bg-slate-50 p-3 font-mono text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0B0D11]"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={importing || !importText.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {importing
                  ? lang === 'id'
                    ? 'Memverifikasi...'
                    : 'Verifying...'
                  : lang === 'id'
                  ? 'Verifikasi & Impor .nur'
                  : 'Verify & Import .nur'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
