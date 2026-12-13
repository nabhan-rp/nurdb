'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Copy,
  Database,
  FolderKanban,
  GitBranch,
  HardDrive,
  KeyRound,
  PauseCircle,
  PlayCircle,
  Plus,
  Power,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  Terminal,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { COPY } from '@/lib/i18n';
import {
  buildVaultEndpoints,
  composeVaultCompositeId,
  computeTtlStatus,
  formatBytes,
  MAX_COMPOSITE_VAULT_ID_LEN,
  validateProjectId,
  type NurAccountProfile,
  type NurProjectSummary,
  type ProjectRole,
  type VaultMode,
  type VaultSummary,
} from '@/shared/nurdb-core';
import { resolveConsoleGateState } from '@/lib/console-state';
import { useApp } from './AppProviders';
import { ConsoleBootScreen } from './ConsoleBootScreen';
import { ConsoleShell } from './ConsoleShell';
import { ProjectIamPanel } from './ProjectIamPanel';

type FilterTab = 'all' | 'permanent' | 'branch' | 'ephemeral';
type ProjectWorkspaceTab = 'apps' | 'iam';

const ROLE_LABELS: Record<ProjectRole, { id: string; en: string }> = {
  owner: { id: 'Pemilik', en: 'Owner' },
  superadmin: { id: 'Superadmin', en: 'Superadmin' },
  admin: { id: 'Admin', en: 'Admin' },
  users: { id: 'Users', en: 'Users' },
};

export function ConsoleDashboard() {
  const { lang, user, sessionLoading, demoWorkspaceEnabled, signInWorkspace } = useApp();
  const t = COPY[lang];
  const router = useRouter();

  const [account, setAccount] = useState<NurAccountProfile | null>(null);
  const [projects, setProjects] = useState<NurProjectSummary[]>([]);
  const [vaults, setVaults] = useState<VaultSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectTab, setProjectTab] = useState<ProjectWorkspaceTab>('apps');

  const [loadingConsole, setLoadingConsole] = useState(false);
  const [loadedForUserSub, setLoadedForUserSub] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Service Lifecycle actions
  const [activating, setActivating] = useState(false);
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [serviceBusy, setServiceBusy] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [deleteConfirmUuid, setDeleteConfirmUuid] = useState('');

  // Create Project Modal state
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [newProjectId, setNewProjectId] = useState('');
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [creatingProject, setCreatingProject] = useState(false);
  const [createProjectError, setCreateProjectError] = useState<string | null>(null);

  // Create Apps (Database) Modal state
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [newAppsId, setNewAppsId] = useState('');
  const [newAppName, setNewAppName] = useState('');
  const [newAppDesc, setNewAppDesc] = useState('');
  const [newAppMode, setNewAppMode] = useState<VaultMode>('permanent');
  const [newAppTtlHours, setNewAppTtlHours] = useState<number>(6);
  const [newAppTemplate, setNewAppTemplate] = useState<
    'blank' | 'starter' | 'ecommerce' | 'game_leaderboard' | 'crm_forms'
  >('blank');
  const [creatingApp, setCreatingApp] = useState(false);
  const [createAppError, setCreateAppError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async (preferredProjectId?: string | null) => {
    setLoadingConsole(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/vaults', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        if (res.status === 401) {
          setAccount(null);
          setProjects([]);
          setVaults([]);
          return;
        }
        const data = (await res.json()) as { error?: string };
        setErrorMsg(data.error || 'Gagal memuat ruang kerja konsol.');
        return;
      }
      const data = (await res.json()) as {
        account?: NurAccountProfile;
        projects?: NurProjectSummary[];
        vaults?: VaultSummary[];
      };
      const nextProjects = data.projects || [];
      setAccount(data.account || null);
      setProjects(nextProjects);
      setVaults(data.vaults || []);

      setActiveProjectId((current) => {
        const candidate = preferredProjectId ?? current;
        if (candidate && nextProjects.some((p) => p.projectId === candidate)) {
          return candidate;
        }
        return nextProjects[0]?.projectId ?? null;
      });
    } catch {
      setErrorMsg('Koneksi ke layanan konsol terganggu.');
    } finally {
      setLoadingConsole(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!user) {
      queueMicrotask(() => {
        if (!cancelled) {
          setAccount(null);
          setProjects([]);
          setVaults([]);
          setActiveProjectId(null);
          setLoadedForUserSub(null);
          setLoadingConsole(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    const currentSub = user.sub;
    const urlProject =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('project')
        : null;

    (async () => {
      setLoadingConsole(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/vaults', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 401) {
            setAccount(null);
            setProjects([]);
            setVaults([]);
            return;
          }
          const data = (await res.json()) as { error?: string };
          setErrorMsg(data.error || 'Gagal memuat ruang kerja konsol.');
          return;
        }
        const data = (await res.json()) as {
          account?: NurAccountProfile;
          projects?: NurProjectSummary[];
          vaults?: VaultSummary[];
        };
        const nextProjects = data.projects || [];
        setAccount(data.account || null);
        setProjects(nextProjects);
        setVaults(data.vaults || []);
        setActiveProjectId((prev) => {
          const target = urlProject || prev;
          if (target && nextProjects.some((p) => p.projectId === target)) {
            return target;
          }
          return nextProjects[0]?.projectId ?? null;
        });
      } catch {
        if (!cancelled) setErrorMsg('Koneksi ke layanan konsol terganggu.');
      } finally {
        if (!cancelled) {
          setLoadedForUserSub(currentSub);
          setLoadingConsole(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const activeProject = useMemo(
    () => projects.find((p) => p.projectId === activeProjectId) || null,
    [projects, activeProjectId]
  );

  const projectVaults = useMemo(() => {
    if (!activeProjectId) return [];
    return vaults.filter((v) => v.projectId === activeProjectId);
  }, [vaults, activeProjectId]);

  const filteredVaults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projectVaults.filter((v) => {
      if (filter === 'permanent' && (v.mode !== 'permanent' || v.parentVaultId)) return false;
      if (filter === 'branch' && !v.parentVaultId) return false;
      if (filter === 'ephemeral' && v.mode !== 'ephemeral') return false;
      if (!q) return true;
      return (
        v.appsId.toLowerCase().includes(q) ||
        v.id.toLowerCase().includes(q) ||
        v.name.toLowerCase().includes(q) ||
        v.branchName.toLowerCase().includes(q)
      );
    });
  }, [projectVaults, search, filter]);

  const kpis = useMemo(() => {
    const totalRows = projectVaults.reduce((acc, v) => acc + v.rowCount, 0);
    const totalQueries = projectVaults.reduce((acc, v) => acc + v.metrics.queriesRun, 0);
    const totalBytes = projectVaults.reduce((acc, v) => acc + v.metrics.storageBytes, 0);
    return {
      totalApps: projectVaults.length,
      totalRows,
      totalQueries,
      totalBytes,
    };
  }, [projectVaults]);

  // Live validators for Modals
  const projectIdValidation = useMemo(() => validateProjectId(newProjectId), [newProjectId]);

  const appCompositeValidation = useMemo(() => {
    const targetUuid = activeProject?.nurdbUuid || account?.nurdbUuid;
    if (!activeProject || !targetUuid) return null;
    return composeVaultCompositeId({
      appsId: newAppsId,
      projectId: activeProject.projectId,
      nurdbUuid: targetUuid,
    });
  }, [newAppsId, activeProject, account]);

  const appEndpointPreview = useMemo(
    () => (appCompositeValidation?.valid ? buildVaultEndpoints(appCompositeValidation.id) : null),
    [appCompositeValidation]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const authErr = params.get('auth_error');
    if (!authErr) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setErrorMsg(
        lang === 'id'
          ? 'Verifikasi masuk Akun VZ belum selesai atau sesi kedaluwarsa. Silakan coba masuk kembali.'
          : 'VZ Account sign-in could not be completed or expired. Please try signing in again.'
      );
    });
    return () => {
      active = false;
    };
  }, [lang]);

  const handleQuickWorkspace = async () => {
    if (!demoWorkspaceEnabled) return;
    setSigningIn(true);
    const ok = await signInWorkspace();
    setSigningIn(false);
    if (!ok) {
      setErrorMsg('Masuk dengan Akun VZ terverifikasi diperlukan.');
    }
  };

  const handleActivateService = async (mode: 'activate' | 'reactivate') => {
    setActivating(true);
    setErrorMsg(null);
    setServiceError(null);
    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({ action: mode }),
      });
      const data = (await res.json()) as {
        account?: NurAccountProfile;
        wasReactivated?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mengaktifkan layanan NurDB.');
        return;
      }
      setServiceModalOpen(false);
      setNoticeMsg(
        data.wasReactivated
          ? lang === 'id'
            ? `Layanan NurDB aktif kembali dengan nurdb_uuid ${data.account?.nurdbUuid}. Seluruh database dan data Anda kembali siap digunakan.`
            : `NurDB service resumed with nurdb_uuid ${data.account?.nurdbUuid}. All databases and data are active again.`
          : lang === 'id'
          ? `Layanan NurDB berhasil diaktivasi. Identitas publik Anda: ${data.account?.nurdbUuid}.`
          : `NurDB service activated. Your public identity: ${data.account?.nurdbUuid}.`
      );
      await loadWorkspace();
    } catch {
      setErrorMsg('Gagal terhubung ke server.');
    } finally {
      setActivating(false);
    }
  };

  const handleSuspendService = async () => {
    setServiceBusy(true);
    setServiceError(null);
    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({ action: 'suspend' }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setServiceError(data.error || 'Gagal menonaktifkan sementara layanan NurDB.');
        return;
      }
      setServiceModalOpen(false);
      setNoticeMsg(
        lang === 'id'
          ? 'Layanan NurDB dinonaktifkan sementara (Hold). Semua endpoint database dihentikan, sementara seluruh isi data tetap tersimpan aman.'
          : 'NurDB service is now on hold. All database endpoints are paused while your stored data remains completely safe.'
      );
      await loadWorkspace();
    } catch {
      setServiceError('Gagal terhubung ke server.');
    } finally {
      setServiceBusy(false);
    }
  };

  const handleDeleteNurAccount = async () => {
    if (!account?.nurdbUuid) return;
    if (deleteConfirmUuid.trim().toLowerCase() !== account.nurdbUuid) {
      setServiceError(
        lang === 'id'
          ? `Ketik "${account.nurdbUuid}" dengan tepat untuk mengonfirmasi penghapusan.`
          : `Type "${account.nurdbUuid}" exactly to confirm deletion.`
      );
      return;
    }
    setServiceBusy(true);
    setServiceError(null);
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'x-requested-with': 'nurdb-console' },
      });
      const data = (await res.json()) as { tombstonedUuid?: string; error?: string };
      if (!res.ok) {
        setServiceError(data.error || 'Gagal menghapus akun layanan NurDB.');
        return;
      }
      setServiceModalOpen(false);
      setDeleteConfirmUuid('');
      setNoticeMsg(
        lang === 'id'
          ? `Akun layanan NurDB dihapus. Identitas ${data.tombstonedUuid} dipensiunkan permanen dan akun utama VZ Anda tetap aman.`
          : `NurDB service account deleted. Identity ${data.tombstonedUuid} is permanently retired while your main VZ Account remains intact.`
      );
      await loadWorkspace(null);
    } catch {
      setServiceError('Gagal terhubung ke server.');
    } finally {
      setServiceBusy(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateProjectError(null);
    if (!projectIdValidation.valid) {
      setCreateProjectError(
        lang === 'id'
          ? 'Project ID harus 2–20 karakter huruf kecil & angka, diawali huruf, tanpa tanda hubung.'
          : 'Project ID must be 2–20 lowercase alphanumeric characters starting with a letter (no hyphens).'
      );
      return;
    }
    setCreatingProject(true);
    try {
      const res = await fetch('/api/projects', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          projectId: projectIdValidation.normalized,
          name: newProjectName.trim() || projectIdValidation.normalized,
          description: newProjectDesc.trim(),
        }),
      });
      const data = (await res.json()) as { project?: { projectId: string }; error?: string };
      if (!res.ok) {
        setCreateProjectError(data.error || 'Gagal membuat project.');
        return;
      }
      const createdId = data.project?.projectId || projectIdValidation.normalized;
      setProjectModalOpen(false);
      setNewProjectId('');
      setNewProjectName('');
      setNewProjectDesc('');
      await loadWorkspace(createdId);
    } catch {
      setCreateProjectError('Gagal terhubung ke server.');
    } finally {
      setCreatingProject(false);
    }
  };

  const handleCreateApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateAppError(null);
    if (!activeProject) {
      setCreateAppError('Pilih atau buat Project terlebih dahulu.');
      return;
    }
    if (!appCompositeValidation?.valid) {
      setCreateAppError(
        appCompositeValidation?.errorCode === 'COMPOSITE_TOO_LONG'
          ? lang === 'id'
            ? `Gabungan subdomain melebihi batas ${MAX_COMPOSITE_VAULT_ID_LEN} karakter.`
            : `Combined subdomain exceeds ${MAX_COMPOSITE_VAULT_ID_LEN} characters.`
          : lang === 'id'
          ? 'Apps ID harus 2–28 karakter (huruf kecil, angka, tanda hubung tunggal).'
          : 'Apps ID must be 2–28 characters (lowercase letters, digits, single hyphens).'
      );
      return;
    }
    setCreatingApp(true);
    try {
      const res = await fetch('/api/vaults', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          appsId: appCompositeValidation.appsId,
          projectId: activeProject.projectId,
          projectOwnerSub: activeProject.ownerSub,
          name: newAppName.trim() || appCompositeValidation.appsId,
          description: newAppDesc.trim(),
          mode: newAppMode,
          ttlHours: newAppMode === 'ephemeral' ? newAppTtlHours : null,
          template: newAppTemplate,
        }),
      });
      const data = (await res.json()) as { vault?: { id: string }; error?: string };
      if (!res.ok) {
        setCreateAppError(data.error || 'Gagal membuat database.');
        return;
      }
      setAppModalOpen(false);
      setNewAppsId('');
      setNewAppName('');
      setNewAppDesc('');
      await loadWorkspace(activeProject.projectId);
      if (data.vault?.id) {
        router.push(`/console/${data.vault.id}`);
      }
    } catch {
      setCreateAppError('Gagal terhubung ke server.');
    } finally {
      setCreatingApp(false);
    }
  };

  const copyText = (id: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const gateState = resolveConsoleGateState({
    sessionLoading,
    userSub: user?.sub ?? null,
    loadedForUserSub,
    loadingConsole,
    account,
    projectCount: projects.length,
    errorMsg,
  });

  // Unified full-screen boot loader (session check + D1 account/workspace hydration)
  if (gateState === 'booting') {
    return (
      <ConsoleBootScreen
        label={lang === 'id' ? 'Memuat Konsol NurDB...' : 'Loading NurDB Console...'}
        sublabel="nurdb.vz.gay"
      />
    );
  }

  // Sign-In Gate
  if (gateState === 'sign_in' || !user) {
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

            {demoWorkspaceEnabled && (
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
            )}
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

  // Transient error state (never falsely shows the Activation card)
  if (gateState === 'load_error') {
    return (
      <ConsoleShell>
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs dark:border-[#232732] dark:bg-[#13161C]">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/10 text-red-600 dark:text-red-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-display text-lg font-bold text-slate-950 dark:text-white">
            {lang === 'id' ? 'Gagal Memuat Ruang Kerja' : 'Failed to Load Workspace'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
            {errorMsg ||
              (lang === 'id'
                ? 'Koneksi ke layanan konsol sedang terganggu.'
                : 'Connection to the console service was interrupted.')}
          </p>
          <button
            type="button"
            onClick={() => void loadWorkspace()}
            className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            {lang === 'id' ? 'Muat Ulang Konsol' : 'Retry Console'}
          </button>
        </div>
      </ConsoleShell>
    );
  }

  // STATE A: Explicit 1-Click Activation Gate (ONLY when workspace has resolved and user is truly not_activated)
  if (gateState === 'activation') {
    return (
      <ConsoleShell account={account}>
        <div className="mx-auto mt-6 max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-xs dark:border-[#232732] dark:bg-[#13161C]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#2563EB] text-white">
              <Power className="h-5 w-5" />
            </div>
            <div>
              <p className="font-mono text-xs font-semibold tracking-wider text-[#2563EB] uppercase dark:text-[#60A5FA]">
                {lang === 'id' ? 'Aktivasi Layanan' : 'Service Activation'}
              </p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                {lang === 'id' ? 'Aktivasi Layanan NurDB' : 'Activate NurDB Service'}
              </h1>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Layanan NurDB tidak dibuat secara otomatis saat Anda mendaftar di Akun VZ. Klik aktivasi satu kali di bawah ini untuk menerbitkan identitas publik nurdb_uuid khusus akun Anda dan mulai membuat Project serta Database terisolasi.'
              : 'NurDB is not provisioned automatically upon VZ Account signup. Click activate once below to issue your public nurdb_uuid identity and start creating isolated Projects and Databases.'}
          </p>

          {noticeMsg && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300">
              {noticeMsg}
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* 3-Tier Endpoint Structure Preview */}
          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#232732] dark:bg-[#0E1117]">
            <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-[#9CA3AF]">
              {lang === 'id' ? 'Struktur Alamat Endpoint Anda' : 'Your Endpoint Addressing Structure'}
            </div>
            <div className="mt-2 overflow-x-auto font-mono text-sm font-semibold text-slate-900 dark:text-white">
              https://<span className="text-[#2563EB] dark:text-[#60A5FA]">&lt;apps_id&gt;</span>-
              <span className="text-emerald-600 dark:text-emerald-400">&lt;project_id&gt;</span>-
              <span className="text-amber-600 dark:text-amber-400">&lt;nurdb_uuid&gt;</span>
              .nurdb.tech
            </div>
            <dl className="mt-3 grid gap-2.5 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#232732] dark:bg-[#13161C]">
                <dt className="font-mono font-bold text-amber-600 dark:text-amber-400">
                  1. nurdb_uuid
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-[#9CA3AF]">
                  {lang === 'id'
                    ? 'ID publik unik per akun VZ (8+ karakter), bukan rahasia/API key.'
                    : 'Unique public ID per VZ Account (8+ chars), non-secret ownership tag.'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#232732] dark:bg-[#13161C]">
                <dt className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  2. project_id
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-[#9CA3AF]">
                  {lang === 'id'
                    ? 'Ruang pengelompokan proyek yang Anda buat setelah aktivasi.'
                    : 'Project workspace namespace created after activation.'}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-[#232732] dark:bg-[#13161C]">
                <dt className="font-mono font-bold text-[#2563EB] dark:text-[#60A5FA]">
                  3. apps_id
                </dt>
                <dd className="mt-1 text-slate-600 dark:text-[#9CA3AF]">
                  {lang === 'id'
                    ? 'Nama/label khusus untuk tiap database atau cabang aplikasi.'
                    : 'Direct identifier per database or CoW application branch.'}
                </dd>
              </div>
            </dl>
          </div>

          {account && account.deletedCount > 0 && (
            <p className="mt-4 text-xs text-slate-500 dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Catatan: Aktivasi ulang akan menerbitkan nurdb_uuid baru secara otomatis. ID lama dari akun NurDB yang telah dihapus tidak pernah dipakai ulang.'
                : 'Note: Re-activating issues a fresh nurdb_uuid automatically. Previously deleted IDs are permanently retired and never reclaimed.'}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5 dark:border-[#232732]">
            <div className="text-xs text-slate-500 dark:text-[#9CA3AF]">
              {lang === 'id' ? 'Akun masuk:' : 'Signed in as:'}{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {user.email}
              </span>
            </div>
            <button
              type="button"
              disabled={activating}
              onClick={() => void handleActivateService('activate')}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              <Power className="h-4 w-4" />
              <span>
                {activating
                  ? lang === 'id'
                    ? 'Mengaktifkan...'
                    : 'Activating...'
                  : lang === 'id'
                  ? 'Aktivasi Layanan NurDB'
                  : 'Activate NurDB Service'}
              </span>
            </button>
          </div>
        </div>
      </ConsoleShell>
    );
  }

  const isSuspended = account?.status === 'suspended';
  const hasOwnService = Boolean(account && account.status !== 'not_activated' && account.nurdbUuid);
  const activeProjectUuid = activeProject?.nurdbUuid || account?.nurdbUuid || '';
  const activeRole: ProjectRole = activeProject?.accessRole || 'owner';
  const canCreateVault =
    Boolean(activeProject) &&
    !(isSuspended && !activeProject?.isShared) &&
    (activeRole === 'owner' || Boolean(activeProject?.permissions?.includes('vault.create')));
  const teamPrincipalCount = activeProject?.memberCount ?? 1;

  return (
    <ConsoleShell
      account={account}
      projects={projects}
      activeProjectId={activeProjectId}
      onSelectProject={(pid) => {
        setActiveProjectId(pid);
        setProjectTab('apps');
      }}
      onOpenNewProject={() => {
        if (!hasOwnService) {
          void handleActivateService('activate');
          return;
        }
        setCreateProjectError(null);
        setProjectModalOpen(true);
      }}
      onOpenServiceSettings={
        hasOwnService
          ? () => {
              setServiceError(null);
              setDeleteConfirmUuid('');
              setServiceModalOpen(true);
            }
          : undefined
      }
      vaults={vaults}
    >
      {/* Feedback Banners */}
      {noticeMsg && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
          <span>{noticeMsg}</span>
          <button
            type="button"
            aria-label="Tutup pemberitahuan"
            onClick={() => setNoticeMsg(null)}
            className="rounded p-1 hover:bg-blue-100 dark:hover:bg-blue-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* STATE B: Non-Destructive Hold / Suspended Banner */}
      {isSuspended && (
        <div className="mb-6 flex flex-col justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 p-5 sm:flex-row sm:items-center dark:border-amber-800/70 dark:bg-amber-950/30">
          <div className="flex items-start gap-3">
            <PauseCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
            <div>
              <h2 className="font-display text-sm font-bold text-amber-950 dark:text-amber-200">
                {lang === 'id'
                  ? 'Layanan NurDB Sedang Dinonaktifkan Sementara (Hold)'
                  : 'NurDB Service Is Temporarily On Hold'}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-amber-800 dark:text-amber-300/90">
                {lang === 'id'
                  ? `Seluruh endpoint database di bawah identitas ${account?.nurdbUuid || ''} sedang dijeda (HTTP 423) sehingga tidak dapat diakses sementara. Isi data, tabel, dan proyek Anda tetap tersimpan aman dan tidak dihapus.`
                  : `All database endpoints under ${account?.nurdbUuid || ''} are paused (HTTP 423). Your stored tables, rows, and projects remain completely safe and intact.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={activating}
            onClick={() => void handleActivateService('reactivate')}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <PlayCircle className="h-4 w-4" />
            <span>
              {activating
                ? lang === 'id'
                  ? 'Mengaktifkan...'
                  : 'Resuming...'
                : lang === 'id'
                ? 'Aktifkan Kembali NurDB'
                : 'Resume NurDB Service'}
            </span>
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mb-5 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* STATE C: Zero-Project Empty State right after activation */}
      {projects.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 dark:border-[#232732] dark:bg-[#13161C]">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-6 dark:border-[#232732]">
            <div>
              <div className="flex items-center gap-2 font-mono text-xs text-emerald-600 dark:text-emerald-400">
                <Check className="h-3.5 w-3.5" />
                <span>
                  {lang === 'id' ? 'NurDB Aktif · nurdb_uuid:' : 'NurDB Active · nurdb_uuid:'}{' '}
                  <strong>{account?.nurdbUuid}</strong>
                </span>
              </div>
              <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                {lang === 'id' ? 'Buat Project Pertama Anda' : 'Create Your First Project'}
              </h1>
              <p className="mt-1 max-w-xl text-sm text-slate-600 dark:text-[#9CA3AF]">
                {lang === 'id'
                  ? 'Project mengelompokkan database aplikasi Anda di bawah identitas publik nurdb_uuid. Setelah membuat Project, Anda dapat menamai database (apps_id) secara langsung.'
                  : 'Projects organize your application databases under your public nurdb_uuid. Once created, you can spin up databases with custom apps_id labels.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setServiceError(null);
                setDeleteConfirmUuid('');
                setServiceModalOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-200"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>{lang === 'id' ? 'Kelola Layanan' : 'Service Settings'}</span>
            </button>
          </div>

          <div className="mt-6 flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-500 dark:text-[#9CA3AF]">
                {lang === 'id' ? 'Contoh alamat database Anda nanti:' : 'Example database endpoint:'}
              </div>
              <div className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                https://prod-kedaikopi-
                <span className="text-[#2563EB] dark:text-[#60A5FA]">{account?.nurdbUuid}</span>
                .nurdb.tech
              </div>
            </div>

            <button
              type="button"
              disabled={isSuspended}
              onClick={() => {
                setCreateProjectError(null);
                setProjectModalOpen(true);
              }}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-lg bg-[#2563EB] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
            >
              <FolderKanban className="h-4 w-4" />
              <span>{lang === 'id' ? 'Buat Project Pertama' : 'Create First Project'}</span>
            </button>
          </div>
        </div>
      ) : (
        /* STATE D: Active Project Workspace with Apps Table */
        <>
          {/* Project Header Row */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                <FolderKanban className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                <span>project_id: {activeProject?.projectId}</span>
                <span>·</span>
                <span>nurdb_uuid: {activeProjectUuid}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-sans font-semibold text-slate-700 dark:text-slate-200">
                  <Shield className="h-3 w-3 text-[#2563EB] dark:text-[#60A5FA]" />
                  {lang === 'id'
                    ? `Peran: ${ROLE_LABELS[activeRole].id}`
                    : `Role: ${ROLE_LABELS[activeRole].en}`}
                  {activeProject?.isShared
                    ? lang === 'id'
                      ? ' (Tim)'
                      : ' (Shared)'
                    : ''}
                </span>
              </div>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                {activeProject?.name || activeProjectId}
              </h1>
              <p className="mt-1 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                https://&lt;apps_id&gt;-{activeProject?.projectId}-{activeProjectUuid}.nurdb.tech
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {hasOwnService ? (
                <button
                  type="button"
                  disabled={isSuspended}
                  onClick={() => {
                    setCreateProjectError(null);
                    setProjectModalOpen(true);
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-100 dark:hover:bg-[#1F2430]"
                >
                  <FolderKanban className="h-3.5 w-3.5" />
                  <span>{lang === 'id' ? 'Project Baru' : 'New Project'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={activating}
                  onClick={() => void handleActivateService('activate')}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-100 dark:hover:bg-[#1F2430]"
                >
                  <Power className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />
                  <span>
                    {activating
                      ? lang === 'id'
                        ? 'Mengaktifkan...'
                        : 'Activating...'
                      : lang === 'id'
                      ? 'Aktifkan Ruang Pribadi'
                      : 'Activate Own Workspace'}
                  </span>
                </button>
              )}

              {projectTab === 'apps' && canCreateVault && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateAppError(null);
                    setAppModalOpen(true);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{lang === 'id' ? 'Buat Database (Apps)' : 'New Database (App)'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Project Workspace Sub-Navigation Tabs (Databases vs IAM & Team RBAC) */}
          <div
            role="tablist"
            aria-label={lang === 'id' ? 'Menu Ruang Kerja Project' : 'Project Workspace Tabs'}
            className="mt-5 flex items-center gap-6 border-b border-slate-200 dark:border-[#232732]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={projectTab === 'apps'}
              onClick={() => setProjectTab('apps')}
              className={`relative inline-flex items-center gap-2 pb-3 text-sm font-semibold transition-colors ${
                projectTab === 'apps'
                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
              }`}
            >
              <Database className="h-4 w-4" />
              <span>{lang === 'id' ? 'Database (Apps)' : 'Databases (Apps)'}</span>
              <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-[#6B7280]">
                {projectVaults.length}
              </span>
              {projectTab === 'apps' && (
                <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-[#2563EB] dark:bg-[#60A5FA]" />
              )}
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={projectTab === 'iam'}
              onClick={() => setProjectTab('iam')}
              className={`relative inline-flex items-center gap-2 pb-3 text-sm font-semibold transition-colors ${
                projectTab === 'iam'
                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
              }`}
            >
              <Users className="h-4 w-4" />
              <span>{lang === 'id' ? 'IAM & Akses Tim' : 'IAM & Team Access'}</span>
              <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-[#6B7280]">
                {teamPrincipalCount}
              </span>
              {projectTab === 'iam' && (
                <span className="absolute right-0 bottom-0 left-0 h-0.5 rounded-full bg-[#2563EB] dark:bg-[#60A5FA]" />
              )}
            </button>
          </div>

          {projectTab === 'iam' && activeProject ? (
            <div className="mt-6">
              <ProjectIamPanel
                project={activeProject}
                currentUserEmail={user.email}
                currentUserName={user.name}
                lang={lang}
                onMembersChanged={() => void loadWorkspace(activeProject.projectId)}
              />
            </div>
          ) : (
            <>
              {/* KPI Strip for Active Project */}
              <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              {
                label: lang === 'id' ? 'Database (Apps)' : 'Databases (Apps)',
                value: kpis.totalApps.toLocaleString('id-ID'),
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
                placeholder={
                  lang === 'id'
                    ? 'Cari apps_id, nama aplikasi, atau cabang...'
                    : 'Search apps_id, app label, or branch...'
                }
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

          {/* Apps List Table */}
          <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#13161C]">
            {filteredVaults.length === 0 ? (
              <div className="p-12 text-center">
                <Database className="mx-auto h-8 w-8 text-slate-400" />
                <h2 className="mt-3 font-display text-base font-bold text-slate-950 dark:text-white">
                  {projectVaults.length === 0
                    ? lang === 'id'
                      ? `Belum ada database di Project "${activeProject?.projectId}"`
                      : `No databases in Project "${activeProject?.projectId}" yet`
                    : lang === 'id'
                    ? 'Tidak ada database pada filter ini'
                    : 'No databases match this filter'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
                  {lang === 'id'
                    ? 'Buat database baru dengan memberi label apps_id untuk langsung mendapatkan endpoint <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech.'
                    : 'Create a database by choosing an apps_id label to receive an instant <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech endpoint.'}
                </p>
                {canCreateVault && (
                  <button
                    type="button"
                    onClick={() => {
                      setCreateAppError(null);
                      setAppModalOpen(true);
                    }}
                    className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{lang === 'id' ? 'Buat Database (Apps)' : 'Create Database (App)'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 dark:border-[#232732] dark:bg-[#101319] dark:text-[#9CA3AF]">
                    <tr>
                      <th className="px-4 py-3">{lang === 'id' ? 'Apps & Label' : 'App & ID'}</th>
                      <th className="px-4 py-3">
                        {lang === 'id' ? 'Endpoint Utama' : 'Primary Endpoint'}
                      </th>
                      <th className="px-4 py-3">{lang === 'id' ? 'Status / TTL' : 'Status / TTL'}</th>
                      <th className="px-4 py-3 text-right">
                        {lang === 'id' ? 'Tabel / Baris' : 'Tables / Rows'}
                      </th>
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
                            <Link href={`/console/${v.id}`} className="group block">
                              <div className="font-display font-semibold text-slate-950 group-hover:text-[#2563EB] dark:text-white dark:group-hover:text-[#60A5FA]">
                                {v.name}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  {v.appsId}
                                </span>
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
                              <span className="max-w-[270px] truncate" title={eps.tenantHost}>
                                {eps.tenantHost}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(v.id, eps.tenantHost)}
                                aria-label={`Salin endpoint ${v.appsId}`}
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
                          <td className="px-4 py-3.5 text-xs whitespace-nowrap">
                            {v.status === 'suspended' ? (
                              <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-600 dark:text-amber-400">
                                <PauseCircle className="h-3.5 w-3.5 shrink-0" />
                                <span>{lang === 'id' ? 'Ditahan (Hold)' : 'On Hold'}</span>
                              </span>
                            ) : v.mode === 'ephemeral' ? (
                              <span className="inline-flex items-center gap-1 font-mono text-amber-600 dark:text-amber-400">
                                <Clock className="h-3.5 w-3.5 shrink-0" />
                                <span>{lang === 'id' ? ttl.labelId : ttl.labelEn}</span>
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
                          <td className="px-4 py-3.5 text-right font-mono text-xs whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                            {v.tableCount}t · {v.rowCount}r
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono text-xs whitespace-nowrap tabular-nums text-slate-700 dark:text-slate-300">
                            {formatBytes(v.metrics.storageBytes)}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <Link
                              href={`/console/${v.id}`}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-100 dark:hover:border-[#3B82F6] dark:hover:text-[#60A5FA]"
                            >
                              <span>{lang === 'id' ? 'Buka Studio' : 'Open Studio'}</span>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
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
            </>
          )}
        </>
      )}

      {/* MODAL 1: Create Project (`project_id`) */}
      {projectModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Buat Project Baru' : 'Create New Project'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-[#232732]">
              <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {lang === 'id' ? 'Buat Project Baru' : 'Create New Project'}
              </h2>
              <button
                type="button"
                aria-label="Tutup modal project"
                onClick={() => setProjectModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:bg-[#1F2430]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="new-project-id"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Project ID (alphanumeric, tanpa tanda hubung)
                </label>
                <input
                  id="new-project-id"
                  type="text"
                  required
                  value={newProjectId}
                  onChange={(e) => setNewProjectId(e.target.value)}
                  placeholder="kedaikopi"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
                <div className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                  {projectIdValidation.valid ? (
                    <span className="text-[#2563EB] dark:text-[#60A5FA]">
                      https://&lt;apps_id&gt;-{projectIdValidation.normalized}-{account?.nurdbUuid || ''}
                      .nurdb.tech
                    </span>
                  ) : (
                    <span>
                      {lang === 'id'
                        ? '2–20 karakter huruf kecil & angka, diawali huruf (mis. kedaikopi, pos2026).'
                        : '2–20 lowercase letters & digits starting with a letter (e.g. kedaikopi).'}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="new-project-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {lang === 'id' ? 'Nama Project' : 'Project Name'}
                </label>
                <input
                  id="new-project-name"
                  type="text"
                  required
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  placeholder="Kedai Kopi Nusantara"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="new-project-desc"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {lang === 'id' ? 'Deskripsi Singkat (Opsional)' : 'Short Description (Optional)'}
                </label>
                <input
                  id="new-project-desc"
                  type="text"
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  placeholder={
                    lang === 'id'
                      ? 'Seluruh database kasir, stok, dan pratinjau...'
                      : 'All storefront, inventory, and preview databases...'
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
              </div>

              {createProjectError && (
                <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {createProjectError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProjectModalOpen(false)}
                  className="h-10 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2A303E] dark:text-slate-200 dark:hover:bg-[#1A1F2B]"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={creatingProject}
                  className="h-10 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {creatingProject
                    ? lang === 'id'
                      ? 'Menyimpan...'
                      : 'Creating...'
                    : lang === 'id'
                    ? 'Simpan Project'
                    : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Create Database / Apps (`apps_id`) */}
      {appModalOpen && activeProject && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Buat Database (Apps) Baru' : 'Create New Database (App)'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-[#232732]">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  {lang === 'id' ? 'Buat Database (Apps) Baru' : 'Create New Database (App)'}
                </h2>
                <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                  Project: {activeProject.projectId} · UUID: {activeProjectUuid}
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup modal database"
                onClick={() => setAppModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:bg-[#1F2430]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateApp} className="mt-4 space-y-4">
              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="new-apps-id"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    Apps ID (Label Subdomain Database)
                  </label>
                  {appCompositeValidation && appCompositeValidation.id.length > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        appCompositeValidation.id.length > MAX_COMPOSITE_VAULT_ID_LEN
                          ? 'font-bold text-red-600 dark:text-red-400'
                          : 'text-slate-500 dark:text-[#9CA3AF]'
                      }`}
                    >
                      {appCompositeValidation.id.length}/{MAX_COMPOSITE_VAULT_ID_LEN}
                    </span>
                  )}
                </div>
                <input
                  id="new-apps-id"
                  type="text"
                  required
                  value={newAppsId}
                  onChange={(e) => setNewAppsId(e.target.value)}
                  placeholder="prod"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
                {appEndpointPreview ? (
                  <div className="mt-1.5 font-mono text-[11px]">
                    <div className="truncate font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                      {appEndpointPreview.tenantHost}
                    </div>
                  </div>
                ) : (
                  <div className="mt-1.5 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    https://&lt;apps_id&gt;-{activeProject.projectId}-{activeProjectUuid}
                    .nurdb.tech
                  </div>
                )}
              </div>

              <div>
                <label
                  htmlFor="new-app-name"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {lang === 'id' ? 'Label / Nama Aplikasi' : 'Application Display Name'}
                </label>
                <input
                  id="new-app-name"
                  type="text"
                  required
                  value={newAppName}
                  onChange={(e) => setNewAppName(e.target.value)}
                  placeholder="Produksi Gerai Utama"
                  className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="new-app-desc"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  {lang === 'id' ? 'Deskripsi Singkat' : 'Short Description'}
                </label>
                <input
                  id="new-app-desc"
                  type="text"
                  value={newAppDesc}
                  onChange={(e) => setNewAppDesc(e.target.value)}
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
                  <label
                    htmlFor="new-app-template"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {lang === 'id' ? 'Template Skema Awal' : 'Starter Schema'}
                  </label>
                  <select
                    id="new-app-template"
                    value={newAppTemplate}
                    onChange={(e) =>
                      setNewAppTemplate(
                        e.target.value as
                          | 'blank'
                          | 'starter'
                          | 'ecommerce'
                          | 'game_leaderboard'
                          | 'crm_forms'
                      )
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                  >
                    <option value="blank">
                      {lang === 'id' ? 'Kosong / Clean (0 Tabel)' : 'Blank / Clean (0 Tables)'}
                    </option>
                    <option value="starter">
                      {lang === 'id' ? 'Starter (1 Tabel items)' : 'Starter (1 items Table)'}
                    </option>
                    <option value="ecommerce">E-Commerce (Products + Orders)</option>
                    <option value="game_leaderboard">Arcade Leaderboard (Players + Scores)</option>
                    <option value="crm_forms">CRM &amp; Contacts</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="new-app-mode"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {lang === 'id' ? 'Siklus Hidup Database' : 'Database Lifecycle'}
                  </label>
                  <select
                    id="new-app-mode"
                    value={newAppMode}
                    onChange={(e) => setNewAppMode(e.target.value as VaultMode)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                  >
                    <option value="permanent">{lang === 'id' ? 'Permanen' : 'Permanent'}</option>
                    <option value="ephemeral">
                      {lang === 'id' ? 'Auto-Expire TTL Sementara' : 'Ephemeral Auto-Expire TTL'}
                    </option>
                  </select>
                </div>
              </div>

              {newAppTemplate === 'blank' && (
                <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600 dark:border-[#232732] dark:bg-[#0E1117] dark:text-[#9CA3AF]">
                  {lang === 'id'
                    ? 'Database dibuat 100% bersih (0 tabel, 0 baris, tanpa data contoh). Anda bisa membuat tabel pertama kapan saja lewat tab Grids, SQL CREATE TABLE di Lenses, atau impor .nur.'
                    : 'Database starts 100% clean (0 tables, 0 rows, no sample records). Create your first table anytime from Grids, SQL CREATE TABLE in Lenses, or .nur import.'}
                </p>
              )}

              {newAppMode === 'ephemeral' && (
                <div>
                  <label
                    htmlFor="new-app-ttl"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                  >
                    {lang === 'id' ? 'Masa Aktif TTL (Jam)' : 'TTL Duration (Hours)'}
                  </label>
                  <input
                    id="new-app-ttl"
                    type="number"
                    min={1}
                    max={720}
                    value={newAppTtlHours}
                    onChange={(e) => setNewAppTtlHours(Number(e.target.value) || 6)}
                    className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                  />
                </div>
              )}

              {createAppError && (
                <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {createAppError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAppModalOpen(false)}
                  className="h-10 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2A303E] dark:text-slate-200 dark:hover:bg-[#1A1F2B]"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={creatingApp}
                  className="h-10 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  {creatingApp
                    ? lang === 'id'
                      ? 'Membuat Database...'
                      : 'Creating Database...'
                    : lang === 'id'
                    ? 'Buat Database'
                    : 'Create Database'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Kelola Layanan NurDB (Non-Destructive Hold/Resume + Delete NurDB Account with Tombstone) */}
      {serviceModalOpen && account?.nurdbUuid && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'id' ? 'Kelola Layanan NurDB' : 'Manage NurDB Service'}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#13161C]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-[#232732]">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                  {lang === 'id' ? 'Kelola Layanan NurDB' : 'Manage NurDB Service'}
                </h2>
                <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                  nurdb_uuid: <strong>{account.nurdbUuid}</strong>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup pengaturan layanan"
                onClick={() => setServiceModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#9CA3AF] dark:hover:bg-[#1F2430]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-5">
              {serviceError && (
                <div className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                  {serviceError}
                </div>
              )}

              {/* Option 1: Non-Destructive Hold / Resume */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                      {isSuspended
                        ? lang === 'id'
                          ? 'Aktifkan Kembali Layanan NurDB'
                          : 'Resume NurDB Service'
                        : lang === 'id'
                        ? 'Nonaktifkan Sementara (Hold)'
                        : 'Temporarily Pause (Hold)'}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                      {isSuspended
                        ? lang === 'id'
                          ? 'Mengaktifkan kembali layanan akan membuka kembali akses seluruh database dengan nurdb_uuid dan isi data yang persis sama.'
                          : 'Resuming restores full access to all databases with the exact same nurdb_uuid and stored data.'
                        : lang === 'id'
                        ? 'Menjeda seluruh akses database untuk sementara tanpa menghapus data apa pun. Isi data Anda tetap tersimpan aman dan nurdb_uuid tidak berubah saat diaktifkan kembali.'
                        : 'Pauses all database access without deleting any data. Everything stays safely stored and your nurdb_uuid remains unchanged when resumed.'}
                    </p>
                  </div>
                </div>
                <div className="mt-3">
                  {isSuspended ? (
                    <button
                      type="button"
                      disabled={activating}
                      onClick={() => void handleActivateService('reactivate')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      <span>
                        {lang === 'id' ? 'Aktifkan Kembali Sekarang' : 'Resume Service Now'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={serviceBusy}
                      onClick={() => void handleSuspendService()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-4 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-700 dark:bg-[#13161C] dark:text-amber-300 dark:hover:bg-amber-950/50"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>
                        {serviceBusy
                          ? lang === 'id'
                            ? 'Menonaktifkan...'
                            : 'Pausing...'
                          : lang === 'id'
                          ? 'Nonaktifkan Sementara (Hold)'
                          : 'Pause Service (Hold)'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Option 2: Delete NurDB Service Account ONLY (Permanent UUID Tombstone) */}
              <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 dark:border-red-900/60 dark:bg-red-950/20">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <div>
                    <h3 className="font-display text-sm font-bold text-red-800 dark:text-red-300">
                      {lang === 'id'
                        ? 'Hapus Akun Layanan NurDB'
                        : 'Delete NurDB Service Account'}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                      {lang === 'id'
                        ? `Tindakan ini hanya menghapus seluruh Project dan Database NurDB Anda — akun utama VZ Anda (accounts.vz.gay) TIDAK dihapus. Identitas ${account.nurdbUuid} akan dipensiunkan secara permanen (tidak pernah dilepas atau dipakai ulang). Jika Anda mengaktifkan NurDB lagi di masa mendatang, nurdb_uuid baru akan diterbitkan.`
                        : `This deletes ONLY your NurDB Projects and Databases — your main VZ Account (accounts.vz.gay) is NOT deleted. Identity ${account.nurdbUuid} will be permanently retired (never reclaimed). Re-activating later will issue a new nurdb_uuid.`}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label htmlFor="confirm-delete-uuid" className="sr-only">
                    Konfirmasi nurdb_uuid
                  </label>
                  <input
                    id="confirm-delete-uuid"
                    type="text"
                    value={deleteConfirmUuid}
                    onChange={(e) => setDeleteConfirmUuid(e.target.value)}
                    placeholder={
                      lang === 'id'
                        ? `Ketik ${account.nurdbUuid} untuk konfirmasi`
                        : `Type ${account.nurdbUuid} to confirm`
                    }
                    className="h-9 flex-1 rounded-lg border border-red-300 bg-white px-3 font-mono text-xs text-slate-900 outline-none focus:border-red-600 dark:border-red-900/70 dark:bg-[#0E1117] dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={serviceBusy}
                    onClick={() => void handleDeleteNurAccount()}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>
                      {lang === 'id' ? 'Hapus Layanan NurDB' : 'Delete NurDB Account'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </ConsoleShell>
  );
}
