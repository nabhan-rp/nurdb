'use client';

import React, { useState } from 'react';
import { ArrowRight, Network, Plus, Trash2 } from 'lucide-react';
import type { VaultRecord, VaultRelation } from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface SynapseTabProps {
  vault: VaultRecord;
  onVaultUpdated: (vault: VaultRecord) => void;
}

export function SynapseTab({ vault, onVaultUpdated }: SynapseTabProps) {
  const { lang } = useApp();
  const [sourceTable, setSourceTable] = useState(vault.tables[0]?.name || '');
  const [sourceColumn, setSourceColumn] = useState(vault.tables[0]?.columns[0]?.name || '');
  const [targetTable, setTargetTable] = useState(
    vault.tables[1]?.name || vault.tables[0]?.name || ''
  );
  const [targetColumn, setTargetColumn] = useState(
    (vault.tables[1] || vault.tables[0])?.columns[0]?.name || ''
  );
  const [cardinality, setCardinality] = useState<VaultRelation['cardinality']>('1:N');
  const [onDelete, setOnDelete] = useState<VaultRelation['onDelete']>('RESTRICT');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const srcTableObj = vault.tables.find((t) => t.name === sourceTable);
  const tgtTableObj = vault.tables.find((t) => t.name === targetTable);

  const handleAddRelation = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/relations`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          sourceTable,
          sourceColumn,
          targetTable,
          targetColumn,
          cardinality,
          onDelete,
        }),
      });
      const data = (await res.json()) as { vault?: VaultRecord; error?: string };
      if (!res.ok || !data.vault) {
        setErrorMsg(data.error || 'Gagal menambahkan relasi.');
        return;
      }
      onVaultUpdated(data.vault);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRelation = async (relationId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/vaults/${encodeURIComponent(vault.id)}/relations?relationId=${encodeURIComponent(relationId)}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { 'x-requested-with': 'nurdb-console' },
        }
      );
      const data = (await res.json()) as { vault?: VaultRecord };
      if (res.ok && data.vault) {
        onVaultUpdated(data.vault);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Visual Schema Canvas */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#232732]">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Synapse · {lang === 'id' ? 'Peta Skema & Relasi Visual' : 'Visual Schema & Relations'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Menampilkan seluruh tabel, kolom kunci utama, tipe JSON, dan relasi referensi aktif.'
                : 'Displays all tables, primary keys, JSON columns, and active referential links.'}
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#9CA3AF]">
            {vault.tables.length} tabel · {vault.relations.length} relasi
          </span>
        </div>

        {/* Table Entity Cards */}
        {vault.tables.length === 0 ? (
          <div className="mt-5 rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Belum ada tabel di dalam database ini. Buat tabel di Grids atau Lenses untuk memetakan skema dan relasi Synapse.'
              : 'No tables in this database yet. Create tables in Grids or Lenses to visualize schema and Synapse relations.'}
          </div>
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {vault.tables.map((table) => (
              <div
                key={table.name}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#232732] dark:bg-[#0E1117]"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-[#232732]">
                  <span className="font-mono text-sm font-bold text-slate-950 dark:text-white">
                    {table.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {table.rows.length} rows
                  </span>
                </div>
                <ul className="mt-2.5 space-y-1.5 font-mono text-xs">
                  {table.columns.map((col) => {
                    const isFk = vault.relations.some(
                      (r) => r.sourceTable === table.name && r.sourceColumn === col.name
                    );
                    return (
                      <li key={col.name} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                          {col.primaryKey && (
                            <span className="rounded bg-[#2563EB]/15 px-1 text-[10px] font-bold text-[#2563EB] dark:text-[#60A5FA]">
                              PK
                            </span>
                          )}
                          {isFk && (
                            <span className="rounded bg-amber-500/15 px-1 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                              FK
                            </span>
                          )}
                          <span>{col.name}</span>
                        </span>
                        <span className="text-[11px] text-slate-400 dark:text-[#6B7280]">
                          {col.type}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}

        {/* Active Relations List */}
        <div className="mt-6 space-y-2">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {lang === 'id' ? 'Hubungan Relasi Aktif' : 'Active Foreign Key Links'}
          </div>
          {vault.relations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Belum ada relasi antar tabel. Tambahkan relasi di bawah.'
                : 'No table relations defined yet. Add one below.'}
            </div>
          ) : (
            vault.relations.map((rel) => (
              <div
                key={rel.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#232732] dark:bg-[#0E1117]"
              >
                <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                  <Network className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {rel.sourceTable}.{rel.sourceColumn}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {rel.targetTable}.{rel.targetColumn}
                  </span>
                  <span className="rounded bg-[#2563EB]/10 px-2 py-0.5 text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                    {rel.cardinality}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    ON DELETE {rel.onDelete}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeleteRelation(rel.id)}
                  className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  aria-label="Hapus relasi"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add Relation Form */}
      <form
        onSubmit={handleAddRelation}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]"
      >
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {lang === 'id' ? 'Tambah Relasi Baru' : 'Add Table Relation'}
        </h3>

        {errorMsg && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
              Source Table
            </label>
            <select
              value={sourceTable}
              onChange={(e) => {
                const next = e.target.value;
                setSourceTable(next);
                const found = vault.tables.find((t) => t.name === next);
                if (found?.columns[0]) setSourceColumn(found.columns[0].name);
              }}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              {vault.tables.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
              Source Column
            </label>
            <select
              value={sourceColumn}
              onChange={(e) => setSourceColumn(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              {(srcTableObj?.columns || []).map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
              Target Table
            </label>
            <select
              value={targetTable}
              onChange={(e) => {
                const next = e.target.value;
                setTargetTable(next);
                const found = vault.tables.find((t) => t.name === next);
                if (found?.columns[0]) setTargetColumn(found.columns[0].name);
              }}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              {vault.tables.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
              Target Column
            </label>
            <select
              value={targetColumn}
              onChange={(e) => setTargetColumn(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              {(tgtTableObj?.columns || []).map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
              Cardinality
            </label>
            <select
              value={cardinality}
              onChange={(e) => setCardinality(e.target.value as VaultRelation['cardinality'])}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              <option value="1:N">1:N</option>
              <option value="1:1">1:1</option>
              <option value="N:M">N:M</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
              ON DELETE
            </label>
            <select
              value={onDelete}
              onChange={(e) => setOnDelete(e.target.value as VaultRelation['onDelete'])}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              <option value="RESTRICT">RESTRICT</option>
              <option value="CASCADE">CASCADE</option>
              <option value="SET NULL">SET NULL</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={busy || vault.tables.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Simpan Relasi' : 'Save Relation'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
