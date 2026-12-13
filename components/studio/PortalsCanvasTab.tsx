'use client';

import React, { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, FileCode2, Send } from 'lucide-react';
import { formatBytes, type VaultRecord } from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface StudioProps {
  vault: VaultRecord;
  onVaultUpdated: (vault: VaultRecord) => void;
}

export function PortalsTab({ vault, onVaultUpdated }: StudioProps) {
  const { lang } = useApp();
  const [tableName, setTableName] = useState(vault.tables[0]?.name || '');
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeTable = vault.tables.find((t) => t.name === tableName) || vault.tables[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTable) return;
    setSubmitting(true);
    setStatusMsg(null);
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
          row: values,
        }),
      });
      const data = (await res.json()) as { vault?: VaultRecord; error?: string };
      if (!res.ok || !data.vault) {
        setErrorMsg(data.error || 'Gagal mengirim entri formulir.');
        return;
      }
      onVaultUpdated(data.vault);
      setValues({});
      setStatusMsg(
        lang === 'id'
          ? `Entri baru berhasil disimpan ke tabel "${activeTable.name}".`
          : `New record saved to table "${activeTable.name}".`
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-[#232732] dark:bg-[#13161C]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-[#232732]">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Portals · {lang === 'id' ? 'Formulir Input Data Otomatis' : 'Schema-Driven Data Form'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Setiap kiriman langsung memvalidasi tipe kolom dan memicu alur ON_INSERT.'
                : 'Every submission validates column types and triggers active ON_INSERT flows.'}
            </p>
          </div>
          {vault.tables.length > 0 && (
            <select
              value={activeTable?.name || ''}
              onChange={(e) => {
                setTableName(e.target.value);
                setValues({});
                setStatusMsg(null);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              {vault.tables.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {statusMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {!activeTable && (
          <div className="mt-4 rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Belum ada tabel di database ini. Buat tabel terlebih dahulu di tab Grids atau Lenses untuk menghasilkan formulir input otomatis.'
              : 'No tables in this database yet. Create a table in Grids or Lenses first to generate a schema-driven form.'}
          </div>
        )}

        {activeTable && (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {activeTable.columns.map((col) => (
              <div key={col.name}>
                <label className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span className="font-mono">{col.name}</span>
                  <span className="font-mono text-[10px] font-normal text-slate-400">
                    {col.type}
                    {col.primaryKey ? ' · auto' : ''}
                  </span>
                </label>
                {col.type === 'JSON' ? (
                  <textarea
                    rows={3}
                    value={values[col.name] ?? ''}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [col.name]: e.target.value }))
                    }
                    placeholder='{"source":"portal"}'
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
                  />
                ) : (
                  <input
                    type={col.type === 'INTEGER' || col.type === 'REAL' ? 'number' : 'text'}
                    required={!col.primaryKey && !col.nullable}
                    value={values[col.name] ?? ''}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [col.name]: e.target.value }))
                    }
                    placeholder={col.primaryKey ? 'otomatis jika dikosongkan' : `Isi ${col.name}...`}
                    className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
                  />
                )}
              </div>
            ))}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {submitting
                  ? lang === 'id'
                    ? 'Mengirim...'
                    : 'Submitting...'
                  : lang === 'id'
                  ? 'Kirim Entri ke Tabel'
                  : 'Submit Record'}
              </span>
            </button>
          </form>
        )}
      </div>

      {/* Embed Info */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
          <div className="flex items-center gap-2 text-slate-950 dark:text-white">
            <FileCode2 className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <h3 className="font-display text-sm font-bold">
              {lang === 'id' ? 'Integrasi Formulir Klien' : 'Client Form Endpoint'}
            </h3>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Aktifkan kebijakan publicWrite pada tab Kunci API agar aplikasi frontend Anda dapat mengirim entri langsung memakai token nur_pub_.'
              : 'Enable publicWrite under API Keys to let frontend apps submit records directly using a publishable nur_pub_ key.'}
          </p>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-[#232732] dark:bg-[#0E1117] dark:text-slate-300">
{`POST https://${vault.id}.nurdb.tech/query
Authorization: Bearer nur_pub_...

{
  "sql": "INSERT INTO ${activeTable?.name || 'items'} (...) VALUES (...)"
}`}
          </pre>
        </div>
      </div>
    </div>
  );
}

export function CanvasTab({ vault }: { vault: VaultRecord }) {
  const { lang } = useApp();

  const tableStats = useMemo(() => {
    const totalRows = Math.max(
      1,
      vault.tables.reduce((acc, t) => acc + t.rows.length, 0)
    );
    return vault.tables.map((t) => {
      const bytes = new TextEncoder().encode(JSON.stringify(t)).length;
      const numericCol = t.columns.find((c) => c.type === 'INTEGER' || c.type === 'REAL');
      const sumVal = numericCol
        ? t.rows.reduce((acc, r) => acc + (Number(r[numericCol.name]) || 0), 0)
        : null;
      return {
        name: t.name,
        rows: t.rows.length,
        pct: Math.round((t.rows.length / totalRows) * 100),
        bytes,
        numericCol: numericCol?.name || null,
        sumVal,
      };
    });
  }, [vault.tables]);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            Canvas · {lang === 'id' ? 'Laporan & Distribusi Data' : 'Live Reports & Distribution'}
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
          {lang === 'id'
            ? 'Ringkasan agregasi otomatis yang dihitung langsung dari seluruh tabel aktif dalam vault.'
            : 'Live aggregates and row distributions computed directly from active tables in this vault.'}
        </p>

        <div className="mt-5 space-y-4">
          {tableStats.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Belum ada tabel untuk divisualisasikan. Buat tabel pertama di tab Grids atau Lenses untuk melihat distribusi baris.'
                : 'No tables to visualize yet. Create your first table in Grids or Lenses to inspect row distribution.'}
            </div>
          ) : (
            tableStats.map((st) => (
              <div key={st.name} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {st.name}
                  </span>
                  <span className="font-mono text-slate-500 tabular-nums dark:text-[#9CA3AF]">
                    {st.rows} rows ({st.pct}%) · {formatBytes(st.bytes)}
                    {st.numericCol && st.sumVal !== null
                      ? ` · SUM(${st.numericCol}) = ${st.sumVal.toLocaleString('id-ID')}`
                      : ''}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E222D]">
                  <div
                    className="h-full rounded-full bg-[#2563EB] transition-all"
                    style={{ width: `${Math.max(4, st.pct)}%` }}
                  />
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#13161C]">
          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Total Relasi Synapse' : 'Total Synapse Relations'}
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {vault.relations.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#13161C]">
          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Pemicu Flows Aktif' : 'Active Flows Triggers'}
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {vault.flows.filter((f) => f.enabled).length} / {vault.flows.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#13161C]">
          <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Total Eksekusi Flows' : 'Total Flows Runs'}
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {vault.flows.reduce((acc, f) => acc + f.runCount, 0).toLocaleString('id-ID')}
          </div>
        </div>
      </div>
    </div>
  );
}
