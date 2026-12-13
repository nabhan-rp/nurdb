'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, Play, RotateCcw } from 'lucide-react';
import {
  API_ENDPOINT_PRESETS,
  buildEndpointUrls,
  generateApiSnippets,
  simulateApiResponse,
  validateThreeTierParts,
  type ApiEndpointId,
  type SimScenarioId,
  type SimulatedApiResponse,
} from '@/lib/public-docs-engine';
import { useApp } from '@/components/AppProviders';
import { CodeSnippetGroup } from './CodeSnippetGroup';

interface ApiRequestBuilderProps {
  defaultEndpointId?: ApiEndpointId;
}

const SCENARIO_OPTIONS: Array<{
  id: SimScenarioId;
  label: { id: string; en: string };
}> = [
  { id: 'success', label: { id: '200 / 201 · Sukses', en: '200 / 201 · Success' } },
  { id: '401', label: { id: '401 · Token Tidak Valid', en: '401 · Unauthorized' } },
  { id: '403', label: { id: '403 · Ditolak Kebijakan', en: '403 · Policy Denied' } },
  { id: '423', label: { id: '423 · Layanan Hold', en: '423 · Service On Hold' } },
  { id: '410', label: { id: '410 · Layanan Dihapus', en: '410 · Tombstoned' } },
];

export function ApiRequestBuilder({ defaultEndpointId = 'query' }: ApiRequestBuilderProps) {
  const { lang } = useApp();
  const initialPreset =
    API_ENDPOINT_PRESETS.find((item) => item.id === defaultEndpointId) ??
    API_ENDPOINT_PRESETS[0];

  const [appsId, setAppsId] = useState('kasir');
  const [projectId, setProjectId] = useState('toko');
  const [nurdbUuid, setNurdbUuid] = useState('zz8mh2m5');
  const [endpointId, setEndpointId] = useState<ApiEndpointId>(initialPreset.id);
  const [tokenMode, setTokenMode] = useState<'secret' | 'publishable'>('secret');
  const [scenario, setScenario] = useState<SimScenarioId>('success');
  const [requestBody, setRequestBody] = useState(initialPreset.defaultBody ?? '');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [response, setResponse] = useState<SimulatedApiResponse>(() =>
    simulateApiResponse({
      endpointId: initialPreset.id,
      appsId: 'kasir',
      projectId: 'toko',
      nurdbUuid: 'zz8mh2m5',
      tokenMode: 'secret',
      body: initialPreset.defaultBody,
      scenario: 'success',
    })
  );

  const activePreset =
    API_ENDPOINT_PRESETS.find((item) => item.id === endpointId) ?? API_ENDPOINT_PRESETS[0];

  const validation = useMemo(
    () => validateThreeTierParts({ appsId, projectId, nurdbUuid }),
    [appsId, projectId, nurdbUuid]
  );

  const urls = useMemo(
    () =>
      buildEndpointUrls({
        appsId,
        projectId,
        nurdbUuid,
        path: activePreset.path,
      }),
    [appsId, projectId, nurdbUuid, activePreset.path]
  );

  const sampleToken =
    tokenMode === 'secret' ? 'nur_sec_your_secret_key' : 'nur_pub_your_publishable_key';

  const generatedSnippets = useMemo(
    () =>
      generateApiSnippets({
        url: urls.primaryUrl,
        method: activePreset.method,
        token: sampleToken,
        body: activePreset.method === 'POST' ? requestBody : undefined,
      }),
    [urls.primaryUrl, activePreset.method, sampleToken, requestBody]
  );

  const handleSelectEndpoint = (nextId: ApiEndpointId) => {
    const preset =
      API_ENDPOINT_PRESETS.find((item) => item.id === nextId) ?? API_ENDPOINT_PRESETS[0];
    setEndpointId(preset.id);
    const nextBody = preset.defaultBody ?? '';
    setRequestBody(nextBody);
    setResponse(
      simulateApiResponse({
        endpointId: preset.id,
        appsId,
        projectId,
        nurdbUuid,
        tokenMode,
        body: nextBody,
        scenario,
      })
    );
  };

  const handleRunSimulation = () => {
    setResponse(
      simulateApiResponse({
        endpointId,
        appsId,
        projectId,
        nurdbUuid,
        tokenMode,
        body: activePreset.method === 'POST' ? requestBody : undefined,
        scenario,
      })
    );
  };

  const handleReset = () => {
    setAppsId('kasir');
    setProjectId('toko');
    setNurdbUuid('zz8mh2m5');
    setEndpointId('query');
    setTokenMode('secret');
    setScenario('success');
    const resetBody = API_ENDPOINT_PRESETS[0].defaultBody ?? '';
    setRequestBody(resetBody);
    setResponse(
      simulateApiResponse({
        endpointId: 'query',
        appsId: 'kasir',
        projectId: 'toko',
        nurdbUuid: 'zz8mh2m5',
        tokenMode: 'secret',
        body: resetBody,
        scenario: 'success',
      })
    );
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(urls.primaryUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const statusTone =
    response.status >= 200 && response.status < 300
      ? 'text-emerald-600 dark:text-emerald-400'
      : response.status === 423
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-rose-600 dark:text-rose-400';

  const methodTone =
    activePreset.method === 'GET'
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-[#2563EB] dark:text-[#60A5FA]';

  return (
    <div
      data-testid="api-request-builder"
      className="my-6 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]"
    >
      {/* Top Bar: Endpoint & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-4 py-3 dark:border-[#232732] dark:bg-[#13161C]">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9CA3AF]">
          <span className={`font-mono ${methodTone}`}>{activePreset.method}</span>
          <span>·</span>
          <span>
            {lang === 'id' ? 'Interactive API Request Builder' : 'Interactive API Request Builder'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:border-[#232732] dark:bg-[#101319] dark:text-[#9CA3AF] dark:hover:bg-[#1A1F2B] dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Atur Ulang' : 'Reset'}</span>
          </button>
          <button
            type="button"
            onClick={handleRunSimulation}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Play className="h-3.5 w-3.5" />
            <span>{lang === 'id' ? 'Jalankan Simulasi' : 'Run Simulation'}</span>
          </button>
        </div>
      </div>

      {/* Controls Grid */}
      <div className="space-y-4 p-4 sm:p-5">
        {/* 3-Tier Inputs */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="builder-apps-id"
              className="mb-1 block font-mono text-xs font-medium text-slate-600 dark:text-[#9CA3AF]"
            >
              apps_id
            </label>
            <input
              id="builder-apps-id"
              type="text"
              value={appsId}
              onChange={(e) => setAppsId(e.target.value)}
              placeholder="kasir"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-950 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#232732] dark:bg-[#0B0D11] dark:text-white dark:focus:border-[#3B82F6]"
            />
          </div>
          <div>
            <label
              htmlFor="builder-project-id"
              className="mb-1 block font-mono text-xs font-medium text-slate-600 dark:text-[#9CA3AF]"
            >
              project_id
            </label>
            <input
              id="builder-project-id"
              type="text"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              placeholder="toko"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-950 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#232732] dark:bg-[#0B0D11] dark:text-white dark:focus:border-[#3B82F6]"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="builder-uuid"
                className="font-mono text-xs font-medium text-slate-600 dark:text-[#9CA3AF]"
              >
                nurdb_uuid
              </label>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  validation.length > 63
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-[#6B7280]'
                }`}
              >
                {validation.length}/63
              </span>
            </div>
            <input
              id="builder-uuid"
              type="text"
              value={nurdbUuid}
              onChange={(e) => setNurdbUuid(e.target.value)}
              placeholder="zz8mh2m5"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-950 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#232732] dark:bg-[#0B0D11] dark:text-white dark:focus:border-[#3B82F6]"
            />
          </div>
        </div>

        {!validation.valid && validation.error && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300">
            {validation.error[lang]}
          </p>
        )}

        {/* Endpoint, Token & Scenario Selectors */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.35fr_1fr_1fr]">
          <div>
            <label
              htmlFor="builder-endpoint"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-[#9CA3AF]"
            >
              {lang === 'id' ? 'Endpoint REST v1' : 'REST v1 Endpoint'}
            </label>
            <select
              id="builder-endpoint"
              value={endpointId}
              onChange={(e) => handleSelectEndpoint(e.target.value as ApiEndpointId)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs font-medium text-slate-950 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#232732] dark:bg-[#0B0D11] dark:text-white"
            >
              {API_ENDPOINT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.method} {preset.path}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="builder-token-mode"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-[#9CA3AF]"
            >
              {lang === 'id' ? 'Peran Kunci API' : 'API Key Role'}
            </label>
            <select
              id="builder-token-mode"
              value={tokenMode}
              onChange={(e) => setTokenMode(e.target.value as 'secret' | 'publishable')}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-950 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#232732] dark:bg-[#0B0D11] dark:text-white"
            >
              <option value="secret">
                {lang === 'id' ? 'Secret Key (nur_sec_)' : 'Secret Key (nur_sec_)'}
              </option>
              <option value="publishable">
                {lang === 'id' ? 'Publishable Key (nur_pub_)' : 'Publishable Key (nur_pub_)'}
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="builder-scenario"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-[#9CA3AF]"
            >
              {lang === 'id' ? 'Skenario Respons' : 'Response Scenario'}
            </label>
            <select
              id="builder-scenario"
              value={scenario}
              onChange={(e) => setScenario(e.target.value as SimScenarioId)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-950 focus:border-[#2563EB] focus:bg-white focus:outline-none dark:border-[#232732] dark:bg-[#0B0D11] dark:text-white"
            >
              {SCENARIO_OPTIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label[lang]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Endpoint Preview */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-[#232732] dark:bg-[#0B0D11]">
          <div className="min-w-0 flex-1 overflow-x-auto font-mono text-xs text-slate-800 dark:text-slate-200">
            <span className={`mr-2 font-semibold ${methodTone}`}>{activePreset.method}</span>
            <span>{urls.primaryUrl}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-950 dark:text-[#9CA3AF] dark:hover:text-white"
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{lang === 'id' ? 'Tersalin' : 'Copied'}</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>{lang === 'id' ? 'Salin URL' : 'Copy URL'}</span>
              </>
            )}
          </button>
        </div>

        {/* Request Body (for POST endpoints) */}
        {activePreset.method === 'POST' && (
          <div>
            <label
              htmlFor="builder-body"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-[#9CA3AF]"
            >
              {lang === 'id' ? 'Payload JSON Permintaan' : 'JSON Request Body'}
            </label>
            <textarea
              id="builder-body"
              rows={4}
              value={requestBody}
              onChange={(e) => setRequestBody(e.target.value)}
              spellCheck={false}
              className="w-full rounded-lg border border-slate-200 bg-[#0B0D11] p-3 font-mono text-xs leading-relaxed text-slate-100 focus:border-[#2563EB] focus:outline-none dark:border-[#232732]"
            />
          </div>
        )}

        {/* Simulated JSON Response Panel */}
        <div
          data-testid="api-builder-response"
          className="overflow-hidden rounded-lg border border-slate-200 dark:border-[#232732]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-[#232732] dark:bg-[#13161C]">
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className={`font-bold ${statusTone}`}>
                HTTP {response.status} {response.statusText}
              </span>
              <span className="text-slate-400 dark:text-[#6B7280]">·</span>
              <span className="text-slate-500 dark:text-[#9CA3AF]">
                {response.durationMs} ms
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-[#6B7280]">
              {lang === 'id' ? 'Respons Simulasi JSON' : 'Simulated JSON Response'}
            </span>
          </div>

          <div className="border-b border-slate-200/80 bg-slate-50/50 px-3.5 py-2 font-mono text-[11px] text-slate-600 dark:border-[#232732] dark:bg-[#0E1117] dark:text-[#9CA3AF]">
            {Object.entries(response.headers).map(([key, value]) => (
              <div key={key} className="truncate">
                <span className="text-slate-400 dark:text-[#6B7280]">{key}:</span> {value}
              </div>
            ))}
          </div>

          <pre className="overflow-x-auto bg-[#0B0D11] p-4 font-mono text-xs leading-relaxed text-slate-100">
            <code>{JSON.stringify(response.body, null, 2)}</code>
          </pre>
        </div>

        {/* Generated Multi-Language Snippets */}
        <div className="pt-1">
          <p className="mb-1 text-xs font-medium text-slate-600 dark:text-[#9CA3AF]">
            {lang === 'id'
              ? 'Cuplikan kode otomatis mengikuti endpoint & payload di atas:'
              : 'Live code snippets synchronized with your endpoint & payload above:'}
          </p>
          <CodeSnippetGroup
            title={`${activePreset.method} ${activePreset.path}`}
            snippets={generatedSnippets}
          />
        </div>
      </div>
    </div>
  );
}
