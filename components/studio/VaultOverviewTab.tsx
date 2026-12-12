'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Clock, Copy, GitBranch, Trash2 } from 'lucide-react';
import {
  buildVaultEndpoints,
  computeTtlStatus,
  formatBytes,
  type VaultRecord,
} from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface VaultOverviewTabProps {
  vault: VaultRecord;
  branchCount: number;
}

export function VaultOverviewTab({ vault, branchCount }: VaultOverviewTabProps) {
  const { lang } = useApp();
  const router = useRouter();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const endpoints = buildVaultEndpoints(vault.id);
  const ttl = computeTtlStatus(vault.expiresAt);
  const totalRows = vault.tables.reduce((acc, t) => acc + t.rows.length, 0);

  const copy = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'x-requested-with': 'nurdb-console' },
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setDeleteError(data.error || 'Gagal menghapus vault.');
        setDeleting(false);
        return;
      }
      router.push('/console');
    } catch {
      setDeleteError('Gagal terhubung ke server.');
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Metrics Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: lang === 'id' ? 'Tabel / Baris' : 'Tables / Rows',
            value: `${vault.tables.length} / ${totalRows}`,
          },
          {
            label: lang === 'id' ? 'Kueri Dieksekusi' : 'Queries Run',
            value: vault.metrics.queriesRun.toLocaleString('id-ID'),
          },
          {
            label: lang === 'id' ? 'Baris Dibaca / Ditulis' : 'Rows Read / Written',
            value: `${vault.metrics.rowsRead.toLocaleString('id-ID')} / ${vault.metrics.rowsWritten.toLocaleString('id-ID')}`,
          },
          {
            label: lang === 'id' ? 'Ukuran Kontainer .nur' : '.nur Container Size',
            value: formatBytes(vault.metrics.storageBytes),
          },
        ].map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#13161C]"
          >
            <div className="text-xs font-medium text-slate-500 dark:text-[#9CA3AF]">{m.label}</div>
            <div className="mt-2 font-display text-xl font-bold tabular-nums text-slate-950 dark:text-white">
              {m.value}
            </div>
          </div>
        ))}
      </div>

      {/* Dedicated 3-Tier Database Identity & Endpoints */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
          {lang === 'id'
            ? 'Identitas 3-Tingkat & Endpoint HTTPS'
            : '3-Tier Identity & Isolated HTTPS Endpoints'}
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
          {lang === 'id'
            ? 'Alamat database dibentuk otomatis dari gabungan <apps_id>-<project_id>-<nurdb_uuid>.'
            : 'Database routes are automatically composed from <apps_id>-<project_id>-<nurdb_uuid>.'}
        </p>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
          {[
            { label: 'apps_id', value: vault.appsId, accent: 'text-[#2563EB] dark:text-[#60A5FA]' },
            {
              label: 'project_id',
              value: vault.projectId,
              accent: 'text-emerald-600 dark:text-emerald-400',
            },
            {
              label: 'nurdb_uuid',
              value: vault.nurdbUuid,
              accent: 'text-amber-600 dark:text-amber-400',
            },
          ].map((seg) => (
            <div
              key={seg.label}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-[#232732] dark:bg-[#0E1117]"
            >
              <div className="font-mono text-[10px] font-semibold tracking-wider text-slate-500 uppercase dark:text-[#9CA3AF]">
                {seg.label}
              </div>
              <div className={`mt-0.5 truncate font-mono text-xs font-bold ${seg.accent}`}>
                {seg.value}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-2.5">
          {[
            { id: 'primary', label: 'Primary Endpoint', url: endpoints.tenantHost },
            { id: 'query', label: 'Query Endpoint', url: endpoints.queryEndpoint },
            { id: 'path', label: 'REST v1 Path', url: endpoints.restBase },
          ].map((ep) => (
            <div
              key={ep.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-[#232732] dark:bg-[#0E1117]"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-[#9CA3AF]">
                  {ep.label}
                </div>
                <div className="truncate font-mono text-xs text-slate-900 dark:text-slate-100">
                  {ep.url}
                </div>
              </div>
              <button
                type="button"
                onClick={() => copy(ep.id, ep.url)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#13161C] dark:text-slate-200 dark:hover:bg-[#1A1F2B]"
              >
                {copiedKey === ep.id ? (
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>
                  {copiedKey === ep.id
                    ? lang === 'id'
                      ? 'Disalin'
                      : 'Copied'
                    : lang === 'id'
                    ? 'Salin'
                    : 'Copy'}
                </span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Metadata & Lifecycle */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
          <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
            {lang === 'id' ? 'Siklus Hidup & Cabang' : 'Lifecycle & Branching'}
          </h3>
          <dl className="mt-3 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="text-slate-500 dark:text-[#9CA3AF]">Mode</dt>
              <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                {vault.mode === 'ephemeral' ? 'Ephemeral TTL' : 'Permanent'}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500 dark:text-[#9CA3AF]">TTL</dt>
              <dd className="inline-flex items-center gap-1 font-mono text-slate-900 dark:text-white">
                {vault.expiresAt && <Clock className="h-3.5 w-3.5 text-amber-500" />}
                {lang === 'id' ? ttl.labelId : ttl.labelEn}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500 dark:text-[#9CA3AF]">
                {lang === 'id' ? 'Cabang Aktif' : 'Branch'}
              </dt>
              <dd className="inline-flex items-center gap-1 font-mono text-[#2563EB] dark:text-[#60A5FA]">
                <GitBranch className="h-3.5 w-3.5" />
                {vault.branchName}
              </dd>
            </div>
            {vault.parentVaultId && (
              <div className="flex items-center justify-between">
                <dt className="text-slate-500 dark:text-[#9CA3AF]">
                  {lang === 'id' ? 'Induk CoW' : 'CoW Parent'}
                </dt>
                <dd>
                  <Link
                    href={`/console/${vault.parentVaultId}`}
                    className="font-mono text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                  >
                    {vault.parentVaultId}
                  </Link>
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between">
              <dt className="text-slate-500 dark:text-[#9CA3AF]">
                {lang === 'id' ? 'Jumlah Cabang Turunan' : 'Child Branches'}
              </dt>
              <dd className="font-mono tabular-nums text-slate-900 dark:text-white">
                {branchCount}
              </dd>
            </div>
          </dl>
        </div>

        {/* Danger Zone */}
        <div className="rounded-xl border border-red-200/80 bg-white p-5 dark:border-red-950/70 dark:bg-[#13161C]">
          <h3 className="font-display text-sm font-bold text-red-700 dark:text-red-400">
            {lang === 'id' ? 'Hapus Vault' : 'Delete Vault'}
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Menghapus vault akan menghapus seluruh tabel, dokumen JSON, relasi, dan kunci API secara permanen. Pastikan Anda telah mengunduh kontainer .nur jika diperlukan.'
              : 'Deleting this vault permanently removes all tables, JSON documents, relations, and API tokens. Export a .nur bundle first if needed.'}
          </p>

          {deleteError && (
            <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
              {deleteError}
            </div>
          )}

          <div className="mt-4">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-300 px-3.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{lang === 'id' ? 'Hapus Vault Ini' : 'Delete This Vault'}</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                >
                  {deleting
                    ? lang === 'id'
                      ? 'Menghapus...'
                      : 'Deleting...'
                    : lang === 'id'
                    ? 'Konfirmasi Hapus Permanen'
                    : 'Confirm Permanent Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-9 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 dark:border-[#2A303E] dark:text-slate-200"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
