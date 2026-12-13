'use client';

import React, { useState } from 'react';
import { Play, Sparkles } from 'lucide-react';
import type { QueryExecutionResult, VaultRecord } from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface LensesTabProps {
  vault: VaultRecord;
  onVaultUpdated: (vault: VaultRecord) => void;
}

export function LensesTab({ vault, onVaultUpdated }: LensesTabProps) {
  const { lang } = useApp();
  const hasTables = vault.tables.length > 0;
  const firstTable = vault.tables[0]?.name || 'users';
  const [sql, setSql] = useState(
    hasTables
      ? `SELECT * FROM ${firstTable} LIMIT 10;`
      : `CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, metadata JSON);`
  );
  const [useDialect, setUseDialect] = useState<boolean>(vault.dialectEnabled);
  const [viewMode, setViewMode] = useState<'table' | 'json'>('table');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Extract<QueryExecutionResult, { ok: true }> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runQuery = async (overrideSql?: string, overrideDialect?: boolean) => {
    const queryText = overrideSql ?? sql;
    const dialectFlag = overrideDialect ?? useDialect;
    setRunning(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/query`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({ sql: queryText, useDialect: dialectFlag }),
      });
      const data = (await res.json()) as {
        result?: Extract<QueryExecutionResult, { ok: true }>;
        vault?: VaultRecord;
        error?: string;
      };
      if (!res.ok || !data.result) {
        setErrorMsg(data.error || 'Kueri gagal dieksekusi.');
        setResult(null);
        return;
      }
      setResult(data.result);
      if (data.vault) {
        onVaultUpdated(data.vault);
      }
    } catch {
      setErrorMsg('Gagal terhubung ke mesin kueri.');
    } finally {
      setRunning(false);
    }
  };

  const toggleVaultDialectDefault = async () => {
    const next = !useDialect;
    setUseDialect(next);
    const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'nurdb-console',
      },
      body: JSON.stringify({ dialectEnabled: next }),
    });
    if (res.ok) {
      const data = (await res.json()) as { vault?: VaultRecord };
      if (data.vault) onVaultUpdated(data.vault);
    }
  };

  const jsonCol = vault.tables[0]?.columns.find((c) => c.type === 'JSON')?.name;

  const presets = hasTables
    ? [
        {
          label: `SELECT * ${firstTable}`,
          sql: `SELECT * FROM ${firstTable} LIMIT 10;`,
          dialect: false,
        },
        ...(jsonCol
          ? [
              {
                label: 'JSON Path Extract',
                sql: `SELECT id, json_extract(${jsonCol}, '$.origin') AS json_val FROM ${firstTable} LIMIT 10;`,
                dialect: false,
              },
            ]
          : []),
        {
          label: 'Dialek Kustom (ID)',
          sql: `AMBIL * DARI ${firstTable} BATAS 5;`,
          dialect: true,
        },
        {
          label: 'SHOW TABLES',
          sql: 'SHOW TABLES;',
          dialect: false,
        },
      ]
    : [
        {
          label: 'CREATE TABLE users',
          sql: 'CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, metadata JSON);',
          dialect: false,
        },
        {
          label: 'SHOW TABLES',
          sql: 'SHOW TABLES;',
          dialect: false,
        },
      ];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Lenses · {lang === 'id' ? 'Konsol Kueri SQL & JSON' : 'SQL & JSON Query Console'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Jalankan SELECT, INSERT, UPDATE, DELETE, CREATE TABLE, json_extract, atau dialek token kustom.'
                : 'Execute SELECT, INSERT, UPDATE, DELETE, CREATE TABLE, json_extract, or custom keyword dialects.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => void toggleVaultDialectDefault()}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              useDialect
                ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB] dark:border-[#3B82F6] dark:text-[#60A5FA]'
                : 'border-slate-200 text-slate-600 dark:border-[#232732] dark:text-[#9CA3AF]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {lang === 'id' ? 'Dialek Kustom:' : 'Custom Dialect:'}{' '}
              {useDialect ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        {/* Preset Quick Buttons */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setSql(p.sql);
                setUseDialect(p.dialect);
                void runQuery(p.sql, p.dialect);
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#232732] dark:bg-[#0E1117] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-[#60A5FA]"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Editor */}
        <textarea
          rows={5}
          value={sql}
          onChange={(e) => setSql(e.target.value)}
          spellCheck={false}
          aria-label="Editor kueri SQL"
          className="mt-3 w-full rounded-lg border border-slate-300 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0B0D11] dark:text-slate-100"
        />

        {useDialect && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            <span>{lang === 'id' ? 'Kamus aktif:' : 'Active rules:'}</span>
            {vault.dialectRules.map((r) => (
              <span
                key={r.alias}
                className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-[#1A1F2B]"
              >
                {r.alias}→{r.standard}
              </span>
            ))}
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
            {result ? (
              <span>
                {result.rows.length} {lang === 'id' ? 'baris' : 'rows'} ·{' '}
                <strong className="text-emerald-600 tabular-nums dark:text-emerald-400">
                  {result.durationMs} ms
                </strong>
              </span>
            ) : (
              <span>{lang === 'id' ? 'Siap mengeksekusi kueri' : 'Ready to execute'}</span>
            )}
          </div>

          <button
            type="button"
            disabled={running}
            onClick={() => void runQuery()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            <span>
              {running
                ? lang === 'id'
                  ? 'Menjalankan...'
                  : 'Running...'
                : lang === 'id'
                ? 'Jalankan Kueri'
                : 'Run Query'}
            </span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 font-mono text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {result && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#13161C]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-[#232732] dark:bg-[#101319]">
            <div className="min-w-0 truncate font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
              SQL: {result.translatedSql}
            </div>
            <div className="inline-flex rounded-md border border-slate-200 p-0.5 dark:border-[#232732]">
              {(['table', 'json'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`rounded px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                    viewMode === m
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-500 dark:text-[#9CA3AF]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {viewMode === 'json' ? (
            <pre className="max-h-96 overflow-auto p-4 font-mono text-xs text-slate-800 dark:text-slate-200">
              {JSON.stringify(result.rows, null, 2)}
            </pre>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left font-mono text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/70 dark:border-[#232732] dark:bg-[#101319]/70">
                  <tr>
                    {result.columns.map((c) => (
                      <th key={c} className="whitespace-nowrap px-4 py-2 font-semibold text-slate-700 dark:text-slate-200">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-[#1E222D]">
                  {result.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={Math.max(1, result.columns.length)}
                        className="px-4 py-6 text-center text-slate-500"
                      >
                        {lang === 'id' ? 'Kueri berhasil tanpa baris keluaran.' : 'Query succeeded with 0 rows returned.'}
                      </td>
                    </tr>
                  ) : (
                    result.rows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-[#171B24]">
                        {result.columns.map((c) => {
                          const v = row[c];
                          return (
                            <td key={c} className="max-w-[260px] truncate px-4 py-2 text-slate-800 dark:text-slate-200">
                              {v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? 'null')}
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
