'use client';

import React, { useState } from 'react';
import { Play, Plus, Power, Trash2, Webhook } from 'lucide-react';
import type { FlowEvent, VaultRecord } from '@/shared/nurdb-core';
import { useApp } from '../AppProviders';

interface FlowsTabProps {
  vault: VaultRecord;
  onVaultUpdated: (vault: VaultRecord) => void;
}

export function FlowsTab({ vault, onVaultUpdated }: FlowsTabProps) {
  const { lang } = useApp();
  const [name, setName] = useState('');
  const [tableName, setTableName] = useState(vault.tables[0]?.name || '');
  const [event, setEvent] = useState<FlowEvent>('ON_INSERT');
  const [actionType, setActionType] = useState<'webhook' | 'audit_log'>('webhook');
  const [webhookUrl, setWebhookUrl] = useState('https://hooks.example.com/nurdb-events');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const effectiveTableName = vault.tables.some((t) => t.name === tableName)
    ? tableName
    : vault.tables[0]?.name || '';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveTableName) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/flows`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({
          type: 'create',
          name,
          tableName: effectiveTableName,
          event,
          actionType,
          webhookUrl: actionType === 'webhook' ? webhookUrl : undefined,
        }),
      });
      const data = (await res.json()) as { vault?: VaultRecord; error?: string };
      if (!res.ok || !data.vault) {
        setErrorMsg(data.error || 'Gagal membuat pemicu.');
        return;
      }
      onVaultUpdated(data.vault);
      setName('');
    } finally {
      setBusy(false);
    }
  };

  const runFlowAction = async (type: 'toggle' | 'test', flowId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/vaults/${encodeURIComponent(vault.id)}/flows`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({ type, flowId }),
      });
      const data = (await res.json()) as { vault?: VaultRecord };
      if (res.ok && data.vault) onVaultUpdated(data.vault);
    } finally {
      setBusy(false);
    }
  };

  const deleteFlow = async (flowId: string) => {
    setBusy(true);
    try {
      const res = await fetch(
        `/api/vaults/${encodeURIComponent(vault.id)}/flows?flowId=${encodeURIComponent(flowId)}`,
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

  return (
    <div className="space-y-6">
      {/* Existing Flows */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
          Flows · {lang === 'id' ? 'Pemicu Peristiwa & Webhook' : 'Event Triggers & Webhooks'}
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-[#9CA3AF]">
          {lang === 'id'
            ? 'Kirim notifikasi HTTPS terverifikasi atau catat log audit otomatis saat baris berubah.'
            : 'Dispatch verified HTTPS webhooks or record audit logs whenever rows mutate.'}
        </p>

        <div className="mt-4 space-y-2.5">
          {vault.flows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-[#2A303E] dark:text-[#9CA3AF]">
              {lang === 'id' ? 'Belum ada pemicu aktif.' : 'No triggers configured yet.'}
            </div>
          ) : (
            vault.flows.map((flw) => (
              <div
                key={flw.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#232732] dark:bg-[#0E1117]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <Webhook className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
                    <span className="font-display text-sm font-bold text-slate-950 dark:text-white">
                      {flw.name}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        flw.enabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {flw.enabled ? 'AKTIF' : 'JEDA'}
                    </span>
                  </div>
                  <div className="font-mono text-xs text-slate-500 dark:text-[#9CA3AF]">
                    {flw.event} · {flw.tableName} →{' '}
                    {flw.actionType === 'webhook' ? flw.webhookUrl : 'Audit Log'}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-[#9CA3AF]">
                    {flw.runCount}x
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runFlowAction('test', flw.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#13161C] dark:text-slate-200"
                  >
                    <Play className="h-3 w-3" />
                    <span>{lang === 'id' ? 'Uji' : 'Test'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void runFlowAction('toggle', flw.id)}
                    aria-label="Ubah status pemicu"
                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-slate-950 dark:border-[#232732] dark:bg-[#13161C] dark:text-slate-300"
                  >
                    <Power className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void deleteFlow(flw.id)}
                    aria-label="Hapus pemicu"
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Create Flow Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#13161C]"
      >
        <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
          {lang === 'id' ? 'Buat Pemicu Flows Baru' : 'Create New Trigger'}
        </h3>

        {errorMsg && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'id' ? 'Nama Pemicu' : 'Trigger Name'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Sync Webhook Pesanan"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'id' ? 'Tabel Target' : 'Target Table'}
            </label>
            <select
              value={effectiveTableName}
              disabled={vault.tables.length === 0}
              onChange={(e) => setTableName(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs disabled:opacity-60 dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              {vault.tables.length === 0 ? (
                <option value="">
                  {lang === 'id' ? 'Belum ada tabel' : 'No tables yet'}
                </option>
              ) : (
                vault.tables.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Event
            </label>
            <select
              value={event}
              onChange={(e) => setEvent(e.target.value as FlowEvent)}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              <option value="ON_INSERT">ON_INSERT</option>
              <option value="ON_UPDATE">ON_UPDATE</option>
              <option value="ON_DELETE">ON_DELETE</option>
              <option value="ON_TTL_EXPIRE">ON_TTL_EXPIRE</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              {lang === 'id' ? 'Aksi' : 'Action Type'}
            </label>
            <select
              value={actionType}
              onChange={(e) => setActionType(e.target.value as 'webhook' | 'audit_log')}
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs dark:border-[#2A303E] dark:bg-[#0E1117]"
            >
              <option value="webhook">HTTPS Webhook</option>
              <option value="audit_log">Internal Audit Log</option>
            </select>
          </div>
        </div>

        {actionType === 'webhook' && (
          <div className="mt-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Webhook Endpoint (HTTPS)
            </label>
            <input
              type="url"
              required
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://api.yourdomain.com/webhooks/nurdb"
              className="mt-1 h-9 w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs outline-none focus:border-[#2563EB] dark:border-[#2A303E] dark:bg-[#0E1117]"
            />
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          {vault.tables.length === 0 ? (
            <span className="text-xs text-slate-500 dark:text-[#9CA3AF]">
              {lang === 'id'
                ? 'Buat tabel terlebih dahulu di Grids atau Lenses sebelum menambahkan pemicu.'
                : 'Create a table in Grids or Lenses first before adding a trigger.'}
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={busy || vault.tables.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Tambah Pemicu' : 'Add Trigger'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
