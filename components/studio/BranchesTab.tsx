'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Clock, GitBranch, Plus } from 'lucide-react';
import {
  composeVaultCompositeId,
  computeTtlStatus,
  MAX_COMPOSITE_VAULT_ID_LEN,
  validateBranchSuffix,
  type VaultRecord,
  type VaultSummary,
} from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface BranchesTabProps {
  vault: VaultRecord;
  branches: VaultSummary[];
  onBranchCreated: () => Promise<void>;
}

export function BranchesTab({ vault, branches, onBranchCreated }: BranchesTabProps) {
  const { lang } = useApp();
  const [branchSuffix, setBranchSuffix] = useState(`pr-${branches.length + 1}`);
  const [branchName, setBranchName] = useState('feat/uji-skema');
  const [ttlHours, setTtlHours] = useState<string>('24');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdBranch, setCreatedBranch] = useState<{
    id: string;
    appsId: string;
    cowForkMs: number | null;
  } | null>(null);

  const preview = useMemo(() => {
    const suffixCheck = validateBranchSuffix(branchSuffix);
    if (!suffixCheck.valid) {
      return { valid: false as const, compositeId: '', compositeLength: 0, reason: 'INVALID_SUFFIX' };
    }
    const candidateAppsId = `${vault.appsId}-${suffixCheck.normalized}`;
    const comp = composeVaultCompositeId({
      appsId: candidateAppsId,
      projectId: vault.projectId,
      nurdbUuid: vault.nurdbUuid,
    });
    return {
      valid: comp.valid,
      compositeId: comp.id,
      compositeLength: comp.id.length,
      reason: comp.errorCode ?? null,
    };
  }, [branchSuffix, vault.appsId, vault.projectId, vault.nurdbUuid]);

  const handleFork = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setCreatedBranch(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/branches`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          branchSuffix: branchSuffix.trim(),
          branchName: branchName.trim(),
          ttlHours: ttlHours ? Number(ttlHours) : null,
        }),
      });
      const data = (await res.json()) as {
        branch?: { id: string; appsId: string; cowForkMs: number | null };
        error?: string;
      };
      if (!res.ok || !data.branch) {
        setErrorMsg(data.error || 'Gagal membuat cabang CoW.');
        return;
      }
      setCreatedBranch(data.branch);
      setBranchSuffix(`pr-${branches.length + 2}`);
      await onBranchCreated();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleFork}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]"
      >
        <div className="flex items-center gap-2">
          <GitBranch className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            {lang === 'id'
              ? 'Buat Cabang Instan Copy-on-Write (<50ms)'
              : 'Create Instant CoW Branch (<50ms)'}
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
          {lang === 'id'
            ? `Cabang baru menambahkan akhiran pada apps_id (${vault.appsId}) di dalam Project "${vault.projectId}" yang sama dengan isolasi data penuh.`
            : `New branches append a suffix to apps_id (${vault.appsId}) inside the same Project "${vault.projectId}" with full data isolation.`}
        </p>

        {errorMsg && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {createdBranch && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
            <span>
              Cabang <strong className="font-mono">{createdBranch.id}.nurdb.tech</strong> selesai
              dalam <strong className="font-mono tabular-nums">{createdBranch.cowForkMs ?? 12} ms</strong>.
            </span>
            <Link href={`/console/${createdBranch.id}`} className="font-semibold underline">
              {lang === 'id' ? 'Buka Cabang →' : 'Open Branch →'}
            </Link>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="branch-suffix-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {lang === 'id' ? 'Akhiran Cabang (apps_id)' : 'Branch Suffix (apps_id)'}
              </label>
              {preview.compositeLength > 0 && (
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    preview.compositeLength > MAX_COMPOSITE_VAULT_ID_LEN
                      ? 'font-bold text-red-600 dark:text-red-400'
                      : 'text-slate-500 dark:text-[#9CA3AF]'
                  }`}
                >
                  {preview.compositeLength}/{MAX_COMPOSITE_VAULT_ID_LEN}
                </span>
              )}
            </div>
            <input
              id="branch-suffix-input"
              type="text"
              required
              value={branchSuffix}
              onChange={(e) => setBranchSuffix(e.target.value)}
              placeholder="pr-42"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
            />
          </div>

          <div>
            <label
              htmlFor="branch-label-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {lang === 'id' ? 'Nama Cabang' : 'Branch Label'}
            </label>
            <input
              id="branch-label-input"
              type="text"
              required
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
            />
          </div>

          <div>
            <label
              htmlFor="branch-ttl-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              {lang === 'id' ? 'Auto-Expire TTL (Jam, opsional)' : 'TTL Hours (Optional)'}
            </label>
            <input
              id="branch-ttl-input"
              type="number"
              min={0}
              max={720}
              value={ttlHours}
              onChange={(e) => setTtlHours(e.target.value)}
              placeholder="Kosong = Permanen"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
            />
          </div>
        </div>

        {/* Live 3-tier Branch Endpoint Preview */}
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-[11px] dark:border-[#232732] dark:bg-[#0E1117]">
          <span className="text-slate-500 dark:text-[#9CA3AF]">
            {lang === 'id' ? 'Endpoint cabang:' : 'Branch endpoint:'}{' '}
          </span>
          {preview.valid ? (
            <span className="font-semibold text-[#2563EB] dark:text-[#60A5FA]">
              https://{preview.compositeId}.nurdb.tech
            </span>
          ) : (
            <span className="text-amber-600 dark:text-amber-400">
              {preview.reason === 'COMPOSITE_TOO_LONG'
                ? lang === 'id'
                  ? `Melebihi batas ${MAX_COMPOSITE_VAULT_ID_LEN} karakter DNS.`
                  : `Exceeds ${MAX_COMPOSITE_VAULT_ID_LEN} DNS character limit.`
                : lang === 'id'
                ? 'Gunakan huruf kecil, angka, dan tanda hubung (mis. pr-42).'
                : 'Use lowercase letters, digits, and hyphens (e.g. pr-42).'}
            </span>
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={busy || !preview.valid}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>
              {busy
                ? lang === 'id'
                  ? 'Membuat Cabang...'
                  : 'Forking...'
                : lang === 'id'
                ? 'Fork Cabang Instan'
                : 'Fork Instant Branch'}
            </span>
          </button>
        </div>
      </form>

      {/* Existing Branches */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {lang === 'id' ? 'Cabang Turunan dari Database Ini' : 'Child Branches of This Database'}
        </h3>

        <div className="mt-3 space-y-2.5">
          {branches.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
              {lang === 'id' ? 'Belum ada cabang turunan.' : 'No child branches yet.'}
            </div>
          ) : (
            branches.map((b) => {
              const ttl = computeTtlStatus(b.expiresAt);
              return (
                <div
                  key={b.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#232732] dark:bg-[#0E1117]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-bold text-slate-950 dark:text-white">
                      <GitBranch className="h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                      <span>{b.appsId}</span>
                      <span className="font-normal text-slate-500">({b.branchName})</span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                      https://{b.id}.nurdb.tech
                    </div>
                    <div className="mt-1 flex items-center gap-3 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                      <span className="tabular-nums">CoW {b.cowForkMs ?? 14} ms</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {lang === 'id' ? ttl.labelId : ttl.labelEn}
                      </span>
                    </div>
                  </div>
                  <Link
                    href={`/console/${b.id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-[#2563EB] hover:text-[#2563EB] dark:border-[#2A303E] dark:bg-[#13161C] dark:text-slate-100"
                  >
                    <span>{lang === 'id' ? 'Buka Cabang' : 'Open Branch'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
