/**
 * vznurdb-engine — Pure Cloudflare Worker Data Plane Router (`*.nurdb.tech`).
 *
 * Security & Anti-Ghost-Vault Guarantees:
 * - Parses 3-tier composite hostname `<apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech`.
 * - Enforces KV tombstone (`tombstone:<nurdb_uuid>`) and suspension hold (`hold:<nurdb_uuid>`)
 *   BEFORE touching `NurVaultDO` — held accounts block queries with HTTP 423 while preserving
 *   100% of Durable Object SQLite data untouched.
 * - Verifies stateless HMAC-SHA256 Bearer tokens (`nur_sec_...` / `nur_pub_...`) in memory
 *   (<0.1ms) and checks KV revocation list before routing to `NurVaultDO`.
 */

import {
  constantTimeEqual,
  parseVaultCompositeId,
  validateVaultId,
  verifyVaultToken,
} from '../../shared/nurdb-core';
import { NurVaultDO, type EngineEnv } from './vault-do';

export { NurVaultDO };

function extractVaultIdFromRequest(request: Request): { vaultId: string | null; rewrittenPath: string } {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();

  // Pattern 1: <apps_id>-<project_id>-<nurdb_uuid>.nurdb.tech
  if (host.endsWith('.nurdb.tech')) {
    const sub = host.slice(0, -'.nurdb.tech'.length);
    return { vaultId: sub, rewrittenPath: url.pathname };
  }

  // Pattern 2: Service Binding / path-based /v1/<apps_id>-<project_id>-<nurdb_uuid>/...
  const pathMatch = url.pathname.match(/^\/v1\/([a-z0-9-]+)(\/.*)?$/i);
  if (pathMatch) {
    return {
      vaultId: pathMatch[1].toLowerCase(),
      rewrittenPath: `/v1${pathMatch[2] || '/health'}`,
    };
  }

  return { vaultId: null, rewrittenPath: url.pathname };
}

function buildCorsHeaders(origin: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Requested-With, X-NurDB-Use-Dialect',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
  };
}

const worker = {
  async fetch(request: Request, env: EngineEnv): Promise<Response> {
    const origin = request.headers.get('Origin');
    const cors = buildCorsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const { vaultId, rewrittenPath } = extractVaultIdFromRequest(request);
    if (!vaultId) {
      return Response.json(
        { ok: false, error: 'Subdomain atau ID vault tidak ditemukan.' },
        { status: 400, headers: cors }
      );
    }

    const check = validateVaultId(vaultId);
    if (!check.valid) {
      return Response.json(
        { ok: false, error: 'Format ID vault tidak valid atau dicadangkan.' },
        { status: 400, headers: cors }
      );
    }

    const parsedComposite = parseVaultCompositeId(check.normalized);

    // Check internal Control Plane RPC authorization first
    const internalSecret = request.headers.get('X-NurDB-Internal-Secret');
    const expectedRpcSecret = env.INTERNAL_RPC_SECRET || env.NURDB_INTERNAL_RPC_SECRET;
    let isInternal = false;
    let tokenRole: 'secret' | 'publishable' = 'publishable';

    if (internalSecret && expectedRpcSecret) {
      const a = new TextEncoder().encode(internalSecret);
      const b = new TextEncoder().encode(expectedRpcSecret);
      if (constantTimeEqual(a, b)) {
        isInternal = true;
        tokenRole = 'secret';
      }
    }

    // Check account-level tombstone & hold state in KV before waking Durable Object
    if (parsedComposite && env.NURDB_TOKEN_KV) {
      const tombstoned = await env.NURDB_TOKEN_KV.get(`tombstone:${parsedComposite.nurdbUuid}`);
      if (tombstoned) {
        return Response.json(
          { ok: false, code: 'ACCOUNT_DELETED', error: 'Identitas layanan NurDB ini sudah dihapus permanen.' },
          { status: 410, headers: cors }
        );
      }
      if (!isInternal) {
        const held = await env.NURDB_TOKEN_KV.get(`hold:${parsedComposite.nurdbUuid}`);
        if (held) {
          return Response.json(
            {
              ok: false,
              code: 'SERVICE_SUSPENDED',
              error: 'Layanan NurDB untuk akun ini sedang dinonaktifkan sementara. Data tetap tersimpan aman.',
            },
            { status: 423, headers: cors }
          );
        }
      }
    }

    if (!isInternal) {
      const authHeader = request.headers.get('Authorization') || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!bearer) {
        return Response.json(
          { ok: false, error: 'Authorization Bearer token (nur_pub_ atau nur_sec_) diperlukan.' },
          { status: 401, headers: cors }
        );
      }

      const signingSecret = env.NURDB_TOKEN_SIGNING_SECRET || env.INTERNAL_RPC_SECRET;
      if (!signingSecret) {
        return Response.json(
          { ok: false, error: 'Konfigurasi kunci verifikasi mesin belum tersedia.' },
          { status: 503, headers: cors }
        );
      }

      const verified = await verifyVaultToken(bearer, signingSecret, check.normalized);
      if (!verified.valid) {
        return Response.json(
          { ok: false, error: `Token tidak valid (${verified.reason}).` },
          { status: 401, headers: cors }
        );
      }

      // Check KV revocation list (only when revoked key exists)
      if (env.NURDB_TOKEN_KV) {
        const revoked = await env.NURDB_TOKEN_KV.get(`revoked:${verified.payload.jti}`);
        if (revoked) {
          return Response.json(
            { ok: false, error: 'Token API telah dicabut.' },
            { status: 401, headers: cors }
          );
        }
      }

      tokenRole = verified.payload.role;
    }

    // Route directly to isolated Durable Object for this vault
    const doId = env.NUR_VAULT.idFromName(check.normalized);
    const stub = env.NUR_VAULT.get(doId);

    const targetUrl = new URL(request.url);
    targetUrl.pathname = rewrittenPath;

    const forwardedHeaders = new Headers(request.headers);
    forwardedHeaders.set('X-NurDB-Vault-Id', check.normalized);
    forwardedHeaders.set('X-NurDB-Token-Role', tokenRole);
    forwardedHeaders.set('X-NurDB-Internal', isInternal ? '1' : '0');

    const doRes = await stub.fetch(
      new Request(targetUrl.toString(), {
        method: request.method,
        headers: forwardedHeaders,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      })
    );

    // Preserve 101 Switching Protocols WebSocket upgrade response directly
    if (doRes.status === 101) {
      return doRes;
    }

    const outHeaders = new Headers(doRes.headers);
    Object.entries(cors).forEach(([k, v]) => outHeaders.set(k, v));
    return new Response(doRes.body, {
      status: doRes.status,
      headers: outHeaders,
    });
  },
};

export default worker;
