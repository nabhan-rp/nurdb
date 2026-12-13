'use client';

import React, { useState } from 'react';
import { Check, Copy, KeyRound, Play, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import type { TokenRole, VaultRecord } from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface TokensTabProps {
  vault: VaultRecord;
  onVaultUpdated: (vault: VaultRecord) => void;
}

export function TokensTab({ vault, onVaultUpdated }: TokensTabProps) {
  const { lang } = useApp();
  const [label, setLabel] = useState('');
  const [role, setRole] = useState<TokenRole>('publishable');
  const [expiresInDays, setExpiresInDays] = useState<string>('30');
  const [mintedToken, setMintedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testResponse, setTestResponse] = useState<string | null>(null);

  const handleMint = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setMintedToken(null);
    setTestResponse(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/tokens`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          label: label.trim(),
          role,
          expiresInDays: expiresInDays ? Number(expiresInDays) : null,
        }),
      });
      const data = (await res.json()) as {
        rawToken?: string;
        vault?: VaultRecord;
        error?: string;
      };
      if (!res.ok || !data.rawToken) {
        setErrorMsg(data.error || 'Gagal membuat kunci API.');
        return;
      }
      setMintedToken(data.rawToken);
      setLabel('');
      if (data.vault) onVaultUpdated(data.vault);
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (tokenId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/vaults/${encodeURIComponent(vault.id)}/tokens?tokenId=${encodeURIComponent(tokenId)}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { 'x-requested-with': 'nurdb-console' },
        }
      );
      const data = (await res.json()) as { vault?: VaultRecord };
      if (res.ok && data.vault) onVaultUpdated(data.vault);
    } finally {
      setBusy(false);
    }
  };

  const handleTestLiveToken = async () => {
    if (!mintedToken) return;
    const firstTable = vault.tables[0]?.name || 'items';
    setTestResponse('Menjalankan uji Bearer REST API...');
    try {
      const res = await fetch(`/api/v1/${encodeURIComponent(vault.id)}/query`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${mintedToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ sql: `SELECT * FROM ${firstTable} LIMIT 2;` }),
      });
      const data = await res.json();
      setTestResponse(`HTTP ${res.status}\n${JSON.stringify(data, null, 2)}`);
    } catch {
      setTestResponse('Gagal menghubungi endpoint REST v1.');
    }
  };

  const togglePolicy = async (
    tableName: string,
    field: 'publicRead' | 'publicWrite',
    current: { publicRead: boolean; publicWrite: boolean; maxRowsPerQuery: number }
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/tables`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          type: 'update_policy',
          tableName,
          publicRead: field === 'publicRead' ? !current.publicRead : current.publicRead,
          publicWrite: field === 'publicWrite' ? !current.publicWrite : current.publicWrite,
          maxRowsPerQuery: current.maxRowsPerQuery,
        }),
      });
      const data = (await res.json()) as { vault?: VaultRecord };
      if (res.ok && data.vault) onVaultUpdated(data.vault);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mint New Token */}
      <form
        onSubmit={handleMint}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            {lang === 'id' ? 'Terbitkan Kunci API Baru' : 'Mint New API Key'}
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
          {lang === 'id'
            ? 'Gunakan nur_sec_ untuk server backend (akses penuh) atau nur_pub_ untuk klien yang dibatasi kebijakan tabel.'
            : 'Issue nur_sec_ for full backend access or nur_pub_ for policy-restricted client access.'}
        </p>

        {errorMsg && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'id' ? 'Label Kunci' : 'Key Label'}
            </label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Frontend App"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'id' ? 'Peran Akses' : 'Access Role'}
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as TokenRole)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              <option value="publishable">Publishable (nur_pub_)</option>
              <option value="secret">Secret Full Access (nur_sec_)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'id' ? 'Masa Berlaku (Hari)' : 'Expiration (Days)'}
            </label>
            <input
              type="number"
              min={0}
              max={365}
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
              placeholder="Kosong = Tanpa batas"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Buat Kunci API' : 'Generate API Key'}</span>
          </button>
        </div>

        {mintedToken && (
          <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50/80 p-4 dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <ShieldAlert className="h-4 w-4" />
              <span>
                {lang === 'id'
                  ? 'Salin kunci ini sekarang — token mentah hanya ditampilkan satu kali.'
                  : 'Copy this key now — the raw token is only revealed once.'}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="flex-1 break-all rounded-lg border border-amber-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-amber-900/50 dark:bg-[#0B0D11] dark:text-slate-100">
                {mintedToken}
              </code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(mintedToken);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Disalin' : 'Salin'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleTestLiveToken()}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 dark:border-[#2A303E] dark:bg-[#13161C] dark:text-slate-100"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{lang === 'id' ? 'Uji REST v1' : 'Test REST v1'}</span>
              </button>
            </div>
            {testResponse && (
              <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                {testResponse}
              </pre>
            )}
          </div>
        )}
      </form>

      {/* Token List */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {lang === 'id' ? 'Daftar Kunci API Vault' : 'Vault API Keys'}
        </h3>
        <div className="mt-3 space-y-2">
          {vault.tokens.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
              {lang === 'id' ? 'Belum ada kunci API diterbitkan.' : 'No API keys issued yet.'}
            </div>
          ) : (
            vault.tokens.map((tok) => (
              <div
                key={tok.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 dark:border-[#232732] dark:bg-[#0E1117]"
              >
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-950 dark:text-white">
                    <span>{tok.label}</span>
                    <span className="font-mono text-[11px] text-[#2563EB] dark:text-[#60A5FA]">
                      {tok.role === 'secret' ? 'SECRET' : 'PUBLISHABLE'}
                    </span>
                    {tok.revokedAt && (
                      <span className="font-mono text-[11px] text-red-500">DICABUT</span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-[#9CA3AF]">
                    {tok.prefix} · ID: {tok.id}
                  </div>
                </div>
                {!tok.revokedAt && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevoke(tok.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{lang === 'id' ? 'Cabut' : 'Revoke'}</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Per-Table Public Policies */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {lang === 'id' ? 'Kebijakan Akses Token Publik (nur_pub_)' : 'Publishable Key Table Policies'}
        </h3>
        <div className="mt-3 divide-y divide-slate-200/80 dark:divide-[#1E222D]">
          {vault.tables.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Belum ada tabel. Buat tabel terlebih dahulu untuk mengatur kebijakan publicRead / publicWrite.'
                : 'No tables yet. Create a table first to configure publicRead / publicWrite policies.'}
            </div>
          ) : (
            vault.tables.map((t) => (
              <div key={t.name} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                  {t.name}
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={t.policy.publicRead}
                      onChange={() => void togglePolicy(t.name, 'publicRead', t.policy)}
                    />
                    <span>publicRead</span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={t.policy.publicWrite}
                      onChange={() => void togglePolicy(t.name, 'publicWrite', t.policy)}
                    />
                    <span>publicWrite</span>
                  </label>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
