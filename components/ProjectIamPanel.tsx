'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_PROJECT_PERMISSIONS,
  canManageTargetRole,
  getDefaultPermissionsForRole,
  PROJECT_PERMISSION_CATALOG,
  type AssignableProjectRole,
  type NurProjectSummary,
  type PermissionDefinition,
  type ProjectMemberRecord,
  type ProjectPermission,
  type ProjectRole,
} from '@/shared/nurdb-core';

interface ProjectIamPanelProps {
  project: NurProjectSummary;
  currentUserEmail: string;
  currentUserName: string;
  lang: 'id' | 'en';
  onMembersChanged?: () => void;
}

type RoleFilter = 'all' | AssignableProjectRole;

const ROLE_META: Record<
  ProjectRole,
  {
    labelId: string;
    labelEn: string;
    summaryId: string;
    summaryEn: string;
    toneClass: string;
  }
> = {
  owner: {
    labelId: 'Pemilik Project',
    labelEn: 'Project Owner',
    summaryId: 'Akses penuh permanen atas seluruh resource, tim, dan siklus hidup project.',
    summaryEn: 'Permanent full control over all project resources, team IAM, and lifecycle.',
    toneClass: 'text-[#2563EB] dark:text-[#60A5FA]',
  },
  superadmin: {
    labelId: 'Superadmin',
    labelEn: 'Superadmin',
    summaryId: 'Kontrol penuh project, manajemen IAM & peran lain, database, token, dan hapus project.',
    summaryEn: 'Full project control including IAM management, databases, keys, and project deletion.',
    toneClass: 'text-amber-600 dark:text-amber-400',
  },
  admin: {
    labelId: 'Admin',
    labelEn: 'Admin',
    summaryId: 'Kelola database, skema tabel, kueri SQL, cabang, kunci API, dan undang anggota.',
    summaryEn: 'Manage databases, schemas, SQL queries, branches, API keys, and team members.',
    toneClass: 'text-emerald-600 dark:text-emerald-400',
  },
  users: {
    labelId: 'Users',
    labelEn: 'Users',
    summaryId: 'Akses kolaborator terbatas (default baca data & kueri SELECT, bisa dikustomisasi).',
    summaryEn: 'Scoped collaborator access (read & SELECT by default, fully customizable).',
    toneClass: 'text-slate-600 dark:text-slate-300',
  },
};

const GROUP_ORDER: ReadonlyArray<PermissionDefinition['group']> = [
  'project',
  'vault',
  'data',
  'security',
];

export function ProjectIamPanel({
  project,
  currentUserEmail,
  currentUserName,
  lang,
  onMembersChanged,
}: ProjectIamPanelProps) {
  const [members, setMembers] = useState<ProjectMemberRecord[]>([]);
  const [myRole, setMyRole] = useState<ProjectRole>(project.accessRole || 'owner');
  const [myPermissions, setMyPermissions] = useState<ProjectPermission[]>(
    project.permissions || [...ALL_PROJECT_PERMISSIONS]
  );
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');

  // Grant / Edit Access Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<ProjectMemberRecord | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<AssignableProjectRole>('users');
  const [selectedPermissions, setSelectedPermissions] = useState<ProjectPermission[]>(
    getDefaultPermissionsForRole('users')
  );
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const canManageIam = myRole === 'owner' || myPermissions.includes('iam.manage');

  const fetchMembers = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({ ownerSub: project.ownerSub }).toString();
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.projectId)}/members?${qs}`,
        { credentials: 'same-origin', cache: 'no-store' }
      );
      const data = (await res.json()) as {
        members?: ProjectMemberRecord[];
        myRole?: ProjectRole;
        myPermissions?: ProjectPermission[];
        error?: string;
      };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal memuat daftar anggota IAM.');
        return;
      }
      setMembers(data.members || []);
      if (data.myRole) setMyRole(data.myRole);
      if (data.myPermissions) setMyPermissions(data.myPermissions);
    } catch {
      setErrorMsg('Koneksi ke layanan IAM terganggu.');
    } finally {
      setLoading(false);
    }
  }, [project.ownerSub, project.projectId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const qs = new URLSearchParams({ ownerSub: project.ownerSub }).toString();
        const res = await fetch(
          `/api/projects/${encodeURIComponent(project.projectId)}/members?${qs}`,
          { credentials: 'same-origin', cache: 'no-store' }
        );
        if (cancelled) return;
        const data = (await res.json()) as {
          members?: ProjectMemberRecord[];
          myRole?: ProjectRole;
          myPermissions?: ProjectPermission[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setErrorMsg(data.error || 'Gagal memuat daftar anggota IAM.');
          return;
        }
        setMembers(data.members || []);
        if (data.myRole) setMyRole(data.myRole);
        if (data.myPermissions) setMyPermissions(data.myPermissions);
      } catch {
        if (!cancelled) setErrorMsg('Koneksi ke layanan IAM terganggu.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [project.ownerSub, project.projectId]);

  const permissionGroups = useMemo(() => {
    return GROUP_ORDER.map((group) => {
      const items = PROJECT_PERMISSION_CATALOG.filter((p) => p.group === group);
      return {
        group,
        label: lang === 'id' ? items[0]?.groupLabelId : items[0]?.groupLabelEn,
        items,
      };
    });
  }, [lang]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!q) return true;
      return (
        m.memberEmail.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        m.role.toLowerCase().includes(q)
      );
    });
  }, [members, search, roleFilter]);

  const openGrantModal = () => {
    setEditingMember(null);
    setEmailInput('');
    setDisplayNameInput('');
    setRoleInput('users');
    setSelectedPermissions(getDefaultPermissionsForRole('users'));
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (member: ProjectMemberRecord) => {
    setEditingMember(member);
    setEmailInput(member.memberEmail);
    setDisplayNameInput(member.displayName);
    setRoleInput(member.role);
    setSelectedPermissions([...member.permissions]);
    setModalError(null);
    setModalOpen(true);
  };

  const handleSelectRolePreset = (nextRole: AssignableProjectRole) => {
    setRoleInput(nextRole);
    setSelectedPermissions(getDefaultPermissionsForRole(nextRole));
  };

  const togglePermission = (permId: ProjectPermission) => {
    if (permId === 'project.read') return;
    if (permId === 'project.delete' && roleInput !== 'superadmin') return;
    setSelectedPermissions((prev) =>
      prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
    );
  };

  const toggleGroupPermissions = (items: PermissionDefinition[]) => {
    const toggleable = items
      .map((i) => i.id)
      .filter((id) => id !== 'project.read' && (id !== 'project.delete' || roleInput === 'superadmin'));
    if (toggleable.length === 0) return;
    const allChecked = toggleable.every((id) => selectedPermissions.includes(id));
    setSelectedPermissions((prev) => {
      if (allChecked) {
        return prev.filter((id) => !toggleable.includes(id));
      }
      const next = new Set(prev);
      for (const id of toggleable) next.add(id);
      return Array.from(next);
    });
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!editingMember && !emailInput.trim()) {
      setModalError(
        lang === 'id' ? 'Alamat email anggota wajib diisi.' : 'Member email address is required.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = `/api/projects/${encodeURIComponent(project.projectId)}/members`;
      const res = await fetch(endpoint, {
        method: editingMember ? 'PATCH' : 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify(
          editingMember
            ? {
                memberId: editingMember.id,
                displayName: displayNameInput.trim(),
                role: roleInput,
                permissions: selectedPermissions,
                projectOwnerSub: project.ownerSub,
              }
            : {
                email: emailInput.trim().toLowerCase(),
                displayName: displayNameInput.trim(),
                role: roleInput,
                permissions: selectedPermissions,
                projectOwnerSub: project.ownerSub,
              }
        ),
      });
      const data = (await res.json()) as { member?: ProjectMemberRecord; error?: string };
      if (!res.ok) {
        setModalError(data.error || 'Gagal menyimpan hak akses anggota.');
        return;
      }

      setModalOpen(false);
      setNoticeMsg(
        editingMember
          ? lang === 'id'
            ? `Hak akses ${data.member?.memberEmail} diperbarui (${ROLE_META[roleInput].labelId} · ${data.member?.permissions.length} izin).`
            : `Updated access for ${data.member?.memberEmail} (${ROLE_META[roleInput].labelEn} · ${data.member?.permissions.length} permissions).`
          : lang === 'id'
          ? `Akses diberikan ke ${data.member?.memberEmail} sebagai ${ROLE_META[roleInput].labelId}.`
          : `Granted ${ROLE_META[roleInput].labelEn} access to ${data.member?.memberEmail}.`
      );
      await fetchMembers();
      onMembersChanged?.();
    } catch {
      setModalError('Gagal menghubungi server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveMember = async (member: ProjectMemberRecord) => {
    setRemovingId(member.id);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams({
        memberId: member.id,
        ownerSub: project.ownerSub,
      }).toString();
      const res = await fetch(
        `/api/projects/${encodeURIComponent(project.projectId)}/members?${qs}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { 'x-requested-with': 'nurdb-console' },
        }
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal mencabut akses anggota.');
        return;
      }
      setNoticeMsg(
        lang === 'id'
          ? `Akses ${member.memberEmail} pada Project "${project.projectId}" telah dicabut.`
          : `Revoked ${member.memberEmail}'s access to Project "${project.projectId}".`
      );
      await fetchMembers();
      onMembersChanged?.();
    } catch {
      setErrorMsg('Gagal menghubungi server.');
    } finally {
      setRemovingId(null);
    }
  };

  const roleCounts = useMemo(() => {
    return {
      all: members.length,
      superadmin: members.filter((m) => m.role === 'superadmin').length,
      admin: members.filter((m) => m.role === 'admin').length,
      users: members.filter((m) => m.role === 'users').length,
    };
  }, [members]);

  return (
    <section aria-label={lang === 'id' ? 'IAM dan Akses Tim Project' : 'Project IAM and Team Access'}>
      {/* Summary Header Strip */}
      <div className="mt-6 flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center dark:border-[#232732] dark:bg-[#13161C]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-[#9CA3AF]">
            <Shield className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>
              {lang === 'id' ? 'IAM & Kontrol Akses Project' : 'Project IAM & Access Control'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {1 + members.length} {lang === 'id' ? 'principal aktif' : 'active principals'}
            </span>
          </div>
          <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-slate-950 dark:text-white">
            {lang === 'id'
              ? `Kolaborasi & Peran Tim — ${project.name}`
              : `Team Roles & Permissions — ${project.name}`}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Tetapkan peran Superadmin, Admin, atau Users beserta izin granular per anggota. Anggota yang diundang langsung melihat Project ini setelah masuk dengan Akun VZ.'
              : 'Assign Superadmin, Admin, or Users roles with granular permission overrides. Invited principals automatically see this project when signing in with their VZ Account.'}
          </p>
        </div>

        {canManageIam && (
          <button
            type="button"
            onClick={openGrantModal}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-4 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <UserPlus className="h-4 w-4" />
            <span>{lang === 'id' ? 'Tambah Anggota' : 'Grant Access'}</span>
          </button>
        )}
      </div>

      {/* Feedback messages */}
      {noticeMsg && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
          <span>{noticeMsg}</span>
          <button
            type="button"
            aria-label={lang === 'id' ? 'Tutup notifikasi IAM' : 'Dismiss IAM notice'}
            onClick={() => setNoticeMsg(null)}
            className="rounded p-1 hover:bg-blue-100 dark:hover:bg-blue-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 rounded-lg border border-red-300 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* Search & Role Filter Toolbar */}
      <div className="mt-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={lang === 'id' ? 'Cari principal berdasarkan email atau nama' : 'Search principals'}
            placeholder={
              lang === 'id'
                ? 'Saring berdasarkan email, nama, atau peran...'
                : 'Filter by email, name, or role...'
            }
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#232732] dark:bg-[#13161C] dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-[#232732] dark:bg-[#13161C]">
          {(
            [
              { id: 'all', label: lang === 'id' ? `Semua (${roleCounts.all})` : `All (${roleCounts.all})` },
              { id: 'superadmin', label: `Superadmin (${roleCounts.superadmin})` },
              { id: 'admin', label: `Admin (${roleCounts.admin})` },
              { id: 'users', label: `Users (${roleCounts.users})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap tabular-nums transition-colors ${
                roleFilter === tab.id
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* IAM Principals Table */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#13161C]">
        {loading ? (
          <div className="p-10 text-center text-xs text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Memuat daftar principal dan hak akses...' : 'Loading IAM principals...'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 dark:border-[#232732] dark:bg-[#101319] dark:text-[#9CA3AF]">
                <tr>
                  <th className="px-4 py-3">{lang === 'id' ? 'Principal (Email)' : 'Principal'}</th>
                  <th className="px-4 py-3">{lang === 'id' ? 'Peran (Role)' : 'Role'}</th>
                  <th className="px-4 py-3">
                    {lang === 'id' ? 'Izin Aktif (Permissions)' : 'Active Permissions'}
                  </th>
                  <th className="px-4 py-3 text-right">{lang === 'id' ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-[#1E222D]">
                {/* Immutable Project Owner Row */}
                <tr className="bg-slate-50/40 dark:bg-[#101319]/40">
                  <td className="px-4 py-3.5">
                    <div className="font-display font-semibold text-slate-950 dark:text-white">
                      {!project.isShared
                        ? currentUserName || 'Pemilik Project'
                        : lang === 'id'
                        ? 'Pemilik Asli Project'
                        : 'Original Project Owner'}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                      {!project.isShared ? currentUserEmail : `nurdb_uuid: ${project.nurdbUuid}`}
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`font-display text-xs font-semibold ${ROLE_META.owner.toneClass}`}>
                      {lang === 'id' ? ROLE_META.owner.labelId : ROLE_META.owner.labelEn}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-[#9CA3AF]">
                    <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                      {ALL_PROJECT_PERMISSIONS.length}/{ALL_PROJECT_PERMISSIONS.length}
                    </span>{' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span>
                      {lang === 'id'
                        ? 'Seluruh izin project, database, data, & IAM'
                        : 'Full project, database, data, & IAM control'}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-right text-xs text-slate-400 dark:text-[#6B7280]">
                    <span className="inline-flex items-center gap-1">
                      <Lock className="h-3.5 w-3.5" />
                      <span>{lang === 'id' ? 'Permanen' : 'Immutable'}</span>
                    </span>
                  </td>
                </tr>

                {/* Invited Team Members */}
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-10 text-center text-xs text-slate-500 dark:text-[#9CA3AF]"
                    >
                      <Users className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                      <p className="font-medium text-slate-700 dark:text-slate-300">
                        {members.length === 0
                          ? lang === 'id'
                            ? 'Belum ada anggota kolaborator di Project ini.'
                            : 'No collaborators have been added to this project yet.'
                          : lang === 'id'
                          ? 'Tidak ada anggota yang cocok dengan filter pencarian.'
                          : 'No principals match the current filter.'}
                      </p>
                      {members.length === 0 && canManageIam && (
                        <button
                          type="button"
                          onClick={openGrantModal}
                          className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>
                            {lang === 'id' ? 'Undang Anggota Pertama' : 'Add First Principal'}
                          </span>
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => {
                    const meta = ROLE_META[m.role];
                    const canEditThis = canManageIam && canManageTargetRole(myRole, m.role);
                    const permPreview = m.permissions
                      .slice(0, 3)
                      .map((pid) => {
                        const def = PROJECT_PERMISSION_CATALOG.find((d) => d.id === pid);
                        return def ? (lang === 'id' ? def.labelId : def.labelEn) : pid;
                      })
                      .join(' · ');
                    const remaining = Math.max(0, m.permissions.length - 3);

                    return (
                      <tr
                        key={m.id}
                        className="transition-colors hover:bg-slate-50 dark:hover:bg-[#171B24]"
                      >
                        <td className="px-4 py-3.5">
                          <div className="font-display font-semibold text-slate-950 dark:text-white">
                            {m.displayName || m.memberEmail.split('@')[0]}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                            <span>{m.memberEmail}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {m.memberSub
                                ? lang === 'id'
                                  ? 'Terhubung'
                                  : 'Linked'
                                : lang === 'id'
                                ? 'Menunggu masuk'
                                : 'Pending sign-in'}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`font-display text-xs font-semibold ${meta.toneClass}`}>
                            {lang === 'id' ? meta.labelId : meta.labelEn}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-[#9CA3AF]">
                          <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-white">
                            {m.permissions.length}/{ALL_PROJECT_PERMISSIONS.length}
                          </span>{' '}
                          <span aria-hidden="true">·</span> <span>{permPreview}</span>
                          {remaining > 0 && (
                            <span className="text-slate-400 dark:text-[#6B7280]">
                              {' '}
                              +{remaining} {lang === 'id' ? 'lainnya' : 'more'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {canEditThis ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(m)}
                                aria-label={`Ubah akses ${m.memberEmail}`}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-200 dark:hover:border-[#3B82F6] dark:hover:text-[#60A5FA]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                <span>{lang === 'id' ? 'Ubah Izin' : 'Edit'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={removingId === m.id}
                                onClick={() => void handleRemoveMember(m)}
                                aria-label={`Hapus akses ${m.memberEmail}`}
                                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-semibold text-red-600 transition-colors hover:border-red-300 hover:bg-red-50 disabled:opacity-50 dark:border-[#2A303E] dark:bg-[#171B24] dark:text-red-400 dark:hover:bg-red-950/30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>{lang === 'id' ? 'Cabut' : 'Revoke'}</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-[#6B7280]">
                              {lang === 'id' ? 'Hanya lihat' : 'Read only'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Grant / Edit Access Modal with Role Preset + Granular Permission Selector */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="iam-modal-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#232732] dark:bg-[#13161C]">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-[#232732]">
              <div>
                <h3
                  id="iam-modal-title"
                  className="font-display text-lg font-bold text-slate-950 dark:text-white"
                >
                  {editingMember
                    ? lang === 'id'
                      ? 'Ubah Peran & Izin Anggota'
                      : 'Edit Principal Role & Permissions'
                    : lang === 'id'
                    ? 'Tambah Anggota Tim (Grant Access)'
                    : 'Grant Project Access'}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                  Project: {project.projectId} · {selectedPermissions.length}/
                  {ALL_PROJECT_PERMISSIONS.length} {lang === 'id' ? 'izin aktif' : 'permissions'}
                </p>
              </div>
              <button
                type="button"
                aria-label={lang === 'id' ? 'Tutup modal IAM' : 'Close IAM modal'}
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-[#1F2430] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <form onSubmit={handleSaveMember} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
                {/* 1. Principal Details */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="iam-email-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {lang === 'id' ? 'Email Akun VZ Anggota' : 'Member VZ Account Email'}
                    </label>
                    <input
                      id="iam-email-input"
                      type="email"
                      required
                      disabled={Boolean(editingMember)}
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="rekan@domain.com"
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] disabled:opacity-60 dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="iam-name-input"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {lang === 'id' ? 'Nama Tampilan (Opsional)' : 'Display Name (Optional)'}
                    </label>
                    <input
                      id="iam-name-input"
                      type="text"
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      placeholder={lang === 'id' ? 'Contoh: Tim Backend' : 'e.g. Backend Team'}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117] dark:text-white"
                    />
                  </div>
                </div>

                {/* 2. Role Preset Selector */}
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {lang === 'id' ? 'Pilih Peran Dasar (Role)' : 'Select Base Role'}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                      {lang === 'id'
                        ? 'Memilih peran otomatis mengisi izin bawaan'
                        : 'Selecting a role applies default permissions'}
                    </span>
                  </div>
                  <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                    {(['superadmin', 'admin', 'users'] as const).map((r) => {
                      const allowed = canManageTargetRole(myRole, r);
                      const active = roleInput === r;
                      const meta = ROLE_META[r];
                      const Icon =
                        r === 'superadmin' ? ShieldAlert : r === 'admin' ? ShieldCheck : KeyRound;
                      return (
                        <button
                          key={r}
                          type="button"
                          disabled={!allowed}
                          onClick={() => handleSelectRolePreset(r)}
                          className={`flex flex-col rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                            active
                              ? 'border-[#2563EB] bg-[#2563EB]/5 dark:border-[#3B82F6] dark:bg-[#2563EB]/10'
                              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-[#232732] dark:bg-[#0E1117] dark:hover:border-[#343B4D]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${meta.toneClass}`}>
                              <Icon className="h-3.5 w-3.5" />
                              <span>{lang === 'id' ? meta.labelId : meta.labelEn}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5 text-[#2563EB] dark:text-[#60A5FA]" />}
                          </div>
                          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-[#9CA3AF]">
                            {lang === 'id' ? meta.summaryId : meta.summaryEn}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Granular Permission Selector */}
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      {lang === 'id' ? 'Permission Selector (Izin Granular)' : 'Granular Permission Selector'}
                    </span>
                    <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#9CA3AF]">
                      {selectedPermissions.length} / {ALL_PROJECT_PERMISSIONS.length}
                    </span>
                  </div>

                  <div className="mt-2.5 space-y-4">
                    {permissionGroups.map((grp) => {
                      const toggleable = grp.items
                        .map((i) => i.id)
                        .filter(
                          (id) =>
                            id !== 'project.read' &&
                            (id !== 'project.delete' || roleInput === 'superadmin')
                        );
                      const allChecked =
                        toggleable.length > 0 &&
                        toggleable.every((id) => selectedPermissions.includes(id));

                      return (
                        <div
                          key={grp.group}
                          className="rounded-xl border border-slate-200 p-3.5 dark:border-[#232732]"
                        >
                          <div className="flex items-center justify-between border-b border-slate-200/80 pb-2 dark:border-[#1E222D]">
                            <span className="text-xs font-bold text-slate-900 dark:text-white">
                              {grp.label}
                            </span>
                            {toggleable.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleGroupPermissions(grp.items)}
                                className="text-[11px] font-semibold text-[#2563EB] hover:underline dark:text-[#60A5FA]"
                              >
                                {allChecked
                                  ? lang === 'id'
                                    ? 'Kosongkan grup'
                                    : 'Clear group'
                                  : lang === 'id'
                                  ? 'Pilih semua grup'
                                  : 'Select all'}
                              </button>
                            )}
                          </div>
                          <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                            {grp.items.map((perm) => {
                              const checked = selectedPermissions.includes(perm.id);
                              const lockedRead = perm.id === 'project.read';
                              const lockedDelete =
                                perm.id === 'project.delete' && roleInput !== 'superadmin';
                              const disabled = lockedRead || lockedDelete;

                              return (
                                <label
                                  key={perm.id}
                                  className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                                    checked
                                      ? 'border-[#2563EB]/40 bg-[#2563EB]/5 dark:border-[#3B82F6]/40 dark:bg-[#2563EB]/10'
                                      : 'border-slate-200/80 bg-slate-50/50 dark:border-[#232732] dark:bg-[#0E1117]'
                                  } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={disabled}
                                    onChange={() => togglePermission(perm.id)}
                                    className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 accent-[#2563EB]"
                                  />
                                  <span className="min-w-0">
                                    <span className="block font-semibold text-slate-900 dark:text-white">
                                      {lang === 'id' ? perm.labelId : perm.labelEn}
                                    </span>
                                    <span className="mt-0.5 block font-mono text-[10px] text-slate-500 dark:text-[#9CA3AF]">
                                      {perm.id}
                                    </span>
                                    <span className="mt-0.5 block text-[11px] leading-snug text-slate-500 dark:text-[#9CA3AF]">
                                      {lang === 'id' ? perm.descriptionId : perm.descriptionEn}
                                    </span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {modalError && (
                  <div className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                    {modalError}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 px-6 py-4 dark:border-[#232732]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#2A303E] dark:bg-[#171B24] dark:text-slate-200"
                >
                  {lang === 'id' ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>
                    {submitting
                      ? lang === 'id'
                        ? 'Menyimpan...'
                        : 'Saving...'
                      : editingMember
                      ? lang === 'id'
                        ? 'Simpan Perubahan Izin'
                        : 'Save Permissions'
                      : lang === 'id'
                      ? 'Berikan Akses'
                      : 'Grant Access'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
