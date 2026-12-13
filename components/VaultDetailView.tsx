'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BarChart3,
  Clock,
  FileArchive,
  FileCode2,
  FolderKanban,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  Network,
  PauseCircle,
  PlayCircle,
  Table2,
  Terminal,
  Webhook,
} from 'lucide-react';
import {
  computeTtlStatus,
  type NurAccountProfile,
  type NurProjectSummary,
  type VaultRecord,
  type VaultSummary,
} from '@/shared/nurdb-core';
import { useApp } from './AppProviders';
import { ConsoleBootScreen } from './ConsoleBootScreen';
import { ConsoleShell } from './ConsoleShell';
import { VaultOverviewTab } from './studio/VaultOverviewTab';
import { GridsTab } from './studio/GridsTab';
import { SynapseTab } from './studio/SynapseTab';
import { LensesTab } from './studio/LensesTab';
import { CanvasTab, PortalsTab } from './studio/PortalsCanvasTab';
import { FlowsTab } from './studio/FlowsTab';
import { BranchesTab } from './studio/BranchesTab';
import { TokensTab } from './studio/TokensTab';
import { PortableTab } from './studio/PortableTab';

type StudioTabId =
  | 'overview'
  | 'grids'
  | 'synapse'
  | 'lenses'
  | 'portals'
  | 'canvas'
  | 'flows'
  | 'branches'
  | 'tokens'
  | 'portable';

export function VaultDetailView({ vaultId }: { vaultId: string }) {
  const { lang, user, sessionLoading, demoWorkspaceEnabled, signInWorkspace } = useApp();
  const [account, setAccount] = useState<NurAccountProfile | null>(null);
  const [projects, setProjects] = useState<NurProjectSummary[]>([]);
  const [vault, setVault] = useState<VaultRecord | null>(null);
  const [branches, setBranches] = useState<VaultSummary[]>([]);
  const [allVaults, setAllVaults] = useState<VaultSummary[]>([]);
  const [activeTab, setActiveTab] = useState<StudioTabId>('grids');
  const [loading, setLoading] = useState(true);
  const [loadedVaultKey, setLoadedVaultKey] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setErrorMsg(null);
    try {
      const [vaultRes, listRes] = await Promise.all([
        fetch(`/api/vaults/${encodeURIComponent(vaultId)}`, {
          credentials: 'same-origin',
          cache: 'no-store',
        }),
        fetch('/api/vaults', {
          credentials: 'same-origin',
          cache: 'no-store',
        }),
      ]);

      if (listRes.ok) {
        const listData = (await listRes.json()) as {
          account?: NurAccountProfile;
          projects?: NurProjectSummary[];
          vaults?: VaultSummary[];
        };
        if (listData.account) setAccount(listData.account);
        setProjects(listData.projects || []);
        setAllVaults(listData.vaults || []);
      }

      if (!vaultRes.ok) {
        const errData = (await vaultRes.json()) as { error?: string };
        setErrorMsg(errData.error || 'Database tidak ditemukan.');
        setVault(null);
        return;
      }

      const data = (await vaultRes.json()) as {
        account?: NurAccountProfile;
        vault?: VaultRecord;
        branches?: VaultSummary[];
      };
      if (data.account) setAccount(data.account);
      setVault(data.vault || null);
      setBranches(data.branches || []);
    } catch {
      setErrorMsg('Gagal memuat data database.');
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [vaultId]);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      queueMicrotask(() => {
        if (!cancelled) {
          setAccount(null);
          setProjects([]);
          setAllVaults([]);
          setVault(null);
          setBranches([]);
          setErrorMsg(null);
          setLoadedVaultKey(null);
          if (!sessionLoading) setLoading(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }
    const targetKey = `${user.sub}:${vaultId}`;
    (async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [vaultRes, listRes] = await Promise.all([
          fetch(`/api/vaults/${encodeURIComponent(vaultId)}`, {
            credentials: 'same-origin',
            cache: 'no-store',
          }),
          fetch('/api/vaults', {
            credentials: 'same-origin',
            cache: 'no-store',
          }),
        ]);
        if (cancelled) return;

        if (listRes.ok) {
          const listData = (await listRes.json()) as {
            account?: NurAccountProfile;
            projects?: NurProjectSummary[];
            vaults?: VaultSummary[];
          };
          if (listData.account) setAccount(listData.account);
          setProjects(listData.projects || []);
          setAllVaults(listData.vaults || []);
        }

        if (!vaultRes.ok) {
          const errData = (await vaultRes.json()) as { error?: string };
          setErrorMsg(errData.error || 'Database tidak ditemukan.');
          setVault(null);
          return;
        }

        const data = (await vaultRes.json()) as {
          account?: NurAccountProfile;
          vault?: VaultRecord;
          branches?: VaultSummary[];
        };
        if (data.account) setAccount(data.account);
        setVault(data.vault || null);
        setBranches(data.branches || []);
      } catch {
        if (!cancelled) setErrorMsg('Gagal memuat data database.');
      } finally {
        if (!cancelled) {
          setLoadedVaultKey(targetKey);
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, sessionLoading, vaultId]);

  const handleResumeService = async () => {
    setResuming(true);
    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({ action: 'reactivate' }),
      });
      if (res.ok) {
        await loadData({ silent: true });
      }
    } finally {
      setResuming(false);
    }
  };

  const tabs: {
    id: StudioTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'overview', label: lang === 'id' ? 'Ringkasan' : 'Overview', icon: LayoutDashboard },
    { id: 'grids', label: 'Grids', icon: Table2 },
    { id: 'synapse', label: 'Synapse', icon: Network },
    { id: 'lenses', label: 'Lenses', icon: Terminal },
    { id: 'portals', label: 'Portals', icon: FileCode2 },
    { id: 'canvas', label: 'Canvas', icon: BarChart3 },
    { id: 'flows', label: 'Flows', icon: Webhook },
    { id: 'branches', label: lang === 'id' ? 'Cabang' : 'Branches', icon: GitBranch },
    { id: 'tokens', label: lang === 'id' ? 'Kunci API' : 'API Keys', icon: KeyRound },
    { id: 'portable', label: '.nur', icon: FileArchive },
  ];

  const isBootingVault =
    sessionLoading ||
    (user !== null && (loading || loadedVaultKey !== `${user.sub}:${vaultId}`));

  if (isBootingVault) {
    return (
      <ConsoleBootScreen
        label={lang === 'id' ? 'Memuat NURDB Studio...' : 'Loading NURDB Studio...'}
        sublabel={vaultId}
      />
    );
  }

  if (!user) {
    return (
      <ConsoleShell>
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-[#232732] dark:bg-[#13161C]">
          <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            {lang === 'id' ? 'Sesi Masuk Diperlukan' : 'Sign In Required'}
          </h1>
          <p className="mt-2 text-xs text-slate-600 dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Masuk terlebih dahulu untuk membuka NURDB Studio pada database ini.'
              : 'Sign in to inspect and manage this database inside NURDB Studio.'}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            <a
              href="/api/auth/login"
              className="inline-flex h-10 items-center justify-center rounded-lg bg-[#2563EB] text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              {lang === 'id' ? 'Masuk dengan Akun VZ' : 'Sign in with VZ Account'}
            </a>
            {demoWorkspaceEnabled && (
              <button
                type="button"
                onClick={() => void signInWorkspace()}
                className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 dark:border-[#2A303E] dark:text-slate-100"
              >
                {lang === 'id' ? 'Buka Ruang Kerja Cepat' : 'Open Quick Workspace'}
              </button>
            )}
          </div>
        </div>
      </ConsoleShell>
    );
  }

  if (errorMsg || !vault) {
    return (
      <ConsoleShell account={account} projects={projects} vaults={allVaults}>
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-[#232732] dark:bg-[#13161C]">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {errorMsg || 'Database tidak ditemukan.'}
          </p>
          <Link
            href="/console"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Kembali ke Konsol' : 'Back to Console'}</span>
          </Link>
        </div>
      </ConsoleShell>
    );
  }

  const ttl = computeTtlStatus(vault.expiresAt);
  const isSuspended = account?.status === 'suspended' || vault.status === 'suspended';

  return (
    <ConsoleShell
      account={account}
      projects={projects}
      activeProjectId={vault.projectId}
      vaults={allVaults}
      activeVaultId={vault.id}
    >
      {/* Suspended Hold Banner inside Studio */}
      {isSuspended && (
        <div className="mb-5 flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-800/70 dark:bg-amber-950/30">
          <div className="flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
            <PauseCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {lang === 'id'
                ? 'Layanan NurDB sedang dinonaktifkan sementara (Hold). Data tetap aman dan tersimpan, namun kueri serta perubahan dijeda.'
                : 'NurDB service is on hold. Your stored data is completely safe, while queries and mutations are paused.'}
            </span>
          </div>
          <button
            type="button"
            disabled={resuming}
            onClick={() => void handleResumeService()}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <PlayCircle className="h-3.5 w-3.5" />
            <span>
              {resuming
                ? lang === 'id'
                  ? 'Mengaktifkan...'
                  : 'Resuming...'
                : lang === 'id'
                ? 'Aktifkan Kembali'
                : 'Resume Service'}
            </span>
          </button>
        </div>
      )}

      {/* Breadcrumb & Database Header */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-[#9CA3AF]">
              <Link
                href={`/console?project=${encodeURIComponent(vault.projectId)}`}
                className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <FolderKanban className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span className="font-mono">{vault.projectId}</span>
              </Link>
              <span>/</span>
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                {vault.appsId}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                {vault.name}
              </h1>
              <span className="font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                {vault.id}.nurdb.tech
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-slate-700 dark:border-[#232732] dark:bg-[#13161C] dark:text-slate-200">
              <GitBranch className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
              <span>{vault.branchName}</span>
            </span>
            {vault.expiresAt && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-50 px-3 py-1.5 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                <Clock className="h-3.5 w-3.5" />
                <span>{lang === 'id' ? ttl.labelId : ttl.labelEn}</span>
              </span>
            )}
          </div>
        </div>

        {/* Studio Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 pb-px dark:border-[#232732]">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'border-[#2563EB] text-[#2563EB] dark:border-[#3B82F6] dark:text-[#60A5FA]'
                    : 'border-transparent text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Studio Module Body */}
      <div className="mt-6">
        {activeTab === 'overview' && (
          <VaultOverviewTab vault={vault} branchCount={branches.length} />
        )}
        {activeTab === 'grids' && <GridsTab vault={vault} onVaultUpdated={setVault} />}
        {activeTab === 'synapse' && <SynapseTab vault={vault} onVaultUpdated={setVault} />}
        {activeTab === 'lenses' && <LensesTab vault={vault} onVaultUpdated={setVault} />}
        {activeTab === 'portals' && <PortalsTab vault={vault} onVaultUpdated={setVault} />}
        {activeTab === 'canvas' && <CanvasTab vault={vault} />}
        {activeTab === 'flows' && <FlowsTab vault={vault} onVaultUpdated={setVault} />}
        {activeTab === 'branches' && (
          <BranchesTab
            vault={vault}
            branches={branches}
            onBranchCreated={() => loadData({ silent: true })}
          />
        )}
        {activeTab === 'tokens' && <TokensTab vault={vault} onVaultUpdated={setVault} />}
        {activeTab === 'portable' && <PortableTab vault={vault} onVaultUpdated={setVault} />}
      </div>
    </ConsoleShell>
  );
}
