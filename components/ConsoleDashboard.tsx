'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  Database,
  GitBranch,
  HardDrive,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import { COPY } from '@/lib/i18n';
import {
  buildVaultEndpoints,
  computeTtlStatus,
  formatBytes,
  validateVaultId,
  type VaultMode,
  type VaultSummary,
} from '@/shared/nurdb-core';
import { useApp } from './AppProviders';
import { ConsoleShell } from './ConsoleShell';

type FilterTab = 'all' | 'permanent' | 'branch' | 'ephemeral';

export function ConsoleDashboard() {
  const { lang, user, sessionLoading, signInWorkspace } = useApp();
  const t = COPY[lang];
  const router = useRouter();

  const [vaults, setVaults] = useState<VaultSummary[]>([]);
  const [loadingVaults, setLoadingVaults] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Create Vault Modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newMode, setNewMode] = useState<VaultMode>('permanent');
  const [newTtlHours, setNewTtlHours] = useState<number>(6);
  const [newTemplate, setNewTemplate] = useState<
    'blank' | 'ecommerce' | 'game_leaderboard' | 'crm_forms'
  >('ecommerce');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadVaults = useCallback(async () => {
    setLoadingVaults(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/vaults', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        if (res.status === 401) {
          setVaults([]);
          return;
        }
        const data = (await res.json()) as { error?: string };
        setErrorMsg(data.error || 'Gagal memuat daftar vault.');
        return;
      }
      const data = (await res.json()) as { vaults?: VaultSummary[] };
      setVaults(data.vaults || []);
    } catch {
      setErrorMsg('Koneksi ke layanan konsol terganggu.');
    } finally {
      setLoadingVaults(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      queueMicrotask(() => {
        if (!cancelled) setVaults([]);
      });
      return () => {
        cancelled = true;
      };
    }
    (async () => {
      try {
        const res = await fetch('/api/vaults', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 401) {
            setVaults([]);
            return;
          }
          const data = (await res.json()) as { error?: string };
          setErrorMsg(data.error || 'Gagal memuat daftar vault.');
          return;
        }
        const data = (await res.json()) as { vaults?: VaultSummary[] };
        setVaults(data.vaults || []);
      } catch {
        if (!cancelled) setErrorMsg('Koneksi ke layanan konsol terganggu.');
      } finally {
        if (!cancelled) setLoadingVaults(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleQuickWorkspace = async () => {
    setSigningIn(true);
    const ok = await signInWorkspace();
    setSigningIn(false);
    if (!ok) {
      setErrorMsg('Gagal membuka ruang kerja. Coba muat ulang halaman.');
    }
  };

  const idPreview = useMemo(() => validateVaultId(newId), [newId]);
  const endpointPreview = useMemo(
    () => (idPreview.valid ? buildVaultEndpoints(idPreview.normalized) : null),
    [idPreview]
  );

  const handleCreateVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!idPreview.valid) {
      setCreateError(
        lang === 'id'
          ? 'ID vault harus 3–48 karakter (huruf kecil, angka, tanda hubung tunggal).'
          : 'Vault ID must be 3–48 characters (lowercase letters, digits, single hyphens).'
      );
      return;
    }
    setCreating(true);
    try {
      const res = await fetch('/api/vaults', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          id: idPreview.normalized,
          name: newName.trim() || idPreview.normalized,
          description: newDesc.trim(),
          mode: newMode,
          ttlHours: newMode === 'ephemeral' ? newTtlHours : null,
          template: newTemplate,
        }),
      });
      const data = (await res.json()) as { vault?: { id: string }; error?: string };
      if (!res.ok) {
        setCreateError(data.error || 'Gagal membuat vault.');
        return;
      }
      setCreateOpen(false);
      setNewId('');
      setNewName('');
      setNewDesc('');
      await loadVaults();
      if (data.vault?.id) {
        router.push(`/console/${data.vault.id}`);
      }
    } catch {
      setCreateError('Gagal terhubung ke server.');
    } finally {
      setCreating(false);
    }
  };

  const filteredVaults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vaults.filter((v) => {
      if (filter === 'permanent' && (v.mode !== 'permanent' || v.parentVaultId)) return false;
      if (filter === 'branch' && !v.parentVaultId) return false;
      if (filter === 'ephemeral' && v.mode !== 'ephemeral') return false;
      if (!q) return true;
      return (
        v.id.toLowerCase().includes(q) ||
        v.name.toLowerCase().includes(q) ||
        v.branchName.toLowerCase().includes(q)
      );
    });
  }, [vaults, search, filter]);

  const kpis = useMemo(() => {
    const totalRows = vaults.reduce((acc, v) => acc + v.rowCount, 0);
    const totalQueries = vaults.reduce((acc, v) => acc + v.metrics.queriesRun, 0);
    const totalBytes = vaults.reduce((acc, v) => acc + v.metrics.storageBytes, 0);
    return {
      totalVaults: vaults.length,
      totalRows,
      totalQueries,
      totalBytes,
    };
  }, [vaults]);

  const copyEndpoint = (id: string, url: string) => {
    void navigator.clipboard?.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  // Loading state
  if (sessionLoading) {
    return (
      <ConsoleShell>
        <div className="flex min-h-[55vh] items-center justify-center">
          <div className="text-sm text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Memeriksa sesi akun...' : 'Checking account session...'}
          </div>
        </div>
      </ConsoleShell>
    );
  }

  // Sign-In Gate
  if (!user) {
    return (
      <ConsoleShell>
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-xs dark:border-[#232732] dark:bg-[#13161C]">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563EB] text-white">
            <Database className="h-5 w-5" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            {t.console.signInTitle}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
            {t.console.signInDesc}
          </p>

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <a
              href="/api/auth/login"
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{t.console.signInVzBtn}</span>
            </a>

            <button
              type="button"
              disabled={signingIn}
              onClick={handleQuickWorkspace}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-100 dark:hover:bg-[#1F2430]"
            >
              <KeyRound className="h-4 w-4" />
              <span>
                {signingIn
                  ? lang === 'id'
                    ? 'Membuka...'
                    : 'Opening...'
                  : t.console.quickWorkspaceBtn}
              </span>
            </button>
          </div>

          <div className="mt-6 border-t border-slate-200 pt-4 text-xs text-slate-500 dark:border-[#232732] dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Kelola profil & keamanan di ' : 'Manage profile & security at '}
            <a
              href="https://myaccount.vz.gay"
              rel="noopener noreferrer"
              className="font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
            >
              myaccount.vz.gay
            </a>
          </div>
        </div>
      </ConsoleShell>
    );
  }

  return (
    <ConsoleShell vaults={vaults}>
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
            {t.console.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#9CA3AF]">
            {t.console.subtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCreateError(null);
            setCreateOpen(true);
          }}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
        >
          <Plus className="h-4 w-4" />
          <span>{t.console.createVault}</span>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: lang === 'id' ? 'Total Vault' : 'Total Vaults',
            value: kpis.totalVaults.toLocaleString('id-ID'),
            icon: Database,
          },
          {
            label: lang === 'id' ? 'Total Baris Aktif' : 'Total Active Rows',
            value: kpis.totalRows.toLocaleString('id-ID'),
            icon: Terminal,
          },
          {
            label: lang === 'id' ? 'Kueri Dieksekusi' : 'Queries Executed',
            value: kpis.totalQueries.toLocaleString('id-ID'),
            icon: GitBranch,
          },
          {
            label: lang === 'id' ? 'Ukuran Kontainer .nur' : '.nur Storage Used',
            value: formatBytes(kpis.totalBytes),
            icon: HardDrive,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#13161C]"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-[#9CA3AF]">
                <span>{card.label}</span>
                <Icon className="h-4 w-4 text-slate-400 dark:text-[#6B7280]" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-950 tabular-nums dark:text-white">
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="mt-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.console.searchPlaceholder}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#232732] dark:bg-[#13161C] dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-[#232732] dark:bg-[#13161C]">
          {(
            [
              { id: 'all', label: t.console.filters.all },
              { id: 'permanent', label: t.console.filters.permanent },
              { id: 'branch', label: t.console.filters.branch },
              { id: 'ephemeral', label: t.console.filters.ephemeral },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                filter === tab.id
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Vaults List Table */}
      <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#13161C]">
        {loadingVaults ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Memuat daftar vault...' : 'Loading vaults...'}
          </div>
        ) : filteredVaults.length === 0 ? (
          <div className="p-12 text-center">
            <Database className="mx-auto h-8 w-8 text-slate-400" />
            <h2 className="mt-3 font-display text-base font-bold text-slate-950 dark:text-white">
              {t.console.emptyTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
              {t.console.emptyDesc}
            </p>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.console.createVault}</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 dark:border-[#232732] dark:bg-[#101319] dark:text-[#9CA3AF]">
                <tr>
                  <th className="px-4 py-3">{lang === 'id' ? 'Vault & ID' : 'Vault & ID'}</th>
                  <th className="px-4 py-3">{lang === 'id' ? 'Endpoint Utama' : 'Primary Endpoint'}</th>
                  <th className="px-4 py-3">{lang === 'id' ? 'Tipe / TTL' : 'Mode / TTL'}</th>
                  <th className="px-4 py-3 text-right">{lang === 'id' ? 'Tabel / Baris' : 'Tables / Rows'}</th>
                  <th className="px-4 py-3 text-right">{lang === 'id' ? 'Ukuran' : 'Size'}</th>
                  <th className="px-4 py-3 text-right">{lang === 'id' ? 'Aksi' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E222D]">
                {filteredVaults.map((v) => {
                  const eps = buildVaultEndpoints(v.id);
                  const ttl = computeTtlStatus(v.expiresAt);
                  return (
                    <tr
                      key={v.id}
                      className="transition-colors hover:bg-slate-50 dark:hover:bg-[#171B24]"
                    >
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/console/${v.id}`}
                          className="group block"
                        >
                          <div className="font-display font-semibold text-slate-950 group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-[#60A5FA]">
                            {v.name}
                          </div>
                          <div className="mt-0.5 flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                            <span>{v.id}</span>
                            {v.parentVaultId && (
                              <span className="inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA]">
                                <GitBranch className="h-3 w-3" />
                                {v.branchName}
                              </span>
                            )}
                          </div>
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5 font-mono text-xs text-slate-600 dark:text-slate-300">
                          <span className="max-w-[220px] truncate">{eps.tenantHost}</span>
                          <button
                            type="button"
                            onClick={() => copyEndpoint(v.id, eps.tenantHost)}
                            aria-label="Salin endpoint"
                            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:bg-[#232732] dark:hover:text-white"
                          >
                            {copiedId === v.id ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {v.mode === 'ephemeral' ? (
                          <span className="inline-flex items-center gap-1 font-mono text-amber-600 dark:text-amber-400">
                            <Clock className="h-3.5 w-3.5" />
                            {lang === 'id' ? ttl.labelId : ttl.labelEn}
                          </span>
                        ) : (
                          <span className="font-mono text-slate-600 dark:text-[#9CA3AF]">
                            {v.parentVaultId
                              ? `CoW (${v.cowForkMs ?? 12}ms)`
                              : lang === 'id'
                              ? 'Permanen'
                              : 'Permanent'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {v.tableCount}t · {v.rowCount}r
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {formatBytes(v.metrics.storageBytes)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link
                          href={`/console/${v.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-100 dark:hover:border-[#3B82F6] dark:hover:text-[#60A5FA]"
                        >
                          <span>{lang === 'id' ? 'Buka Studio' : 'Open Studio'}</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Vault Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-[#232732]">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {t.console.createVault}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:bg-[#1F2430]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateVault} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === 'id' ? 'ID Vault (Subdomain)' : 'Vault ID (Subdomain)'}
                </label>
                <input
                  type="text"
                  required
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                  placeholder="demo-toko-dev"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
                {endpointPreview && (
                  <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-[#2563EB] dark:text-[#60A5FA]">
                    <div>{endpointPreview.tenantHost}</div>
                    <div className="text-slate-500 dark:text-[#9CA3AF]">
                      {endpointPreview.legacySubdomain}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === 'id' ? 'Nama Proyek' : 'Project Name'}
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Toko Daring Dev"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {lang === 'id' ? 'Deskripsi Singkat' : 'Short Description'}
                </label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={
                    lang === 'id'
                      ? 'Basis data katalog & transaksi...'
                      : 'Product catalog & transactions...'
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {lang === 'id' ? 'Template Skema Awal' : 'Starter Schema'}
                  </label>
                  <select
                    value={newTemplate}
                    onChange={(e) =>
                      setNewTemplate(
                        e.target.value as 'blank' | 'ecommerce' | 'game_leaderboard' | 'crm_forms'
                      )
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                  >
                    <option value="ecommerce">E-Commerce (Products + Orders)</option>
                    <option value="game_leaderboard">Arcade Leaderboard (Players + Scores)</option>
                    <option value="crm_forms">CRM & Contacts</option>
                    <option value="blank">{lang === 'id' ? 'Tabel Kosong (Items)' : 'Blank Starter (Items)'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {lang === 'id' ? 'Siklus Hidup Vault' : 'Vault Lifecycle'}
                  </label>
                  <select
                    value={newMode}
                    onChange={(e) => setNewMode(e.target.value as VaultMode)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                  >
                    <option value="permanent">{lang === 'id' ? 'Permanen' : 'Permanent'}</option>
                    <option value="ephemeral">
                      {lang === 'id' ? 'Auto-Expire TTL Sementara' : 'Ephemeral Auto-Expire TTL'}
                    </option>
                  </select>
                </div>
              </div>

              {newMode === 'ephemeral' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {lang === 'id' ? 'Masa Aktif TTL (Jam)' : 'TTL Duration (Hours)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={newTtlHours}
                    onChange={(e) => setNewTtlHours(Number(e.target.value) || 6)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                  />
                </div>
              )}

              {createError && (
                <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-10 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2A303E] dark:text-slate-200 dark:hover:bg-[#1A1F2B]"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="h-10 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {creating
                    ? lang === 'id'
                      ? 'Membuat Vault...'
                      : 'Creating Vault...'
                    : lang === 'id'
                    ? 'Buat Vault'
                    : 'Create Vault'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </ConsoleShell>
  );
}
