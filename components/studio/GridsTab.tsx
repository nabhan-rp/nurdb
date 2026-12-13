'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Search, Table2, Trash2, X } from 'lucide-react';
import type { ColumnType, TableColumn, VaultRecord } from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface GridsTabProps {
  vault: VaultRecord;
  onVaultUpdated: (vault: VaultRecord) => void;
}

const COLUMN_TYPES: ColumnType[] = ['TEXT', 'INTEGER', 'REAL', 'BOOLEAN', 'JSON', 'TIMESTAMP'];

export function GridsTab({ vault, onVaultUpdated }: GridsTabProps) {
  const { lang } = useApp();
  const [selectedTableName, setSelectedTableName] = useState<string>(vault.tables[0]?.name || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add Row modal
  const [addRowOpen, setAddRowOpen] = useState(false);
  const [rowDraft, setRowDraft] = useState<Record<string, string>>({});

  // Create Table modal
  const [createTableOpen, setCreateTableOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableDesc, setNewTableDesc] = useState('');
  const [newColumns, setNewColumns] = useState<TableColumn[]>([
    { name: 'id', type: 'TEXT', primaryKey: true, nullable: false },
    { name: 'title', type: 'TEXT', nullable: false },
    { name: 'metadata', type: 'JSON', nullable: true },
  ]);

  const activeTable = useMemo(() => {
    return vault.tables.find((t) => t.name === selectedTableName) || vault.tables[0] || null;
  }, [vault.tables, selectedTableName]);

  const filteredRows = useMemo(() => {
    if (!activeTable) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeTable.rows
      .map((row, idx) => ({ row, idx }))
      .filter(({ row }) => {
        if (!q) return true;
        return JSON.stringify(row).toLowerCase().includes(q);
      });
  }, [activeTable, searchQuery]);

  const openAddRow = () => {
    if (!activeTable) return;
    const init: Record<string, string> = {};
    for (const col of activeTable.columns) {
      init[col.name] = col.type === 'JSON' ? '{}' : '';
    }
    setRowDraft(init);
    setErrorMsg(null);
    setAddRowOpen(true);
  };

  const handleInsertRow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/tables`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          type: 'insert_row',
          tableName: activeTable.name,
          row: rowDraft,
        }),
      });
      const data = (await res.json()) as { vault?: VaultRecord; error?: string };
      if (!res.ok || !data.vault) {
        setErrorMsg(data.error || 'Gagal menambahkan baris.');
        return;
      }
      onVaultUpdated(data.vault);
      setAddRowOpen(false);
    } catch {
      setErrorMsg('Gagal terhubung ke server.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRow = async (rowIndex: number) => {
    if (!activeTable) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/tables`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          type: 'delete_row',
          tableName: activeTable.name,
          rowIndex,
        }),
      });
      const data = (await res.json()) as { vault?: VaultRecord; error?: string };
      if (!res.ok || !data.vault) {
        setErrorMsg(data.error || 'Gagal menghapus baris.');
        return;
      }
      onVaultUpdated(data.vault);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/tables`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          type: 'create_table',
          name: newTableName.trim(),
          description: newTableDesc.trim(),
          columns: newColumns,
        }),
      });
      const data = (await res.json()) as { vault?: VaultRecord; error?: string };
      if (!res.ok || !data.vault) {
        setErrorMsg(data.error || 'Gagal membuat tabel.');
        return;
      }
      onVaultUpdated(data.vault);
      setSelectedTableName(newTableName.trim());
      setNewTableName('');
      setNewTableDesc('');
      setCreateTableOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      {activeTable && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {vault.tables.map((t) => {
              const active = activeTable?.name === t.name;
              return (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => setSelectedTableName(t.name)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                    active
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-[#232732] dark:bg-[#13161C] dark:text-slate-200 dark:hover:border-[#333B4D]'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  <span>{t.name}</span>
                  <span className="opacity-75 tabular-nums">({t.rows.length})</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setCreateTableOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#2A303E] dark:text-[#9CA3AF] dark:hover:border-[#3B82F6] dark:hover:text-[#60A5FA]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{lang === 'id' ? 'Tabel Baru' : 'New Table'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'id' ? 'Saring baris...' : 'Filter rows...'}
                className="h-9 w-48 rounded-lg border border-slate-200 bg-white pr-3 pl-8 text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#232732] dark:bg-[#13161C] dark:text-white"
              />
            </div>
            <button
              type="button"
              onClick={openAddRow}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{lang === 'id' ? 'Tambah Baris' : 'Add Row'}</span>
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Empty State for Blank / Clean Vault */}
      {!activeTable && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-[#2A303E] dark:bg-[#13161C]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-[#2563EB] dark:border-[#232732] dark:bg-[#0E1117] dark:text-[#60A5FA]">
            <Table2 className="h-5 w-5" />
          </div>
          <h3 className="mt-4 font-display text-base font-bold text-slate-950 dark:text-white">
            {lang === 'id' ? 'Database Ini Masih Kosong (0 Tabel)' : 'This Database Is Clean (0 Tables)'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Belum ada tabel atau data contoh di dalam vault ini. Buat tabel pertama Anda di sini, jalankan CREATE TABLE di tab Lenses, atau impor berkas .nur.'
              : 'There are no tables or sample rows in this vault yet. Create your first table here, run CREATE TABLE in Lenses, or import a .nur bundle.'}
          </p>
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setCreateTableOpen(true);
              }}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-4 w-4" />
              <span>{lang === 'id' ? 'Buat Tabel Pertama' : 'Create First Table'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Spreadsheet Grid */}
      {activeTable && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#13161C]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-[#232732] dark:bg-[#101319]">
            <div>
              <span className="font-mono font-bold text-slate-950 dark:text-white">
                {activeTable.name}
              </span>
              {activeTable.description && (
                <span className="ml-2 text-slate-500 dark:text-[#9CA3AF]">
                  · {activeTable.description}
                </span>
              )}
            </div>
            <div className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-[#9CA3AF]">
              {filteredRows.length} / {activeTable.rows.length}{' '}
              {lang === 'id' ? 'baris' : 'rows'}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/60 dark:border-[#232732] dark:bg-[#101319]/60">
                <tr>
                  {activeTable.columns.map((col) => (
                    <th key={col.name} className="whitespace-nowrap px-4 py-2.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white">
                        {col.name}
                        {col.primaryKey && (
                          <span className="ml-1.5 text-[10px] font-bold text-[#2563EB] dark:text-[#60A5FA]">
                            PK
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] font-normal text-slate-400 dark:text-[#6B7280]">
                        {col.type}
                      </div>
                    </th>
                  ))}
                  <th className="w-12 px-4 py-2.5 text-right text-slate-400">
                    {lang === 'id' ? 'Hapus' : 'Del'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-[#1E222D]">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={activeTable.columns.length + 1}
                      className="px-4 py-8 text-center text-slate-500 dark:text-[#9CA3AF]"
                    >
                      {lang === 'id' ? 'Belum ada baris data.' : 'No rows found.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(({ row, idx }) => (
                    <tr
                      key={idx}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-[#171B24]"
                    >
                      {activeTable.columns.map((col) => {
                        const rawVal = row[col.name];
                        const isJson = col.type === 'JSON' || (rawVal && typeof rawVal === 'object');
                        return (
                          <td
                            key={col.name}
                            className="max-w-[280px] truncate px-4 py-2.5 font-mono text-slate-800 dark:text-slate-200"
                            title={isJson ? JSON.stringify(rawVal) : String(rawVal ?? '')}
                          >
                            {rawVal === null || rawVal === undefined ? (
                              <span className="text-slate-400 italic">null</span>
                            ) : isJson ? (
                              <span className="text-[#2563EB] dark:text-[#60A5FA]">
                                {JSON.stringify(rawVal)}
                              </span>
                            ) : (
                              <span className={col.type === 'INTEGER' || col.type === 'REAL' ? 'tabular-nums' : ''}>
                                {String(rawVal)}
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteRow(idx)}
                          aria-label="Hapus baris"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Row Modal */}
      {addRowOpen && activeTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#232732]">
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                {lang === 'id' ? `Tambah Baris ke ${activeTable.name}` : `Insert Row into ${activeTable.name}`}
              </h3>
              <button
                type="button"
                onClick={() => setAddRowOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1F2430]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleInsertRow} className="mt-4 space-y-3">
              {activeTable.columns.map((col) => (
                <div key={col.name}>
                  <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <span className="font-mono">{col.name}</span>
                    <span className="font-mono text-[10px] font-normal text-slate-400">
                      {col.type}
                      {col.primaryKey ? ' · Auto jika kosong' : ''}
                    </span>
                  </label>
                  {col.type === 'JSON' ? (
                    <textarea
                      rows={3}
                      value={rowDraft[col.name] ?? '{}'}
                      onChange={(e) =>
                        setRowDraft((prev) => ({ ...prev, [col.name]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                    />
                  ) : (
                    <input
                      type={col.type === 'INTEGER' || col.type === 'REAL' ? 'number' : 'text'}
                      value={rowDraft[col.name] ?? ''}
                      onChange={(e) =>
                        setRowDraft((prev) => ({ ...prev, [col.name]: e.target.value }))
                      }
                      placeholder={col.primaryKey ? 'otomatis...' : col.name}
                      className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                    />
                  )}
                </div>
              ))}

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setAddRowOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 dark:border-[#2A303E] dark:text-slate-200"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {lang === 'id' ? 'Simpan Baris' : 'Save Row'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Table Modal */}
      {createTableOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#232732]">
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                {lang === 'id' ? 'Buat Tabel Baru' : 'Create New Table'}
              </h3>
              <button
                type="button"
                onClick={() => setCreateTableOpen(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#1F2430]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTable} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === 'id' ? 'Nama Tabel' : 'Table Name'}
                </label>
                <input
                  type="text"
                  required
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  placeholder="customers"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === 'id' ? 'Deskripsi' : 'Description'}
                </label>
                <input
                  type="text"
                  value={newTableDesc}
                  onChange={(e) => setNewTableDesc(e.target.value)}
                  placeholder="Daftar pelanggan aktif"
                  className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {lang === 'id' ? 'Definisi Kolom' : 'Columns'}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setNewColumns((prev) => [
                        ...prev,
                        { name: `col_${prev.length + 1}`, type: 'TEXT', nullable: true },
                      ])
                    }
                    className="text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                  >
                    + {lang === 'id' ? 'Kolom' : 'Column'}
                  </button>
                </div>

                {newColumns.map((col, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      required
                      value={col.name}
                      onChange={(e) =>
                        setNewColumns((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, name: e.target.value } : c))
                        )
                      }
                      className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
                    />
                    <select
                      value={col.type}
                      onChange={(e) =>
                        setNewColumns((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, type: e.target.value as ColumnType } : c
                          )
                        )
                      }
                      className="h-9 rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
                    >
                      {COLUMN_TYPES.map((ct) => (
                        <option key={ct} value={ct}>
                          {ct}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 text-[11px] text-slate-500">
                      <input
                        type="checkbox"
                        checked={Boolean(col.primaryKey)}
                        onChange={(e) =>
                          setNewColumns((prev) =>
                            prev.map((c, i) =>
                              i === idx ? { ...c, primaryKey: e.target.checked } : c
                            )
                          )
                        }
                      />
                      PK
                    </label>
                    {newColumns.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setNewColumns((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded p-1 text-slate-400 hover:text-red-500"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateTableOpen(false)}
                  className="h-9 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 dark:border-[#2A303E] dark:text-slate-200"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {lang === 'id' ? 'Buat Tabel' : 'Create Table'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
